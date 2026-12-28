import { roomRoutes, type RoomConnect } from './rooms';
import { actionFor } from '../shared/actions';
import { isRigMove } from '../shared/catalog';
import { isAgeGroup } from '../shared/age';
import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeAudio, concatWithGaps, AudioError, AUDIO_DIR, MAX_AUDIO_MS } from './audio';
import { autoTag, transcribe, GeminiError } from './gemini';
import { OpenAIError, voiceStudioInfo, voiceStudioTranscribe, voiceStudioUrl } from './openai';
import { isTransient, parseSegments, plainText, speakLine, ttsProviders } from './speech';
import { ElevenLabsError, listElevenVoices } from './elevenlabs';
import { directAll, type DirectedBy } from './director';
import { canLaunchVoiceStudio, ensureVoiceStudio } from './launch';
import { exactOf, marksFromDirections, prepareLine, tagWarnings, type Placed } from '../shared/direction';
import { studioScenes } from '../shared/scenes';
import { FPS } from '../shared/timeline';
import { resetUsage, usageHistory, usageReport } from './usage';
import { TTS_PROVIDERS, TTS_PROVIDER_NAMES, type TtsProvider } from '../shared/voices';
import { imageProviders } from './images';
import type { Line, ScriptLineInput } from '../shared/types';
import { runRhubarb, rhubarbAvailable } from './rhubarb';
import { renderVideo } from './render';
import { loadScene, MissingSceneCharacterError } from './scene';
import { projectRoutes } from './projects';
import { startRender3D } from './render3d';
import { roomChoices } from '../shared/rooms3d';
import { floorAt, floorOf, stagePlace, walkMs } from '../shared/floor3d';
import { listRooms3D, room3DRoutes } from './rooms3d';
import { person3DRoutes } from './people3d';
import { newActionRoutes } from './action-jobs';
import { actionRoutes } from './actions';
import { validateExport, validScriptLine } from './validate';
import { deleteVectorCharacter, ensureSample, listVectorCharacters, readVectorMeta, vectorPath } from './vector';
import { cancelVectorJob, discardVectorJob, getVectorJob, listVectorJobs, resumeVectorJob, startVectorJob, vectorJobFile, VectorJobError } from './vector-create';
import { drawProvider } from './vector-draw';
import { CharacterError, createCharacter, deleteCharacter, generatePose, getCharacter, imageDataUris, imagePath, listCharacters, measureMouths, setMouthPoint, toPng } from './characters';
import { ART_STYLES } from '../shared/character/art';
import { isArt, isSvgRig, isVector, type ArtPose } from '../shared/types';
import { ensureRigSample, listRigs, readRigWith, rigPackFile } from './svg-rig-storage';
import { cancelRigJob, discardRigJob, getRigJob, listRigJobs, resumeRigJob, rigJobFile, rigModels, startRigJob, RigJobError } from './svg-rig-create';
import { setting } from './settings';
import { clearSession, createAdminPasswordIfAbsent, createSession, hasAdminPassword, initializeAdminResetState, readSession, requireAdmin, requireSameOrigin, setSessionCookie, verifyWithDelay } from './auth';
import { publicSettings, setSettings, SettingsFileError } from './settings';
import { BACKGROUNDS_DIR, BackgroundNameError, BackgroundError, deleteBackground, listBackgrounds, readBackground, saveBackground, validBackgroundName, MAX_BACKGROUND_BYTES } from './backgrounds';

/** The final stand can finish after the speech. Measure its release using the same body scheduler as export. */
function finalStandDuration(spans: { startMs: number; endMs: number }[], tags: Placed[][]): number {
  const commands = spans.map((span, i) => ({ ...span, tags: tags[i] }));
  // Let both transitions finish, even if a sit-down just began. Only body timing is needed here.
  const scheduled = marksFromDirections(commands, new Map(), Infinity);
  const finalBody = scheduled.body?.at(-1);
  const customEnd = Math.max(0,...scheduled.actions.filter(a=>actionFor(a.gesture)?.supports.includes('svg-rig')).map(a=>a.endMs));
  if (!finalBody || (finalBody.state !== 'sit' && !isRigMove(finalBody.state)) || !Number.isFinite(finalBody.endMs)) return customEnd;
  const standingTick = Math.ceil(finalBody.endMs * FPS / 1000);
  return Math.max(customEnd, Math.floor(standingTick * 1000 / FPS) + 1);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UPLOAD_DIR = join('data', 'uploads');
const EXPORT_DIR = join('data', 'exports');
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const EXPORT_FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|mov)$/i;
const SETTINGS_NAMES = new Set(['OPENAI_API_KEY','GEMINI_API_KEY','ANTHROPIC_API_KEY','ELEVENLABS_API_KEY','VOICESTUDIO_API_KEY','VOICESTUDIO_URL','OPENAI_TEXT_MODEL','OPENAI_IMAGE_MODEL','OPENAI_VISION_MODEL','OPENAI_TTS_MODEL','OPENAI_DRAW_MODEL','GEMINI_TEXT_MODEL','GEMINI_IMAGE_MODEL','GEMINI_TTS_MODEL','ANTHROPIC_MODEL','ELEVENLABS_MODEL','VOICESTUDIO_TTS_MODEL','VECTOR_DRAW_PROVIDER','DEFAULT_TTS_PROVIDER','DEFAULT_IMAGE_PROVIDER']);

