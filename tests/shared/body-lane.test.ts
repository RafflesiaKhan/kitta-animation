import { describe, expect, it } from 'vitest';
import { marksFromDirections, prepareLine, splitScript, type Match } from '../../shared/direction';
import { frameAt } from '../../shared/timeline';
import type { Marks, Timeline } from '../../shared/types';

const line = (text: string, startMs: number, endMs: number) => ({ startMs, endMs, tags: prepareLine(text).tags });
const timeline = (marks: Marks, durationMs: number): Timeline => ({ marks, durationMs, lines: [], cues: [] });
const noMatches = new Map<string, Match>();

it('preserves complete legacy frames before, during and after a hand-placed gesture', () => {
  const old: Timeline = {
    durationMs: 2000, lines: [], cues: [{ startMs: 100, endMs: 800, shape: 'D' }],
    marks: {
      expressions: [{ startMs: 0, expression: 'happy' }, { startMs: 1000, expression: 'sad' }],
      actions: [{ startMs: 100, endMs: 1000, gesture: 'wave' }],
    },
  };
  expect([0, 400, 1100].map(ms => frameAt(old, ms))).toMatchInlineSnapshot(`
    [
      {
        "beat": 0,
        "blend": 0,
        "blink": false,
        "bob": 0,
        "browLift": 0,
        "expression": "happy",
        "fromExpression": "neutral",
        "gesture": "none",
        "gestureDurationMs": undefined,
        "gestureProgress": 0,
        "glance": 0,
        "mouth": "X",
        "nod": 0,
        "sway": 3.073890275007943,
        "talk": 0.2592592592592593,
        "tilt": 0.8250624610313256,
        "timeMs": 0,
      },
      {
        "beat": 0.324802937047835,
        "blend": 1,
        "blink": false,
        "bob": 1.4862896509547885,
        "browLift": 0.41700960219478744,
        "expression": "happy",
        "fromExpression": "neutral",
        "gesture": "wave",
        "gestureDurationMs": 900,
        "gestureProgress": 0.3333333333333333,
        "glance": 0,
        "mouth": "D",
        "nod": 0.1377314814814815,
        "sway": 3.7956234456136593,
        "talk": 1,
        "tilt": 0.6391013730415749,
        "timeMs": 400,
      },
      {
        "beat": 0,
        "blend": 0.3520000000000001,
        "blink": false,
        "bob": 1.4862896509547885,
        "browLift": 0,
        "expression": "sad",
        "fromExpression": "happy",
        "gesture": "none",
        "gestureDurationMs": undefined,
        "gestureProgress": 0,
        "glance": 0,
        "mouth": "X",
        "nod": 0,
        "sway": 2.454604680634872,
        "talk": 0,
        "tilt": -0.7544806865061493,
        "timeMs": 1100,
      },
    ]
  `);
});

