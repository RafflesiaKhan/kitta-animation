import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { STARTERS } from '../../shared/character/starters';
import { isDeletedAction, replaceActions } from '../../shared/actions';
import { NewAction } from '../../src/steps/NewAction';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('keeps the approved deletion visible while the library refresh is pending', async () => {
  const job = {id:'test',name:'signal',label:'Signal',status:'approved',cost:0,rounds:2,play:'once',duration:1};
  let deleted = false;
  const send = vi.fn(async (_url, init) => {
    if (init?.method === 'POST') deleted = true;
    return {ok:true,json:async()=>({jobs:deleted ? [] : [job]})};
  });
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('confirm',()=>true);
  replaceActions([]);
  try {
    render(<NewAction character={STARTERS.kit} refresh={()=>{}}/>);
    fireEvent.click(screen.getByText('+ New action'));
    fireEvent.click(await screen.findByText('Delete'));
    await vi.waitFor(()=>expect(screen.queryByText('Delete')).toBeNull());
    expect(isDeletedAction('signal')).toBe(true);
  } finally { replaceActions([]); }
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
