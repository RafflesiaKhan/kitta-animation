import { matchScene, SCENE_TAG, unquoteSceneName, type Picture } from './scenes';
import { exactOf, marksFromDirections, type Placed } from './direction';
import { floorAt, PLACE_3D, walkMs, type Floor } from './floor3d';
import type { Shot } from './scene';
import type { MouthCue, Timeline } from './types';
import { frameAt, standStartMs } from './timeline';

export interface CastMember {
  id: string;
  name: string;
  x: number;
  scale: number;
  groundY: number;
  flip: boolean;
  /** 3D: sits from the start. */
  sitting?: boolean;
}
/** A named place on the floor, for [ac: walk to window]. */
export interface StageSpot { name: string; x: number; groundY: number }
export interface PerformanceInput {
  script: string;
  cast: CastMember[];
  backgroundAssetId: string;
  source: 'silent' | 'voices' | 'recording';
  recordingId: string;
  narratorId: string;
  followSpeaker: boolean;
  spots?: StageSpot[];
}
export interface Span { startMs: number; endMs: number }
export interface Performance extends PerformanceInput {
  spans: Span[];
  audioKey: string;
  warnings: string[];
}

interface Cue extends Placed { target: string; offset: number; length: number }
interface ScriptLine {
  actor: string | null;
  text: string;
  cues: Cue[];
  camera?: string;
  scene?: Picture;
  start?: number;
}
export class ScriptError extends Error {}

const inRange = (n: unknown, [min, max]: readonly [number, number]) => typeof n === 'number' && n >= min && n <= max;
/** Keep only complete, uniquely named spots. */
export function spotsFrom(v: unknown): StageSpot[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 12) throw new ScriptError('Use at most 12 spots.');
  const spots = v.map((s): StageSpot => {
    const name = typeof s?.name === 'string' ? s.name.trim() : '';
    if (!name || name.length > 40 || /[\[\],:%@\r\n]/.test(name) || /^(left|center|right|[+-]?[\d.]+)$/i.test(name) || !inRange(s.x, PLACE_3D.x) || !inRange(s.groundY, PLACE_3D.groundY))
      throw new ScriptError('Give each spot a short name without brackets, commas or colons. Left, center, right and numbers are taken.');
    return { name, x: s.x, groundY: s.groundY };
  });
  if (new Set(spots.map(s => key(s.name))).size !== spots.length) throw new ScriptError('Give each spot its own name.');
  return spots;
}
const key = (name: string) => name.trim().normalize().toLowerCase();
const token = new RegExp(SCENE_TAG.source + '|' + /\[[^\[\]\n]*\]/.source, 'giu');