describe('directed body and gesture lanes', () => {
  it('plays the shop script with facial expressions and gestures over body motion', () => {
    const marks = marksFromDirections([
      line("[ex: happy] Hi everyone! [ac: wave] Today I'll show you the shop.", 0, 3000),
      line('[ac: walk right] Over here we keep the sweets, [ac: explain] fresh every morning.', 3200, 7200),
      line('[ac: sit] [ex: thinking] Now, let me tell you a secret… [ac: stand]', 7400, 11000),
    ], noMatches, 13000);
    expect(marks.body).toEqual([
      { startMs: 3200, endMs: 7200, state: 'walk', fromX: 0.5, toX: 0.8, by: 0.3 },
      { startMs: 7400, endMs: 12200, state: 'sit', fromX: 0.8, toX: 0.8 },
    ]);
    const t = timeline(marks, 13000);
    expect(frameAt(t, 0)).toMatchObject({ expression: 'happy', blend: 1 });
    expect(frameAt(t, 1500)).toMatchObject({ gesture: 'wave', exactGesture: true });
    expect(frameAt(t, 5200)).toMatchObject({ stageX: 0.65, facing: 'right', body: { action: 'walk', progress: 0.5, durationMs: 4000 } });
    expect(frameAt(t, 6200)).toMatchObject({ body: { action: 'walk' }, gesture: 'explain' });
    expect(frameAt(t, 8000)).toMatchObject({ body: { action: 'sit-down', progress: 0.5, durationMs: 1200 } });
    expect(frameAt(t, 9000)).toMatchObject({ expression: 'thinking', body: { action: 'seated' }, stageX: 0.8 });
    expect(frameAt(t, 11600)).toMatchObject({ body: { action: 'stand-up', progress: 0.5, durationMs: 1200 } });
    expect(frameAt(t, 12200).body).toBeUndefined();
    expect(frameAt(t, 7200).facing).toBeUndefined();
  });

  it.each([[400, 400], [299, 0], [600, 600], [900, 600]])('uses the available tail of %i ms for a trailing walk', (tail, length) => {
    const marks = marksFromDirections([line('Done. [ac: walk right]', 0, 1000)], noMatches, 1000 + tail);
    expect(marks.body).toEqual(length ? [{ startMs: 1000, endMs: 1000 + length, state: 'walk', fromX: 0.5, toX: 0.8, by: 0.3 }] : []);
  });

  it('moves from the last clamped position using absolute targets and the supplied placement', () => {
    const marks = marksFromDirections([
      line('[ac: walk right] one', 100, 1000), line('[ac: walk right] two', 1100, 2000),
      line('[ac: walk right] three', 2100, 3000), line('[ac: tiptoe left] four', 3100, 4000),
      line('[ac: run to left] five', 4100, 5000),
    ], noMatches, 5300, 0.4);
    const lane = marks.body!;
    expect(lane.map(m => m.fromX)).toEqual([0.4, 0.7, 0.9, 0.9, lane[3].toX]);
    expect(lane[3].toX).toBeCloseTo(0.6);
    const t = timeline(marks, 5300);
    expect(frameAt(t, 50, 0, 0.35).stageX).toBe(0.35);
    expect(frameAt(t, 4050).stageX).toBeCloseTo(0.6);
    expect(frameAt(t, 4200)).toMatchObject({ facing: 'left', body: { action: 'run' } });
    expect(frameAt(t, 5050).stageX).toBe(0.2);
  });

  it('gets up before walking even without a stand tag', () => {
    const marks = marksFromDirections([
      line('[ac: sit] Take a seat.', 0, 2800), line('[ac: walk left] Come along.', 3000, 5200),
    ], noMatches, 5500);
    expect(marks.body).toEqual([
      { startMs: 0, endMs: 4200, state: 'sit', fromX: 0.5, toX: 0.5 },
      { startMs: 4200, endMs: 5200, state: 'walk', fromX: 0.5, toX: 0.2, by: -0.3 },
    ]);
    const t = timeline(marks, 5500);
    expect(frameAt(t, 3000).body?.action).toBe('stand-up');
    expect(frameAt(t, 4200)).toMatchObject({ facing: 'left', body: { action: 'walk' } });
  });

  it('extends short walks to 600 ms and delays a conflicting body tag', () => {
    const marks = marksFromDirections([line('[ac: walk left] a [ac: sit] b', 0, 300)], noMatches, 3000);
    expect(marks.body).toEqual([
      { startMs: 0, endMs: 600, state: 'walk', fromX: 0.5, toX: 0.2, by: -0.3 },
      { startMs: 600, endMs: 3000, state: 'sit', fromX: 0.2, toX: 0.2 },
    ]);
    expect(frameAt(timeline(marks, 3000), 2980).body?.action).toBe('seated');
  });

  it('sits at the edited placement and walks right by 0.3 from there', () => {
    const marks = marksFromDirections([line('[ac: sit] Wait.', 0, 2500), line('[ac: walk right] Go.', 3000, 5400)], noMatches, 5600);
    const t = timeline(marks, 5600);
    for (const ms of [2000, 3600, 4200]) expect(frameAt(t, ms, 0, 0.3).stageX).toBe(0.3);
    expect(frameAt(t, 4800, 0, 0.3).stageX).toBeCloseTo(0.45);
    expect(frameAt(t, 5400, 0, 0.3).stageX).toBe(0.6);
  });

  it('recomputes relative travel and held sit positions from the edited start, keeping absolute targets fixed', () => {
    const marks = marksFromDirections([
      line('[ac: walk right] First.', 0, 1000), line('[ac: run right] Again.', 1000, 2000),
      line('[ac: tiptoe left] Back.', 2000, 3000), line('[ac: sit] Sit here.', 3000, 6000),
      line('[ac: run to left] Meet me.', 6000, 8400),
    ], noMatches, 9000);
    expect(marks.body!.map(m => m.by)).toEqual([0.3, 0.3, -0.3, undefined, undefined]);
    const t = timeline(marks, 9000);
    const frame = (ms: number) => frameAt(t, ms, 0, 0.85);
    expect(frame(500).facing).toBe('right');
    expect(frame(500).stageX).toBeCloseTo(0.875);
    expect(frame(1000).stageX).toBe(0.9);
    expect(frame(1500).stageX).toBe(0.9);
    expect(frame(2500).stageX).toBeCloseTo(0.75);
    expect(frame(4800).body?.action).toBe('seated');
    expect(frame(4800).stageX).toBeCloseTo(0.6);
    expect(frame(7000).stageX).toBeCloseTo(0.6);
    expect(frame(7800).stageX).toBeCloseTo(0.4);
    expect(frame(8500).stageX).toBe(0.2);
  });

  it('retains absolute destinations for saved travel marks without relative intent', () => {
    const t = timeline({ expressions: [], actions: [], body: [
      { startMs: 0, endMs: 1000, state: 'walk', fromX: 0.5, toX: 0.8 },
    ] }, 1500);
    expect(frameAt(t, 500, 0, 0.3).stageX).toBeCloseTo(0.55);
    expect(frameAt(t, 1000, 0, 0.3).stageX).toBe(0.8);
  });

  it('stands during a final 1200 ms silent tail', () => {
    const marks = marksFromDirections([line('[ac: sit] Sit here. [ac: stand]', 0, 3000)], noMatches, 4200);
    expect(frameAt(timeline(marks, 4200), 3600).body).toMatchObject({ action: 'stand-up', progress: 0.5 });
  });

  it('places a wrapped trailing thumbs-up at the next spoken line after the gap', () => {
    const parts = splitScript('Word '.repeat(97) + '[ac: thumbs up] hello.');
    expect(parts).toEqual(['Word '.repeat(97) + '[ac: thumbs up]', 'hello.']);
    const marks = marksFromDirections([line(parts[0], 0, 1000), line(parts[1], 1450, 2600)], noMatches, 2600);
    expect(marks.actions).toEqual([{ gesture: 'thumbs-up', exact: true, startMs: 1450, endMs: 2600 }]);
  });

  it('uses the next line span when a trailing tag moves to its start', () => {
    const marks = marksFromDirections([line('Move. [ac: run right]', 0, 1000), line('Go ahead.', 1500, 3200)], noMatches, 4000);
    expect(marks.body).toEqual([{ startMs: 1500, endMs: 3200, state: 'run', fromX: 0.5, toX: 0.8, by: 0.3 }]);
  });

  it('clips exact gestures at the next gesture or audio end, skipping unknown short tags', () => {
    const matches = new Map<string, Match>([['action:nod', 'point'], ['action:wavee', 'wave']]);
    const marks = marksFromDirections([line('[ac: wave] first', 0, 500), line('[action: nod] next', 600, 1300), line('[ac: wavee] end', 1300, 1500)], matches, 1500);
    expect(marks.actions).toEqual([
      { startMs: 0, endMs: 600, gesture: 'wave', exact: true },
      { startMs: 600, endMs: 1500, gesture: 'nod', exact: true },
    ]);
    expect(marks.body).toEqual([]);
  });

  it('preserves overlapping free-wording behavior and omits the body lane for legacy scripts', () => {
    const matches = new Map<string, Match>([['action:waves hello', 'wave'], ['action:nods gently', 'nod']]);
    const marks = marksFromDirections([line('[action: waves hello] hi', 0, 500), line('[action: nods gently] next', 700, 1600)], matches, 2600);
    expect(marks.actions).toEqual([{ startMs: 0, endMs: 2000, gesture: 'wave' }]);
    expect(marks).not.toHaveProperty('body');
  });
});