/** Sends the standard JSON error for an OpenAI failure; `failed` is the 502 message. */
function sendOpenAIError(res: express.Response, e: OpenAIError, failed: string) {
  const who = e.service;
  if (e.code === 'no_key' && who === 'VoiceStudio') res.status(400).json({ error: 'VoiceStudio asked for an API key: set VOICESTUDIO_API_KEY in .env' });
  else if (e.code === 'no_key') res.status(400).json({ error: 'OpenAI key missing: add OPENAI_API_KEY to .env' });
  else if (e.code === 'bad_key') res.status(400).json({ error: 'OpenAI key looks invalid: check OPENAI_API_KEY in .env' });
  else if (e.code === 'unreachable') res.status(503).json({ error: `VoiceStudio isn't running at ${voiceStudioUrl()}. Start it, then try again.` });
  else if (e.code === 'rate_limited') res.status(429).json({ error: `${who} limit or quota reached, try again later` });
  else if (e.code === 'busy') res.status(503).json({ error: `${who} is busy right now. Please try again in a minute.` });
  else if (e.code === 'timed_out') res.status(504).json({ error: `${who} took too long to answer. Please try again.` });
  else if (e.code === 'no_image') res.status(422).json({ error: `${who} didn't draw a picture for that. Try rewording the description.` });
  else res.status(502).json({ error: failed });
}

/** Sends the standard JSON error for an ElevenLabs failure; `failed` is the 502 message. */
function sendElevenError(res: express.Response, e: ElevenLabsError, failed: string) {
  if (e.code === 'no_key') res.status(400).json({ error: 'ElevenLabs key missing: add ELEVENLABS_API_KEY to .env' });
  else if (e.code === 'bad_key') res.status(400).json({ error: 'ElevenLabs key looks invalid: check ELEVENLABS_API_KEY in .env' });
  else if (e.code === 'no_credit') res.status(402).json({ error: 'Your ElevenLabs account is out of characters or credit.' });
  else if (e.code === 'no_voice') res.status(400).json({ error: 'That ElevenLabs voice was not found on your account. Pick another voice.' });
  else if (e.code === 'rate_limited') res.status(429).json({ error: 'ElevenLabs limit reached, try again later' });
  else if (e.code === 'busy') res.status(503).json({ error: 'ElevenLabs is busy right now. Please try again in a minute.' });
  else if (e.code === 'timed_out') res.status(504).json({ error: 'ElevenLabs took too long to answer. Please try again.' });
  else if (e.code === 'unreachable') res.status(503).json({ error: 'Could not reach ElevenLabs. Check your connection.' });
  else res.status(502).json({ error: failed });
}

/** Sends the standard JSON error for a Gemini (or OpenAI or ElevenLabs) failure; `failed` is the 502 message. */
function sendGeminiError(res: express.Response, e: unknown, failed: string): boolean {
  if (e instanceof OpenAIError) { sendOpenAIError(res, e, failed); return true; }
  if (e instanceof ElevenLabsError) { sendElevenError(res, e, failed); return true; }
  if (!(e instanceof GeminiError)) return false;
  if (e.code === 'no_key') res.status(400).json({ error: 'Gemini key missing — add GEMINI_API_KEY to .env' });
  else if (e.code === 'bad_key') res.status(400).json({ error: 'Gemini key looks invalid — check GEMINI_API_KEY in .env' });
  else if (e.code === 'rate_limited') res.status(429).json({ error: 'Free Gemini limit reached, try again later' });
  else if (e.code === 'busy') res.status(503).json({ error: 'Gemini is busy right now. Please try again in a minute.' });
  else if (e.code === 'timed_out') res.status(504).json({ error: 'Gemini took too long to answer. Please try again.' });
  else if (e.code === 'no_image') res.status(422).json({ error: "Gemini didn't draw a picture for that. Try rewording the description." });
  else res.status(502).json({ error: failed });
  return true;
}

