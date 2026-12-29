import { reach, type Room3D } from './rooms3d';
import { standStartMs } from './timeline';
import { clampStageX, isStride, SIT_TRANSITION_MS, type BodyMark, type Timeline } from './types';

// The floor plan of a 3D room: what stands in the way, where people can sit, and where everyone is at any moment.
// The server uses it to time walks and the browser to draw them, so it only knows numbers. Metres, like rooms3d.ts.

const STAGE_WIDTH = 4, STAGE_DEPTH = 2;
/** Scene numbers people can be placed at in 3D. 0..1 is the open floor in front of the furniture. */
export const PLACE_3D = { x: [-.1, 1.1], groundY: [-.35, 1] } as const;
export interface Place { x: number; groundY: number; /** Starts the scene sitting down. */ sitting?: boolean }

/** Where the home page's person starts, from a request. Anything unusable means the middle. */
export function stagePlace(v: unknown): Place & { room: string } {
  const { room, x, groundY, sitting } = (typeof v === 'object' && v || {}) as Record<string, unknown>;
  const inside = (n: unknown, [min, max]: readonly [number, number]): n is number => typeof n === 'number' && n >= min && n <= max;
  return { room: typeof room === 'string' ? room : '', x: inside(x, PLACE_3D.x) ? x : .5, groundY: inside(groundY, PLACE_3D.groundY) ? groundY : .5, ...(sitting === true ? { sitting } : {}) };
}

export const toMetres = ({ x, groundY = .5 }: { x: number; groundY?: number }) => ({ x: (x - .5) * STAGE_WIDTH, z: (groundY - .5) * STAGE_DEPTH });
const within = (n: number, [min, max]: readonly [number, number]) => Math.max(min, Math.min(max, n));
export const fromMetres = ({ x, z }: Spot): Place => ({ x: +within(x / STAGE_WIDTH + .5, PLACE_3D.x).toFixed(3), groundY: +within(z / STAGE_DEPTH + .5, PLACE_3D.groundY).toFixed(3) });

export interface Spot { x: number; z: number }
interface Block { x0: number; x1: number; z0: number; z1: number }
/** `hip` is where a sitting person's hips are, front to back. */
interface Seat extends Block { top: number; hip: number }
export interface Floor { blocks: Block[]; seats: Seat[] }
/** The scene moves to another room, with its own furniture. */
export interface FloorCut { startMs: number; floor: Floor }

const around = (x: number, z: number, w: number, d: number): Block => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
const seat = (b: Block, top: number): Seat => ({ ...b, top, hip: Math.max((b.z0 + b.z1) / 2 + .04, b.z1 - .3) });

// The built-in rooms are drawn by code (src/three/rooms.ts), so their furniture is listed here.
const BUILT_IN: Record<string, Floor> = {
  'living-room': { blocks: [around(0, -1.27, 2.4, .8), around(2.75, -1.2, .5, .5)], seats: [seat(around(0, -1.25, 2, .75), .47)] },
  park: { blocks: [around(0, -1.2, 1.7, .52), around(-1.55, -1.75, .7, .5), around(1.6, -1.75, .8, .6), around(-2.35, -2.1, .3, .3)], seats: [seat(around(0, -1.16, 1.7, .4), .48)] },
};
const plans = new WeakMap<Room3D, Floor>();

export function floorOf(id: string, rooms: Room3D[] = []): Floor {
  const room = rooms.find(r => r.id === id);
  if (!room || BUILT_IN[id]) return BUILT_IN[id] ?? { blocks: [], seats: [] }; // a list of choices holds the built-in ones without shapes
  let floor = plans.get(room);
  if (!floor) plans.set(room, floor = planOf(room));
  return floor;
}

