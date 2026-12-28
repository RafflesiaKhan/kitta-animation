import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { floorOf, fromMetres, movesOf, nudge, settle, stagePlace, toMetres, walkPath, type Place } from '../../shared/floor3d';
import { actorMarks, parsePerformance } from '../../shared/performance';
import { room3DFrom, type Room3D } from '../../shared/rooms3d';
import type { BodyMark } from '../../shared/types';

const living = floorOf('living-room'), empty = floorOf('nowhere');
const box = (size: number[], at: number[]) => ({ shape: 'box', color: '#885533', size, at });
// A chair behind a desk, like a made office.
const office: Room3D = { id: 'office', name: 'Office', ...room3DFrom({ floor: '#997755', wall: '#ddccaa', light: { from: 'left', warmth: 0, brightness: 1 }, shapes: [
  box([2.4, .06, .5], [0, .74, -1.12]), box([.5, .1, .45], [0, .44, -1.55]), box([.5, .5, .08], [0, .54, -1.75]), box([.4, .02, .3], [.8, .8, -1.12]), box([.8, .6, .04], [1.8, 1.5, -1.78]) ] }) };
const mark = (state: BodyMark['state'], startMs: number, endMs: number, more: Partial<BodyMark> = {}): BodyMark => ({ state, startMs, endMs, fromX: .5, toX: .5, ...more });
const moves = (start: Place, body: BodyMark[], floor = empty) => movesOf(start, { durationMs: 10_000, marks: { expressions: [], actions: [], body } }, floor);

it('finds the chair in a made room and nothing else to sit on', () => {
  const floor = floorOf('office', [office]);
  expect(floor.seats).toHaveLength(1);
  expect(floor.seats[0].top).toBeCloseTo(.54);
  expect(settle(floor, { x: .05, z: -1.2 })).toMatchObject({ x: .5, sitting: true });
  expect(floorOf('office', [office])).toBe(floor);
  const shop = { id: 'shop', name: 'Shop', ...room3DFrom(JSON.parse(readFileSync('tests/fixtures/coffee-shop-3d.json', 'utf8'))) } as Room3D;
  expect(floorOf('shop', [shop]).blocks.length).toBeGreaterThan(5);
});

it('seats people on the sofa and keeps everyone else out of the furniture', () => {
  expect(settle(living, { x: -.5, z: -.8 })).toMatchObject({ x: .375, sitting: true });
  const beside = settle(living, { x: -.5, z: -.8 }, false);
  expect(beside.sitting).toBeUndefined();
  expect(toMetres(beside).z).toBeGreaterThan(-.65);
  expect(settle(living, { x: .3, z: .2 })).toEqual(fromMetres({ x: .3, z: .2 }));
  // Arrow keys cross the sofa instead of getting stuck.
  let place: Place = settle(living, { x: -1.6, z: -1.2 });
  for (let i = 0; i < 25; i++) place = nudge(living, place, { x: .1, z: 0 }, false);
  expect(toMetres(place).x).toBeGreaterThan(1);
});

it('walks around furniture', () => {
  const path = walkPath(living, { x: -1.7, z: -1.3 }, { x: 1.7, z: -1.3 });
  expect(path.length).toBeGreaterThan(2);
  for (let i = 1; i < path.length; i++) for (let k = 0; k <= 20; k++) {
    const x = path[i - 1].x + (path[i].x - path[i - 1].x) * k / 20, z = path[i - 1].z + (path[i].z - path[i - 1].z) * k / 20;
    expect(living.blocks.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)).toBe(false);
  }
  expect(walkPath(living, { x: -1, z: 0 }, { x: 1, z: 0 })).toHaveLength(2);
});

it('walks to a place at a person’s pace, facing the way they go, then faces the camera', () => {
  const m = moves({ x: .3, groundY: .5 }, [mark('walk', 1000, 3000, { toX: .7, toY: .8 })]);
  expect(m.at(500)).toMatchObject({ x: -.8, sit: 0 });
  expect(m.at(500).gait).toBeUndefined();
  expect(m.at(1900).turn).toBeGreaterThan(.8);
  expect(m.at(1900).gait).toMatchObject({ kind: 'walk', effort: 1 });
  expect(m.at(5000).x).toBeCloseTo(.8);
  expect(m.at(5000).z).toBeCloseTo(.6);
  expect(Math.abs(m.at(5000).turn)).toBeLessThan(.6);
  for (let t = 0, last = m.at(0).x; t < 5000; t += 40) { const { x } = m.at(t); expect(Math.abs(x - last)).toBeLessThan(.1); last = x; }
});

it('sits on a seat that is near, otherwise on a stool, and stands up again', () => {
  const sofa = moves({ x: .4, groundY: .1 }, [mark('sit', 1000, 6000)], living);
  expect(sofa.at(500).sit).toBe(0);
  expect(sofa.at(3000)).toMatchObject({ sit: 1, seat: .47 });
  expect(sofa.at(3000).stool).toBeUndefined();
  expect(sofa.at(8000).sit).toBe(0);
  expect(moves({ x: .5, groundY: .6 }, [mark('sit', 1000, 6000)], living).at(3000).stool).toBeTruthy();
});

