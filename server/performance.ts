import { createHash, randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { actorMarks, parsePerformance, performanceTracks, recordingSpans, ScriptError,
  type PerformanceInput, type Span } from '../shared/performance';
import type { Episode, MediaAsset, Project, ProjectScene } from '../shared/projects';
import { canDraw, legacyExpression, legacyGesture } from '../shared/catalog';
import { concatWithGaps, normalizeAudio, MAX_AUDIO_MS, AudioError } from './audio';
import { ensureVoiceStudio } from './launch';
import { runRhubarb } from './rhubarb';
import { libraryCharacter, MissingSceneCharacterError } from './scene';
import { speakLine, ttsProviders } from './speech';

const fraction = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
function validate(input: PerformanceInput, project: Project): PerformanceInput {
  if (!input || !Array.isArray(input.cast) || !input.cast.length || input.cast.length > 12 ||
      typeof input.script !== 'string' || typeof input.followSpeaker !== 'boolean' ||
      typeof input.backgroundAssetId !== 'string' || !['silent', 'recording', 'voices'].includes(input.source) ||
      typeof input.narratorId !== 'string' || typeof input.recordingId !== 'string')
    throw new ScriptError('Choose a cast, set and audio source.');
  const cast = input.cast.map(item => {
    if (!item || !project.characters?.some(c => c.id === item.id) || !fraction(item.x) ||
        !fraction(item.groundY) || typeof item.scale !== 'number' || !(item.scale >= .1 && item.scale <= 2) ||
        typeof item.flip !== 'boolean' || typeof item.name !== 'string' || item.name.length > 100)
      throw new ScriptError('Check actor placement and project membership.');
    const { id, name, x, scale, groundY, flip } = item;
    return { id, name: name.trim(), x, scale, groundY, flip };
  });
  if (new Set(cast.map(c => c.id)).size !== cast.length) throw new ScriptError('Each actor can appear only once.');
  if (input.source === 'recording' && !project.assets.some(a => a.kind === 'audio' && a.id === input.recordingId))
    throw new ScriptError('Choose a recording from this project.');
  if (input.narratorId && !project.characters?.some(c => c.id === input.narratorId))
    throw new ScriptError('Choose a narrator voice from this project.');
  return { cast, script: input.script, followSpeaker: input.followSpeaker, backgroundAssetId: input.backgroundAssetId,
    source: input.source, narratorId: input.narratorId, recordingId: input.source === 'recording' ? input.recordingId : '' };
}

/** Resolve only server-owned assets. Do not write to the project until every stage succeeds. */
export async function buildPerformance(input: PerformanceInput, project: Project, episode: Episode,
  audioPath: (id: string) => string | undefined) {
  const draft = validate(input, project);
  const { cast, source, recordingId } = draft;
  const lines = parsePerformance(draft.script, cast);
  const character = (id: string) => project.characters!.find(c => c.id === id)!;
  const previous = episode.projectScene && 'performance' in episode.projectScene ? episode.projectScene : undefined;
  const warnings = new Set<string>();
  for (const actor of cast) {
    const ref = character(actor.id).character;
    const c = 'artId' in ref ? await libraryCharacter(ref.artId, ref).catch(() => { throw new MissingSceneCharacterError(); }) : ref;
    const caps = canDraw(c);
    for (const cue of lines.flatMap(l => l.cues).filter(c => c.target === actor.id)) {
      const exact = cue.exact!;
      const prefix = actor.name + ' · ' + cue.phrase;
      if ('expression' in exact && !caps.expressions.has(exact.expression))
        warnings.add(prefix + ' uses ' + legacyExpression(exact.expression) + '.');
      if ('gesture' in exact && !caps.gestures.has(exact.gesture)) {
        const fallback = legacyGesture(exact.gesture);
        warnings.add(prefix + (fallback && caps.gestures.has(fallback) ? ' uses ' + fallback + '.' : ' is unavailable.'));
      }
      if ('body' in exact && ['sit', 'stand'].includes(exact.body.state) && !caps.body.has('sit'))
        warnings.add(prefix + ' needs a seated rig.');
    }
  }
  if (source !== 'recording' && lines.some(l => l.start !== undefined)) throw new ScriptError('[at: seconds] is for recordings only.');
  if (source === 'voices' && lines.some(l => !l.actor) && !draft.narratorId) throw new ScriptError('Choose a voice for [Narrator].');
  const speech = source === 'voices' ? lines.map(l => ({ text: l.text, voice: character(l.actor ?? draft.narratorId).voice })) : [];
  const audioKey = createHash('sha256').update(JSON.stringify([source, recordingId, speech])).digest('hex');
  const reuse = source === 'voices' && previous?.performance?.audioKey === audioKey && audioPath(previous.audioAssetId);
  let audioAssetId = recordingId;
  let media: { asset: MediaAsset; bytes: Buffer } | undefined;
  let scratch: string | undefined;
  let durationMs: number;
  let spans: Span[];
  // A stand-up may finish after the final spoken word.
  const minimum = (timing: Span[]) => Math.max(0, ...cast.map(actor => {
    const last = actorMarks(actor, lines, timing, Infinity).body?.at(-1);
    return last?.state === 'sit' && Number.isFinite(last.endMs) ? last.endMs + 34 : 0;
  }));
  try {
    let path: string | undefined;
    if (source === 'silent') {
      let cursor = 0;
      spans = lines.map(l => {
        const startMs = cursor;
        const endMs = startMs + Math.max(1100, l.text.length * 75);
        cursor = endMs + 250;
        return { startMs, endMs };
      });
      durationMs = Math.max(cursor, minimum(spans));
      if (durationMs > MAX_AUDIO_MS) throw new ScriptError('Keep the scene under three minutes.');
    } else if (source === 'recording') {
      const file = audioPath(recordingId);
      if (!file) throw new ScriptError('The selected recording is missing.');
      const wav = await normalizeAudio(file, randomUUID());
      path = scratch = wav.path;
      durationMs = wav.durationMs;
      spans = recordingSpans(lines, durationMs);
      if (lines.slice(1).some(l => l.start === undefined)) warnings.add('Speaker boundaries are estimated. Add [at: seconds] to each line to correct them.');
      if (minimum(spans) > durationMs) warnings.add('Leave time in the recording for the final stand-up.');
    } else if (reuse && previous?.performance) {
      path = reuse;
      spans = previous.performance.spans;
      durationMs = previous.durationMs;
      audioAssetId = previous.audioAssetId;
    } else {
      const providers = ttsProviders();
      for (const { voice } of speech) {
        if (!providers.includes(voice.provider)) throw new ScriptError('Set up ' + voice.provider + ' in Settings or choose another voice for this cast.');
        if (voice.engine && !/^[\w.-]{1,64}$/.test(voice.engine)) throw new ScriptError('Invalid voice engine.');
      }
      if (speech.some(s => s.voice.provider === 'voicestudio') && !await ensureVoiceStudio())
        throw new ScriptError('VoiceStudio is offline. Start it and try again.');
      const wavs: Buffer[] = [];
      for (const { text, voice } of speech) {
        const { provider, engine, ...options } = voice;
        wavs.push(await speakLine(provider, { ...options, text, expression: 'neutral', gesture: 'none' }, engine || undefined));
      }
      const wav = await concatWithGaps(wavs, 250, minimum);
      path = scratch = wav.path;
      spans = wav.spans;
      durationMs = wav.durationMs;
      audioAssetId = randomUUID();
      media = { bytes: await readFile(path), asset: { id: audioAssetId, kind: 'audio', name: episode.title + ' dialogue.wav',
        mime: 'audio/wav', location: 'media/' + audioAssetId, provenance: 'performance' } };
    }
    const cues = path && lines.some(l => l.actor) ? await runRhubarb(path, lines.map(l => l.text).join(' ')) : [];
    const { tracks, shots } = performanceTracks(cast, lines, spans, durationMs, cues, draft.followSpeaker);
    const record: ProjectScene = {
      id: randomUUID(), audioAssetId, title: episode.title, durationMs, shots, backgroundAssetId: draft.backgroundAssetId,
      performance: { ...draft, spans, audioKey, warnings: [...warnings] },
      actors: cast.map(({ id, x, scale, groundY, flip }, i) => ({
        id, x, scale, groundY, flip, character: character(id).character, anchorY: character(id).anchorY,
        idleOffsetMs: i * 1379, timeline: { ...tracks[i], cues: tracks[i].cues.map(c => ({ ...c, id: randomUUID() })) },
      })),
    };
    return { record, media };
  } catch (e) {
    if (e instanceof ScriptError) throw e;
    if (e instanceof AudioError) throw new ScriptError(e.code === 'too_long' ? 'Scene exceeds three minutes.' : 'Cannot decode audio.');
    throw new ScriptError('Could not prepare speech or lip sync. Check the recording or voice settings and try again.');
  } finally {
    if (scratch) await rm(scratch, { force: true });
  }
}