function planOf({ shapes }: Room3D): Floor {
  const solid = shapes.map(s => {
    const { side, up, out } = reach(s), middle = s.at[1] + s.size[1] / 2;
    return { ...around(s.at[0], s.at[2], side * 2, out * 2), bottom: middle - up, top: middle + up, flat: !s.turn?.[0] && !s.turn?.[2] && s.shape !== 'ball' && s.shape !== 'cone' };
  });
  /** Something to sit on: flat, at chair height, big enough, with nothing on it. */
  const seats = solid.filter(s => s.flat && s.top > .34 && s.top < .62 && s.x1 - s.x0 >= .34 && s.z1 - s.z0 >= .3 && s.z1 > -1.6).filter(s => {
    const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2;
    return !solid.some(o => o !== s && o.top > s.top + .03 && o.bottom < s.top + .5 && o.x0 < x + .1 && o.x1 > x - .1 && o.z0 < z + .1 && o.z1 > z + .02);
  }).map(s => seat(s, s.top));
  return { seats, blocks: solid.filter(s => s.bottom < 1.6 && s.top > .1 && s.z1 > -1.7) };
}

const ROOM_FOR_A_PERSON = .24, CELL = .1, BACK = -1.65, FRONT = 1, SIDE = 2.8;
const blocked = (floor: Floor, { x, z }: Spot, room = ROOM_FOR_A_PERSON) => floor.blocks.some(b => x > b.x0 - room && x < b.x1 + room && z > b.z0 - room && z < b.z1 + room);

/** The seat within reach of a spot. */
export function seatNear({ seats }: Floor, { x, z }: Spot, far = .75) {
  let best: { seat: Seat; x: number; away: number } | undefined;
  for (const s of seats) {
    const sx = s.x1 - s.x0 < .7 ? (s.x0 + s.x1) / 2 : Math.max(s.x0 + .28, Math.min(s.x1 - .28, x)); // anywhere on a sofa
    const away = Math.hypot(x - sx, z < s.hip ? 0 : Math.max(0, z - s.z1));
    if (away <= far && (!best || away < best.away)) best = { seat: s, x: sx, away };
  }
  return best;
}

/** Where someone whose feet are dropped here ends up: sitting on a seat, or standing on the nearest free floor. */
export function settle(floor: Floor, feet: Spot, canSit = true): Place {
  const on = canSit && floor.seats.some(s => feet.x > s.x0 - .1 && feet.x < s.x1 + .1 && feet.z < s.hip + THIGH + .05 && feet.z > s.z0 - .4) && seatNear(floor, feet, .5);
  if (on) return { ...fromMetres({ x: on.x, z: on.seat.hip }), sitting: true };
  let best = feet;
  if (blocked(floor, feet)) {
    let least = Infinity;
    for (const p of cells()) {
      const away = Math.hypot(p.x - feet.x, p.z - feet.z);
      if (away < least && Math.abs(p.x) < 2.4 && !blocked(floor, p)) { least = away; best = p; }
    }
  }
  return fromMetres(best);
}

/** One step with an arrow key, over whatever is in the way. */
export function nudge(floor: Floor, from: Place, by: Spot, canSit = true): Place {
  const at = toMetres(from), feet = from.sitting ? { x: at.x, z: at.z + THIGH } : at;
  for (let k = 1; k <= 25; k++) {
    const place = settle(floor, { x: feet.x + by.x * k, z: feet.z + by.z * k }, canSit), to = toMetres(place);
    if (!!place.sitting !== !!from.sitting || (to.x - at.x) * by.x + (to.z - at.z) * by.z > .003) return place;
  }
  return from;
}

const COLUMNS = Math.round(2 * SIDE / CELL) + 1, ROWS = Math.round((FRONT - BACK) / CELL) + 1;
const cells = () => Array.from({ length: COLUMNS * ROWS }, (_, i): Spot => ({ x: -SIDE + (i % COLUMNS) * CELL, z: BACK + Math.floor(i / COLUMNS) * CELL }));

