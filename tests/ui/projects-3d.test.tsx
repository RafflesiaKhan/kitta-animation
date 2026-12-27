import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PerformanceEditor } from '../../src/PerformanceEditor';
import { ProjectCharacters } from '../../src/ProjectCharacters';
import { ScenePlayer } from '../../src/ScenePreview';
import { STARTERS_3D } from '../../shared/people3d';
import type { Project } from '../../shared/projects';

// jsdom has no WebGL; the drawing itself is checked in the browser.
vi.mock('../../src/three/Scene3D', () => ({ default: () => null, Portrait3D: () => null, Cast3D: (props: typeof stage) => { stage = props; return null; } }));
let stage: { handles: { name: string }[]; onMove: (i: number, move: object) => void };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const project = { id: 'p', name: 'Show', premise: '', style: '3d', assets: [], episodes: [] } as Project;
const answer = (url: string) => url.endsWith('mac-voices') ? { voices: [{ id: 'Fred', label: 'Fred · en-US' }] }
  : url.endsWith('elevenlabs/voices') ? { voices: [{ id: 'v1', label: 'Rachel (female)' }] } : {};

it('saves a ready-made 3D person with changes and an ElevenLabs voice picked by name', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => answer(url) })));
  const onSave = vi.fn(async () => undefined);
  render(<ProjectCharacters project={project} library={[]} busy={false} onSave={onSave} />);
  fireEvent.click(screen.getByRole('button', { name: 'Walter' }));
  expect((screen.getByLabelText('Character name') as HTMLInputElement).value).toBe('Walter');
  fireEvent.change(screen.getByLabelText(/Body size/), { target: { value: '-0.5' } });
  await screen.findByRole('option', { name: 'Fred · en-US' });
  expect((screen.getByLabelText('Provider') as HTMLSelectElement).value).toBe('mac');
  fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'elevenlabs' } });
  fireEvent.change((await screen.findByRole('option', { name: 'Rachel (female)' })).closest('select')!, { target: { value: 'v1' } });
  fireEvent.click(screen.getByText('Save character'));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect(onSave.mock.calls[0]).toEqual([{ name: 'Walter', anchorY: 1, character: { kind: '3d', person: { ...STARTERS_3D[2].character.person, build: -.5 } },
    voice: { provider: 'elevenlabs', voice: 'v1', engine: '', speaker: '', variability: 'steady' } }, undefined]);
});

it('starts a 3D episode without imported pictures and offers only what 3D can do', () => {
  const characters = STARTERS_3D.slice(0, 3).map((s, i) => ({ id: 'c' + i, name: s.name, anchorY: 1, character: s.character, voice: {} })) as Project['characters'];
  const onSave = vi.fn();
  render(<PerformanceEditor project={{ ...project, characters }} busy={false} onDirty={() => {}} onSave={onSave} onLoad={() => {}} onRender={() => {}} />);
  const options = (label: string) => [...(screen.getByLabelText(label) as HTMLSelectElement).options].map(o => o.text);
  expect(options('Scene background')).toEqual(['Living room', 'Park']);
  expect(options('Insert action')).toEqual(expect.arrayContaining(['walk left', 'sit', 'stand']));
  expect(options('Insert action')).not.toContain('jump');
  expect(options('Insert shot')).toContain('group');
  fireEvent.click(screen.getByText('Try example'));
  fireEvent.click(screen.getByText('Save & preview'));
  expect(onSave.mock.calls[0][0]).toMatchObject({ backgroundAssetId: 'living-room', cast: [{ x: .275 }, { x: .5 }, { x: .725 }] });
});

it('places people and named spots, and a renamed spot keeps working in the script', async () => {
  const characters = STARTERS_3D.slice(0, 2).map((s, i) => ({ id: 'c' + i, name: s.name, anchorY: 1, character: s.character, voice: {} })) as Project['characters'];
  const onSave = vi.fn();
  render(<PerformanceEditor project={{ ...project, characters }} busy={false} onDirty={() => {}} onSave={onSave} onLoad={() => {}} onRender={() => {}} />);
  await waitFor(() => expect(stage?.handles.map(h => h.name)).toEqual(['Milo', 'Ira']));
  act(() => stage.onMove(0, { to: { x: -.4, z: -.8 } })); // onto the sofa
  expect((screen.getByLabelText('Milo starts sitting') as HTMLInputElement).checked).toBe(true);
  act(() => stage.onMove(1, { by: { x: .1, z: 0 } }));
  fireEvent.click(screen.getByText('+ Spot to walk to'));
  fireEvent.change(screen.getByLabelText('Episode script'), { target: { value: '[Ira] [ac: walk to spot 1 @20%] Hi.' } });
  const name = screen.getByLabelText('Spot');
  fireEvent.change(name, { target: { value: 'window' } });
  fireEvent.blur(name);
  expect((screen.getByLabelText('Episode script') as HTMLTextAreaElement).value).toBe('[Ira] [ac: walk to window @20%] Hi.');
  fireEvent.click(screen.getByText('Save & preview'));
  expect(onSave.mock.calls[0][0]).toMatchObject({ spots: [{ name: 'window' }], cast: [{ x: .4, sitting: true }, { x: .638 }] });
});

it('makes a person from a photo or words, showing the price first and what was left out', async () => {
  const offer = { provider: 'openai', model: 'm', available: true, room: .05 }, made = STARTERS_3D[4].character;
  const fetch = vi.fn(async (url: string, options?: RequestInit) => ({ ok: true, status: 200, json: async () => url.endsWith('people3d') ? options?.method ? { character: made, note: 'Kitta has no hats yet.' } : offer : answer(url) }));
  vi.stubGlobal('fetch', fetch);
  const onSave = vi.fn(async () => undefined);
  render(<ProjectCharacters project={project} library={[]} busy={false} onSave={onSave} />);
  fireEvent.click(screen.getByText('+ From a photo or words'));
  await screen.findByText(/estimated \$0.05/);
  fireEvent.change(screen.getByLabelText('What do they look like?'), { target: { value: 'A man in a hat' } });
  fireEvent.click(screen.getByText('Make this person'));
  await screen.findByText('Kitta has no hats yet.');
  expect(JSON.parse(fetch.mock.calls.find(c => c[1]?.method)![1]!.body as string)).toEqual({ description: 'A man in a hat', quote: offer });
  fireEvent.click(screen.getByText('Save character'));
  await waitFor(() => expect(onSave).toHaveBeenCalled());
  expect((onSave.mock.calls[0] as unknown[])[0]).toMatchObject({ character: made });
});

it('plays a saved scene that walks to a named spot', () => {
  const cast = [{ id: 'c0', name: 'Nina', x: .5, scale: 1, groundY: .5, flip: false }];
  const script = { script: '[Nina] [ac: walk to desk] Hi.', cast, spots: [{ name: 'desk', x: .8, groundY: .2 }], spans: [{ startMs: 0, endMs: 900 }], warnings: [] } as never;
  const scene = { space: '3d', title: 'Office', audioId: '', durationMs: 1000, background: 'park', actors: [], shots: [{ startMs: 0, name: 'Wide', zoom: 1, focusX: .5, focusY: .5 }] } as never;
  render(<ScenePlayer scene={scene} audioUrl={null} performance={script} />);
  expect(screen.getByText('Office')).toBeTruthy();
});
