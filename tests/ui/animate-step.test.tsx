import { STARTERS_3D } from '../../shared/people3d';
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExportStep } from '../../src/steps/ExportStep';
import { AnimateStep } from '../../src/steps/AnimateStep';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { STARTERS } from '../../shared/character/starters';
import type { Marks, Timeline } from '../../shared/types';
import { marksOf } from '../../shared/marks';
import { parseAction, replaceActions } from '../../shared/actions';
import type { VectorCharacter } from '../../shared/types';

const { name: _n, ...kit } = STARTERS.kit;
const timeline: Timeline = {
  durationMs: 4000,
  cues: [],
  lines: [
    { text: 'one', startMs: 100, endMs: 1000, expression: 'happy', gesture: 'wave' },
    { text: 'two', startMs: 2000, endMs: 3000, expression: 'sad', gesture: 'nod' },
  ],
};

let audio: HTMLAudioElement;
/** The marks after the onMarks edit of the given call, applied to the marks the lines describe. */
const result = (onMarks: { mock: { calls: [(m: Marks) => Marks][] } }, call = 0) => onMarks.mock.calls.at(call)![0](marksOf(timeline));
const setup = (t: Timeline | null = timeline) => {
  const audioRef = createRef<HTMLAudioElement>() as { current: HTMLAudioElement };
  audioRef.current = audio;
  const onMarks = vi.fn<(edit: (m: Marks) => Marks) => void>();
  render(<AnimateStep character={kit} timeline={t} audioUrl={t ? '/api/audio/a' : null} audioRef={audioRef} onMarks={onMarks} />);
  return onMarks;
};