it('starts sitting until the first move', () => {
  const start = { ...settle(living, { x: 0, z: -.8 }) };
  expect(moves(start, [], living).at(0)).toMatchObject({ sit: 1, turn: 0 });
  expect(moves(start, [], living).at(9999).sit).toBe(1);
  const m = moves(start, [mark('walk', 4000, 6000, { toX: .8 })], living);
  expect(m.at(2000).sit).toBe(1);
  expect(m.at(4000).sit).toBe(0);
});

it('ignores an unusable place in a request', () => {
  expect(stagePlace(undefined)).toEqual({ room: '', x: .5, groundY: .5 });
  expect(stagePlace({ room: 'park', x: 9, groundY: .2, sitting: 'yes' })).toEqual({ room: 'park', x: .5, groundY: .2 });
});

it('never puts a stool inside the furniture', () => {
  const beside = moves(settle(living, { x: 2.3, z: -.75 }), [mark('sit', 1000, 6000)], living).at(4000).stool!;
  expect(living.blocks.some(b => beside.x > b.x0 && beside.x < b.x1 && beside.z > b.z0 && beside.z < b.z1)).toBe(false);
  const desk = floorOf('office', [office]), { stool } = moves({ x: .72, groundY: .2 }, [mark('sit', 1000, 6000)], desk).at(4000);
  expect(stool!.z).toBeGreaterThan(-.7);
});

it('uses the furniture of the room on screen after a room change', () => {
  const bed = { ...empty, seats: [{ x0: .3, x1: 1.3, z0: -1.4, z1: -.7, top: .4, hip: -1 }] };
  const change = (start: Place, body: BodyMark[], from: typeof living, to: typeof living, startMs = 4000) =>
    movesOf(start, { durationMs: 10_000, marks: { expressions: [], actions: [], body } }, from, [{ startMs, floor: to }]);
  const sofa = settle(living, { x: .8, z: -.8 });
  // Sitting: the new room's seat, or a stool where there is none.
  const m = change(sofa, [], living, empty);
  expect(m.at(3999)).toMatchObject({ sit: 1, seat: .47 });
  expect(m.at(3999).stool).toBeUndefined();
  expect(m.at(4000)).toMatchObject({ sit: 1, seat: .48 });
  expect(m.at(4000).stool).toBeTruthy();
  expect(change(sofa, [], living, bed).at(4000)).toMatchObject({ sit: 1, seat: .4 });
  expect(change(sofa, [], living, bed).at(4000).stool).toBeUndefined();
  const back = change({ x: .7, groundY: 0 }, [mark('sit', 1000, 9000)], empty, living);
  expect(back.at(3000).stool).toBeTruthy();
  expect(back.at(5000)).toMatchObject({ sit: 1, seat: .47 });
  expect(back.at(5000).stool).toBeUndefined();
  expect(back.at(9500).sit).toBe(0);
  // The tags of one line: change room, then sit down there.
  expect(change({ x: .5, groundY: .1 }, [mark('sit', 4000, 9000)], empty, living).at(7000)).toMatchObject({ sit: 1, seat: .47 });
  // Standing: out of the new furniture.
  const inside = ({ x, z }: { x: number; z: number }) => living.blocks.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
  const stands = change({ x: .5, groundY: -.1 }, [], empty, living);
  expect(inside(stands.at(3999))).toBe(true);
  expect(inside(stands.at(4000))).toBe(false);
  // Walking: on to the same place, around the new furniture.
  const walks = change(fromMetres({ x: -1.7, z: -1.3 }), [mark('walk', 2500, 7000, { toX: .925, toY: -.15 })], empty, living);
  for (let t = 4000; t < 9000; t += 40) expect(inside(walks.at(t))).toBe(false);
  expect(walks.at(9000).x).toBeCloseTo(1.7);
});

it('uses the first room change from the start when it opens the scene', () => {
  const m = movesOf({ x: .5, groundY: .1, sitting: true }, { durationMs: 5000, marks: { expressions: [], actions: [], body: [] } }, empty, [{ startMs: 0, floor: living }]);
  expect(m.at(0)).toMatchObject({ sit: 1, seat: .47 });
});

it('times a walk with the furniture of the room it happens in', () => {
  const cast = [{ id: 'a', name: 'Nina', x: .075, groundY: -.15, scale: 1, flip: false }];
  const lines = parsePerformance('[Nina] Hello.\n[Nina] [scene: Living room] [ac: walk to door] Bye.', cast, [{ id: 'living-room', name: 'Living room' }], [{ name: 'door', x: .925, groundY: -.15 }]);
  const spans = [{ startMs: 0, endMs: 1000 }, { startMs: 1000, endMs: 2000 }];
  const length = (furnished: boolean) => { const [walk] = actorMarks(cast[0], lines, spans, Infinity, room => room && furnished ? living : empty).body!; return walk.endMs - walk.startMs; };
  expect(length(true)).toBeGreaterThan(length(false) + 100);
});
