import type { RigClip, RigKey } from './svg-rig';
import type { ActionPlay } from './actions';

export const MOVE_PARTS = [
  'body',
  'head',
  ...['arm', 'forearm', 'hand', 'leg', 'shin', 'foot'].flatMap((part) => [part + '-left', part + '-right']),
];
export type Tracks = RigClip['tracks'];
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every((k) => allowed.includes(k));
export function validateTracks(input: unknown, play: ActionPlay): Tracks {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > MOVE_PARTS.length ||
    JSON.stringify(input).length > 24000
  )
    throw Error('Expected 1–14 tracks under 24 KB.');
  const used = new Set<string>();
  const tracks = input.map((track) => {
    if (
      !record(track) ||
      !only(track, ['part', 'keys']) ||
      typeof track.part !== 'string' ||
      !MOVE_PARTS.includes(track.part) ||
      used.has(track.part)
    )
      throw Error('Use a supported part once per track.');
    const { part, keys } = track;
    used.add(part);
    if (!Array.isArray(keys) || keys.length < 2 || keys.length > 24) throw Error('Give each part 2–24 keys.');
    let last = -1;
    const valid = keys.map((k): RigKey => {
      if (
        !record(k) ||
        !only(k, ['at', 'rotate', 'x', 'y']) ||
        typeof k.at !== 'number' ||
        !Number.isFinite(k.at) ||
        k.at <= last ||
        k.at < 0 ||
        k.at > 1
      )
        throw Error('Use strictly increasing times from 0 to 1. Only at, rotate, x and y are allowed.');
      last = k.at;
      for (const field of ['rotate', 'x', 'y'] as const) {
        const value = k[field];
        if (value === undefined) continue;
        const max =
          field === 'rotate' ? (part === 'body' ? 35 : part === 'head' ? 50 : 170) : part === 'body' ? 125 : 20;
        if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > max)
          throw Error(part + ' ' + field + ' must be within ±' + max);
      }
      return k as unknown as RigKey;
    });
    const first = valid[0],
      end = valid[valid.length - 1];
    if (first.at !== 0 || end.at !== 1) throw Error('Start at 0 and end at 1.');
    if (play === 'loop' && (['rotate', 'x', 'y'] as const).some((k) => (first[k] ?? 0) !== (end[k] ?? 0)))
      throw Error('Loop endpoints must match.');
    return { part, keys: valid };
  });
  return tracks;
}
export function actionProgress(play: ActionPlay, duration: number, p: number, ms: number) {
  if (play === 'hold') return Math.min(1, Math.max(0, Math.min(p, 1 - p) * 4));
  return play === 'loop' ? ((p * ms) / (duration * 1000)) % 1 : p;
}
export interface ActionRequest {
  label: string;
  prompt: string;
  play: ActionPlay;
  duration: number;
}
export interface ActionJob extends ActionRequest {
  id: string;
  name: string;
  status: 'running' | 'paused' | 'cancelled' | 'failed' | 'preview' | 'approved';
  provider: 'openai' | 'anthropic';
  model: string;
  rounds: number;
  cost: number;
  unpriced?: boolean;
  tracks?: Tracks;
  error?: string;
}
export interface ActionOffer {
  available: boolean;
  provider: string;
  model: string;
  estimate: number | null;
}