beforeEach(() => {
  audio = document.createElement('audio');
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline')))); // waveform falls back to a flat bar
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('names a deleted action on its removable timeline block and warns before export', () => {
  replaceActions([], ['signal']);
  try {
    const restored = {...timeline, marks:{...marksOf(timeline),actions:[{startMs:0,endMs:1000,gesture:'signal'}]}};
    const edit = setup(restored);
    const block = screen.getByRole('button',{name:/signal.*unavailable/i});
    fireEvent.keyDown(block, {key:'Delete'});
    expect(edit.mock.calls[0][0](restored.marks).actions).toEqual([]);
    cleanup();
    render(<ExportStep character={kit} timeline={restored} audioId="example" />);
    expect(screen.getByRole('alert').textContent).toMatch(/signal.*skip/i);
  } finally { replaceActions([]); }
});

it('greys out an action when the vector character lacks a required capability', () => {
  replaceActions([parseAction({ name: 'body-turn', label: 'Body turn', duration: 1, play: 'once', needs: ['body30'], keys: [{ t: 0, bones: { head: [0, 0, 0] } }] })]);
  const vector: VectorCharacter = { kind: 'vector', id: 'vector-1', name: 'Plain vector', capabilities: ['legs'] };
  setup(timeline);
  cleanup();
  const audioRef = createRef<HTMLAudioElement>() as { current: HTMLAudioElement }; audioRef.current = audio;
  render(<AnimateStep character={vector} timeline={timeline} audioUrl={null} audioRef={audioRef} onMarks={vi.fn()} />);
  const button = screen.getByRole('button', { name: 'Add Body turn' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect(button.getAttribute('title')).toBe('Needs body30, which this character does not have');
  replaceActions([]);
});

it('starts from the lines: script, expression blocks and action clips', () => {
  setup();
  expect(screen.getByTestId('row-script').textContent).toContain('one');
  expect(screen.getByTestId('row-script').textContent).toContain('two');
  expect(screen.getByTestId('row-expression').querySelectorAll('[data-mark]')).toHaveLength(3);
  expect(screen.getByTestId('row-actions').querySelectorAll('[data-mark]')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'sad at 0:02.0' })).toBeTruthy();
});

it('clicking a palette expression adds it at the playhead', () => {
  const onMarks = setup();
  audio.currentTime = 1.5;
  fireEvent.click(screen.getByRole('button', { name: 'Add angry' }));
  expect(result(onMarks).expressions).toContainEqual({ startMs: 1500, expression: 'angry' });
});

it('clicking a palette action adds a clip at the playhead, cut short by the next one', () => {
  const onMarks = setup();
  audio.currentTime = 1.5;
  fireEvent.click(screen.getByRole('button', { name: 'Add shrug' }));
  expect(result(onMarks).actions).toContainEqual({ startMs: 1500, endMs: 2000, gesture: 'shrug' });
});

it('deletes the selected block with the Delete key, but never the first expression', () => {
  const onMarks = setup();
  const sad = screen.getByRole('button', { name: 'sad at 0:02.0' });
  fireEvent.pointerDown(sad, { clientX: 0 });
  fireEvent.keyDown(sad, { key: 'Delete' });
  expect(result(onMarks, -1).expressions.map((e) => e.expression)).toEqual(['neutral', 'happy']);
  const first = screen.getByRole('button', { name: 'neutral at 0:00.0' });
  fireEvent.pointerDown(first, { clientX: 0 });
  const calls = onMarks.mock.calls.length;
  fireEvent.keyDown(first, { key: 'Delete' });
  expect(onMarks.mock.calls.length).toBe(calls);
});

it('dropping an action on the timeline places it where it was dropped', () => {
  const onMarks = setup();
  const row = screen.getByTestId('row-actions');
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 400, top: 0, height: 20, right: 400, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
  const ev = createEvent.drop(row, { dataTransfer: { getData: () => 'action:point', types: ['text/plain'] } });
  Object.defineProperty(ev, 'clientX', { value: 350 }); // jsdom has no DragEvent, so it drops clientX
  fireEvent(row, ev);
  expect(result(onMarks).actions).toContainEqual({ startMs: 3500, endMs: 4000, gesture: 'point' });
});

it('asks for a voiceover first', () => {
  setup(null);
  expect(screen.getByText(/Add a voiceover first/)).toBeTruthy();
});

it('moves a block to where the pointer is released, even with no moves in between', () => {
  const onMarks = setup();
  vi.spyOn(screen.getByTestId('row-expression'), 'getBoundingClientRect').mockReturnValue({ left: 0, width: 400, top: 0, height: 20, right: 400, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
  fireEvent.pointerDown(screen.getByRole('button', { name: 'sad at 0:02.0' }), { clientX: 200 });
  fireEvent.pointerUp(window, { clientX: 100 }); // 100 px of 400 = 1 s earlier
  expect(result(onMarks).expressions[2]).toEqual({ startMs: 1000, expression: 'sad' });
});

it('drags the end of an expression to set how long it lasts', () => {
  const onMarks = setup();
  vi.spyOn(screen.getByTestId('row-expression'), 'getBoundingClientRect').mockReturnValue({ left: 0, width: 400, top: 0, height: 20, right: 400, bottom: 20, x: 0, y: 0, toJSON: () => ({}) });
  expect(screen.queryByTestId('end-expression-0')).toBeNull(); // the first one always holds
  fireEvent.pointerDown(screen.getByTestId('end-expression-1'), { clientX: 200 }); // happy currently runs to 2000 ms
  fireEvent.pointerUp(window, { clientX: 120 }); // 80 px of 400 = 0.8 s shorter
  expect(result(onMarks).expressions[1]).toEqual({ startMs: 100, endMs: 1200, expression: 'happy' });
});

it.each(['svg', '3d'])('sets and resets the full point on the playhead frame without moving a pinned %s block', kind => {
  const rig = { kind: 'svg-rig', id: 'haru', name: 'Haru', packVersion: 1, pack: fixturePack() } as const;
  const marks: Marks = { expressions: [{ startMs: 0, expression: 'neutral' }],
    actions: [{ startMs: 1059, endMs: 1721, gesture: 'point-up', exact: true }] };
  const change = vi.fn<(edit: (m: Marks) => Marks) => void>();
  const draw = (m: Marks) => <AnimateStep character={kind === '3d' ? STARTERS_3D[0].character : rig}
    timeline={{ ...timeline, durationMs: 1721, marks: m }} audioUrl={null}
    audioRef={{ current: audio }} onMarks={change} />;
  const { rerender } = render(draw(marks));
  const block = screen.getByRole('button', { name: /point-up at/i });
  fireEvent.focus(block);
  expect(screen.getByText(/Peak 1.200 s/)).toBeTruthy();
  const align = screen.getByRole('button', { name: 'Set peak at playhead' });
  audio.currentTime = 1.71;
  fireEvent.click(align);
  expect(change).not.toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toMatch(/playhead/i);
  audio.currentTime = 1.275;
  fireEvent.click(align);
  const updated = change.mock.calls[0][0](marks);
  expect(updated.actions[0]).toMatchObject(marks.actions[0]);
  rerender(draw(updated));
  expect(screen.getByText(/Peak 1.267 s/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Reset peak' }));
  expect(change.mock.calls[1][0](updated)).toEqual(marks);
});
