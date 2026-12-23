import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SvgRigCharacter } from '../../shared/svg-rig';
import { fixturePack } from '../../shared/svg-rig-fixture';
import type { RigJob, RigModel } from '../../shared/svg-rig-job';
import type { ImageProvider } from '../../shared/types';
import { App } from '../../src/App';

const model: RigModel = { provider: 'anthropic', model: 'draw-test', label: 'Claude Test' };
const job: RigJob = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Haru', description: '',
  provider: model.provider, model: model.model, stage: 'measure', visible: undefined,
  paintFront: 'auto', painter: 'gemini', painted: false, hasOverlay: false,
  viewsDone: [], viewsPlanned: ['front', 'three-quarter-left', 'profile-left', 'back'],
  calls: 1, repairs: 0, input: 0, output: 0, cost: 0, hasCheck: false, hasSheet: false,
  startedAt: '2026-12-02T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z',
};

function setup({ painters = [], jobs = [], characters = [], refresh = 'canonical', libraryAfterResume }: {
  painters?: ImageProvider[];
  jobs?: RigJob[];
  characters?: SvgRigCharacter[];
  refresh?: 'canonical' | 'rejects' | 'omits the new character';
  libraryAfterResume?: (done: RigJob) => SvgRigCharacter[];
} = {}) {
  let published: RigJob | undefined;
  const fetchApi = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/rig-models') return Response.json({ models: [model], painters });
    if (url === '/api/rig-characters') {
      if (published && refresh === 'rejects') throw new Error('Mocked library request failure');
      if (!published || refresh !== 'canonical') return Response.json({ characters });
      if (libraryAfterResume) return Response.json({ characters: libraryAfterResume(published) });
      const made: SvgRigCharacter = {
        id: published.id, name: published.name + ' from library', kind: 'svg-rig', packVersion: 1, pack: fixturePack(),
      };
      return Response.json({ characters: [...characters, made] });
    }
    if (url === '/api/characters/' + job.id + '/rig.json') return Response.json(fixturePack());
    if (url === '/api/rig-jobs') return init?.method === 'POST'
      ? Response.json({ job })
      : Response.json({ jobs });
    if (init?.method === 'POST') {
      const resumed = jobs.find((j) => url === '/api/rig-jobs/' + j.id + '/resume');
      if (resumed) {
        published = { ...resumed, stage: 'done' };
        return Response.json({ job: published });
      }
    }
    return Response.json({}, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchApi);
  render(<App />);
  return fetchApi;
}

const openForm = () => fireEvent.click(screen.getByRole('button', { name: 'Create from reference (SVG)' }));
const uploadReference = () => fireEvent.change(screen.getByLabelText('Reference picture'), {
  target: { files: [new File(['fixture'], 'reference.png', { type: 'image/png' })] },
});
const createRig = () => fireEvent.click(screen.getByRole('button', { name: 'Create SVG character' }));

it('blocks age changes without a painter and explains why', async () => {
  setup();
  openForm();
  await screen.findByRole('option', { name: model.label });
  uploadReference();
  fireEvent.change(screen.getByLabelText('Age group'), { target: { value: 'child' } });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Create SVG character' }).disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toMatch(/paint/i);
});

