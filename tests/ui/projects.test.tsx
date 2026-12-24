import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Projects } from '../../src/Projects';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function savedProject(id: string, script: string) {
  const cast = [{ id: 'm', name: 'Mina', x: .5, scale: .8, groundY: 1, flip: false }];
  const performance = { script, cast, source: 'voices', backgroundAssetId: 'a', recordingId: '', narratorId: '',
    followSpeaker: false, spans: [{ startMs: 0, endMs: 1000 }], warnings: [], audioKey: 'key' };
  return { id: 'p', name: 'Story', style: 'svg', assets: [{ id: 'a', kind: 'svg', name: 'Set' }],
    characters: [{ ...cast[0], voice: 'coral', character: 'old' }],
    episodes: [{ id: 'e', title: 'Lunch', projectScene: { id, performance } }] };
}

async function openSaved(project: ReturnType<typeof savedProject>) {
  const scene = { title: 'Preview', durationMs: 1000, background: '', actors: [],
    shots: [{ startMs: 0, name: 'Wide', zoom: 1, focusX: .5, focusY: .5 }] };
  const fetch = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'PUT') return { ok: false, status: 409, json: async () => ({ error: 'Changed' }) };
    const body = url.endsWith('/scene') ? { scene, audioUrl: null } : url.endsWith('/projects') ? [project] : project;
    return { ok: true, status: 200, json: async () => body };
  });
  vi.stubGlobal('fetch', fetch);
  render(<Projects />);
  fireEvent.click(await screen.findByRole('button', { name: /Story/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Episodes' }));
  fireEvent.click(await screen.findByRole('button', { name: /Lunch.*Saved scene/ }));
  await screen.findByText('Preview');
  return fetch;
}

it.each(['voice', 'character'] as const)('allows rebuilding after a %s change with no script edits', async field => {
  const project = savedProject('old', 'Hello');
  project.characters[0][field] = 'new';
  await openSaved(project);
  expect(screen.getByText('Generate voices & save').matches(':disabled')).toBe(false);
});

it('fetches a fresh project on episode open and after a 409 preserves the draft until explicit save', async () => {
  const project = savedProject('old', 'Hello');
  const fetch = await openSaved(project);
  expect.soft(fetch.mock.calls.filter(([url]) => url === '/api/projects/p')).toHaveLength(2);
  const script = () => screen.getByLabelText('Episode script') as HTMLTextAreaElement;
  const save = () => fireEvent.click(screen.getByText('Generate voices & save'));
  const writes = () => fetch.mock.calls.filter(([, options]) => options?.method === 'PUT');
  fireEvent.change(script(), { target: { value: 'My draft' } });
  save();
  await screen.findByText('Changed');
  fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => savedProject('new', 'Other draft') });
  fireEvent.click(screen.getByRole('button', { name: /Load latest/i }));
  await screen.findByTitle('Other draft');
  expect(script().value).toBe('My draft');
  expect(writes()).toHaveLength(1);
  fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => savedProject('final', 'My draft') });
  save();
  await screen.findByTitle('My draft');
  expect(JSON.parse(String(writes()[1][1]?.body))).toMatchObject({ revision: 'new', input: { script: 'My draft' } });
});

