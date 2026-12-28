import { createHash, randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { actorMarks, parsePerformance, performanceTracks, recordingSpans, ScriptError,
  spotsFrom, type PerformanceInput, type Span } from '../shared/performance';
import { floorOf, PLACE_3D } from '../shared/floor3d';
import type { Episode, MediaAsset, Project, ProjectScene } from '../shared/projects';
import type { Room3D } from '../shared/rooms3d';
import { actionFor } from '../shared/actions';
import { motionFraming } from '../shared/types';
import { isRigMove, canDraw, legacyExpression, legacyGesture } from '../shared/catalog';
import { SIT_TRANSITION_MS } from '../shared/types';
import { TRANSITION_MS } from '../shared/timeline';
import { concatWithGaps, normalizeAudio, speechParts, MAX_AUDIO_MS, AudioError } from './audio';
import { ensureVoiceStudio } from './launch';
import { runRhubarb } from './rhubarb';
import { libraryCharacter, MissingSceneCharacterError } from './scene';
import { macVoices, speakMac } from './mac-voice';
import { speakLine, ttsProviders } from './speech';

// 3D scenes breathe a little between lines and hold the last picture.
const GAP_3D = 300, HOLD_3D = 900;

const fraction = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
function validate(input: PerformanceInput, project: Project): PerformanceInput {
  if (!input || !Array.isArray(input.cast) || !input.cast.length || input.cast.length > 12 ||
      typeof input.script !== 'string' || typeof input.followSpeaker !== 'boolean' ||
      typeof input.backgroundAssetId !== 'string' || !['silent', 'recording', 'voices'].includes(input.source) ||
      typeof input.narratorId !== 'string' || typeof input.recordingId !== 'string')
    throw new ScriptError('Choose a cast, set and audio source.');
  const in3D = project.style === '3d', ok = (n: unknown, [min, max]: readonly [number, number]) => typeof n === 'number' && n >= min && n <= max;
  const cast = input.cast.map(item => {
    if (!item || !project.characters?.some(c => c.id === item.id) || !(in3D ? ok(item.x, PLACE_3D.x) && ok(item.groundY, PLACE_3D.groundY) : fraction(item.x) && fraction(item.groundY)) || typeof item.scale !== 'number' || !(item.scale >= .1 && item.scale <= 2) ||
        typeof item.flip !== 'boolean' || typeof item.name !== 'string' || item.name.length > 100)
      throw new ScriptError('Check actor placement and project membership.');
    const { id, name, x, scale, groundY, flip } = item;
    return { id, name: name.trim(), x, scale, groundY, flip, ...(in3D && item.sitting === true ? { sitting: true } : {}) };
  });
  if (new Set(cast.map(c => c.id)).size !== cast.length) throw new ScriptError('Each actor can appear only once.');
  if (input.source === 'recording' && !project.assets.some(a => a.kind === 'audio' && a.id === input.recordingId))
    throw new ScriptError('Choose a recording from this project.');
  if (input.narratorId && !project.characters?.some(c => c.id === input.narratorId))
    throw new ScriptError('Choose a narrator voice from this project.');
  return { cast, script: input.script, followSpeaker: input.followSpeaker, backgroundAssetId: input.backgroundAssetId,
    source: input.source, narratorId: input.narratorId, recordingId: input.source === 'recording' ? input.recordingId : '', ...(in3D && input.spots?.length ? { spots: spotsFrom(input.spots) } : {}) };
}

/** Resolve only server-owned assets. Do not write to the project until every stage succeeds. */
export async function buildPerformance(input: PerformanceInput, project: Project, episode: Episode,
  audioPath: (id: string) => string | undefined, checkScene?: (picture: import("../shared/scenes").Picture) => Promise<void>, rooms3D: import("../shared/scenes").Picture[] = []) {
  const draft = validate(input, project);
  const { cast, source, recordingId } = draft;
  const in3D = project.style === '3d';
  const lines = parsePerformance(draft.script, cast, in3D ? rooms3D : project.assets.filter(a => a.kind === 'image' || a.kind === 'svg'), draft.spots);
  const floorIn = in3D ? (room = draft.backgroundAssetId) => floorOf(room, rooms3D as Room3D[]) : undefined;
  const rooms = new Map(lines.flatMap(l => l.scene ? [[l.scene.id, l.scene] as const] : []));
  for (const room of rooms.values()) await checkScene?.(room);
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
      if ('body' in exact && isRigMove(exact.body.state) && !caps.body.has(exact.body.state))
        warnings.add(prefix + ('fallback' in exact.body ? ' uses celebrate.' : in3D ? ' is not available in 3D yet.' : ' requires a reference SVG character.'));
      if ('body' in exact && ['sit', 'stand'].includes(exact.body.state) && !caps.body.has('sit'))
        warnings.add(prefix + ' needs a seated rig.');
    }
  }
  // Skip moves the 3D body can't do. A long-form jump still becomes a celebration.
  if (in3D) for (const line of lines) line.cues = line.cues.filter(c => !('body' in c.exact!) || !isRigMove(c.exact.body.state) || 'fallback' in c.exact.body);
  if (source !== 'recording' && lines.some(l => l.start !== undefined)) throw new ScriptError('[at: seconds] is for recordings only.');
  if (source === 'voices' && lines.some(l => !l.actor) && !draft.narratorId) throw new ScriptError('Choose a voice for [Narrator].');
  const speech = source === 'voices' ? lines.map(l => ({ text: l.text, voice: character(l.actor ?? draft.narratorId).voice })) : [];
  const audioKey = createHash('sha256').update(JSON.stringify([source, recordingId, speech])).digest('hex');
  const usedIds = cast.map(c => c.id);
  if (source === 'voices' && lines.some(l => !l.actor)) usedIds.push(draft.narratorId);
  const retry = project.assets.find((a): a is MediaAsset => a.kind === 'audio' &&
    a.retry?.episodeId === episode.id && a.retry.audioKey === audioKey && !!audioPath(a.id));
  const saved = previous?.performance?.audioKey === audioKey && audioPath(previous.audioAssetId)
    ? { id: previous.audioAssetId, spans: previous.performance.spans, durationMs: previous.durationMs }
    : retry?.retry && { id: retry.id, ...retry.retry };
  let audioAssetId = recordingId;
  let media: { asset: MediaAsset; bytes: Buffer } | undefined;
  let scratch: string | undefined;
  let durationMs: number;
  let spans: Span[];
  const trailing = lines.at(-1)!.cues.filter(c => c.at === 1);
  // Measure unclipped marks. Leave a frame after movement and time to see the new face.
  const minimum = (timing: Span[]) => Math.max(in3D && source !== 'recording' ? timing.at(-1)!.endMs + HOLD_3D : 0, ...cast.map(actor => {
    const marks = actorMarks(actor, lines, timing, Infinity, floorIn);
    const last = marks.body?.at(-1);
    const stand = last && (last.state === 'sit' || (source !== 'recording' && (in3D || isRigMove(last.state))))
      && Number.isFinite(last.endMs) ? last.endMs + 34 : 0;
    // Recordings report trailing cues individually, independently of a clipped stand.
    if (source === 'recording') return stand;
    // A saved gesture can outlast the line even when it starts on the first word.
    const customEnd = Math.max(0, ...marks.actions
      .filter(m => actionFor(m.gesture)?.supports.includes('svg-rig'))
      .map(m => m.endMs));
    if (!trailing.some(c => c.target === actor.id)) return Math.max(stand, customEnd);
    const end = timing.at(-1)!.endMs;
    const movement = last && last.state !== 'sit' ? last.endMs : 0;
    const sitting = last?.state === 'sit' ? last.startMs + SIT_TRANSITION_MS : 0;
    const face = marks.expressions.at(-1)?.startMs === end ? end + TRANSITION_MS + 500 : 0;
    return Math.max(stand, customEnd, movement + 34, sitting + 34, face, marks.actions.at(-1)?.endMs ?? 0);
  }));
  try {
    let path: string | undefined;
    if (source === 'silent') {
      let cursor = 0;
      spans = lines.map(l => {
        const startMs = cursor;
        const endMs = startMs + Math.max(1100, l.text.length * 75);
        cursor = endMs + (in3D ? GAP_3D : 250);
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
      spans = recordingSpans(lines, durationMs, await speechParts(wav.path));
      if (lines.slice(1).some(l => l.start === undefined)) warnings.add('Line starts are estimated from the pauses and the length of each line. If one is off, add its start in seconds, for example [at: 2.5].');
      for (const cue of trailing) warnings.add('“' + cue.phrase + '” starts at the end of the recording. Move it earlier to fit.');
      for (const actor of cast) {
        const marks = actorMarks(actor, lines, spans, Infinity, floorIn);
        for (const m of marks.actions) {
          if (m.endMs > durationMs && actionFor(m.gesture)?.supports.includes('svg-rig'))
            warnings.add(actor.name + ' · ' + m.gesture + ' is clipped by the end of the recording.');
        }
        for (const m of marks.body ?? []) {
          if ((isRigMove(m.state) || (in3D && m.state !== 'sit')) && m.endMs > durationMs) warnings.add(actor.name+' · '+m.state+' is clipped by the end of the recording.');
        }
      }
      if (minimum(spans) > durationMs) warnings.add('Leave time in the recording for the final stand-up.');
    } else if (saved) {
      path = audioPath(saved.id)!;
      spans = saved.spans;
      durationMs = saved.durationMs;
      audioAssetId = saved.id;
      const required = minimum(spans);
      if (required > durationMs) {
        // The reused WAV is already joined. Preserve the individual spoken spans.
        const padded = await concatWithGaps([await readFile(path)], 0, () => required);
        path = scratch = padded.path;
        durationMs = padded.durationMs;
      }
    } else {
      // Allow speech up to twice as fast as rehearsal before ruling it out.
      const estimate = speech.reduce((ms, line) => ms + line.text.length * 75, 0);
      if (estimate > MAX_AUDIO_MS * 2)
        throw new ScriptError('Estimated dialogue exceeds three minutes even at twice rehearsal speed. Shorten the script.');
      const providers = ttsProviders();
      for (const { voice } of speech) {
        if (voice.provider === 'mac') {
          if (!(await macVoices()).some(v => v.id === voice.voice)) throw new ScriptError('Choose a Mac voice installed on this computer.');
          continue;
        }
        if (!providers.includes(voice.provider)) throw new ScriptError('Set up ' + voice.provider + ' in Settings or choose another voice for this cast.');
        if (voice.engine && !/^[\w.-]{1,64}$/.test(voice.engine)) throw new ScriptError('Invalid voice engine.');
      }
      if (speech.some(s => s.voice.provider === 'voicestudio') && !await ensureVoiceStudio())
        throw new ScriptError('VoiceStudio is offline. Start it and try again.');
      async function* clips() {
        for (const { text, voice } of speech) {
          const { provider, engine, ...options } = voice;
          yield provider === 'mac' ? speakMac(text, voice.voice) : speakLine(provider, { ...options, text, expression: 'neutral', gesture: 'none' }, engine || undefined);
        }
      }
      const wav = await concatWithGaps(clips(), in3D ? GAP_3D : 250, minimum);
      path = scratch = wav.path;
      spans = wav.spans;
      durationMs = wav.durationMs;
    }
    if (source === 'voices' && scratch) {
      audioAssetId = randomUUID();
      media = { bytes: await readFile(scratch), asset: { id: audioAssetId, kind: 'audio', name: episode.title + ' dialogue.wav',
        mime: 'audio/wav', location: 'media/' + audioAssetId, provenance: 'performance' } };
    }
    const cues = path && lines.some(l => l.actor) ? await runRhubarb(path, lines.map(l => l.text).join(' ')) : [];
    const { tracks, shots } = performanceTracks(cast, lines, spans, durationMs, cues, draft.followSpeaker, floorIn);
    // A 3D gesture that opens a line lasts as long as the line, so hands don't drop mid-sentence.
    if (in3D) for (const { lines: own, marks } of tracks) for (const [i, action] of marks!.actions.entries()) {
      const line = own.find(l => Math.abs(l.startMs - action.startMs) < 2);
      if (line) action.endMs = Math.max(action.endMs, Math.min(line.endMs, marks!.actions[i + 1]?.startMs ?? durationMs));
    }
    const scenes = lines.flatMap((line, i) => line.scene ? [{ ...line.scene, startMs: i ? spans[i].startMs : 0 }] : []);
    const record: ProjectScene = {
      ...(in3D ? { space: '3d' as const } : {}),
      ...(scenes.length ? { scenes } : {}),
      id: randomUUID(), audioAssetId, title: episode.title, durationMs, shots, backgroundAssetId: draft.backgroundAssetId,
      performance: { ...draft, spans, audioKey, warnings: [...warnings] },
      actors: cast.map(({ id, x, scale, groundY, flip, sitting }, i) => ({
        id, x, scale, groundY, flip, ...(sitting ? { sitting } : {}), character: motionFraming(character(id).character, tracks[i].marks), anchorY: character(id).anchorY,
        idleOffsetMs: i * 1379, timeline: { ...tracks[i], cues: tracks[i].cues.map(c => ({ ...c, id: randomUUID() })) },
      })),
    };
    return { record, media, usedIds };
  } catch (e) {
    if (e instanceof ScriptError) throw e;
    if (e instanceof AudioError) throw new ScriptError(e.code === 'too_long' ? 'Scene exceeds three minutes.' : 'Cannot decode audio.');
    throw new ScriptError('Could not prepare speech or lip sync. Check the recording or voice settings and try again.');
  } finally {
    if (scratch) await rm(scratch, { force: true });
  }
}
