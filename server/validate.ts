import { validPointPeak } from '../shared/marks';
import { rigOptions, type SvgRigCharacter } from '../shared/svg-rig';
import { isRigMove, ALL_EXPRESSIONS, ALL_GESTURES, BODY_STATES } from '../shared/catalog';
import { SIT_TRANSITION_MS } from '../shared/types';
import { DEFAULT_COMPOSITION, type AnyCharacter, type ArtCharacter, type ExportFormat, type ScriptLineInput, type StudioComposition, type Timeline, type VectorCharacter } from '../shared/types';
import { LANGUAGES, PITCH_RANGE, SPEAKERS, SPEED_RANGE } from '../shared/voices';
import { MAX_AUDIO_MS } from './audio';
import { actionFor, isDeletedAction } from '../shared/actions';

const SHAPES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHARACTER_KEYS = ['starter', 'skin', 'hairStyle', 'hairColor', 'eyeStyle', 'outfit', 'outfitColor'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Hand-placed animation: expressions sorted from 0; actions sorted, non-empty, not overlapping, inside the audio. */
function validMarks(marks: unknown, durationMs: number): boolean {
  if (!isObj(marks) || !Array.isArray(marks.expressions) || !Array.isArray(marks.actions)) return false;
  const ex = marks.expressions as Record<string, unknown>[];
  const ac = marks.actions as Record<string, unknown>[];
  // An expression may end (then the one before it shows again), after its start and no later than the next one.
  const exOk = ex.length > 0 && ex[0]?.startMs === 0 && ex.every((e, i) => isObj(e) && num(e.startMs) && ALL_EXPRESSIONS.includes(e.expression as never) &&
    (i === 0 || ((ex[i - 1].endMs as number | undefined) ?? (ex[i - 1].startMs as number)) <= e.startMs && (ex[i - 1].startMs as number) < e.startMs) &&
    (e.endMs === undefined || (i > 0 && num(e.endMs) && e.endMs > e.startMs && e.endMs <= durationMs)));
  const acOk = ac.every((a, i) => isObj(a) && num(a.startMs) && num(a.endMs) && typeof a.gesture === 'string' && a.gesture !== 'none' &&
    (ALL_GESTURES.includes(a.gesture) || !!actionFor(a.gesture) || isDeletedAction(a.gesture)) && (a.exact === undefined || a.exact === true) &&
    (a.peakAt === undefined || (a.gesture === 'point-up' && validPointPeak(a.peakAt))) &&
    a.startMs >= (i === 0 ? 0 : (ac[i - 1].endMs as number)) && a.endMs > a.startMs && a.endMs <= durationMs);
  if (!exOk || !acOk) return false;
  const body = marks.body;
  if (body === undefined) return true;
  return Array.isArray(body) && body.every((m, i) => {
    if (!isObj(m) || !BODY_STATES.includes(m.state as never) || !num(m.startMs) || !num(m.endMs) ||
      m.startMs < (i ? body[i - 1].endMs : 0) || m.endMs <= m.startMs || m.endMs > durationMs ||
      !num(m.fromX) || m.fromX < 0 || m.fromX > 1 || !num(m.toX) || m.toX < 0 || m.toX > 1) return false;
    if (m.fallback !== undefined && (m.state !== 'jump' || m.fallback !== 'celebrate')) return false;
    if (isRigMove(String(m.state))) return m.fromX === m.toX && m.by === undefined && m.standStartMs === undefined;
    if (m.state !== 'sit') return m.standStartMs === undefined && (m.by === undefined || m.by === -0.3 || m.by === 0.3);
    return (m.stool === undefined || typeof m.stool === 'boolean') && m.fromX === m.toX && m.by === undefined && (m.standStartMs === undefined ||
      (num(m.standStartMs) && m.standStartMs >= m.startMs && m.standStartMs < m.endMs &&
        m.endMs === durationMs && m.endMs - m.standStartMs <= SIT_TRANSITION_MS));
  });
}

export function validScenes(value: unknown, durationMs: number) {
  return Array.isArray(value) && value.length <= 50 && value.every((cut, i) =>
    isObj(cut) && typeof cut.id === 'string' && UUID_RE.test(cut.id) &&
    typeof cut.name === 'string' && cut.name.length > 0 && cut.name.length <= 500 &&
    num(cut.startMs) && cut.startMs >= 0 && cut.startMs < durationMs &&
    (!i || value[i - 1].startMs < cut.startMs));
}

/** Returns the typed export request, or null when the body is malformed. */
// An AI character only needs its id here; the route loads the rest from the library.
export function validateExport(body: unknown): { character: AnyCharacter; timeline: Timeline; format: ExportFormat; composition: StudioComposition } | null {
  if (!isObj(body)) return null;
  const { character, timeline, format } = body;
  const art = isObj(character) && (character.kind === 'art' || character.kind === 'vector' || character.kind === 'svg-rig');
  if (!isObj(character) || (art ? typeof character.id !== 'string' || !UUID_RE.test(character.id) : !CHARACTER_KEYS.every((k) => typeof character[k] === 'string'))) return null;
  if (!isObj(format) || !['16:9', '9:16', '1:1', 'circle'].includes(format.aspect as string) || typeof format.transparent !== 'boolean' || (format.container !== undefined && format.container !== 'webm' && format.container !== 'mov') || (format.container !== undefined && !format.transparent) || (format.container === 'mov' && !format.transparent)) return null;
  if (!isObj(timeline) || !num(timeline.durationMs) || timeline.durationMs <= 0 || timeline.durationMs > MAX_AUDIO_MS) return null;
  if (timeline.scenes !== undefined && !validScenes(timeline.scenes, timeline.durationMs)) return null;
  const cuts = Array.isArray(timeline.scenes) && timeline.scenes.length > 0;
  if (cuts ? format.transparent : format.aspect === 'circle' && !format.transparent) return null;
  const raw = body.composition;
  const composition = raw === undefined ? DEFAULT_COMPOSITION : raw;
  if (!isObj(composition) || !isObj(composition.placement) || !isObj(composition.background)) return null;
  const p = composition.placement;
  const px = p.x, pb = p.bottom, ps = p.scale;
  if (!num(px) || !num(pb) || !num(ps) || px < 0 || px > 1 || pb < 0 || pb > 1 || ps < .25 || ps > 3 || typeof p.flip !== 'boolean') return null;
  const b = composition.background;
  if (b.kind === 'transparent') { /* both opaque white and alpha exports are valid */ }
  else if (b.kind === 'color') { if (!/^#[0-9a-f]{6}$/i.test(String(b.color)) || (format.transparent && format.aspect !== 'circle')) return null; }
  else if (b.kind === 'picture') { if (typeof b.id !== 'string' || (!UUID_RE.test(b.id) && !(b.id === '' && Array.isArray(timeline.scenes) && timeline.scenes[0]?.startMs === 0)) || (format.transparent && format.aspect !== 'circle')) return null; }
  else return null;
  const { cues, lines } = timeline;
  if (!Array.isArray(cues) || !Array.isArray(lines)) return null;
  const sorted = (a: { startMs: number }[]) => a.every((x, i) => i === 0 || a[i - 1].startMs <= x.startMs);
  const cuesOk = cues.every((c) => isObj(c) && num(c.startMs) && num(c.endMs) && SHAPES.includes(c.shape as string));
  const linesOk = lines.every((l) => isObj(l) && num(l.startMs) && num(l.endMs) && ALL_EXPRESSIONS.includes(l.expression as never) && typeof l.gesture === 'string' && (ALL_GESTURES.includes(l.gesture) || !!actionFor(l.gesture) || isDeletedAction(l.gesture)));
  if (!cuesOk || !linesOk || !sorted(cues as never) || !sorted(lines as never)) return null;
  if (timeline.marks !== undefined && !validMarks(timeline.marks, timeline.durationMs)) return null;
  return {
    character: art
      ? character.kind === 'vector' ? ({ kind: 'vector', id: character.id, name: '' } as VectorCharacter)
        // the artwork is loaded from the library by the route; only the per-use options come from the request
        : character.kind === 'svg-rig' ? ({ kind: 'svg-rig', id: character.id, name: '', packVersion: 1, ...rigOptions(character) } as SvgRigCharacter)
        : ({ kind: 'art', id: character.id, name: '', prompt: '', style: '', images: {} } as ArtCharacter)
      : (character as unknown as AnyCharacter),
    timeline: timeline as unknown as Timeline,
    format: { aspect: format.aspect as ExportFormat['aspect'], transparent: format.transparent, ...(format.transparent && format.container ? { container: format.container } : {}) },
    composition: composition as unknown as StudioComposition,
  };
}

const inRange = (v: unknown, r: number) => v === undefined || (num(v) && Math.abs(v) <= r);

/** One script line for speech: its text, voice and tags, plus the optional voice controls within their ranges. */
export function validScriptLine(l: unknown): l is ScriptLineInput {
  return isObj(l) && typeof l.text === 'string' && l.text.length <= 500 && typeof l.voice === 'string' && l.voice.length > 0 && l.voice.length <= 100 &&
    ALL_EXPRESSIONS.includes(l.expression as never) && typeof l.gesture === 'string' && (ALL_GESTURES.includes(l.gesture) || !!actionFor(l.gesture)) &&
    (l.note === undefined || (typeof l.note === 'string' && l.note.length <= 200)) &&
    (l.language === undefined || LANGUAGES.some((x) => x.id === l.language)) &&
    (l.style === undefined || l.style === 'normal' || l.style === 'whisper') &&
    (l.variability === undefined || l.variability === 'steady' || l.variability === 'varied') &&
    (l.speaker === undefined || SPEAKERS.some((s) => s.id === l.speaker)) &&
    inRange(l.pitch, PITCH_RANGE) && inRange(l.speed, SPEED_RANGE);
}