/** The way between two spots, around furniture where there is a way around it. */
export function walkPath(floor: Floor, from: Spot, to: Spot): Spot[] {
  const clear = (a: Spot, b: Spot) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .05);
    for (let i = 1; i < steps; i++) if (blocked(floor, { x: a.x + (b.x - a.x) * i / steps, z: a.z + (b.z - a.z) * i / steps }, ROOM_FOR_A_PERSON - .03)) return false;
    return true;
  };
  if (clear(from, to)) return [from, to];
  const all = cells(), wall = all.map(p => blocked(floor, p)), cost = all.map(() => Infinity), back = all.map(() => -1), done = all.map(() => false);
  const near = ({ x, z }: Spot) => Math.max(0, Math.min(ROWS - 1, Math.round((z - BACK) / CELL))) * COLUMNS + Math.max(0, Math.min(COLUMNS - 1, Math.round((x + SIDE) / CELL)));
  const goal = near(to), queue = [near(from)];
  cost[queue[0]] = 0;
  while (queue.length) {
    let k = 0;
    for (let i = 1; i < queue.length; i++) if (cost[queue[i]] < cost[queue[k]]) k = i;
    const [i] = queue.splice(k, 1);
    if (i === goal) break;
    if (done[i]) continue;
    done[i] = true;
    const c = i % COLUMNS, r = Math.floor(i / COLUMNS);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (c + dc < 0 || c + dc >= COLUMNS || r + dr < 0 || r + dr >= ROWS) continue;
      const j = i + dc + dr * COLUMNS, next = cost[i] + Math.hypot(dc, dr) * (wall[j] ? 25 : 1); // through furniture only as a last resort
      if (next < cost[j]) { cost[j] = next; back[j] = i; queue.push(j); }
    }
  }
  const way: Spot[] = [to];
  for (let i = back[goal]; i >= 0; i = back[i]) way.unshift(all[i]);
  way[0] = from;
  // Straighten the grid's zigzags.
  const out = [from];
  for (let i = 0; i < way.length - 1;) {
    let j = way.length - 1;
    while (j > i + 1 && !clear(way[i], way[j])) j--;
    out.push(way[j]);
    i = j;
  }
  return out;
}
const lengthOf = (path: Spot[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i].x, p.z - path[i].z), 0);

/** Metres a second, and metres for a left and a right step. */
export const GAIT = { walk: { speed: 1.15, stride: 1.25 }, run: { speed: 2.6, stride: 2.1 }, tiptoe: { speed: .7, stride: .8 } } as const;
type Gait = keyof typeof GAIT;
const RAMP = 250; // starting and stopping

/** The floor plan of the room on screen. */
export const floorAt = (first: Floor, cuts: FloorCut[], ms: number) => cuts.reduce((found, c) => c.startMs <= ms ? c.floor : found, first);

/** How long a walk takes at an easy pace. */
export function walkMs(floor: Floor, from: Place, to: Place, gait: Gait) {
  const [a, b] = [from, to].map(p => standing(floor, toMetres(p)));
  return Math.round(lengthOf(walkPath(floor, a, b)) / GAIT[gait].speed * 1000 + RAMP);
}

/** In front of a seat rather than inside it, so sitting down and standing up keep the feet in place. */
const THIGH = .41;
function standing(floor: Floor, at: Spot): Spot {
  const near = seatNear(floor, at, .3);
  return near && at.z < near.seat.z1 + .05 ? { x: near.x, z: near.seat.hip + THIGH } : at;
}

export interface Moment extends Spot {
  /** 0 = facing the camera, positive = turned to the right of the picture. */
  turn: number;
  /** 0 standing .. 1 sitting. */
  sit: number;
  /** Height of what they sit on. */
  seat: number;
  /** They brought their own. */
  stool?: Spot;
  gait?: { kind: Gait; /** Metres walked. */ distance: number; /** 0..1, building up and dying down. */ effort: number };
}

const ease = (t: number) => t * t * (3 - 2 * t);
const resting = (x: number) => Math.max(-.6, Math.min(.6, -x / 3));
const STOOL = .48;

interface Leg { startMs: number; endMs: number; path: Spot[]; length: number; kind: Gait }
/** `downMs` is when they sat down, `startMs` when they took this seat: a new room gives them another one. */
interface Sitting { startMs: number; downMs: number; standMs: number; hip: number; x: number; top: number; stool: boolean; /** May bring a stool. */ bring: boolean; feet: Spot }

