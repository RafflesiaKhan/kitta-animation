import { describe, expect, it } from 'vitest';
import { fixtureArt, fixturePack } from '../../shared/svg-rig-fixture';
import { performancePose, placeParts } from '../../shared/svg-rig-eval';
import { assemblePack, GESTURE_CLIPS, solveArm } from '../../shared/svg-rig-motion';
import type { Pt } from '../../shared/svg-rig-measure';

const distance = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const along = (p: Pt, length: number, degrees: number): Pt => ({
  x: p.x - length * Math.sin(degrees * Math.PI / 180),
  y: p.y + length * Math.cos(degrees * Math.PI / 180),
});

describe('two-bone arm reach', () => {
  const shoulder = { x: 25, y: 80 };
  for (const side of ['left', 'right'] as const) {
    it(`hits an elevated target with the ${side} elbow outside`, () => {
      const target = { x: 25, y: -30 };
      const pose = solveArm(shoulder, 80, 65, target, side);
      const elbow = along(shoulder, 80, pose.arm);
      expect(distance(along(elbow, 65, pose.arm + pose.forearm), target)).toBeLessThan(1);
      expect((elbow.x - shoulder.x) * (side === 'left' ? -1 : 1)).toBeGreaterThan(0);
    });
  }
  it('points both segments straight at an unreachable target', () => {
    const pose = solveArm(shoulder, 20, 10, { x: 85, y: 0 }, 'right');
    expect(pose.forearm).toBe(0);
    expect(distance(along(shoulder, 30, pose.arm), { x: 43, y: 56 })).toBeLessThan(0.001);
  });

  for (const scale of [0.7, 1, 1.3]) {
    for (const gesture of ['think', 'facepalm', 'hand-to-chest'] as const) {
      it(`binds ${gesture} to the wrist at arm scale ${scale}`, () => {
        const art = fixtureArt();
        for (const part of art.front.parts.filter(p => /^(forearm|hand)-/.test(p.id))) {
          part.x = (part.x + (scale === 1.3 ? 22 : 0)) * scale;
          part.y *= scale;
        }
        const pack = scale === 1 ? fixturePack() : assemblePack(art, 'human', {
          body: { rotate: 5, x: 12 }, head: { rotate: -8 }, 'forearm-right': { rotate: 15 },
        });
        const view = pack.views.front;
        const rest = placeParts(view, view.rest ?? {});
        const joint = (id: string, parts = rest) => {
          const [, , , , x, y] = parts.find(p => p.id === id)!.matrix;
          return { x, y };
        };
        const shoulder = joint('arm-right'), elbow = joint('forearm-right');
        const upper = distance(shoulder, elbow), fore = distance(elbow, joint('hand-right'));
        const midpoint = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const shoulders = midpoint(shoulder, joint('arm-left')), hips = midpoint(joint('leg-left'), joint('leg-right'));
        const chest = { x: shoulders.x + 0.35 * (hips.x - shoulders.x), y: shoulders.y + 0.35 * (hips.y - shoulders.y) };
        const target = gesture === 'think' ? joint('mouth') : gesture === 'facepalm' ? joint('brow-right') : chest;
        const d = distance(shoulder, target);
        const reach = Math.min(d - 0.45 * fore, upper + fore);
        const expected = { x: shoulder.x + (target.x - shoulder.x) * reach / d, y: shoulder.y + (target.y - shoulder.y) * reach / d };
        const pose = performancePose(pack, view, { expression: 'neutral', gesture, gestureProgress: 0.5, blink: false, mouth: 'X', bob: 0 });
        expect(distance(joint('hand-right', placeParts(view, pose)), expected)).toBeLessThan(1);
        expect(pack.gestures.wave).toEqual(GESTURE_CLIPS.wave);
      });
    }
  }
});

it('keeps the scratch motion around a reachable hold and clamps an unreachable scratch', () => {
  const art = fixtureArt();
  for (const part of art.front.parts.filter(p => /^(forearm|hand)-right$/.test(p.id))) {
    part.x *= 1.5;
    part.y *= 1.5;
  }
  const forearmKeys = (clip: typeof GESTURE_CLIPS['scratch-head']) =>
    clip.tracks.find(track => track.part === 'forearm-right')!.keys;
  const source = forearmKeys(GESTURE_CLIPS['scratch-head']);
  const bound = forearmKeys(assemblePack(art, 'human').gestures['scratch-head']);
  const clamped = forearmKeys(fixturePack().gestures['scratch-head']);
  expect(bound.map(key => key.at)).toEqual(source.map(key => key.at));
  for (let i = 1; i < source.length - 1; i++) {
    expect(bound[i].rotate! - bound[1].rotate!).toBeCloseTo(source[i].rotate! - source[1].rotate!);
    expect(clamped[i].rotate).toBe(clamped[1].rotate);
  }
});

it.each(['body', 'arm-right'])('reaches the world-space think target under nonuniform %s scale', part => {
  const pack = assemblePack(fixtureArt(), 'human', { [part]: { scaleX: 1.5 } });
  const view = pack.views.front;
  const joints = placeParts(view, view.rest!);
  const point = (id: string, parts = joints) => {
    const [, , , , x, y] = parts.find(p => p.id === id)!.matrix;
    return { x, y };
  };
  const mouth = point('mouth'), shoulder = point('arm-right');
  const offset = 0.45 * distance(point('forearm-right'), point('hand-right')) / distance(mouth, shoulder);
  const expected = { x: mouth.x + (shoulder.x - mouth.x) * offset, y: mouth.y + (shoulder.y - mouth.y) * offset };
  const pose = performancePose(pack, view, { expression: 'neutral', gesture: 'think', gestureProgress: 0.5, blink: false, mouth: 'X', bob: 0 });
  expect(distance(point('hand-right', placeParts(view, pose)), expected)).toBeLessThan(1);
});
