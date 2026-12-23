import { validateTracks, type Tracks } from './action-tracks';
import explainJson from './vector-avator/motions/explain.json';
import mbWaveJson from './vector-avator/motions/mb_wave.json';
import nodJson from './vector-avator/motions/nod_surprise.json';
import pointJson from './vector-avator/motions/point.json';
import spreadJson from './vector-avator/motions/spread.json';
import thinkJson from './vector-avator/motions/think.json';
import { parseMotion, type Motion, type MotionJson } from './vector-avator/core/motion';

export type ActionPlay = 'once' | 'loop' | 'hold';
export interface ActionSource { route?: string; model?: string; prompt?: string; [key: string]: unknown }
export interface Action {
  supports: ('vector'|'svg-rig')[];
  name: string; label: string; duration: number; play: ActionPlay; tags: string[]; needs: string[];
  source?: ActionSource | string; motion: Motion; json: ActionJson;
}

export interface ActionJson extends MotionJson {
  supports?: ('vector'|'svg-rig')[];
  tracks?: Tracks;
  play?: ActionPlay; tags?: string[]; needs?: string[]; source?: ActionSource | string;
}

const legacy = (name: string, label: string, motion: MotionJson, extra: Partial<ActionJson> = {}): Action =>
  parseAction({ ...motion, name, label, ...extra });

export function parseAction(value: unknown): Action {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('action must be a JSON object');
  const json = value as Partial<ActionJson>;
  if (typeof json.name !== 'string' || !/^[A-Za-z0-9_-]+$/.test(json.name)) throw new Error('action name must contain only letters, numbers, _ or -');
  if (typeof json.label !== 'string' || !json.label.trim()) throw new Error(`action ${json.name}: label is required`);
  if (typeof json.duration !== 'number' || !Number.isFinite(json.duration) || json.duration <= 0) throw new Error(`action ${json.name}: duration must be positive`);
  if (!Array.isArray(json.keys) || !json.keys.length) throw new Error(`action ${json.name}: keys must be a non-empty array`);
  if (json.play !== undefined && json.play !== 'once' && json.play !== 'loop' && json.play !== 'hold') throw new Error(`action ${json.name}: play must be once, loop or hold`);
  if (json.tags !== undefined && (!Array.isArray(json.tags) || json.tags.some((x) => typeof x !== 'string'))) throw new Error(`action ${json.name}: tags must be strings`);
  if (json.needs !== undefined && (!Array.isArray(json.needs) || json.needs.some((x) => typeof x !== 'string'))) throw new Error(`action ${json.name}: needs must be strings`);
  const supports = json.supports ?? ['vector'];
  if (!Array.isArray(supports) || !supports.length || supports.some(k=>k!=='vector' && k!=='svg-rig'))
    throw Error('Unsupported character type');
  if (supports.includes('svg-rig')) {
    if (json.duration > 15) throw Error('SVG actions are at most 15 seconds.');
    validateTracks(json.tracks,json.play??'once');
  }
  const motion = parseMotion(json as MotionJson);
  return { supports, name: json.name, label: json.label, duration: json.duration, play: json.play ?? 'once',
    tags: json.tags ?? [], needs: json.needs ?? [], source: json.source, motion, json: json as ActionJson };
}

const noneMotion: MotionJson = { name: 'none', label: 'None', duration: 1, loop: true, keys: [{ t: 0 }] };
const builtins: Action[] = [
  legacy('starterWalk', 'Walk', noneMotion, { duration: 2, play: 'once' }),
  legacy('wave', 'wave', mbWaveJson as unknown as MotionJson, { play: 'once' }),
  legacy('nod', 'nod', nodJson as MotionJson, { play: 'once' }),
  legacy('lookDown', 'look down', { ...noneMotion, name: 'lookDown' }, { play: 'once' }),
  legacy('celebrate', 'celebrate', spreadJson as MotionJson, { play: 'once' }),
  legacy('shrug', 'shrug', spreadJson as MotionJson, { play: 'once' }),
  legacy('think', 'think', thinkJson as MotionJson, { play: 'once' }),
  legacy('point', 'point', pointJson as MotionJson, { play: 'once' }),
  legacy('explain', 'explain', explainJson as MotionJson, { play: 'once' }),
];

export const LEGACY_ACTION_IDS = ['wave', 'nod', 'lookDown', 'celebrate', 'shrug', 'think', 'point', 'explain'] as const;
export const NONE_ACTION = parseAction(noneMotion);
const builtinEntries = new Map<string, Action>([['none', NONE_ACTION], ...builtins.map((a) => [a.name, a] as const)]);
const registry = new Map<string, Action>(builtinEntries);
export function registerActions(actions: Action[]): void { for (const action of actions) registry.set(action.name, action); }
// Remember approved IDs after deletion so a saved timeline can distinguish
// a missing action from an unknown or malformed command.
const deleted = new Set<string>();
export function markActionDeleted(id: string) {
  if (builtinEntries.has(id)) return;
  registry.delete(id);
  deleted.add(id);
}
export function isDeletedAction(id: string) { return deleted.has(id) && !registry.has(id); }
export function deletedActionNames() { return [...deleted].filter(isDeletedAction); }
export function missingActions(timeline: import('./types').Timeline) {
  return [...new Set((timeline.marks?.actions ?? timeline.lines).map(a => a.gesture).filter(isDeletedAction))];
}
export function replaceActions(actions: Action[], removed: string[] = []): void {
  deleted.clear();
  for (const id of removed) deleted.add(id);
  registry.clear();
  for (const [id, action] of builtinEntries) registry.set(id, action);
  registerActions(actions);
}
export function builtinActionFor(id: string): Action | undefined { return builtinEntries.get(id); }
export function actionFor(id: string): Action | undefined { return registry.get(id); }
export function actionsForLibrary(): Action[] { return [...registry.values()]; }
export function parseActions(values: unknown[]): Action[] { return values.map(parseAction); }