/** Everything one person does with their feet in a scene. Work it out once, then ask for any moment. */
export function movesOf(start: Place, timeline: Pick<Timeline, 'marks' | 'durationMs'>, floor: Floor, cuts: FloorCut[] = []) {
  const changes = cuts.filter(c => c.startMs > 0);
  floor = floorAt(floor, cuts, 0);
  const legs: Leg[] = [], sits: Sitting[] = [], marks = [...(timeline.marks?.body ?? [])];
  const begin = standing(floor, toMetres(start));
  let place: Place = start, at = begin;
  /** A seat near where they are, or else a stool. */
  const seatHere = () => {
    const near = seatNear(floor, at);
    let hip = near?.seat.hip ?? at.z - THIGH;
    // A stool needs free floor: bring it forward, out of the furniture.
    for (let k = 0; !near && k < 20 && blocked(floor, { x: at.x, z: hip }); k++) hip += .05;
    const x = near?.x ?? at.x;
    return { hip, x, top: near?.seat.top ?? STOOL, own: !near, feet: { x, z: hip + THIGH } };
  };
  const sitAt = (startMs: number, standMs: number, bring = true) => {
    const { own, ...seat } = seatHere(), { feet } = seat;
    // A step to the seat that is a little to one side.
    if (startMs > 0 && Math.hypot(feet.x - at.x, feet.z - at.z) > .05) legs.push({ startMs: startMs - 1, endMs: startMs + 500, path: [at, feet], length: lengthOf([at, feet]), kind: 'walk' });
    at = feet;
    sits.push({ ...seat, startMs, downMs: startMs, standMs, bring, stool: own && bring });
  };
  /** Distance along a leg, easing in and out. */
  const along = (leg: Leg, ms: number) => {
    const all = leg.endMs - leg.startMs, r = Math.min(RAMP, all / 2), t = Math.max(0, Math.min(all, ms - leg.startMs));
    const v = 1 / (all - r);
    return leg.length * (t < r ? v * t * t / 2 / r : t > all - r ? 1 - v * (all - t) ** 2 / 2 / r : v * (t - r / 2));
  };
  const spotOn = ({ path }: Leg, far: number) => {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]], d = Math.hypot(b.x - a.x, b.z - a.z);
      if (far <= d || i === path.length - 1) { const k = d ? Math.min(1, far / d) : 0; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: b.x - a.x, dz: b.z - a.z }; }
      far -= d;
    }
    return { ...path[0], dx: 0, dz: 1 };
  };
  /** The room changes: sit on what is there, step out of its furniture, or walk on around it. */
  const enter = ({ startMs, floor: next }: FloorCut, until: number) => {
    if (next === floor) return;
    floor = next;
    const sit = sits.at(-1), leg = legs.at(-1);
    if (sit && startMs < sit.standMs + SIT_TRANSITION_MS) {
      const { own, ...seat } = seatHere();
      at = seat.feet;
      sits.push({ ...sit, ...seat, startMs, stool: own && sit.bring });
    } else if (leg && startMs < leg.endMs) {
      const from = clear(spotOn(leg, along(leg, startMs))), goal = standing(floor, toMetres(place)), path = walkPath(floor, from, goal), length = lengthOf(path);
      at = goal;
      if (length >= .05) return void legs.push({ ...leg, startMs, endMs: Math.max(startMs + 100, Math.min(until, Math.max(leg.endMs, startMs + length / GAIT[leg.kind].speed * 650))), path, length });
    } else at = clear(at);
    legs.push({ startMs, endMs: startMs, path: [at], length: 0, kind: 'walk' }); // there at once
  };
  const clear = ({ x, z }: Spot) => blocked(floor, { x, z }) ? toMetres(settle(floor, { x, z }, false)) : { x, z };
  const seated = marks.find((m): m is BodyMark => m.state === 'sit' && m.startMs < 0);
  if (start.sitting && !seated) {
    const next = marks[0]?.state === 'sit' ? marks.shift() : undefined; // already sitting
    sitAt(-SIT_TRANSITION_MS, next ? standStartMs(next, timeline.durationMs) : marks[0] ? marks[0].startMs - SIT_TRANSITION_MS : Infinity);
  }
  marks.forEach((mark, i) => {
    while (changes[0]?.startMs <= mark.startMs) enter(changes.shift()!, mark.startMs);
    if (mark.state === 'sit') return sitAt(mark.startMs, standStartMs(mark, timeline.durationMs), mark.stool !== false);
    // In-place moves end the preceding walk/sit, but never change the floor destination.
    if (!isStride(mark.state)) return;
    const kind = mark.state;
    const to: Place = { x: mark.by === undefined ? mark.toX : clampStageX(place.x + mark.by), groundY: mark.toY ?? place.groundY };
    place = to;
    const goal = standing(floor, toMetres(to)), path = walkPath(floor, at, goal), length = lengthOf(path);
    at = goal;
    if (length < .05) return;
    // Near an easy pace, whatever length the block has on the timeline, but there before the next move.
    const easy = length / GAIT[kind].speed * 1000 + RAMP;
    const time = Math.max(easy * .65, Math.min(easy * 1.6, mark.endMs - mark.startMs)), until = Math.min(marks[i + 1]?.startMs ?? timeline.durationMs, timeline.durationMs);
    legs.push({ startMs: mark.startMs, endMs: Math.max(mark.startMs + 100, Math.min(until, mark.startMs + time)), path, length, kind });
  });
  for (const change of changes) enter(change, timeline.durationMs);
  const first = sits[0]?.startMs < 0 ? sits[0].feet : begin;

  const cutAt = (ms: number) => cuts.reduce((found, c) => c.startMs <= ms ? c.startMs : found, -Infinity);
  const latest = <T extends { startMs: number }>(items: T[], ms: number) => items.reduce<T | undefined>((found, x) => x.startMs <= ms ? x : found, undefined);
  const feetAt = (ms: number) => { const leg = latest(legs, ms); return leg ? spotOn(leg, along(leg, ms)) : first; };
  const facing = (ms: number) => {
    const leg = latest(legs, ms);
    if (leg && ms < leg.endMs) {
      const { dx, dz } = spotOn(leg, along(leg, ms)), angle = Math.atan2(dx, dz);
      // Straight to the back wall: always turn the same way round.
      return Math.abs(angle) > 2.8 ? Math.abs(angle) * (Math.sign(leg.path.at(-1)!.x - leg.path[0].x) || 1) : angle;
    }
    const sit = latest(sits, ms);
    return sit && ms < sit.standMs + SIT_TRANSITION_MS ? 0 : resting(feetAt(ms).x);
  };

  return {
    /** Every place they stand or sit, for a shot that shows it all. */
    places: [first, ...legs.map(l => l.path.at(-1)!), ...sits.map(s => s.feet)] as Spot[],
    at(ms: number): Moment {
      const leg = latest(legs, ms), sit = latest(sits, ms), feet = feetAt(ms);
      // Turn smoothly, but not across a change of room.
      const from = cutAt(ms), until = cuts.find(c => c.startMs > ms)?.startMs ?? Infinity;
      let turn = 0;
      for (let k = -4; k <= 4; k++) turn += facing(Math.max(from, Math.min(until - 1, ms + k * 55))) / 9;
      const moment: Moment = { x: feet.x, z: feet.z, turn, sit: 0, seat: 0 };
      if (leg && ms < leg.endMs) moment.gait = { kind: leg.kind, distance: along(leg, ms), effort: ease(Math.max(0, Math.min(1, (ms - leg.startMs) / RAMP, (leg.endMs - ms) / RAMP))) };
      if (sit && ms < sit.standMs + SIT_TRANSITION_MS) {
        moment.sit = ease(Math.max(0, Math.min(1, (ms - sit.downMs - 300) / (SIT_TRANSITION_MS - 300), (sit.standMs + SIT_TRANSITION_MS - ms) / SIT_TRANSITION_MS)));
        moment.seat = sit.top;
        if (sit.stool) moment.stool = { x: sit.x, z: sit.hip };
      }
      return moment;
    },
  };
}
export type Moves = ReturnType<typeof movesOf>;
