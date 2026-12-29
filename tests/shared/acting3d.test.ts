import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { ALL_EXPRESSIONS, ALL_GESTURES, BODY_STATES, canDraw, RIG_MOVES } from '../../shared/catalog';
import { camera3DAt } from '../../shared/scene3d';
import { studioScene } from '../../shared/studio3d';
import { movesOf } from '../../shared/floor3d';
import { STARTERS_3D } from '../../shared/people3d';
import type { BodyMark, Timeline } from '../../shared/types';
import { makePerson } from '../../src/three/body';
import { pose } from '../../src/three/stage';

const still = { durationMs: 3000, cues: [], lines: [] };
const act = (gesture: string, peakAt?: number): Timeline => ({ ...still, marks: { expressions: [], actions: [{ gesture, startMs: 0, endMs: 2000, peakAt }] } });
const move = (state: BodyMark['state']): Timeline => ({ ...still, marks: { expressions: [], actions: [], body: [{ state, startMs: 0, endMs: 2000, fromX: .5, toX: .5 }] } });

function performer(build = 0) {
  const actor = makePerson({ ...STARTERS_3D[2].character.person, height: 1, build });
  const draw = (timeline: Timeline, ms = 1000, sitting = false) => {
    const now = movesOf({ x: .5, groundY: .5, sitting }, timeline, { blocks: [], seats: [] }).at(ms);
    pose(actor, build, timeline, ms, 0, now);
    actor.root.updateMatrixWorld(true);
  };
  const at = (name: string) => actor.bones[name].getWorldPosition(new Vector3());
  const forward = (name: string) => actor.bones[name].getWorldDirection(new Vector3());
  const snapshot = () => Object.values(actor.bones).flatMap(b => b.matrixWorld.elements.map(x => +x.toFixed(5)));
  return { draw, at, forward, snapshot };
}

it('exposes all built-in choices to every 3D starter', () => {
  for (const { character } of STARTERS_3D) expect(canDraw(character)).toEqual({
    expressions: new Set(ALL_EXPRESSIONS), gestures: new Set(ALL_GESTURES), body: new Set(BODY_STATES),
  });
});

it.each([-1, 0, 1])('points the index in screen space and lets the editor time its extension at build %s', build => {
  const { draw, at } = performer(build);
  for (const [direction, side, axis, sign] of [['up', 'right', 'y', 1], ['down', 'right', 'y', -1], ['left', 'right', 'x', -1], ['right', 'left', 'x', 1]] as const) {
    draw(act('point-' + direction));
    const finger = at(side + 'IndexDistal').sub(at(side + 'IndexProximal')).normalize();
    expect(finger[axis] * sign, direction).toBeGreaterThan(.88);
  }
  draw(act('point-up', .5), 400);
  const early = at('rightIndexDistal').y;
  draw(act('point-up', .5), 1000);
  expect(at('rightIndexDistal').y).toBeGreaterThan(early + .25);
  expect(at('rightIndexDistal').y).toBeGreaterThan(at('head').y);
});

it.each([-1, 0, 1])('brings the palms together twice, separates them, and keeps seated hands clear at build %s', build => {
  const { draw, at } = performer(build);
  const gap = (gesture: string, ms: number) => {
    draw(act(gesture), ms);
    return at('rightMiddleProximal').distanceTo(at('leftMiddleProximal'));
  };
  expect(gap('clap', 700)).toBeLessThan(.08);
  expect(gap('clap', 1000)).toBeGreaterThan(.22);
  expect(gap('clap', 1300)).toBeLessThan(.08);
  expect(gap('namaste', 1000)).toBeLessThan(.08);
  draw(still, 2400, true);
  for (const side of ['left', 'right']) {
    const palm = at(side + 'MiddleProximal').sub(at('hips'));
    expect(palm.z).toBeGreaterThan(.22 + .1 * Math.max(0, build));
    expect(Math.abs(palm.x)).toBeGreaterThan(.09 + .05 * Math.max(0, build));
  }
});

it('shakes the head from side to side and retains distinct poses after seeking', () => {
  const { draw, forward, snapshot } = performer();
  draw(act('shake-head'), 600);
  const yaw = forward('head').x;
  draw(act('shake-head'), 1000);
  expect(yaw * forward('head').x).toBeLessThan(-.05);
  draw(still);
  const idle = snapshot();
  const poses = ALL_GESTURES.map(id => {
    const frames = [600, 1000, 1300].map(t => { draw(act(id), t); return snapshot(); });
    draw(still);
    expect(snapshot(), id).toEqual(idle);
    return JSON.stringify(frames);
  });
  expect(new Set(poses).size).toBe(ALL_GESTURES.length);
});

