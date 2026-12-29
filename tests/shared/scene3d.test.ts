import { expect, it } from 'vitest';
import { character3DFrom, ROOMS_3D, STARTERS_3D } from '../../shared/people3d';
import { parsePerformance, performanceTracks } from '../../shared/performance';
import { toMetres } from '../../shared/floor3d';
import { camera3DAt } from '../../shared/scene3d';
import { canDraw } from '../../shared/catalog';
import { makePerson } from '../../src/three/body';
import { faceWeights } from '../../src/three/map';
import { ROOMS } from '../../src/three/rooms';
import { frameAt } from '../../shared/timeline';
import { Box3, Vector3 } from 'three';

const [milo, ira, walter] = STARTERS_3D;
const cast = [['a', 'Milo', .275], ['b', 'Ira', .5], ['c', 'Walter', .725]].map(([id, name, x]) =>
  ({ id: id as string, name: name as string, x: x as number, scale: 1, groundY: .5, flip: false }));

it('accepts every ready-made person unchanged and refuses broken descriptions', () => {
  for (const { character } of STARTERS_3D) expect(character3DFrom(JSON.parse(JSON.stringify(character)))).toEqual(character);
  const person = milo.character.person;
  for (const bad of [{ build: 2 }, { height: 3 }, { skin: 'red' }, { hair: { style: 'mohawk', color: '#000000' } }, { top: { kind: 'cape', color: '#000000' } },
    { beard: 'long' }, { legs: 'url(x)' }, { cat: { light: 1 } }, { extras: 'goggles' }])
    expect(character3DFrom({ kind: '3d', person: { ...person, ...bad } })).toBeUndefined();
  expect(character3DFrom({ kind: '3d', person: { ...person, extras: ['goggles', 'rocket'], junk: 1 } })!.person).toEqual({ ...person, extras: ['goggles'] });
});

it('builds every person and room, with heavier people wider than skinny ones', () => {
  const width = (build: number) => {
    const { root } = makePerson({ ...walter.character.person, build });
    root.updateMatrixWorld(true);
    return new Box3().setFromObject(root).getSize(new Vector3()).z;
  };
  for (const { character } of STARTERS_3D) {
    const { root } = makePerson(character.person);
    root.updateMatrixWorld(true);
    const size = new Box3().setFromObject(root).getSize(new Vector3());
    expect(size.y).toBeGreaterThan(1.5);
    expect(size.y).toBeLessThan(2.2);
  }
  expect(width(1)).toBeGreaterThan(width(-1) + .1);
  for (const { id } of ROOMS_3D) expect(ROOMS[id]().children.length).toBeGreaterThan(20);
});

it('aims wide, group and close shots from the script', () => {
  const lines = parsePerformance('[Milo] [camera: wide] Hi.\n[Walter] [camera: Walter] Hello.\n[Milo] [camera: group] Bye.', cast);
  const spans = [0, 1, 2].map(i => ({ startMs: i * 1000, endMs: i * 1000 + 800 }));
  const { shots } = performanceTracks(cast, lines, spans, 3000, [], false);
  expect(shots.map(s => s.name)).toEqual(['Wide', 'Walter', 'Group']);
  const actors = cast.map((c, i) => ({ ...c, character: [milo, ira, walter][i].character, idleOffsetMs: 0, timeline: { durationMs: 3000, cues: [], lines: [] } }));
  const at = (ms: number) => camera3DAt({ shots, actors }, ms);
  expect(at(0).look[0]).toBe(0);
  expect(at(1000).look[0]).toBeCloseTo(toMetres(cast[2]).x, 1);
  expect(at(1000).fov).toBeLessThan(at(2000).fov);
  expect(at(2000).eye[2]).toBeLessThan(at(0).eye[2]);
  const spread = actors.map((a, i) => ({ ...a, x: [0, .5, 1][i] }));
  expect(camera3DAt({ shots, actors: spread }, 0).eye[2]).toBeGreaterThan(at(0).eye[2]);
});

it('waits for someone walking past before a close-up in a 3D room', () => {
  const lines = parsePerformance('[Milo] [ac: walk to 0.8] Hi.\n[Walter] [camera: Walter] Hello.', cast);
  const spans = [{ startMs: 0, endMs: 900 }, { startMs: 1200, endMs: 5000 }];
  const { shots, tracks } = performanceTracks(cast, lines, spans, 6000, [], false, () => ({ blocks: [], seats: [] }));
  const { endMs } = tracks[0].marks!.body![0];
  expect(endMs).toBeGreaterThan(1200);
  expect(shots.at(-1)).toMatchObject({ name: 'Walter', actor: 'c', startMs: endMs });
});

it('keeps a cast member who is called Group', () => {
  const [line] = parsePerformance('[Group] [camera: Group] Hi.', [{ ...cast[0], name: 'Group' }]);
  expect(line.camera).toBe('a');
});

it('closes the lips on M, B and P and offers only moves the 3D body can do', () => {
  const timeline = { durationMs: 1000, lines: [], cues: [{ startMs: 0, endMs: 400, shape: 'D' as const }, { startMs: 400, endMs: 460, shape: 'A' as const }, { startMs: 460, endMs: 1000, shape: 'D' as const }] };
  const mouth = (ms: number) => faceWeights(t => frameAt(timeline, Math.max(0, t)), ms).aa;
  expect(mouth(200)).toBeCloseTo(1);
  expect(mouth(430)).toBeLessThan(.25);
  const { gestures, body } = canDraw(milo.character);
  expect(gestures).toContain('wave');
  expect([...body]).toEqual(['walk', 'run', 'tiptoe', 'sit', 'turn', 'reach', 'crouch', 'jump', 'bow', 'recoil']);
});
