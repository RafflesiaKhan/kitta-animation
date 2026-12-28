import type { RoomLibrary } from './rooms';
import { ROOMS_3D } from './people3d';

// 3D backgrounds people make in Kitta: a floor, a wall or sky, and simple coloured shapes. Metres; x is right, y is up,
// z is towards the camera. Saved rooms never change, so finished videos keep their look.

export const SHAPES_3D = ['box', 'softbox', 'cylinder', 'cone', 'ball'] as const;
type V3 = [number, number, number];
/** `at` is the middle of the shape's underside before turning; `turn` is in degrees, around its centre. */
export interface Shape3D { shape: typeof SHAPES_3D[number]; color: string; size: V3; at: V3; turn?: V3; /** Lit from inside: a lamp, a screen, a bright window. */ glow?: boolean }
/** Which side the light comes from, -1 cool to 1 warm, and how bright (1 = the built-in rooms). */
export interface Light3D { from: 'left' | 'right'; warmth: number; brightness: number }
export interface RoomDraft3D { floor: string; /** Indoors. */ wall?: string; /** Outdoors. */ sky?: string; light?: Light3D; shapes: Shape3D[] }
export interface Room3D extends RoomDraft3D { id: string; name: string; /** Deleted from the list, but saved scenes still use it. */ hidden?: boolean }
/** `look` = the AI is waiting for a picture of `draft`, its room so far. */
export interface Making3D { id: string; name: string; error?: string; look?: number; draft?: RoomDraft3D }
export interface RoomLibrary3D { rooms: Room3D[]; making: Making3D[]; offer: RoomLibrary['offer'] }

const PREFIX = 'room3d-';
export const newRoomId = (uuid: string) => PREFIX + uuid;
/** Also true for a deleted room, so its scene changes never look like 2D pictures. */
export const isRoomId = (id: string) => id.startsWith(PREFIX) || ROOMS_3D.some(r => r.id === id);
/** Rooms to choose from; `used` keeps a deleted one that is still in use. */
export const roomChoices = (made: Room3D[], used?: string) => [...ROOMS_3D, ...made.filter(r => !r.hidden || r.id === used)];

/** Where people stand: everything taller than a rug has to be behind this. */
export const STAGE_BACK = -.85;
export const WALL_Z = -1.8;

export class RoomShapeError extends Error {}
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const colour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const triple = (v: unknown, min: number, max: number): v is V3 => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && n >= min && n <= max);

/** How far a turned shape reaches from its centre, sideways, up and towards the camera (same turning order as three.js). */
export function reach({ size, turn = [0, 0, 0] }: Shape3D) {
  const [x, y, z] = turn.map(d => d * Math.PI / 180), [w, h, d] = size.map(n => n / 2);
  const [a, b, c, s, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  return { side: Math.abs(c * e) * w + Math.abs(c * f) * h + Math.abs(s) * d, up: Math.abs(a * f + b * e * s) * w + Math.abs(a * e - b * s * f) * h + Math.abs(b * c) * d,
    out: Math.abs(b * f - a * e * s) * w + Math.abs(b * e + a * s * f) * h + Math.abs(a * c) * d };
}

/** Keep only a complete, drawable room, or say what to fix. */
export function room3DFrom(v: unknown): RoomDraft3D {
  if (!object(v)) throw new RoomShapeError('Return floor, wall or sky, and shapes.');
  const { floor, wall, sky, light, shapes } = v;
  if (!colour(floor)) throw new RoomShapeError('floor must be a #rrggbb colour.');
  if (!colour(wall) === !colour(sky)) throw new RoomShapeError('Give one #rrggbb colour: wall for indoors or sky for outdoors.');
  const within = (n: unknown, min: number, max: number) => typeof n === 'number' && n >= min && n <= max;
  if (light !== undefined && !(object(light) && (light.from === 'left' || light.from === 'right') && within(light.warmth, -1, 1) && within(light.brightness, .6, 1.1)))
    throw new RoomShapeError('light needs from (left or right), warmth [-1..1] and brightness [.6..1.1].');
  if (!Array.isArray(shapes) || shapes.length < 5 || shapes.length > 240) throw new RoomShapeError('Use 5 to 240 shapes.');
  const problems: string[] = [];
  const kept = shapes.map((s: unknown, i): Shape3D => {
    const shape = object(s) && SHAPES_3D.find(k => k === s.shape);
    if (!object(s) || !shape || !colour(s.color) || !triple(s.size, .004, 16) || !triple(s.at, -12, 12) || (s.turn !== undefined && !triple(s.turn, -360, 360)))
      throw new RoomShapeError('Shape ' + i + ' needs shape, a #rrggbb color, size [.004..16], at [-12..12] and, if turned, turn in degrees.');
    const made: Shape3D = { shape, color: s.color, size: s.size, at: s.at, ...(s.turn ? { turn: s.turn } : {}), ...(s.glow === true ? { glow: true } : {}) };
    const { up, out } = reach(made), top = made.at[1] + made.size[1] / 2 + up;
    if (top > .04 && made.at[2] + out > STAGE_BACK + 1e-6) problems.push('shape ' + i + ' reaches z ' + (made.at[2] + out).toFixed(2));
    if (colour(wall) && made.at[2] < WALL_Z) problems.push('shape ' + i + ' is behind the wall');
    return made;
  });
  if (problems.length) throw new RoomShapeError('People stand in front of z ' + STAGE_BACK + ', and an indoor wall is at z ' + WALL_Z + '. Fix: ' + problems.slice(0, 12).join('; ') + '.');
  return { floor, ...(colour(wall) ? { wall } : { sky: sky as string }), ...(object(light) ? { light: { from: light.from, warmth: light.warmth, brightness: light.brightness } as Light3D } : {}), shapes: kept };
}