/** Parse once for both the live editor and server. Only ordinary text reaches speech providers. */
export function parsePerformance(script: string, cast: CastMember[], pictures: Picture[] = [], spots: StageSpot[] = []): ScriptLine[] {
  if (!cast.length || cast.length > 12) throw new ScriptError('Choose between 1 and 12 cast members.');
  if (script.length > 30000) throw new ScriptError('Keep the script under 30,000 characters.');
  const names = new Map<string, string>();
  for (const actor of cast) {
    const name = key(actor.name);
    if (!name || /[\[\],:\r\n]/.test(name) || ['narrator', 'wide'].includes(name) || names.has(name))
      throw new ScriptError('Use unique cast names without brackets, commas or colons. Narrator and Wide are reserved.');
    names.set(name, actor.id);
  }
  const lines: ScriptLine[] = [];
  let speaker = cast.length === 1 ? cast[0].id : '';
  let narrating = false;
  let pending: ScriptLine = { actor: null, text: '', cues: [] };
  let offset = 0;
  let row = 0;
  const fail = (why: string): never => { throw new ScriptError('Line ' + row + ' · ' + why); };
  const lookup = (name: string) => names.get(key(name)) ?? fail('Choose a cast member for “' + name + '”.');
  for (const raw of script.split('\n')) {
    row++;
    const base = offset;
    offset += raw.length + 1;
    if (!raw.trim()) continue;
    if (/[\[\]]/.test(raw.replace(token, ''))) fail('Check your brackets.');
    let last = 0;
    let assigned = false;
    const line = pending;
    const text = () => line.text.replace(/\s+/g, ' ').trim();
    for (const match of raw.matchAll(token)) {
      line.text += raw.slice(last, match.index);
      last = match.index + match[0].length;
      const label = match[0].slice(1, -1).trim();
      const colon = label.indexOf(':');
      if (colon < 0) {
        if (assigned || text()) fail('Put each speaker on a new line.');
        assigned = true;
        narrating = key(label) === 'narrator';
        speaker = narrating ? '' : lookup(label);
        line.actor = speaker || null;
        continue;
      }
      const command = key(label.slice(0, colon));
      let value = label.slice(colon + 1).trim();
      if (command === 'scene') {
        if (text() || line.scene) fail('Put one scene tag before the spoken words.');
        const picture = matchScene(unquoteSceneName(value), pictures);
        line.scene = typeof picture === 'string' ? fail(picture) : picture;
      } else if (command === 'camera') {
        // A cast member called Group keeps their name.
        line.camera = key(value) === 'wide' || (key(value) === 'group' && !names.has('group')) ? key(value) : lookup(value);
      } else if (command === 'at') {
        if (!/^\d{1,3}(\.\d{1,3})?$/.test(value)) fail('Use a recording start in seconds, e.g. [at: 2.5].');
        line.start = Math.round(Number(value) * 1000);
      } else {
        let target = speaker;
        if (command === 'react' || command === 'reaction') {
          const comma = value.indexOf(',');
          if (comma < 1) fail('Use [react: name, happy].');
          target = lookup(value.slice(0, comma));
          value = value.slice(comma + 1).trim();
        } else if (!['ex', 'expression', 'ac', 'action'].includes(command)) fail('Unknown direction ' + match[0]);
        if (!target) fail('Use a speaker or direct a character with [react: name, happy].');
        const manual = /\s+@(\d{1,3}(?:\.\d+)?)%$/.exec(value);
        if (manual) value = value.slice(0, manual.index).trim();
        if (manual && Number(manual[1]) > 100) fail('Timing must be between 0 and 100%.');
        const face = command === 'ex' || command === 'expression' ||
          (command.startsWith('react') && exactOf({ kind: 'expression', phrase: value, short: false }));
        const direction = { kind: face ? 'expression' as const : 'action' as const, phrase: value, short: !(command === 'action' && key(value) === 'jump') };
        const travel = !face && /^(walk|run|tiptoe)\s+to\s+(.+)$/i.exec(value), spot = travel && spots.find(s => key(s.name) === key(travel[2]));
        const exact = spot ? { body: { state: key(travel[1]) as 'walk' | 'run' | 'tiptoe', to: spot.x, toY: spot.groundY } } : exactOf(direction);
        if (travel && (!exact || 'unknown' in exact)) fail('Add a spot called “' + travel[2].trim() + '” before walking to it.');
        if (!exact || 'unknown' in exact) fail('Unknown direction ' + match[0]);
        line.cues.push({ ...direction, target, exact: exact!, token: match[0], offset: base + match.index,
          length: match[0].length, at: manual ? Number(manual[1]) / 100 : -(text().length + 1), line: lines.length });
      }
      line.text += ' ';
    }
    line.text += raw.slice(last);
    line.text = text();
    if (!line.text) continue;
    if (!speaker && !narrating)
      fail('Begin with [Name] or [Narrator].');
    line.actor = speaker || null;
    if (line.text.length > 500) fail('Split this speech into lines of 500 characters or fewer.');
    if (line.cues.length > 32) fail('Use at most 32 directions per line.');
    for (const cue of line.cues) {
      if (cue.at < 0) cue.at = (-cue.at - 1) / line.text.length;
    }
    line.cues.sort((a, b) => a.at - b.at);
    lines.push(line);
    pending = { actor: null, text: '', cues: [] };
  }
  if (pending.scene || pending.cues.length || pending.camera || pending.start !== undefined || pending.actor) fail('Add words after the last direction.');
  if (!lines.length || lines.length > 50) throw new ScriptError('Write between 1 and 50 spoken lines.');
  return lines;
}

/**
 * Where each line starts, given the stretches of speech in a recording. Lines change at pauses; longer pauses and
 * a steady speaking speed are likelier. Undefined when there are too few pauses to tell.
 */
function startsAtPauses(weights: number[], speech: Span[]): number[] | undefined {
  const n = weights.length, m = speech.length;
  if (m < n) return;
  const said = [0];
  for (const s of speech) said.push(said.at(-1)! + s.endMs - s.startMs);
  const speed = said[m] / weights.reduce((sum, w) => sum + w, 0);
  const pause = (k: number) => Math.log(Math.max(50, speech[k].startMs - speech[k - 1].endMs) / 400);
  // cost[k]: the best split of the lines so far, ending just before stretch k.
  let cost = Array<number>(m + 1).fill(Infinity);
  cost[0] = 0;
  const from: number[][] = [];
  for (const weight of weights) {
    const next = Array<number>(m + 1).fill(Infinity), back = Array<number>(m + 1).fill(0);
    for (let end = 1; end <= m; end++) for (let k = 0; k < end; k++) {
      const off = Math.log((said[end] - said[k]) / (speed * weight));
      const total = cost[k] + off * off * Math.min(12, Math.sqrt(weight)) - (end < m ? pause(end) : 0);
      if (total < next[end]) { next[end] = total; back[end] = k; }
    }
    from.push(back);
    cost = next;
  }
  const starts: number[] = [];
  for (let i = n - 1, end = m; i >= 0; i--) starts.unshift(speech[end = from[i][end]].startMs);
  return starts;
}