it('turns, reaches, bends and jumps without sliding, and returns to idle', () => {
  const { draw, at, forward, snapshot } = performer();
  draw(still);
  const idle = snapshot(), foot = at('rightFoot'), head = at('head');
  for (const id of RIG_MOVES) {
    draw(move(id));
    if (id === 'turn') expect(Math.abs(forward('chest').x)).toBeGreaterThan(.7);
    if (id === 'reach') expect(at('rightHand').z).toBeGreaterThan(.42);
    if (id === 'crouch') expect(at('hips').y).toBeLessThan(.8);
    if (id === 'bow') expect(at('head').z).toBeGreaterThan(head.z + .28);
    if (id === 'recoil') expect(at('head').z).toBeLessThan(head.z - .1);
    if (id === 'jump') expect(at('rightFoot').y).toBeGreaterThan(foot.y + .15);
    else expect(at('rightFoot').distanceTo(foot), id).toBeLessThan(.03);
    draw(still);
    expect(snapshot(), id).toEqual(idle);
  }
  for (const ms of [350, 1600]) {
    draw(move('jump'), ms);
    expect(at('rightFoot').distanceTo(foot)).toBeLessThan(.03);
  }
});

it('keeps fingertips inside a static shot for jumps and portrait gestures', () => {
  for (const [i, timeline, aspect] of [[3, move('jump'), 16/9], [2, act('celebrate'), 9/16], [3, act('point-left'), 9/16]] as const) {
    const starter = STARTERS_3D[i], { person } = starter.character;
    const actor = makePerson(person);
    for (const shot of ['full', 'medium'] as const) {
      const scene = studioScene({ ...starter, room: 'park', shot }, timeline);
      const { eye, look, fov } = camera3DAt(scene, 0, aspect);
      const camera = new PerspectiveCamera(fov, aspect, .05, 50);
      camera.position.set(...eye);
      camera.lookAt(...look);
      camera.updateMatrixWorld();
      expect(camera3DAt(scene, 1000, aspect).eye).toEqual(eye);
      for (let ms = 100; ms < 2000; ms += 100) {
        pose(actor, person.build, timeline, ms, 0);
        actor.root.updateMatrixWorld(true);
        for (const side of ['left', 'right']) for (const f of ['Middle', 'Index']) {
          const tip = actor.bones[side + f + 'Distal'].getWorldPosition(new Vector3()).project(camera);
          expect(Math.abs(tip.x), shot + ' at ' + ms).toBeLessThan(.97);
          expect(tip.y, shot + ' at ' + ms).toBeLessThan(.94);
        }
      }
    }
  }
});

it('stops travel by the start of an in-place move and leaves its destination intact', () => {
  const timeline = move('jump');
  timeline.marks!.body![0].startMs = 700;
  timeline.marks!.body!.unshift({ state: 'walk', startMs: 0, endMs: 700, fromX: .5, toX: .89 });
  const path = movesOf({ x: .5, groundY: .5 }, timeline, { blocks: [], seats: [] });
  expect(path.at(690).gait?.kind).toBe('walk');
  expect(path.at(701).gait).toBeUndefined();
  expect(path.at(701).x).toBeCloseTo(path.at(2001).x);
});

it.each([.1, .2, .4, .55])('lifts to the requested point peak without overshoot and settles by the final frame (%s)', peak => {
  const { draw, at, snapshot } = performer();
  const timeline = act('point-up', peak);
  timeline.durationMs = timeline.marks!.actions[0].endMs = 500;
  const tick = (i: number) => i * 1000 / 30;
  draw(timeline, tick(14));
  const ending = snapshot();
  draw(still, tick(14));
  expect(ending).toEqual(snapshot());
  let previous = -Infinity;
  for (let i = 0; i <= Math.ceil(peak * 15); i++) {
    draw(timeline, tick(i));
    const height = at('rightIndexDistal').y;
    expect(height, 'frame ' + i).toBeGreaterThan(previous - .005);
    previous = height;
  }
  expect(previous).toBeGreaterThan(1.63);
});