it('directs a new episode, retimes a cue and preserves the script when saving fails', async () => {
  const project = { id: 'p', name: 'Story', style: 'svg', assets: [{ id: 'a', name: 'Set', kind: 'svg' }],
    characters: [{ id: 'c', name: 'Mina' }, { id: 'r', name: 'Rafi' }], episodes: [{ id: 'e', title: 'Lunch' }] };
  const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => [project] })
    .mockResolvedValueOnce({ ok: true, json: async () => project })
    .mockResolvedValueOnce({ ok: true, json: async () => project })
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Could not save' }) });
  vi.stubGlobal('fetch', fetch);
  render(<Projects />);
  fireEvent.click(await screen.findByRole('button', { name: /Story/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Episodes' }));
  fireEvent.click(await screen.findByRole('button', { name: /Lunch.*Open episode/ }));
  fireEvent.click(await screen.findByText('Try example'));
  fireEvent.click(screen.getByText('Adjust cue timing'));
  fireEvent.change(screen.getByLabelText(/1 · Rafi · happy/), { target: { value: '75' } });
  fireEvent.click(screen.getByText('Save & preview'));
  await screen.findByText('Could not save');
  const script = (screen.getByLabelText('Episode script') as HTMLTextAreaElement).value;
  expect(script).toContain('[react: Rafi, happy @75%]');
  expect(fetch.mock.calls[3][0]).toBe('/api/projects/p/episodes/e/performance');
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toMatchObject({ revision: null, input: { script, source: 'silent' } });
});

it('creates and reopens a project, imports media, and opens its saved episode', async () => {
  const asset = { id: 'image', kind: 'image', name: 'frame.png', mime: 'image/png' };
  const projectScene = { id: 'scene' };
  const episode = { id: 'e', title: 'Pilot' };
  const project = { id: 'p', name: 'First series', premise: 'A market mystery', style: 'svg', assets: [], episodes: [] };
  const populated = { ...project, assets: [asset], episodes: [{ ...episode, projectScene }] };
  const scene = { title: 'The Missing Mango', audioId: 'audio', durationMs: 100, background: '', actors: [], shots: [{ startMs: 0, name: 'Wide', zoom: 1, focusX: 0.5, focusY: 0.5 }] };
  const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => [] })
    .mockResolvedValueOnce({ ok: true, json: async () => project })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...project, assets: [asset] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => episode })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...populated, episodes: [episode] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => projectScene })
    .mockRejectedValueOnce(new Error('Network down'))
    .mockResolvedValueOnce({ ok: true, json: async () => [populated] })
    .mockResolvedValueOnce({ ok: true, json: async () => populated })
    .mockResolvedValueOnce({ ok: true, json: async () => populated })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ scene, audioUrl: '/api/projects/p/assets/audio' }) });
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url === '/api/backgrounds') return Promise.resolve({ ok: true, json: async () => ({ backgrounds: [] }) });
    if (url === '/api/rooms') return Promise.resolve({ ok: true, json: async () => ({ jobs: [], themes: [] }) });
    return fetch(url, init);
  });
  const view = render(<Projects />);
  expect(screen.getByRole('link', { name: 'Character Studio' }).getAttribute('href')).toBe('/');
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: project.name } });
  fireEvent.change(screen.getByLabelText('Series premise'), { target: { value: project.premise } });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Create project' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
  await screen.findByRole('heading', { name: project.name });
  fireEvent.click(screen.getByRole('button', { name: 'Assets' }));
  const file = new File(['fixture'], 'frame.png', { type: 'image/png' });
  const input = screen.getByLabelText('Image, SVG or audio');
  fireEvent.change(input, { target: { files: [file] } });
  fireEvent.submit(input.closest('form')!);
  await screen.findByRole('link', { name: asset.name });
  expect(fetch.mock.calls[2][0]).toBe('/api/projects/p/assets');
  fireEvent.click(screen.getByRole('button', { name: 'Episodes' }));
  fireEvent.change(screen.getByLabelText('Episode title'), { target: { value: 'Pilot' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create episode' }));
  fireEvent.click(await screen.findByRole('button', { name: /Pilot.*Open episode/ }));
  const save = await screen.findByRole('button', { name: 'Save first scene' }) as HTMLButtonElement;
  await waitFor(() => expect(save.disabled).toBe(false));
  fireEvent.click(save);
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Back to episodes' }));
  expect(screen.getByRole('button', { name: /Pilot.*Saved scene/ })).toBeTruthy();
  view.unmount();
  const reopened = render(<Projects />);
  fireEvent.click(await screen.findByRole('button', { name: /First series/ }));
  await screen.findByRole('heading', { name: project.name });
  fireEvent.click(screen.getByRole('button', { name: 'Assets' }));
  expect(screen.getByRole('link', { name: asset.name })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Episodes' }));
  fireEvent.click(screen.getByRole('button', { name: /Pilot.*Saved scene/ }));
  await screen.findByText(scene.title);
  expect(reopened.container.querySelector('audio')?.getAttribute('src')).toBe('/api/projects/p/assets/audio');
});

it.each(['svg', 'ai'] as const)('offers only matching character choices in a %s project', async style => {
  const project = { id: 'p', name: 'Cast test', premise: '', style, assets: [], episodes: [] };
  const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => [project] })
    .mockResolvedValueOnce({ ok: true, json: async () => project })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ characters: [{ id: 'art', name: 'Max', kind: 'art', images: {} }] }) });
  vi.stubGlobal('fetch', fetch);
  render(<Projects />);
  fireEvent.click(await screen.findByRole('button', { name: /Cast test/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Characters' }));
  if (style === 'svg') {
    expect(screen.getByRole('button', { name: 'Kit' })).toBeTruthy();
    // the painted (AI) library is not loaded; the reference-made SVG characters are
    const urls = fetch.mock.calls.map(call => String(call[0]));
    expect(urls).not.toContain('/api/characters');
    expect(urls).toContain('/api/rig-characters');
    expect(screen.getByRole('button', { name: 'Create from reference (SVG)' })).toBeTruthy();
  } else {
    expect(await screen.findByRole('button', { name: 'Max' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Kit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create from reference (SVG)' })).toBeNull();
  }
  expect(screen.queryByRole('button', { name: 'Create with AI' })).toBeNull();
});

it('defaults a new scene ground to the stage bottom', async () => {
  const project = { id: 'p', name: 'Ground test', premise: '', style: 'svg', assets: [{ id: 'a', name: 'Set', kind: 'svg' }],
    characters: [{ id: 'c', name: 'Kit' }], episodes: [{ id: 'e', title: 'Wide' }] };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true, json: async () => [project] })
    .mockResolvedValue({ ok: true, json: async () => project }));
  render(<Projects />);
  fireEvent.click(await screen.findByRole('button', { name: /Ground test/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Episodes' }));
  fireEvent.click(await screen.findByRole('button', { name: /Wide.*Open episode/ }));
  expect((await screen.findByLabelText('Stage ground position') as HTMLInputElement).value).toBe('1');
});
