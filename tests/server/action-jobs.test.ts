import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ActionJobs } from '../../server/action-jobs';
import { validateTracks } from '../../shared/action-tracks';
import { actionFor, replaceActions } from '../../shared/actions';
import { prepareLine } from '../../shared/direction';
import { canDraw } from '../../shared/catalog';
import { STARTERS } from '../../shared/character/starters';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { poseRig } from '../../shared/svg-rig-eval';

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
  replaceActions([]);
});
const tracks = [
  {
    part: 'arm-left',
    keys: [
      { at: 0, rotate: 0 },
      { at: 0.5, rotate: 72 },
      { at: 1, rotate: 0 },
    ],
  },
];
const request = { label: 'Signal', prompt: 'signal with one arm', duration: 2, play: 'loop' as const };
const result = (input: unknown) => ({ input, usage: { cost: 0.01 } });
function mockJobs() {
  const root = mkdtempSync(join(tmpdir(), 'kitta-action-'));
  roots.push(root);
  const send = vi.fn();
  const factory = () => ({ send, model: 'fake', provider: 'openai' as const });
  return { root, send, jobs: new ActionJobs(root, factory), restart: () => new ActionJobs(root, factory) };
}
it.each([
  [{ ...tracks[0], part: 'nose' }],
  [{ ...tracks[0], keys: [{ at: 0, rotate: 400 }, { at: 1 }] }],
  [{ ...tracks[0], keys: [{ at: 0 }, { at: 0.8 }, { at: 0.5 }, { at: 1 }] }],
  [{ ...tracks[0], keys: [{ at: 0 }, { at: 1, rotate: 5 }] }],
  [{ ...tracks[0], keys: [{ at: 0, code: 'anything' }, { at: 1 }] }],
  [{ ...tracks[0], keys: Array(200).fill({ at: 0 }) }],
])('rejects invalid keyframes', (bad) => expect(() => validateTracks([bad], 'loop')).toThrow());
it('repairs invalid data, sends images, waits for approval and reuses without further calls', async () => {
  const { jobs, send, root, restart } = mockJobs();
  send
    .mockResolvedValueOnce(result({ tracks: [] }))
    .mockResolvedValueOnce(result({ tracks }))
    .mockResolvedValueOnce(result({ done: true }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('preview'));
  expect(send.mock.calls[2][0].some((b: any) => b.type === 'image' && b.png.length > 100)).toBe(true);
  expect(jobs.get(id).cost).toBeCloseTo(0.03);
  expect(existsSync(join(root, 'signal.json'))).toBe(false);
  const saved = restart();
  saved.approve(id);
  expect(actionFor('signal')?.play).toBe('loop');
  expect(prepareLine('[ac: signal] Hi').tags[0].exact).toEqual({ gesture: 'signal' });
  expect(canDraw(STARTERS.kit).gestures.has('signal')).toBe(false);
  const pack = fixturePack();
  const f = {
    gesture: 'signal',
    gestureProgress: 0.5,
    gestureDurationMs: 2000,
    expression: 'happy' as const,
    mouth: 'C' as const,
    bob: 0,
    blink: false,
  };
  for (const armLength of [0.8, 1.15])
    expect(poseRig(pack, { proportions: { armLength } }, f)).not.toEqual(
      poseRig(pack, { proportions: { armLength } }, { ...f, gesture: 'none' }),
    );
  expect(send).toHaveBeenCalledTimes(3);
  saved.rename(id, 'Greeting');
  expect(actionFor('signal')?.label).toBe('Greeting');
  saved.remove(id);
  expect(actionFor('signal')).toBeUndefined();
});
it('accepts a rendered draft when done repeats the same tracks', async () => {
  const { jobs, send } = mockJobs();
  const repeated = [{ ...tracks[0], keys: tracks[0].keys.map(({ at, rotate }) => ({ rotate, at })) }];
  send.mockResolvedValueOnce(result({ tracks })).mockResolvedValueOnce(result({ done: true, tracks: repeated }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).not.toBe('running'));
  expect(jobs.get(id)).toMatchObject({ status: 'preview', tracks });
  expect(jobs.get(id).error).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(2);
});
it('renders different tracks sent with done before accepting them', async () => {
  const { jobs, send } = mockJobs();
  const corrected = [{ ...tracks[0], part: 'arm-right' }];
  send
    .mockResolvedValueOnce(result({ tracks }))
    .mockResolvedValueOnce(result({ done: true, tracks: corrected }))
    .mockResolvedValueOnce(result({ done: true }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).not.toBe('running'));
  expect(jobs.get(id)).toMatchObject({ status: 'preview', tracks: corrected });
  expect(jobs.get(id).error).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(3);
  expect(JSON.parse(send.mock.calls[2][0][0].text).previous).toEqual(corrected);
  expect(send.mock.calls[2][0][1].type).toBe('image');
});
it('keeps the previous draft for another rendered check after an invalid reply', async () => {
  const { jobs, send } = mockJobs();
  send
    .mockResolvedValueOnce(result({ tracks }))
    .mockResolvedValueOnce(result({ done: true, tracks: [] }))
    .mockResolvedValueOnce(result({ done: true }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).not.toBe('running'));
  expect(jobs.get(id)).toMatchObject({ status: 'preview', tracks });
  expect(jobs.get(id).error).toBeUndefined();
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[2][0][1].type).toBe('image');
});
it('offers a first valid draft on call four for human approval with a warning', async () => {
  const { jobs, send, restart, root } = mockJobs();
  for (let i = 0; i < 3; i++) send.mockResolvedValueOnce(result({ tracks: [] }));
  send.mockResolvedValueOnce(result({ tracks }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).not.toBe('running'));
  const saved = restart();
  expect(saved.get(id)).toMatchObject({ status: 'preview', tracks, error: expect.stringMatching(/AI did not finish checking/i) });
  expect(existsSync(join(root, 'signal.json'))).toBe(false);
  expect(() => saved.resume(id)).toThrow();
  expect(saved.approve(id).status).toBe('approved');
  expect(send).toHaveBeenCalledTimes(4);
});
it('offers the last valid draft when the provider stops during the check', async () => {
  const { jobs, send } = mockJobs();
  send.mockResolvedValueOnce(result({ tracks })).mockRejectedValueOnce(Error('connection interrupted'));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).not.toBe('running'));
  expect(jobs.get(id)).toMatchObject({ status: 'preview', tracks, error: expect.stringMatching(/AI did not finish checking/i) });
  expect(send).toHaveBeenCalledTimes(2);
});
it('limits rounds and forbids built-in names', async () => {
  const { jobs, send } = mockJobs();
  for (const label of ['Jump', 'Wave', 'look down', 'Sit', 'Walk', 'point left'])
    expect(() => jobs.start({ ...request, label })).toThrow();
  send.mockResolvedValue(result({ tracks: [] }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('failed'));
  expect(send).toHaveBeenCalledTimes(4);
  expect(() => jobs.resume(id)).toThrow();
  expect(() => jobs.approve(id)).toThrow();
});
it.each([true, false])('recovers a restart during call four with a valid draft: %s', async (valid) => {
  const { jobs, send, restart } = mockJobs();
  send
    .mockResolvedValueOnce(result({ tracks: [] }))
    .mockResolvedValueOnce(result({ tracks: [] }))
    .mockResolvedValueOnce(result({ tracks: valid ? tracks : [] }))
    .mockImplementationOnce(() => new Promise(() => {}));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(4));
  const saved = restart();
  expect(() => saved.resume(id)).toThrow();
  if (valid) {
    expect(saved.get(id)).toMatchObject({
      status: 'preview', tracks, error: expect.stringMatching(/AI did not finish checking/i),
    });
    expect(saved.approve(id).status).toBe('approved');
  } else {
    expect(saved.get(id).status).toBe('failed');
    expect(() => saved.approve(id)).toThrow();
  }
  expect(send).toHaveBeenCalledTimes(4);
});
it('cancels, recovers interrupted work and resumes after restart', async () => {
  const { jobs, send, restart } = mockJobs();
  send.mockImplementationOnce(() => new Promise(() => {}));
  const { id } = jobs.start(request);
  expect(restart().get(id).status).toBe('paused');
  jobs.cancel(id);
  expect(jobs.get(id).status).toBe('cancelled');
  const next = restart();
  send.mockResolvedValueOnce(result({ tracks })).mockResolvedValueOnce(result({ done: true }));
  next.resume(id);
  await vi.waitFor(() => expect(next.get(id).status).toBe('preview'));
});

