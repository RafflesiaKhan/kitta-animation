import { expect, it } from 'vitest';
import { marksFromDirections, prepareLine } from '../../shared/direction';
import { frameAt } from '../../shared/timeline';
import { parsePerformance, performanceTracks } from '../../shared/performance';
import { canDraw } from '../../shared/catalog';
import { STARTERS } from '../../shared/character/starters';
import { validateExport } from '../../server/validate';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { poseRig } from '../../shared/svg-rig-eval';

const rig = {
  kind: 'svg-rig' as const,
  id: '11111111-2222-4333-8444-555555555555',
  name: 'Haru',
  framing: 'full' as const,
  packVersion: 1,
  pack: fixturePack(),
};
const cast = [{ id: 'one', name: 'Haru', x: 0.5, scale: 1, groundY: 1, flip: false }];
it.each(['turn', 'reach', 'crouch', 'jump', 'bow', 'recoil'])('runs %s on a body lane in both script flows', (move) => {
  const line = '[ac: ' + move + '] Look at that!';
  const span = { startMs: 0, endMs: 1600 };
  const marks = marksFromDirections([{ ...span, tags: prepareLine(line).tags }], new Map(), 1600);
  expect(marks.body?.[0]?.state).toBe(move);
  const projects = performanceTracks(cast, parsePerformance('[Haru] ' + line, cast), [span], 1600, [], false).tracks[0];
  const timeline = JSON.parse(JSON.stringify({ lines: [], durationMs: 1600, cues: [], marks }));
  expect(validateExport({ character: rig, timeline, format: { aspect: '16:9', transparent: false } })).toBeTruthy();
  const actual = frameAt(timeline, 720);
  expect(actual.body?.action).toBe(move);
  expect(frameAt(projects, 720).body).toEqual(actual.body);
  expect(poseRig(rig.pack, rig, actual)).not.toEqual(poseRig(rig.pack, rig, { ...actual, body: undefined }));
  expect([...canDraw(STARTERS.kit).body]).not.toContain(move);
});

it('widens a speaker shot for a jump', () => {
  const lines = parsePerformance('[Haru] [ac: jump] Look!', cast);
  expect(performanceTracks(cast, lines, [{ startMs: 0, endMs: 1600 }], 1600, [], true).shots[0].zoom).toBe(1);
});

it.each([0.82, 1, 1.12])('plants the crouch and jump landings and dips the head on a bow at leg scale %s', (legLength) => {
  const partY = (action: 'crouch' | 'jump' | 'bow', progress: number, id = 'foot-left') =>
    poseRig(rig.pack, { proportions: { legLength } }, {
      expression: 'neutral', gesture: 'none', gestureProgress: 0, blink: false, bob: 0, mouth: 'X',
      body: { action, progress, durationMs: 1200 },
    }).find(p => p.id === id)!.matrix[5];
  const ground = partY('crouch', 0);
  expect(partY('crouch', .5)).toBeCloseTo(ground);
  expect(partY('crouch', .5, 'body')).toBeGreaterThan(partY('crouch', 0, 'body') + 50);
  expect(partY('jump', .2)).toBeCloseTo(ground);
  expect(partY('jump', .8)).toBeCloseTo(ground);
  expect(partY('jump', .45)).toBeLessThan(ground - 90);
  expect(partY('bow', .5, 'head')).toBeGreaterThan(partY('bow', 0, 'head') + 95);
  expect(partY('bow', .5)).toBeCloseTo(ground);
});
