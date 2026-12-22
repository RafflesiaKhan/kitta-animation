import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { motionFraming } from '../../shared/types';
import { STARTERS } from '../../shared/character/starters';
import { stageFrame, StudioFrame } from '../../shared/StudioFrame';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { frameAt } from '../../shared/timeline';
import { poseRig } from '../../shared/svg-rig-eval';
import { canDraw } from '../../shared/catalog';
import type { Timeline, AnyCharacter } from '../../shared/types';

const pack = fixturePack();
const rig = { kind: 'svg-rig' as const, id: 'public', name: 'Haru', packVersion: 1, pack };
const timeline: Timeline = {
  durationMs: 6000,
  lines: [],
  cues: [],
  marks: {
    actions: [],
    expressions: [],
    body: [
      { state: 'walk', startMs: 0, endMs: 2400, fromX: 0.25, toX: 0.75 },
      { state: 'sit', startMs: 2400, endMs: 6000, fromX: 0.75, toX: 0.75 },
    ],
  },
};
function draw(c: AnyCharacter, ms: number) {
  return renderToStaticMarkup(
    createElement(StudioFrame, {
      character: c,
      frame: frameAt(timeline, ms, 0, 0.25),
      width: 1600,
      height: 1000,
      placement: { x: 0.25, bottom: 0, scale: 1, flip: false },
      background: { kind: 'transparent' },
    }),
  );
}

it('frames new movement and entrances without changing an explicit waist crop or old config', () => {
  expect(motionFraming(rig, timeline.marks)).toHaveProperty('framing', 'full');
  expect(motionFraming({ ...STARTERS.kit, walkIn: true })).toHaveProperty('framing', 'full');
  expect(motionFraming({ ...rig, framing: 'waist' }, timeline.marks).framing).toBe('waist');
  expect(motionFraming(rig)).toBe(rig);
});
it.each([STARTERS.kit, STARTERS.ira, rig])('seats $name with a stool and allows explicit waist framing', (c) => {
  expect(canDraw(c).body.has('sit')).toBe(true);
  expect(draw({ ...c, framing: 'full' }, 4100)).toContain('data-part="stool"');
  expect(draw({ ...c, framing: 'waist' }, 1100)).not.toEqual(draw({ ...c, framing: 'full' }, 1100));
});
it.each([0.82, 1, 1.12])('keeps the support ankle on stage for leg scale %s', (legLength) => {
  const pos = (ms: number) => {
    const frame = stageFrame(frameAt(timeline, ms, 0, 0.25), 1600, 800);
    const m = poseRig(pack, { framing: 'full', proportions: { legLength } }, frame).find(
      (p) => p.id === 'foot-left',
    )!.matrix;
    return [frame.stageX! * 1600 + m[4] * 0.8, m[5] * 0.8];
  };
  const [x, y] = pos(40);
  for (const ms of [65, 90, 120, 145]) {
    const [a, b] = pos(ms);
    expect(Math.abs(a - x)).toBeLessThan(0.25);
    expect(Math.abs(b - y)).toBeLessThan(0.25);
  }
});
it('keeps full length shins and horizontal thighs while seated', () => {
  const parts = poseRig(pack, {}, frameAt(timeline, 4200, 0, 0.25));
  const [a, b, c, d] = parts.find((p) => p.id === 'leg-right')!.matrix;
  expect(Math.hypot(c, d)).toBeCloseTo(1);
  expect(Math.abs(b)).toBeGreaterThan(0.85);
  expect(Math.hypot(a, b)).toBeCloseTo(1);
});
it('keeps the emotion visible during speech', () => {
  const face = (expression: 'happy' | 'furious') =>
    poseRig(
      pack,
      {},
      {
        expression,
        mouth: 'C',
        gesture: 'none',
        gestureProgress: 0,
        blink: false,
        bob: 0,
      },
    ).find((p) => p.id === 'mouth')!.matrix;
  expect(face('happy').slice(0, 4)).not.toEqual(face('furious').slice(0, 4));
});
