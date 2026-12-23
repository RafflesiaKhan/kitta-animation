import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { DEFAULT_COMPOSITION, type Marks, type Timeline } from '../../shared/types';
import * as api from '../../src/api';
import { App } from '../../src/App';
import { AnimateStep } from '../../src/steps/AnimateStep';

vi.mock('../../src/api');
const haru = { id: 'haru', name: 'Haru', kind: 'svg-rig', packVersion: 1, pack: fixturePack() } as const;

beforeEach(() => {
  vi.mocked(api.health).mockResolvedValue({ rhubarb: true, gemini: true });
  vi.mocked(api.listRigCharacters).mockResolvedValue([haru]);
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

async function openScript(rig = false) {
  render(<App />);
  const character = await screen.findByRole('button', { name: 'Haru' });
  if (rig) fireEvent.click(character);
  fireEvent.click(screen.getByRole('button', { name: '2 Voiceover' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Write script' })); });
}

it.each([true, false])('lists the selected character’s script tags (rig: %s)', async (rig) => {
  await openScript(rig);
  const summary = screen.getByText('Script tags');
  fireEvent.click(summary);
  expect(within(summary.parentElement!).getByText(/\[ex: /)).toBeTruthy();
  expect(within(summary.parentElement!).getByText('[ac: id]')).toBeTruthy();
  expect(summary.parentElement!.textContent!.includes('thumbs-up')).toBe(rig);
});

it('warns about unsupported and unknown tags before generating for Kit', async () => {
  await openScript();
  fireEvent.change(screen.getByLabelText('Line text'), { target: { value: '[ac: sit] [ex: furious] [ac: Fly] Hello' } });
  expect(screen.queryByText(/Kit can't sit/)).toBeNull();
  expect(screen.getByText(/Kit can't draw furious/)).toBeTruthy();
  expect(screen.getByText('Line 1: [ac: Fly] is not a known action')).toBeTruthy();
  expect(api.tts).not.toHaveBeenCalled();
});

it('shows warnings from a generated response even without marks', async () => {
  vi.mocked(api.tts).mockResolvedValue({
    audioId: 'test', durationMs: 4000, cues: [], lines: [],
    warnings: ['Line 1: [ac: dance] is not a known action'],
  });
  await openScript();
  fireEvent.change(screen.getByLabelText('Line text'), { target: { value: 'Hello' } });
  fireEvent.click(screen.getByRole('button', { name: 'Generate voice' }));
  expect(await screen.findByText('Line 1: [ac: dance] is not a known action')).toBeTruthy();
});

it('shows effective body destinations, removes marks, and offers the full rig palette', () => {
  const timeline: Timeline = {
    durationMs: 4000, cues: [], lines: [],
    marks: {
      expressions: [{ startMs: 0, expression: 'neutral' }], actions: [],
      body: [
        { startMs: 0, endMs: 1000, state: 'walk', fromX: 0.3, toX: 0.6, by: 0.3 },
        { startMs: 2000, endMs: 4000, state: 'sit', fromX: 0.6, toX: 0.6 },
      ],
    },
  };
  const onMarks = vi.fn<(edit: (m: Marks) => Marks) => void>();
  render(<AnimateStep character={haru} timeline={timeline} audioUrl={null} audioRef={createRef()} onMarks={onMarks} composition={DEFAULT_COMPOSITION} />);
  expect(screen.getByRole('button', { name: 'Add furious' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add thumbs-up' })).toBeTruthy();
  const body = screen.getByTestId('row-body');
  expect(within(body).getByText('sit')).toBeTruthy();
  expect(within(body).getByText('walk → 0.8')).toBeTruthy();
  fireEvent.click(within(body).getByRole('button', { name: 'Remove walk → 0.8' }));
  const withoutWalk = onMarks.mock.calls[0][0](timeline.marks!);
  expect(withoutWalk.body).toEqual([{ startMs: 2000, endMs: 4000, state: 'sit', fromX: 0.5, toX: 0.5 }]);
  fireEvent.click(within(body).getByRole('button', { name: 'Remove sit' }));
  expect(onMarks.mock.calls[1][0](withoutWalk).body).toEqual([]);
});

it('restores a saved studio timeline on remount',async()=>{
  try {
    sessionStorage.setItem('kitta.studio.v1',JSON.stringify({character:haru,audioId:'saved',source:'upload',
      timeline:{durationMs:4000,lines:[],cues:[],marks:{actions:[],expressions:[],body:[{state:'jump',startMs:0,endMs:1000,fromX:.5,toX:.5}]}}}));
    render(<App/>);
    fireEvent.click(screen.getByRole('button',{name:/3 Animate/}));
    expect(within(await screen.findByTestId('row-body')).getByText('jump')).toBeTruthy();
    expect(screen.getByLabelText('Selected body move')).toBeTruthy();
  } finally {sessionStorage.clear()}
});
