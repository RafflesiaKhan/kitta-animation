import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioFrame } from '../../shared/StudioFrame';
import { FPS, frameAt, frameCount } from '../../shared/timeline';
import { fixturePack } from '../../shared/svg-rig-fixture';
import type { SvgRigCharacter } from '../../shared/svg-rig';
import { Preview } from '../../src/Preview';
import { STARTERS } from '../../shared/character/starters';
import type { Timeline } from '../../shared/types';

const { name: _n, ...kit } = STARTERS.kit;
const timeline: Timeline = {
  durationMs: 1000,
  cues: [{ startMs: 0, endMs: 400, shape: 'X' }, { startMs: 400, endMs: 800, shape: 'C' }, { startMs: 800, endMs: 1000, shape: 'X' }],
  lines: [{ text: '', startMs: 0, endMs: 1000, expression: 'neutral', gesture: 'none' }],
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('draws the mouth shape of the cue at audio.currentTime', () => {
  const { container } = render(<Preview character={kit} timeline={timeline} audioUrl="/a.wav" />);
  const audio = container.querySelector('audio')!;
  audio.currentTime = 0.5;
  act(() => { vi.advanceTimersByTime(50); });
  expect(container.querySelector('[data-part=mouth]')!.getAttribute('data-shape')).toBe('C');
  audio.currentTime = 0.1;
  act(() => { vi.advanceTimersByTime(50); });
  expect(container.querySelector('[data-part=mouth]')!.getAttribute('data-shape')).toBe('X');
});

it('idles with a closed mouth when there is no timeline', () => {
  const { container } = render(<Preview character={kit} timeline={null} audioUrl={null} />);
  act(() => { vi.advanceTimersByTime(50); });
  expect(container.querySelector('[data-part=mouth]')!.getAttribute('data-shape')).toBe('X');
  expect(container.querySelector('audio')).toBeNull();
});

it('keeps blinking/breathing on the wall clock while the audio is paused', () => {
  const { container } = render(<Preview character={kit} timeline={timeline} audioUrl="/a.wav" />);
  const bob = () => container.querySelector('[data-part=character]')!.getAttribute('transform');
  act(() => { vi.advanceTimersByTime(50); });
  const first = bob();
  act(() => { vi.advanceTimersByTime(600); });
  expect(bob()).not.toBe(first);
});

it('marks portrait previews so export layouts can constrain their height', () => {
  const { container } = render(<Preview character={kit} timeline={timeline} audioUrl={null} aspect="9:16" />);
  expect(container.querySelector('[data-testid=stage]')?.className).toContain('portrait');
});

it('matches export placement and pose at a paused scrub and the last encoded seated frame', () => {
  const character: SvgRigCharacter = { kind: 'svg-rig', id: 'haru', name: 'Haru', packVersion: 1, pack: fixturePack(), framing: 'full' };
  const directed: Timeline = { durationMs: 3000, cues: [], lines: [], marks: { expressions: [], actions: [], body: [
    { startMs: 515, endMs: 1000, state: 'walk', fromX: 0.5, toX: 0.8, by: 0.3 },
    { startMs: 1000, endMs: 3000, state: 'sit', fromX: 0.8, toX: 0.8 },
  ] } };
  const composition = { placement: { x: 0.25, bottom: 0.1, scale: 0.9, flip: true }, background: { kind: 'transparent' as const } };
  const { container } = render(<Preview character={character} timeline={directed} composition={composition} audioUrl="/a.wav" />);
  const audio = container.querySelector('audio')!;
  const seek = (ms: number) => {
    audio.currentTime = ms / 1000;
    act(() => { vi.advanceTimersByTime(50); });
    return container.querySelector('[data-part=studio-frame]')!.outerHTML;
  };
  const exported = (ms: number) => renderToStaticMarkup(<StudioFrame character={character} frame={frameAt(directed, ms, 0, 0.25)}
    width={1920} height={1080} {...composition} />);
  expect(seek(514) === exported(500)).toBe(true);
  expect(seek(516) === exported(500)).toBe(true);
  expect(seek(534) === exported(16 * 1000 / FPS)).toBe(true);
  expect(seek(516) === exported(500)).toBe(true);
  act(() => { vi.advanceTimersByTime(700); });
  expect(container.querySelector('[data-part=studio-frame]')!.outerHTML === exported(500)).toBe(true);
  expect(seek(3000) === exported((frameCount(3000) - 1) * 1000 / FPS)).toBe(true);
  expect(seek(500) === exported(500)).toBe(true);
});
