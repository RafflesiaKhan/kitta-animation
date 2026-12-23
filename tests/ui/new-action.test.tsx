import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { STARTERS } from '../../shared/character/starters';
import { NewAction } from '../../src/steps/NewAction';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('shows estimated calls before requesting a draft, with the play mode and duration', async () => {
  const send = vi
    .fn()
    .mockResolvedValue({
      ok: true,
      json: async () => ({ jobs: [], offer: { available: true, model: 'fake', estimate: 0.03 } }),
    });
  vi.stubGlobal('fetch', send);
  render(<NewAction character={STARTERS.kit} refresh={() => {}} />);
  fireEvent.click(screen.getByText('+ New action'));
  expect(await screen.findByText(/up to 4/)).toBeTruthy();
  expect(screen.getByText(/\$0.0600/)).toBeTruthy();
  expect(send.mock.calls.every((c) => !c[1])).toBe(true);
  for (const [label, value] of [
    ['Action name', 'Signal'],
    ['Describe the move', 'Raise an arm'],
    ['Playback', 'hold'],
    ['Seconds', '3'],
  ])
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByText('Generate draft'));
  expect(JSON.parse(send.mock.calls.find((c) => c[1])![1].body)).toMatchObject({
    label: 'Signal',
    play: 'hold',
    duration: 3,
  });
});