export function createApp(options: { backgroundsDir?: string; rooms3dDir?: string; roomConnect?: RoomConnect } = {}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/projects', projectRoutes(undefined, { backgroundsDir: options.backgroundsDir, rooms3dDir: options.rooms3dDir }));
  app.get('/api/actions', actionRoutes());
  app.use('/api/action-jobs', requireSameOrigin, newActionRoutes());
  const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: 100 * 1024 * 1024 } });
  const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
  const backgroundUpload = multer({ storage: multer.memoryStorage(), preservePath: true, limits: { fileSize: MAX_BACKGROUND_BYTES, files: 1 } });
  const backgroundsDir = options.backgroundsDir ?? BACKGROUNDS_DIR;
  app.use('/api/rooms3d', requireSameOrigin, room3DRoutes(options.rooms3dDir, options.roomConnect));
  app.use('/api/people3d', requireSameOrigin, person3DRoutes(options.roomConnect));
  app.use('/api/rooms', requireSameOrigin, roomRoutes(backgroundsDir,options.roomConnect));

  /** Standard replies for character-library failures; false when e is something else. */
  const sendCharacterError = (res: express.Response, e: unknown, failed: string) => {
    if (e instanceof CharacterError) {
      if (e.code === 'not_found') res.status(404).json({ error: 'Character not found' });
      else if (e.code === 'bad_pose') res.status(400).json({ error: 'Invalid request' });
      else res.status(502).json({ error: failed });
      return true;
    }
    return sendGeminiError(res, e, failed);
  };

  const audioPath = (id: unknown) =>
    typeof id === 'string' && UUID_RE.test(id) ? join(AUDIO_DIR, `${id}.wav`) : null;

  app.get('/api/health', async (_req, res) => {
    const vectorDraw = Boolean(setting(drawProvider() === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY'));
    res.json({ rhubarb: await rhubarbAvailable(), gemini: Boolean(setting('GEMINI_API_KEY')), imageProviders: imageProviders(), ttsProviders: ttsProviders(), vectorDraw, vectorDrawProvider: drawProvider() });
  });

  app.get('/api/backgrounds', async (_req, res) => {
    try { res.json({ backgrounds: await listBackgrounds(backgroundsDir) }); }
    catch (error) { if (error instanceof BackgroundError && error.code === 'corrupt') return res.status(500).json({ error: 'Background metadata is unreadable.' }); throw error; }
  });

  app.post('/api/backgrounds', (req, res) => {
    backgroundUpload.single('file')(req, res, async (err) => {
      const file = req.file;
      if (err || !file || !validBackgroundName(file.originalname)) return res.status(400).json({ error: 'Invalid background upload.' });
      try {
        const background = await saveBackground(file.mimetype, file.buffer, file.originalname, backgroundsDir);
        res.status(201).json({ background });
      } catch (error) {
        if (error instanceof BackgroundNameError) return res.status(400).json({ error: error.message });
        if (error instanceof BackgroundError) return res.status(error.code === 'corrupt' ? 500 : 400).json({ error: error.code === 'corrupt' ? 'Background metadata is unreadable.' : 'Invalid background upload.' });
        res.status(500).json({ error: 'Background upload failed.' });
      }
    });
  });

  app.get('/api/backgrounds/:id', async (req, res) => {
    try {
      const { png } = await readBackground(req.params.id, backgroundsDir);
      res.type('image/png').send(png);
    } catch (error) {
      if (error instanceof BackgroundError) return res.status(error.code === 'not_found' ? 404 : 500).json({ error: error.code === 'not_found' ? 'Background not found' : 'Background metadata is unreadable.' });
      res.status(500).json({ error: 'Background could not be read.' });
    }
  });

  app.delete('/api/backgrounds/:id', async (req, res) => {
    try { await deleteBackground(req.params.id, backgroundsDir); res.status(204).end(); }
    catch (error) {
      if (error instanceof BackgroundError) return res.status(error.code === 'not_found' ? 404 : 500).json({ error: error.code === 'not_found' ? 'Background not found' : 'Background metadata is unreadable.' });
      res.status(500).json({ error: 'Background could not be deleted.' });
    }
  });

  app.get('/api/auth/status', async (req, res) => {
    try { res.json({ configured: await hasAdminPassword(), authenticated: readSession(req) }); }
    catch (e) { if (e instanceof SettingsFileError) return res.status(409).json({ error: e.message }); throw e; }
  });

  app.post('/api/auth/setup', requireSameOrigin, async (req, res) => {
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Invalid password.' });
    try {
      if (!await createAdminPasswordIfAbsent(password)) return res.status(409).json({ error: 'Admin password is already configured.' });
      const token = createSession();
      setSessionCookie(res, token);
      res.status(201).json({ authenticated: true });
    } catch (e) { if (e instanceof SettingsFileError) return res.status(409).json({ error: e.message }); throw e; }
  });

  app.post('/api/auth/login', async (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    try {
      if (!(await verifyWithDelay(password))) return res.status(401).json({ error: 'Invalid credentials.' });
      setSessionCookie(res, createSession());
      res.json({ authenticated: true });
    } catch (e) { if (e instanceof SettingsFileError) return res.status(409).json({ error: e.message }); throw e; }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSession(res, req);
    res.status(204).end();
  });

  app.get('/api/settings', requireAdmin, async (req, res) => {
    res.json(await publicSettings(readSession(req)));
  });
  app.put('/api/settings', requireAdmin, requireSameOrigin, async (req, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Invalid settings.' });
    const patch: Record<string, string | null> = {};
    for (const [name, value] of Object.entries(req.body)) {
      if (value !== null && typeof value !== 'string') return res.status(400).json({ error: 'Invalid settings.' });
      if (!SETTINGS_NAMES.has(name) || name === 'VECTOR_DRAW_PROVIDER' && value !== null && value !== 'openai' && value !== 'anthropic' || name === 'DEFAULT_TTS_PROVIDER' && value !== null && !['gemini','openai','elevenlabs','voicestudio'].includes(value as string) || name === 'DEFAULT_IMAGE_PROVIDER' && value !== null && !['gemini','openai'].includes(value as string)) return res.status(400).json({ error: 'Invalid setting.' });
      if (typeof value === 'string' && value.length > 500) return res.status(400).json({ error: 'Setting is too long.' });
      if (name === 'VOICESTUDIO_URL' && value !== null) { try { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error(); } catch { return res.status(400).json({ error: 'Invalid VoiceStudio URL.' }); } }
      if (name.endsWith('_MODEL') && value !== null && !/^[A-Za-z0-9._:-]{1,128}$/.test(value)) return res.status(400).json({ error: 'Invalid model id.' });
      patch[name] = value as string | null;
    }
    try { await setSettings(patch); }
    catch (e) { if (e instanceof SettingsFileError) return res.status(409).json({ error: e.message }); throw e; }
    res.json(await publicSettings(readSession(req)));
  });

  app.post('/api/settings/test/:provider', requireAdmin, requireSameOrigin, async (req, res) => {
    const provider = req.params.provider;
    try {
      if (provider === 'elevenlabs') {
        const key = typeof req.body?.key === 'string' && req.body.key.length <= 500 ? req.body.key : setting('ELEVENLABS_API_KEY');
        if (!key) return res.status(400).json({ ok: false, message: 'Key is not configured.' });
        const response = await fetch('https://api.elevenlabs.io/v2/voices?page_size=1', { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(15_000) });
        return response.ok ? res.json({ ok: true, message: 'ElevenLabs voices loaded.' }) : res.status(400).json({ ok: false, message: 'The key was refused.' });
      }
      if (provider === 'voicestudio') { const info = await voiceStudioInfo(); return res.json({ ok: info.running, message: info.running ? 'VoiceStudio is running.' : 'VoiceStudio is not running.' }); }
      const keyName = provider === 'openai' ? 'OPENAI_API_KEY' : provider === 'gemini' ? 'GEMINI_API_KEY' : provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : null;
      const submitted = typeof req.body?.key === 'string' && req.body.key.length <= 500 ? req.body.key : undefined;
      const key = submitted || (keyName ? setting(keyName) : undefined);
      if (!keyName || !key) return res.status(400).json({ ok: false, message: 'Key is not configured.' });
      const headers: Record<string, string> = provider === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: `Bearer ${key}` };
      const url = provider === 'openai' ? 'https://api.openai.com/v1/models' : provider === 'anthropic' ? 'https://api.anthropic.com/v1/models' : `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
      if (provider === 'gemini') delete headers.Authorization;
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return res.status(400).json({ ok: false, message: 'The key was refused.' });
      res.json({ ok: true, message: 'Key works.' });
    } catch { res.status(400).json({ ok: false, message: 'The provider could not be reached.' }); }
  });

  // Token telemetry for the usage panel.
  app.get('/api/usage', async (_req, res) => {
    res.json(await usageReport());
  });
  app.get('/api/usage/history', requireAdmin, async (req, res) => {
    const days = Number(req.query.days ?? 30);
    if (!Number.isFinite(days) || days < 1 || days > 366) return res.status(400).json({ error: 'Invalid days.' });
    res.json(await usageHistory(days));
  });
  app.delete('/api/usage', requireAdmin, requireSameOrigin, async (_req, res) => {
    await resetUsage();
    res.status(204).end();
  });

  // VoiceStudio status, installed engines and voices (saved and cloned), read from the running app.
  // Not running but installed here: open it in the background; the script tab checks back until it answers.
  // The voices on the person's ElevenLabs account, for the voice picker.
  app.get('/api/elevenlabs/voices', async (_req, res) => {
    try {
      res.json({ voices: await listElevenVoices() });
    } catch (e) {
      if (e instanceof ElevenLabsError) sendElevenError(res, e, 'Could not load your ElevenLabs voices.');
      else res.status(500).json({ error: 'Could not load your ElevenLabs voices.' });
    }
  });

  app.get('/api/voicestudio', async (_req, res) => {
    const info = await voiceStudioInfo();
    if (!info.running && canLaunchVoiceStudio()) {
      void ensureVoiceStudio();
      info.starting = true;
    }
    res.json(info);
  });

  app.post('/api/audio', async (req, res) => {
    await mkdir(UPLOAD_DIR, { recursive: true });
    upload.single('file')(req, res, async (err) => {
      const file = req.file;
      try {
        if (err || !file) throw new AudioError('unreadable');
        const id = randomUUID();
        const { durationMs } = await normalizeAudio(file.path, id);
        res.json({ audioId: id, durationMs });
      } catch (e) {
        if (e instanceof AudioError && e.code === 'too_long') {
          res.status(400).json({ error: 'Audio is longer than 3 minutes. Please trim it and try again.' });
        } else if (e instanceof AudioError || err) {
          res.status(400).json({ error: "Sorry, we couldn't read this audio file. Try MP3, WAV or M4A." });
        } else {
          console.error('upload failed', e);
          res.status(500).json({ error: 'Upload failed. Please try again.' });
        }
      } finally {
        if (file) await rm(file.path, { force: true });
      }
    });
  });

  app.get('/api/audio/:id', (req, res) => {
    const p = audioPath(req.params.id);
    if (!p || !existsSync(p)) return res.status(404).json({ error: 'Audio not found' });
    res.type('audio/wav').sendFile(p, { root: process.cwd() });
  });

  app.get('/api/scenes/:name', async (req, res) => {
    const scene = await loadScene(req.params.name);
    if (!scene) return res.status(404).json({ error: 'Scene not found. Run npm run scene first.' });
    res.json(scene);
  });

  app.post('/api/lipsync', async (req, res) => {
    const p = audioPath(req.body?.audioId);
    if (!p || !existsSync(p)) return res.status(404).json({ error: 'Audio not found' });
    const dialog = typeof req.body.dialog === 'string' && req.body.dialog.trim() ? req.body.dialog : undefined;
    try {
      res.json({ cues: await runRhubarb(p, dialog) });
    } catch (e) {
      console.error('lipsync failed', e);
      res.status(500).json({ error: 'Lip sync failed. Please try again.' });
    }
  });

  const hasSpeech = (text: string) => parseSegments(text).some((s) => 'text' in s);

  /** Provider and VoiceStudio engine of a speech request; null when either is malformed. */
  const ttsChoice = (body: any): { provider: TtsProvider; engine?: string } | null => {
    const provider: TtsProvider = body?.provider ?? ttsProviders()[0] ?? 'gemini';
    const engine = body?.engine;
    if (engine !== undefined && (typeof engine !== 'string' || !/^[\w.-]{1,64}$/.test(engine))) return null;
    return TTS_PROVIDERS.includes(provider) ? { provider, engine } : null;
  };

  /** Sends the error for a failed speech request. */
  const sendTtsError = (res: express.Response, e: unknown, provider: TtsProvider) => {
    // Still busy after the retries: point at the other voice providers that are set up.
    const others = ttsProviders().filter((p) => p !== provider);
    if (isTransient(e) && others.length) {
      const name = TTS_PROVIDER_NAMES[provider].split(' ')[0];
      const status = (e as { code: string }).code === 'busy' ? 503 : 429;
      return res.status(status).json({ error: `${name} is ${status === 503 ? 'busy' : 'at its limit'} right now. Try again in a minute, or switch "Voice by" to ${others.map((p) => TTS_PROVIDER_NAMES[p]).join(' or ')}.` });
    }
    if (sendGeminiError(res, e, 'Voice generation failed. Please try again.')) return;
    if (e instanceof AudioError && e.code === 'too_long') res.status(400).json({ error: 'Script is longer than 3 minutes. Please shorten it.' });
    else {
      console.error('tts failed', e);
      res.status(502).json({ error: 'Voice generation failed. Please try again.' });
    }
  };

  app.post('/api/tts', async (req, res) => {
    const raw = req.body?.lines;
    const { startX = 0.5 } = req.body ?? {};
    if (typeof startX !== 'number' || !Number.isFinite(startX) || startX < 0 || startX > 1) return res.status(400).json({ error: 'Invalid request' });
    const choice = ttsChoice(req.body);
    if (!choice || !Array.isArray(raw) || raw.length < 1 || raw.length > 50 || !raw.every(validScriptLine)) return res.status(400).json({ error: 'Invalid request' });
    const { provider, engine } = choice;
    // Stage directions ([expression: …], [action: …]) come out of what is spoken; pause actions become real silence.
    const prepared = (raw as ScriptLineInput[]).map((l, i) => prepareLine(l.text, i));
    const lines = (raw as ScriptLineInput[]).map((l, i) => ({ ...l, text: prepared[i].spoken }));
    const emptyAt = lines.findIndex((l) => !hasSpeech(l.text));
    if (emptyAt >= 0) return res.status(400).json({ error: `Line ${emptyAt + 1} is empty` });
    try {
      const texts = (raw as ScriptLineInput[]).map(l => l.text);
      const in3D = req.body.space === '3d', rooms = in3D ? listRooms3D(options.rooms3dDir) : [];
      const pictures = in3D ? roomChoices(rooms) : texts.some(t => /\[\s*scene\s*:/i.test(t)) ? await listBackgrounds(backgroundsDir) : [];
      if (provider === 'voicestudio') await ensureVoiceStudio(); // opens the app if it's installed but not running
      const wavs: Buffer[] = [];
      for (const l of lines) wavs.push(await speakLine(provider, l, engine)); // sequential: kinder to free-tier limits
      const tags = prepared.map(p => p.tags);
      const lastBody = tags.flat().flatMap(tag => tag.exact && 'body' in tag.exact ? [tag.exact.body] : []).at(-1);
      const finalStand = tags.flat().some(t=>t.exact && 'gesture' in t.exact && actionFor(t.exact.gesture)?.supports.includes('svg-rig')) || lastBody?.state === 'stand' || (lastBody && isRigMove(lastBody.state));
      const { path, durationMs, spans } = await concatWithGaps(wavs, undefined, finalStand ? spans => finalStandDuration(spans, tags) : undefined);
      const dialog = lines.map((l) => plainText(l.text)).join(' ');
      const cues = await runRhubarb(path, dialog || undefined);
      const out: Line[] = lines.map((l, i) => ({ text: l.text, expression: l.expression, gesture: l.gesture, ...spans[i] }));
      // A directed script animates itself: its directions, matched to what the character can do, become the marks.
      const { scenes, warnings } = studioScenes(texts, pictures, spans);
      warnings.push(...tagWarnings(tags));
      const result = { audioId: basename(path, '.wav'), durationMs, lines: out, cues, ...(scenes.length ? { scenes } : {}), ...(warnings.length ? { warnings } : {}) };
      const directions = tags.flat().filter(tag => !(tag.exact && 'unknown' in tag.exact));
      if (!directions.length) return res.json(result);
      const freeWording = directions.filter(tag => exactOf(tag) === null);
      const start = in3D ? stagePlace(req.body.stage) : undefined, floor = start && floorOf(start.room, rooms);
      const cuts = floor ? scenes.map(s => ({ startMs: s.startMs, floor: floorOf(s.id, rooms) })) : [];
      const { matches, by } = freeWording.length ? await directAll(freeWording) : { matches: new Map(), by: 'exact' satisfies DirectedBy };
      const marks = marksFromDirections(spans.map((s, i) => ({ ...s, tags: tags[i] })), matches, durationMs, start?.x ?? startX,
        floor && start && { groundY: start.groundY, sitting: start.sitting, walkMs: (from, to, state, ms) => walkMs(floorAt(floor, cuts, ms), from, to, state) });
      res.json({ ...result, marks, directedBy: by });
    } catch (e) {
      sendTtsError(res, e, provider);
    }
  });

  // Hear one line before generating the whole script: just its audio (WAV), no lip sync.
  app.post('/api/tts/preview', async (req, res) => {
    const choice = ttsChoice(req.body);
    const line = req.body?.line;
    if (!choice || !validScriptLine(line)) return res.status(400).json({ error: 'Invalid request' });
    const spoken = { ...line, text: prepareLine(line.text).spoken };
    if (!hasSpeech(spoken.text)) return res.status(400).json({ error: 'Line 1 is empty' });
    try {
      if (choice.provider === 'voicestudio') await ensureVoiceStudio();
      res.type('audio/wav').send(await speakLine(choice.provider, spoken, choice.engine));
    } catch (e) {
      sendTtsError(res, e, choice.provider);
    }
  });

  app.post('/api/autotag', async (req, res) => {
    const texts = req.body?.texts;
    if (!Array.isArray(texts) || texts.length > 50 || !texts.every((t) => typeof t === 'string' && t.length <= 500)) {
      return res.status(400).json({ error: 'Invalid request' });
    }
    try {
      res.json({ tags: await autoTag(texts) });
    } catch (e) {
      if (!sendGeminiError(res, e, 'AI tagging failed. Please try again.')) {
        console.error('autotag failed', e);
        res.status(502).json({ error: 'AI tagging failed. Please try again.' });
      }
    }
  });

  app.post('/api/transcribe', async (req, res) => {
    const p = audioPath(req.body?.audioId);
    if (!p || !existsSync(p)) return res.status(404).json({ error: 'Audio not found' });
    try {
      // VoiceStudio's local Whisper when it is set up (free, offline); otherwise Gemini.
      const local = ttsProviders().includes('voicestudio') && (await voiceStudioInfo()).running;
      res.json({ lines: local ? await voiceStudioTranscribe(p) : await transcribe(p) });
    } catch (e) {
      if (!sendGeminiError(res, e, 'AI tagging failed. Please try again.')) {
        console.error('transcribe failed', e);
        res.status(502).json({ error: 'AI tagging failed. Please try again.' });
      }
    }
  });

  // ---------- AI character library ----------
  app.get('/api/characters', async (_req, res) => {
    res.json({ characters: await listCharacters() });
  });

  app.post('/api/characters', (req, res) => {
    imageUpload.single('reference')(req, res, async (err) => {
      const ref = req.file;
      const ageGroup = req.body?.ageGroup ?? 'auto';
      if (!isAgeGroup(ageGroup)) return res.status(400).json({error:'Invalid age group.'});
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const style = req.body?.style;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const providers = imageProviders();
      const provider = req.body?.provider || providers[0];
      if (!providers.length) return res.status(400).json({ error: 'Add GEMINI_API_KEY or OPENAI_API_KEY to .env to create characters.' });
      if (!providers.includes(provider)) return res.status(400).json({ error: 'Invalid request' });
      if (err || (ref && !IMAGE_TYPES.includes(ref.mimetype))) return res.status(400).json({ error: 'Reference must be a PNG, JPEG or WebP image up to 10 MB.' });
      if ((!description && !ref) || description.length > 400 || name.length > 40 || !ART_STYLES.includes(style)) return res.status(400).json({ error: 'Invalid request' });
      try {
        const character = await createCharacter({ ageGroup,
          description, style, provider,
          name: name || description.split(/\s+/).slice(0, 3).join(' ') || 'My character',
          reference: ref ? { data: ref.buffer, mimeType: ref.mimetype } : undefined,
        });
        res.json({ character });
      } catch (e) {
        if (!sendCharacterError(res, e, 'Character creation failed. Please try again.')) {
          console.error('create character failed', e);
          res.status(502).json({ error: 'Character creation failed. Please try again.' });
        }
      }
    });
  });

  app.post('/api/characters/:id/poses/:pose', async (req, res) => {
    try {
      res.json({ character: await generatePose(req.params.id, req.params.pose as ArtPose) });
    } catch (e) {
      if (!sendCharacterError(res, e, 'Drawing failed. Please try again.')) {
        console.error('generate pose failed', e);
        res.status(502).json({ error: 'Drawing failed. Please try again.' });
      }
    }
  });

  app.post('/api/characters/:id/mouths', async (req, res) => {
    try {
      res.json({ character: await measureMouths(req.params.id) });
    } catch (e) {
      if (!sendCharacterError(res, e, 'Mouth lookup failed. Please try again.')) {
        console.error('find mouths failed', e);
        res.status(502).json({ error: 'Mouth lookup failed. Please try again.' });
      }
    }
  });

  app.post('/api/characters/:id/mouth-point', async (req, res) => {
    const x = Number(req.body?.x), y = Number(req.body?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return res.status(400).json({ error: 'Invalid mouth position' });
    try {
      res.json({ character: await setMouthPoint(req.params.id, x, y) });
    } catch (e) {
      if (!sendCharacterError(res, e, 'Mouth position failed. Please try again.')) res.status(502).json({ error: 'Mouth position failed. Please try again.' });
    }
  });

  app.delete('/api/characters/:id', async (req, res) => {
    try {
      await deleteCharacter(req.params.id);
      res.status(204).end();
    } catch (e) {
      if (!sendCharacterError(res, e, 'Delete failed.')) res.status(500).json({ error: 'Delete failed.' });
    }
  });

  // ---------- vector-avator characters (same folder, kind 'vector') ----------
  app.get('/api/vector-characters', async (_req, res) => {
    res.json({ characters: await listVectorCharacters() });
  });

  app.post('/api/vector-characters/sample', async (_req, res) => {
    try {
      res.json({ character: await ensureSample() });
    } catch (e) {
      console.error('add vector sample failed', e);
      res.status(500).json({ error: 'Could not add the sample character.' });
    }
  });

  app.delete('/api/vector-characters/:id', async (req, res) => {
    try {
      await deleteVectorCharacter(req.params.id);
      res.status(204).end();
    } catch (e) {
      if (!sendCharacterError(res, e, 'Delete failed.')) res.status(500).json({ error: 'Delete failed.' });
    }
  });

  // ---------- reference-made SVG characters (server/svg-rig-storage.ts; same folder, kind 'svg-rig') ----------
  app.get('/api/rig-characters', async (_req, res) => {
    res.json({ characters: await listRigs() });
  });

  app.post('/api/rig-characters/sample', async (_req, res) => {
    try {
      res.json({ character: await ensureRigSample() });
    } catch (e) {
      console.error('add rig sample failed', e);
      res.status(500).json({ error: 'Could not add the sample character.' });
    }
  });

  // ---------- generating them from a reference picture (server/svg-rig-create.ts) ----------
  const sendRigJobError = (res: express.Response, e: unknown) => {
    if (e instanceof RigJobError) return res.status(e.code === 'not_found' ? 404 : e.code === 'bad_model' ? 400 : 409)
      .json({ error: e.code === 'not_found' ? 'Job not found' : e.code === 'bad_model' ? 'Choose one of the offered models.' : 'This character is already finished.' });
    console.error('svg character job request failed', e);
    res.status(500).json({ error: 'Something went wrong' });
  };

  app.get('/api/rig-models', (_req, res) => {
    res.json({ models: rigModels(), painters: imageProviders() });
  });

  app.get('/api/rig-jobs', async (_req, res) => {
    res.json({ jobs: await listRigJobs() });
  });

  app.post('/api/rig-jobs', (req, res) => {
    imageUpload.single('reference')(req, res, async (err) => {
      const ref = req.file;
      const ageGroup = req.body?.ageGroup ?? 'auto';
      if (!isAgeGroup(ageGroup)) return res.status(400).json({error:'Invalid age group.'});
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const provider = req.body?.provider === 'anthropic' || req.body?.provider === 'openai' ? req.body.provider : null;
      const model = typeof req.body?.model === 'string' ? req.body.model : '';
      if (err || !ref || !IMAGE_TYPES.includes(ref.mimetype)) return res.status(400).json({ error: 'Add a reference picture: PNG, JPEG or WebP, up to 10 MB.' });
      const paintFront = req.body?.paintFront ?? 'auto';
      const painters = imageProviders();
      const painter = req.body?.painter ?? painters[0] ?? null;
      if (ageGroup !== 'auto' && (paintFront === 'never' || !painter))
        return res.status(400).json({error:'Choosing an age requires a painter. Enable full-body painting or choose Auto for age.'});
      if (!['auto', 'always', 'never'].includes(paintFront) || (painter !== null && !painters.includes(painter)))
        return res.status(400).json({ error: 'Invalid paint mode or unavailable painter.' });
      if (!provider || description.length > 400 || name.length > 40) return res.status(400).json({ error: 'Invalid request' });
      try {
        const reference = await toPng(ref.buffer, false).catch(() => null);
        if (!reference) return res.status(400).json({ error: 'That picture could not be read.' });
        res.json({ job: await startRigJob({ ageGroup, name, description, provider, model, reference, paintFront, painter }) });
      } catch (e) {
        sendRigJobError(res, e);
      }
    });
  });

  app.get('/api/rig-jobs/:id', async (req, res) => {
    try { res.json({ job: await getRigJob(req.params.id) }); } catch (e) { sendRigJobError(res, e); }
  });

  app.post('/api/rig-jobs/:id/cancel', async (req, res) => {
    try { res.json({ job: await cancelRigJob(req.params.id) }); } catch (e) { sendRigJobError(res, e); }
  });

  app.post('/api/rig-jobs/:id/resume', async (req, res) => {
    try { res.json({ job: await resumeRigJob(req.params.id) }); } catch (e) { sendRigJobError(res, e); }
  });

  app.delete('/api/rig-jobs/:id', async (req, res) => {
    try { await discardRigJob(req.params.id); res.status(204).end(); } catch (e) { sendRigJobError(res, e); }
  });

  app.get('/api/rig-jobs/:id/:file', (req, res) => {
    const p = rigJobFile(req.params.id, req.params.file);
    if (!p) return res.status(404).json({ error: 'Picture not found' });
    res.set('Cache-Control', 'no-store').type('image/png').sendFile(p, { root: process.cwd() });
  });

  app.get('/api/characters/:id/rig.json', async (req, res) => {
    const p = await rigPackFile(req.params.id);
    if (!p) return res.status(404).json({ error: 'Character not found' });
    res.type('application/json').sendFile(p, { root: process.cwd() });
  });

  // ---------- creating vector characters in the background (server/vector-create.ts) ----------
  const sendJobError = (res: express.Response, e: unknown) => {
    if (e instanceof VectorJobError) return res.status(e.code === 'not_found' ? 404 : 409).json({ error: e.code === 'not_found' ? 'Job not found' : 'This character is already finished.' });
    console.error('vector job request failed', e);
    res.status(500).json({ error: 'Something went wrong' });
  };

  app.get('/api/vector-jobs', async (_req, res) => {
    res.json({ jobs: await listVectorJobs() });
  });

  app.post('/api/vector-jobs', (req, res) => {
    imageUpload.single('reference')(req, res, async (err) => {
      const ref = req.file;
      const ageGroup = req.body?.ageGroup ?? 'auto';
      if (!isAgeGroup(ageGroup)) return res.status(400).json({error:'Invalid age group.'});
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const providers = imageProviders();
      const provider = req.body?.provider || providers[0];
      const drawKey = drawProvider() === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
      if (!providers.length) return res.status(400).json({ error: 'Add GEMINI_API_KEY or OPENAI_API_KEY to .env to create characters.' });
      if (!setting(drawKey)) return res.status(400).json({ error: `Add ${drawKey} to .env to create vector characters.` });
      if (!providers.includes(provider)) return res.status(400).json({ error: 'Invalid request' });
      if (err || (ref && !IMAGE_TYPES.includes(ref.mimetype))) return res.status(400).json({ error: 'Reference must be a PNG, JPEG or WebP image up to 10 MB.' });
      if ((!description && !ref) || description.length > 400 || name.length > 40) return res.status(400).json({ error: 'Invalid request' });
      try {
        const job = await startVectorJob({ ageGroup,
          description, imageProvider: provider,
          name: name || description.split(/\s+/).slice(0, 3).join(' ') || 'My character',
          reference: ref ? { data: ref.buffer, mimeType: ref.mimetype } : undefined,
        });
        res.json({ job });
      } catch (e) {
        sendJobError(res, e);
      }
    });
  });

  app.get('/api/vector-jobs/:id', async (req, res) => {
    try { res.json({ job: await getVectorJob(req.params.id) }); } catch (e) { sendJobError(res, e); }
  });

  app.post('/api/vector-jobs/:id/cancel', async (req, res) => {
    try { res.json({ job: await cancelVectorJob(req.params.id) }); } catch (e) { sendJobError(res, e); }
  });

  app.post('/api/vector-jobs/:id/resume', async (req, res) => {
    try { res.json({ job: await resumeVectorJob(req.params.id) }); } catch (e) { sendJobError(res, e); }
  });

  app.delete('/api/vector-jobs/:id', async (req, res) => {
    try { await discardVectorJob(req.params.id); res.status(204).end(); } catch (e) { sendJobError(res, e); }
  });

  app.get('/api/vector-jobs/:id/:file', (req, res) => {
    const p = vectorJobFile(req.params.id, req.params.file);
    if (!p) return res.status(404).json({ error: 'Picture not found' });
    res.set('Cache-Control', 'no-store').type('image/png').sendFile(p, { root: process.cwd() });
  });

  app.get('/api/characters/:id/vector.json', (req, res) => {
    const p = vectorPath(req.params.id);
    if (!p) return res.status(404).json({ error: 'Vector data not found' });
    res.type('application/json').sendFile(p, { root: process.cwd() });
  });

  app.get('/api/characters/:id/:file', (req, res) => {
    const p = imagePath(req.params.id, req.params.file);
    if (!p) return res.status(404).json({ error: 'Image not found' });
    res.type('image/png').sendFile(p, { root: process.cwd() });
  });

  app.post('/api/export', async (req, res) => {
    const p = audioPath(req.body?.audioId);
    if (!p || !existsSync(p)) return res.status(404).json({ error: 'Audio not found' });
    const first = req.body?.timeline?.scenes?.[0];
    const startError = 'Choose a background for the start of the video.';
    const base = req.body?.composition?.background;
    if (first?.startMs > 0 && base?.kind === 'picture' && !base.id) return res.status(400).json({ error: startError });
    const input = validateExport(req.body);
    if (!input) return res.status(400).json({ error: 'Invalid request' });
    const pictures: Record<string, string> = {};
    for (const cut of input.timeline.scenes ?? []) {
      try { pictures[cut.id] ??= 'data:image/png;base64,' + (await readBackground(cut.id, backgroundsDir)).png.toString('base64'); }
      catch { return res.status(400).json({ error: 'Background “' + cut.name + '” is missing. Choose another picture.' }); }
    }
    let background: string | undefined;
    if (input.timeline.scenes?.[0]?.startMs !== 0 && input.composition.background.kind === 'picture') {
      try { background = 'data:image/png;base64,' + (await readBackground(input.composition.background.id, backgroundsDir)).png.toString('base64'); }
      catch {
        const name = input.composition.background.name;
        if (input.timeline.scenes?.length) return res.status(400).json({ error: (name ? 'Background “' + name + '” is missing. ' : '') + startError });
        return res.status(400).json({ error: 'Background not found' });
      }
    }
    // An AI character is always drawn from the library on disk, never from images named by the client.
    let images: Record<string, string> | undefined;
    if (isSvgRig(input.character)) {
      try {
        input.character = await readRigWith(input.character.id, input.character);
      } catch {
        return res.status(404).json({ error: 'Character not found' });
      }
    } else if (isVector(input.character)) {
      try {
        input.character = await readVectorMeta(input.character.id);
      } catch {
        return res.status(404).json({ error: 'Character not found' });
      }
    } else if (isArt(input.character)) {
      try {
        input.character = await getCharacter(input.character.id);
        images = await imageDataUris(input.character);
      } catch {
        return res.status(404).json({ error: 'Character not found' });
      }
    }
    const ext = input.format.transparent && input.format.container === 'mov' ? 'mov' : input.format.transparent ? 'webm' : 'mp4';
    const file = `${randomUUID()}.${ext}`;
    await mkdir(EXPORT_DIR, { recursive: true });
    res.type('application/x-ndjson');
    const send = (o: object) => res.write(`${JSON.stringify(o)}\n`);
    let lastSent = -1;
    try {
      await renderVideo({
        ...input,
        images,
        composition: input.composition,
        background, pictures,
        audioPath: p,
        outPath: join(EXPORT_DIR, file),
        onProgress: (frame, total) => {
          const step = Math.floor((frame / total) * 20); // at most ~20 progress lines
          if (step > lastSent && frame < total) { lastSent = step; send({ progress: frame / total }); }
        },
      });
      send({ done: true, url: `/api/exports/${file}` });
    } catch (e) {
      console.error('export failed', e);
      await rm(join(EXPORT_DIR, file), { force: true });
      send({ error: 'Export failed. Please try again.' });
    }
    res.end();
  });

  // 3D videos are drawn in the browser, which sends its frames to /api/projects/render3d/:id.
  app.post('/api/export3d', (req, res) => {
    const { audioId, durationMs, circle } = req.body ?? {};
    const p = audioPath(audioId);
    if (!p || !existsSync(p)) return res.status(404).json({ error: 'Audio not found' });
    if (circle !== undefined && circle !== 'webm' && circle !== 'mov') return res.status(400).json({ error: 'Invalid request' });
    if (typeof durationMs !== 'number' || !(durationMs > 0 && durationMs <= MAX_AUDIO_MS)) return res.status(400).json({ error: 'Invalid request' });
    res.status(201).json(startRender3D(durationMs, p, circle));
  });

  app.get('/api/exports/:file', (req, res) => {
    if (!EXPORT_FILE_RE.test(req.params.file)) return res.status(404).json({ error: 'Export not found' });
    const p = join(EXPORT_DIR, req.params.file);
    if (!existsSync(p)) return res.status(404).json({ error: 'Export not found' });
    res.download(p, `kitta-animation.${req.params.file.split('.')[1]}`, { root: process.cwd() });
  });

  app.use((err: { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof MissingSceneCharacterError) return res.status(409).json({ error: err.message });
    console.error('request error', err);
    if (err?.type?.startsWith('entity.')) return res.status(400).json({ error: 'Invalid request' });
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntry) {
  if (existsSync('.env')) process.loadEnvFile('.env');
  void initializeAdminResetState().catch((error: unknown) => {
    if (error instanceof SettingsFileError) console.error('[settings] settings file is damaged; admin reset state was not changed');
    else console.error('[settings] could not initialize admin reset state');
  });
  createApp().listen(5175, '127.0.0.1', () => console.log('Kitta API on http://127.0.0.1:5175'));
}