import { motionFraming } from '../../shared/types';
import { recordUsage } from '../../server/usage';

it('reserves names before paid calls and cannot resurrect deleted jobs', async () => {
  const { jobs, restart, send } = mockJobs();
  let resolve!: (data: unknown) => void;
  send.mockImplementation(() => new Promise((r) => (resolve = r)));
  const { id } = jobs.start(request);
  expect(() => jobs.start(request)).toThrow();
  expect(() => jobs.start({ ...request, label: 'Pauses' })).toThrow();
  jobs.cancel(id);
  jobs.remove(id);
  resolve(result({ tracks }));
  await new Promise((r) => setTimeout(r, 20));
  expect(restart().list()).toEqual([]);
});
it('counts recorded usage even if the answer is unusable', async () => {
  const { jobs, send } = mockJobs();
  send.mockImplementation(async () => {
    recordUsage({ provider: 'openai', model: 'gpt-5-mini', kind: 'draw', input: 1000, output: 1000 });
    throw Error('invalid response');
  });
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('failed'));
  expect(jobs.get(id).cost).toBeGreaterThan(0);
});
it('frames a saved leg movement without overriding a chosen crop', async () => {
  const { jobs, send } = mockJobs();
  send
    .mockResolvedValueOnce(result({ tracks: [{ ...tracks[0], part: 'leg-right' }] }))
    .mockResolvedValueOnce(result({ done: true }));
  const { id } = jobs.start(request);
  await vi.waitFor(() => expect(jobs.get(id).status).toBe('preview'));
  jobs.approve(id);
  const marks = { expressions: [], actions: [{ gesture: 'signal', startMs: 0, endMs: 2000 }] };
  const actor = { artId: 'demo' };
  expect(motionFraming(actor, marks)).toHaveProperty('framing', 'full');
  expect(motionFraming({ ...actor, framing: 'waist' as const }, marks)).toHaveProperty('framing', 'waist');
});
