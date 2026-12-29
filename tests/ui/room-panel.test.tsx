import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { BackgroundPanel } from '../../src/BackgroundPanel';
import { STARTERS } from '../../shared/character/starters';
import { DEFAULT_COMPOSITION } from '../../shared/types';

afterEach(cleanup);
vi.mock('../../src/api', () => ({
  listBackgrounds: async () => [{ id: 'test', name: 'Meeting', floorLine: 930 }],
  roomLibrary: async () => ({
    jobs: [],
    themes: [],
    offer: { available: false, model: 'other', room: null, theme: null },
  }),
  uploadBackground: async () => {
    throw new Error('Unsupported picture');
  },
}));

it.each(['waist', 'full'] as const)('places only a full-body starter when selecting a room (%s)', async (framing) => {
  const onComposition = vi.fn();
  render(
    <BackgroundPanel
      character={{ ...STARTERS.kit, framing }}
      onComposition={onComposition}
      composition={{ ...DEFAULT_COMPOSITION, background: { kind: 'picture', id: '' } }}
    />,
  );
  fireEvent.click(await screen.findByText('Meeting'));
  expect(onComposition.mock.calls[0][0].placement.bottom).toBeCloseTo(
    framing === 'full' ? 1 - 930 / 1080 - (0.8 * 60) / 1450 : 0,
  );
});
it('shows upload failures and Settings guidance', async () => {
  render(
    <BackgroundPanel
      character={STARTERS.kit}
      onComposition={() => {}}
      composition={{ ...DEFAULT_COMPOSITION, background: { kind: 'picture', id: '' } }}
    />,
  );
  fireEvent.change(screen.getByLabelText('Upload picture'), { target: { files: [new File(['bad'], 'bad.png')] } });
  expect(await screen.findByText('Unsupported picture')).toBeTruthy();
  expect(await screen.findByText(/Settings/)).toBeTruthy();
});

it('uses export pixel dimensions for picture timelines without changing authored animation', async () => {
  const { Preview } = await import('../../src/Preview');
  const { StudioFrame } = await import('../../shared/StudioFrame');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { frameAt } = await import('../../shared/timeline');
  const timeline = {
    durationMs: 1000, cues: [],
    lines: [{ text: 'Hello', startMs: 0, endMs: 1000, expression: 'happy' as const, gesture: 'wave' }],
  };
  const composition = { ...DEFAULT_COMPOSITION, background: { kind: 'picture' as const, id: 'test' } };
  vi.useFakeTimers();
  try {
    const { container } = render(<Preview character={STARTERS.kit} timeline={timeline} audioUrl="/a.wav" composition={composition} />);
    for (const ms of [0, 100, 300, 700]) {
      container.querySelector('audio')!.currentTime = ms / 1000;
      act(() => { vi.advanceTimersByTime(50); });
      const expected = renderToStaticMarkup(<StudioFrame character={STARTERS.kit} frame={frameAt(timeline, ms)}
        width={1920} height={1080} {...composition} picture="/api/backgrounds/test" />);
      expect(container.querySelector('[data-part=studio-frame]')!.outerHTML === expected).toBe(true);
    }
  } finally { vi.useRealTimers(); }
  expect(timeline).not.toHaveProperty('marks');
});

it('requires the final preview image to load before approval', async () => {
  const api = await import('../../src/api');
  vi.spyOn(api, 'roomLibrary').mockResolvedValueOnce({
    themes: [],
    offer: { available: true, provider: 'openai', model: 'test', room: 0, theme: 0 },
    jobs: [
      {
        id: 'room',
        provider: 'openai',
        model: 'test',
        name: 'Desk',
        description: '',
        status: 'preview',
        cost: 0,
        rounds: 4,
        hasImage: true,
      },
    ],
  });
  render(
    <BackgroundPanel
      character={STARTERS.kit}
      onComposition={() => {}}
      composition={{ ...DEFAULT_COMPOSITION, background: { kind: 'picture', id: '' } }}
    />,
  );
  const image = await screen.findByAltText('Desk draft');
  const approve = screen.getByText('Approve') as HTMLButtonElement;
  expect(approve.disabled).toBe(true);
  expect(image.getAttribute('src')).toContain('preview');
  fireEvent.load(image);
  expect(approve.disabled).toBe(false);
  vi.restoreAllMocks();
});

it('renders a plain stage without requesting an empty picture URL',async()=>{
  const {Preview}=await import('../../src/Preview');
  const view=render(<Preview character={STARTERS.kit} timeline={null} audioUrl={null}
    composition={{...DEFAULT_COMPOSITION,background:{kind:'picture',id:''}}}/>);
  expect(view.container.querySelector('image[href="/api/backgrounds/"]')).toBeNull();
});

it('reports a deleted cut without remounting Preview', async () => {
  const {Preview} = await import('../../src/Preview');
  render(<Preview character={STARTERS.kit} timeline={{durationMs:1000, cues:[], lines:[],
    scenes:[{startMs:0, id:'desk', name:'Personal desk'}]}} audioUrl={null}/>);
  fireEvent(window, new CustomEvent('kitta:background-deleted', {detail:'desk'}));
  expect(await screen.findByText(/Personal desk.*is missing/)).toBeTruthy();
});
