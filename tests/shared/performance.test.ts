import { expect, it } from 'vitest';
import { parsePerformance, performanceTracks, recordingSpans } from '../../shared/performance';
import { frameAt } from '../../shared/timeline';

const cast = ['Mina', 'রাফি'].map((name, i) => ({ id: String(i), name, x: .3 + .4 * i, scale: .8, groundY: 1, flip: false }));
const spans = [{ startMs: 0, endMs: 1200 }, { startMs: 1450, endMs: 2600 }];
const cues = [{ startMs: 0, endMs: 2300, shape: 'A' as const }];

for (const follow of [false, true]) {
  it.each(['walk left', 'walk right', 'run left', 'run right'])(
    'uses a wide shot for %s with ' + (follow ? 'speaker tracking' : 'a named camera'), movement => {
      const actor = movement.endsWith('left') ? cast[1] : cast[0];
      const camera = follow ? '' : '[camera: ' + actor.name + ']';
      const lines = parsePerformance('[' + actor.name + '] ' + camera + ' [ac: ' + movement + '] This is great', cast);
      const { shots } = performanceTracks(cast, lines, [spans[0]], 1200, [], follow);
      expect(shots).toEqual([{ name: 'Wide', startMs: 0, zoom: 1, focusX: .5, focusY: .5 }]);
    });
}

it('widens an inherited close-up when the actor starts moving on the next line', () => {
  const lines = parsePerformance('[Mina] [camera: Mina] Wait.\n[Mina] [ac: walk right] Coming!', cast);
  const { shots } = performanceTracks(cast, lines, spans, 2600, [], false);
  expect(shots.map(s => s.name)).toEqual(['Mina', 'Wide']);
});

it('separates dialogue from listener direction, even across a cue spanning both speakers', () => {
  const script = '[Mina] [ac: walk right] Hi [react: রাফি, sad] there!\n[camera: রাফি]\n[রাফি]\n[ex: happy] দারুণ!';
  const lines = parsePerformance(script, cast);
  expect(lines.map(l => l.text)).toEqual(['Hi there!', 'দারুণ!']);
  const { tracks, shots } = performanceTracks(cast, lines, spans, 2600, cues, false);
  expect(tracks[0].cues).toEqual([{ startMs: 0, endMs: 1200, shape: 'A' }]);
  expect(tracks[1].cues).toEqual([{ startMs: 1450, endMs: 2300, shape: 'A' }]);
  expect(frameAt(tracks[1], 1000)).toMatchObject({ mouth: 'X', expression: 'sad' });
  expect(frameAt(tracks[1], 1900)).toMatchObject({ mouth: 'A', expression: 'happy' });
  expect(tracks[0].marks?.body?.[0].toX).toBeCloseTo(.6);
  expect(shots[1]).toMatchObject({ startMs: 1450, name: 'রাফি' });
});

it('keeps actors silent under narration and retimes a manually placed reaction', () => {
  const lines = parsePerformance('[Narrator] [react: Mina, wave @50%] Everyone gathered.', cast);
  for (const endMs of [2000, 4000]) {
    const { tracks } = performanceTracks(cast, lines, [{ startMs: 0, endMs }], endMs, cues, true);
    expect(tracks.every(t => !t.cues.length && !t.lines.length)).toBe(true);
    expect(tracks[0].marks?.actions[0].startMs).toBe(endMs / 2);
  }
});

it('supports explicit recording boundaries, and reports malformed direction before generating', () => {
  const lines = parsePerformance('[Mina] Hi\n[রাফি] [at: 1.45] Good!', cast);
  expect(recordingSpans(lines, 2600)[1]).toEqual(spans[1]);
  expect(() => recordingSpans(lines, 1400)).toThrow();
  for (const text of ['[Missing] Hi', '[Mina] [ac: nope] Hi', '[Mina] Hello [bad', '[Mina] [ex: happy]', '[Mina] [react: Nobody, sad] Hello', '[Mina] [camera: Missing] Hi']) {
    expect(() => parsePerformance(text, cast)).toThrow();
  }
});

it('starts recorded lines at the pauses, and keeps the starts someone typed', () => {
  const cast = ['Ana', 'Ben'].map(id => ({ id, name: id, x: .5, scale: 1, groundY: 1, flip: false }));
  // Ana pauses inside her first line; Ben's answer is short.
  const speech = [[200, 2000], [2300, 4200], [5000, 5600], [6400, 9000]].map(([startMs, endMs]) => ({ startMs, endMs }));
  const script = '[Ana] Let us try this next phrase together, nice and slow, please.\n[Ben] Okay then.\n[Ana] Perfect, your accent was really very good today.';
  expect(recordingSpans(parsePerformance(script, cast), 9500, speech).map(s => s.startMs)).toEqual([0, 4920, 6320]);
  const typed = recordingSpans(parsePerformance(script.replace('[Ben]', '[Ben] [at: 4.5]'), cast), 9500, speech);
  expect(typed.map(s => s.startMs)).toEqual([0, 4500, 6320]);
  // One long stretch of speech says nothing about turns, so it falls back to the length of each line.
  expect(recordingSpans(parsePerformance(script, cast), 9500, [{ startMs: 0, endMs: 9500 }])).toEqual(recordingSpans(parsePerformance(script, cast), 9500));
});