/** Recording boundaries may be explicit. Find the ones between them at pauses in `speech`, or else estimate. */
export function recordingSpans(lines: ScriptLine[], durationMs: number, speech: Span[] = []): Span[] {
  const starts = lines.map(l => l.start);
  starts[0] ??= 0;
  starts.push(durationMs);
  for (let i = 0; i < lines.length;) {
    let j = i + 1;
    while (starts[j] === undefined) j++;
    const room = starts[j]! - starts[i]!;
    if (room < (j - i) * 50) throw new ScriptError('Recording starts must increase and fit inside the audio.');
    const weights = lines.slice(i, j).map(l => Math.max(4, l.text.length));
    const heard = startsAtPauses(weights, speech.filter(s => s.endMs > starts[i]! + 100 && s.startMs < starts[j]! - 100));
    if (heard) {
      for (let k = i + 1; k < j; k++) starts[k] = Math.max(starts[k - 1]! + 50, heard[k - i] - 80); // just before the first sound
      i = j;
      continue;
    }
    const total = weights.reduce((sum, w) => sum + w, 0);
    let used = 0;
    for (let k = i + 1; k < j; k++) {
      used += weights[k - i - 1];
      starts[k] = starts[i]! + (k - i) * 50 + Math.round((room - 50 * (j - i)) * used / total);
    }
    i = j;
  }
  return lines.map((_, i) => ({ startMs: starts[i]!, endMs: starts[i + 1]! }));
}

/** The floor plan of a 3D room, or of the one the scene opens in. */
type FloorIn = (room?: string) => Floor;
/** `floorIn` times walks in 3D rooms. */
export function actorMarks(actor: CastMember, lines: ScriptLine[], spans: Span[], durationMs: number, floorIn?: FloorIn) {
  // Retain every span, including other speakers, so a trailing tag never skips to this actor's next turn.
  const commands = lines.map((line, i) => ({ ...spans[i], tags: line.cues.filter(c => c.target === actor.id) }));
  const cuts = floorIn ? lines.flatMap((l, i) => l.scene ? [{ startMs: spans[i].startMs, floor: floorIn(l.scene.id) }] : []) : [];
  return marksFromDirections(commands, new Map(), durationMs, actor.x,
    floorIn && { groundY: actor.groundY, sitting: actor.sitting, walkMs: (from, to, state, ms) => walkMs(floorAt(floorIn(), cuts, ms), from, to, state) });
}

export function performanceTracks(cast: CastMember[], lines: ScriptLine[], spans: Span[],
  durationMs: number, cues: MouthCue[], followSpeaker: boolean, floorIn?: FloorIn) {
  const tracks: Timeline[] = cast.map(actor => {
    const own = lines.flatMap((line, i) => line.actor === actor.id
      ? [{ ...spans[i], text: line.text, expression: 'neutral' as const, gesture: 'none' }] : []);
    const marks = actorMarks(actor, lines, spans, durationMs, floorIn);
    return { durationMs, lines: own, marks: { ...marks, body: marks.body ?? [] },
      cues: own.flatMap(s => cues.filter(c => c.startMs < s.endMs && c.endMs > s.startMs)
        .map(c => ({ ...c, startMs: Math.max(s.startMs, c.startMs), endMs: Math.min(s.endMs, c.endMs) }))) };
  });
  const wide = { name: 'Wide', zoom: 1, focusX: .5, focusY: .5 };
  /** Everyone, a little closer. */
  const group = { name: 'Group', zoom: 1.2, focusX: .5, focusY: .55 };
  const shots: Shot[] = [{ ...wide, startMs: 0 }];
  let focused: string | undefined;
  lines.forEach((line, i) => {
    const target = line.camera ?? (followSpeaker ? line.actor ?? 'wide' : line.scene ? 'wide' : undefined);
    focused = target ?? focused;
    const index = cast.findIndex(a => a.id === focused);
    const startMs = spans[i].startMs;
    const until = spans[i + 1]?.startMs ?? durationMs;
    const track = tracks[index];
    const pose = track && frameAt(track, startMs, 0, cast[index].x);
    const seated = pose?.body?.action === 'seated';
    const moving = track?.marks?.body?.some(m =>
      m.startMs < until && m.endMs > startMs &&
      (m.state !== 'sit' || !seated || standStartMs(m, durationMs) < until));
    if (!target && !moving) return;
    if (moving) focused = undefined;
    const actor = moving ? undefined : cast[index];
    const shot = actor ? { name: actor.name, zoom: 1.65, ...(floorIn ? { actor: actor.id } : {}),
      focusX: pose?.stageX ?? actor.x,
      focusY: Math.max(0, actor.groundY - actor.scale * (seated ? .36 : .48)) } : !moving && focused === 'group' ? group : wide;
    // In a 3D room, wait for whoever is still walking past the camera.
    const past = floorIn && actor ? Math.max(startMs, ...tracks.flatMap(t => t.marks!.body!.filter(m => m.state !== 'sit' && m.startMs < startMs && m.endMs < until - 500).map(m => m.endMs))) : startMs;
    if (!past) shots.length = 0;
    shots.push({ ...shot, startMs: past });
  });
  return { tracks, shots };
}
