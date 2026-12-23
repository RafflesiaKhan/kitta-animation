import { expect, it } from 'vitest';
import { marksFromDirections, prepareLine } from '../../shared/direction';
import { ACTION_CLIPS } from '../../shared/svg-rig-motion';
import { frameAt } from '../../shared/timeline';
import { parsePerformance, performanceTracks } from '../../shared/performance';
import { STARTERS } from '../../shared/character/starters';
import { RIG_MOVES } from '../../shared/catalog';
import { validateExport } from '../../server/validate';
import type { AnyCharacter } from '../../shared/types';

const cast = ['Mina', 'Rafi'].map((name, i) => ({ id: name, name, x: .3 + .4*i, groundY: .95, scale: 1, flip: false }));
const span = { startMs: 0, endMs: 8000 };
const marks = (s: string) => marksFromDirections([{ ...span, tags: prepareLine(s).tags }], new Map(), 11000);
it.each(RIG_MOVES)('uses the intrinsic %s duration at every position', move => {
  for (const [prefix, suffix, startMs] of [['', 'Hello', 0], ['Yes', 'Now', 4000], ['Hello', '', 8000]] as const) {
    const script = prefix + '[ac: ' + move + ']' + suffix;
    const expected = { startMs, endMs: startMs + ACTION_CLIPS[move].durationMs };
    expect(marks(script).body![0]).toMatchObject(expected);
    const lines = parsePerformance('[Mina] '+prefix+'[ac: '+move+' @'+(startMs/80)+'%]'+suffix, cast);
    expect(performanceTracks(cast, lines, [span], 11000, [], true).tracks[0].marks!.body![0]).toMatchObject(expected);
  }
});
it('cuts even a short jump at the next cue and leaves travel line-based', () => {
  const close = marks('[ac: jump]A[ac: bow]' + 'B'.repeat(19)).body!;
  expect(close[0].endMs).toBe(400);
  expect(close[1].startMs).toBe(400);
  for (const mode of ['walk','run','tiptoe']) expect(marks('[ac: '+mode+' left] Hi').body![0].endMs).toBe(8000);
});
it.each([true, false])('frames a seated face after a speaker change with follow=%s', follow => {
  const lines = parsePerformance('[Mina] [ac: sit] Here.\n[Rafi] Are you ready?\n[Mina] '+(follow?'':'[camera: Mina] ')+'Yes!', cast);
  const spans = lines.map((_, i) => ({ startMs: i*2000, endMs: i*2000+1900 }));
  const { shots } = performanceTracks(cast, lines, spans, 6000, [], follow);
  expect(shots.at(-1)).toMatchObject({ name: 'Mina', startMs: 4000, zoom: 1.65, focusX: .3 });
  expect(shots.at(-1)!.focusY).toBeCloseTo(.95 - .36);
});
it('keeps the full body visible when a seated close-up would span a stand', () => {
  const lines = parsePerformance('[Mina] [ac: sit] Please sit.\n[Mina] [camera: Mina] We should [ac: stand @25%] head out.\n[Mina] Bye.', cast);
  const spans = [{ startMs: 0, endMs: 2000 }, { startMs: 2000, endMs: 6000 }, { startMs: 6000, endMs: 8000 }];
  const { shots } = performanceTracks(cast, lines, spans, 8000, [], false);
  expect(shots.at(-1)?.name).toBe('Wide');
});
it('resolves a saved long jump for the actor now playing it', () => {
  const timeline = JSON.parse(JSON.stringify({ durationMs: 11000, lines: [], cues: [], marks: marks('Yes! [action: jump] We won') }));
  const at = timeline.marks.body[0].startMs + 500;
  const id = '11111111-2222-4333-8444-555555555555';
  const svg = {kind:'svg-rig', id} as AnyCharacter;
  for (const character of [STARTERS.kit, svg, {kind:'art', id}, {kind:'vector', id}, svg] as AnyCharacter[]) {
    const request = validateExport({character, timeline, format:{aspect:'16:9',transparent:false}})!;
    for (const actor of [character, request.character]) {
      const f = frameAt(request.timeline, at, 0, .5, actor);
      if (actor === svg || ('kind' in actor && actor.kind==='svg-rig')) expect(f.body?.action).toBe('jump');
      else expect(f.gesture).toBe('celebrate');
    }
  }
  expect(marks('[ac: jump] Hi').body![0]).not.toHaveProperty('fallback');
  const lines = parsePerformance('[Mina] [action: jump] Yes!', cast);
  expect(performanceTracks(cast, lines, [span], 8000, [], true).tracks[0].marks!.body![0]).toHaveProperty('fallback','celebrate');
});