it('selects Adult for Person and Auto for Robot, with the same choices in the painted form', () => {
  setup();
  fireEvent.click(screen.getByRole('button', { name: 'Create vector character' }));
  fireEvent.click(screen.getByRole('button', { name: 'Person' }));
  expect(screen.getByLabelText<HTMLSelectElement>('Age group').value).toBe('adult');
  fireEvent.click(screen.getByRole('button', { name: 'Robot' }));
  expect(screen.getByLabelText<HTMLSelectElement>('Age group').value).toBe('auto');
  fireEvent.click(screen.getByRole('button', { name: 'Create with AI' }));
  expect(screen.getByLabelText<HTMLSelectElement>('Age group').options.length).toBe(6);
});
const options = () => within(screen.getByRole('combobox', { name: 'Full-body picture' })).getAllByRole<HTMLOptionElement>('option');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('offers the three painting policies and posts the chosen policy and painter', async () => {
  const fetchApi = setup({ painters: ['gemini', 'openai'] });
  openForm();
  await screen.findByRole('option', { name: model.label });
  const mode = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Full-body picture' });
  expect(mode.value).toBe('auto');
  expect(options().map((option) => option.textContent)).toEqual([
    "Auto (paint cropped or posed references)", 'Always paint', 'Never',
  ]);
  expect(options().every((option) => !option.disabled)).toBe(true);
  fireEvent.change(mode, { target: { value: 'always' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Painted by' }), { target: { value: 'openai' } });
  uploadReference();
  createRig();

  await screen.findByRole('heading', { name: 'Creating Haru (SVG)' });
  const request = fetchApi.mock.calls.find(([url, init]) => url === '/api/rig-jobs' && init?.method === 'POST');
  const body = request?.[1]?.body as FormData;
  expect(body.get('paintFront')).toBe('always');
  expect(body.get('painter')).toBe('openai');
  expect((body.get('reference') as File).name).toBe('reference.png');
});

it('allows a drawing without painting when no painter is configured', async () => {
  const fetchApi = setup();
  openForm();
  await screen.findByRole('option', { name: model.label });
  expect(screen.getByText('Add OPENAI_API_KEY or GEMINI_API_KEY to paint a full-body front')).toBeTruthy();
  expect(options().map((option) => option.disabled)).toEqual([true, true, false]);
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Full-body picture' }).value).toBe('never');
  expect(screen.queryByRole('combobox', { name: 'Painted by' })).toBeNull();
  uploadReference();
  createRig();

  await screen.findByRole('heading', { name: 'Creating Haru (SVG)' });
  const request = fetchApi.mock.calls.find(([url, init]) => url === '/api/rig-jobs' && init?.method === 'POST');
  const body = request?.[1]?.body as FormData;
  expect(body.get('paintFront')).toBe('never');
  expect(body.has('painter')).toBe(false);
});

it('shows measuring as active and hides unavailable images', async () => {
  setup({ jobs: [job] });
  await screen.findByRole('heading', { name: 'Creating Haru (SVG)' });
  expect(screen.getByText(/Measuring the body/).classList.contains('active')).toBe(true);
  expect(screen.queryByText(/Full-body front painted/)).toBeNull();
  expect(screen.queryByRole('img', { name: 'Painted full-body front' })).toBeNull();
  expect(screen.queryByRole('img', { name: 'Front drawing overlaid on the measured reference' })).toBeNull();
});

it('shows the painted front and measured overlay when available', async () => {
  setup({ jobs: [{ ...job, stage: 'front', visible: 'to-waist', painted: true, hasOverlay: true }] });
  await screen.findByRole('heading', { name: 'Creating Haru (SVG)' });
  expect(screen.getByText(/Measuring the body/).classList.contains('done')).toBe(true);
  expect(screen.getByText(/Full-body front painted/).classList.contains('done')).toBe(true);
  const pictures = [
    ['Painted full-body front', 'painted.png'],
    ['Front drawing overlaid on the measured reference', 'overlay.png'],
  ];
  for (const [name, file] of pictures) {
    const image = screen.getByRole('img', { name });
    const asset = '/api/rig-jobs/' + job.id + '/' + file + '?v=' + encodeURIComponent(job.updatedAt);
    expect(image.getAttribute('src')).toBe(asset);
    expect(image.closest('a')?.getAttribute('href')).toBe(asset);
  }
});

it('removes a resumed job and selects the character if Resume returns done', async () => {
  setup({ jobs: [{ ...job, stage: 'interrupted' }] });
  await screen.findByRole('heading', { name: 'Stopped: Haru (SVG)' });
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  await waitFor(() => {
    expect(screen.queryByRole('heading', { name: 'Stopped: Haru (SVG)' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Haru from library' }).getAttribute('aria-pressed')).toBe('true');
  });
});

it.each(['rejects', 'omits the new character'] as const)('selects and draws the completed rig when the library refresh %s', async (refresh) => {
  const existing: SvgRigCharacter = {
    id: '00000000-0000-4000-8000-000000000002', name: 'Existing rig',
    kind: 'svg-rig', packVersion: 1, pack: fixturePack(),
  };
  setup({ jobs: [{ ...job, stage: 'interrupted' }], characters: [existing], refresh });
  await screen.findByRole('button', { name: existing.name });
  fireEvent.click(await screen.findByRole('button', { name: 'Resume' }));

  await waitFor(() => {
    expect(screen.queryByRole('heading', { name: 'Stopped: Haru (SVG)' })).toBeNull();
    expect(screen.getByRole('button', { name: job.name }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('stage').querySelector('[data-character="svg-rig"] [data-part]')).toBeTruthy();
  });
  expect(screen.getByRole('button', { name: existing.name })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('retains existing characters and both completed rigs across partial library refreshes', async () => {
  const first: RigJob = { ...job, stage: 'interrupted' };
  const second: RigJob = { ...first, id: '00000000-0000-4000-8000-000000000003', name: 'Mali' };
  const pack = fixturePack();
  const existing: SvgRigCharacter = {
    id: '00000000-0000-4000-8000-000000000002', name: 'Existing rig', kind: 'svg-rig', packVersion: 1, pack,
  };
  setup({
    jobs: [first, second],
    characters: [existing],
    libraryAfterResume(done) {
      const canonical: SvgRigCharacter = {
        id: done.id, name: done.name + ' from library', kind: 'svg-rig', packVersion: 1, pack,
      };
      return done.id === first.id ? [{ ...existing, name: 'Renamed existing rig' }, canonical] : [canonical];
    },
  });

  await screen.findByRole('button', { name: existing.name });
  const firstCard = (await screen.findByRole('heading', { name: 'Stopped: Haru (SVG)' })).parentElement!;
  fireEvent.click(within(firstCard).getByRole('button', { name: 'Resume' }));
  expect((await screen.findByRole('button', { name: 'Haru from library' })).getAttribute('aria-pressed')).toBe('true');

  const secondCard = (await screen.findByRole('heading', { name: 'Stopped: Mali (SVG)' })).parentElement!;
  fireEvent.click(within(secondCard).getByRole('button', { name: 'Resume' }));
  const secondTile = await screen.findByRole('button', { name: 'Mali from library' });
  expect(secondTile.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'Renamed existing rig' })).toBeTruthy();

  const firstTile = screen.getByRole('button', { name: 'Haru from library' });
  fireEvent.click(firstTile);
  expect(firstTile.getAttribute('aria-pressed')).toBe('true');
  expect(secondTile.getAttribute('aria-pressed')).toBe('false');
});
