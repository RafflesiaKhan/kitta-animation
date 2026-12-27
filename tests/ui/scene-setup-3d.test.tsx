import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NewRoom3D } from '../../src/NewRoom3D';
import { useRooms3D } from '../../src/useRooms3D';
import { SceneSetup3D } from '../../src/SceneSetup3D';
import { parsePerformance } from '../../shared/performance';
import { character3DFrom } from '../../shared/people3d';
import type { Project } from '../../shared/projects';

vi.mock('../../src/three/Scene3D', () => ({ Cast3D: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const rooms = { rooms: [], making: [], update: async () => true } as never;
const empty = { id: 'p', name: 'Lesson', premise: '', style: '3d', assets: [], episodes: [] } as Project;
const script = () => (screen.getByLabelText('Script') as HTMLTextAreaElement).value;
const makeButton = () => screen.getByText('Make the scene') as HTMLButtonElement;

/** A small stand-in for the server; the scene fails the first `failures` times. */
function serve(failures = 0) {
  let saved = empty;
  const calls: [string, string, any][] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit = {}) => {
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    if (options.method) calls.push([options.method, url.replace('/api/projects/p/', ''), body]);
    const reply = (json: unknown, status = 200) => ({ ok: status < 400, status, json: async () => json });
    if (url.endsWith('/characters')) return reply(saved = { ...saved, characters: [...saved.characters ?? [], { ...body, character: character3DFrom(body.character), id: 'c' + (saved.characters?.length ?? 0) }] });
    if (url.endsWith('/assets')) return reply(saved = { ...saved, assets: [...saved.assets, { id: 'rec', kind: 'audio', name: 'lesson.wav' } as never] });
    if (url.endsWith('/episodes')) return reply({ id: 'e1', title: body.title });
    if (url.endsWith('/performance')) return failures-- > 0 ? reply({ error: 'Not now' }, 400) : reply(saved);
    return reply({});
  }));
  return { calls, latest: () => saved };
}

it('goes from two people, a background and a recording to a saved scene, without saving anyone twice', async () => {
  const server = serve(1), results: (string | Error)[] = [];
  const page = () => <SceneSetup3D project={server.latest()} rooms={rooms} busy={false} onProject={() => {}}
    onMake={make => void make().then(id => results.push(id), e => results.push(e))} />;
  const { rerender } = render(page());
  expect(makeButton().disabled).toBe(true);
  fireEvent.click(screen.getByText('Use the Spanish lesson sample'));
  // Names typed later change in the script too, even after the box was empty for a moment.
  const names = screen.getAllByLabelText('Name in the script');
  for (const value of ['Nin', '', 'T', 'Teacher']) fireEvent.change(names[0], { target: { value } });
  fireEvent.change(names[1], { target: { value: 'Student' } });
  expect(script()).not.toMatch(/Nina|Milo/);
  expect(script()).toContain('[react: Student, nod @80%]');
  fireEvent.click(screen.getByText('Park'));
  fireEvent.change(screen.getByLabelText('Voiceover file'), { target: { files: [new File(['x'], 'lesson.wav', { type: 'audio/wav' })] } });

  fireEvent.click(makeButton());
  await waitFor(() => expect(results).toHaveLength(1));
  expect(results[0]).toBeInstanceOf(Error);
  rerender(page());
  fireEvent.click(makeButton());
  await waitFor(() => expect(results[1]).toBe('e1'));

  expect(server.calls.map(([method, url]) => method + ' ' + url)).toEqual(['POST characters', 'POST characters', 'POST assets', 'POST episodes', 'PUT episodes/e1/performance', 'PUT episodes/e1/performance']);
  const { input } = server.calls.at(-1)![2];
  expect(input).toMatchObject({ source: 'recording', recordingId: 'rec', backgroundAssetId: 'park', cast: [{ id: 'c0', name: 'Teacher' }, { id: 'c1', name: 'Student' }] });
  expect(parsePerformance(input.script, input.cast)).toHaveLength(9);
});

it('shows as many people as asked for', () => {
  serve();
  render(<SceneSetup3D project={empty} rooms={rooms} busy={false} onProject={() => {}} onMake={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: '4' }));
  expect(screen.getAllByLabelText('Name in the script').map(x => (x as HTMLInputElement).value)).toEqual(['Nina', 'Milo', 'Ira', 'Rohan']);
  fireEvent.click(screen.getByRole('button', { name: '1' }));
  expect(screen.getAllByLabelText('Name in the script')).toHaveLength(1);
  expect(screen.queryByText('Use the Spanish lesson sample')).toBeNull();
});

it('imports the script from a text file', async () => {
  serve();
  render(<SceneSetup3D project={empty} rooms={rooms} busy={false} onProject={() => {}} onMake={() => {}} />);
  fireEvent.change(screen.getByLabelText('Import .txt'), { target: { files: [new File(['[Nina] Hello\r\n[Milo] Hi'], 'script.txt', { type: 'text/plain' })] } });
  await waitFor(() => expect(script()).toBe('[Nina] Hello\n[Milo] Hi'));
});

it('turns on Create background when Settings saves a key in another tab', async () => {
  const offer = { provider: 'openai', model: 'm', available: false, theme: 0, room: .4 };
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ rooms: [], making: [], offer: { ...offer } }) })));
  const Page = () => <NewRoom3D library={useRooms3D(true)} />;
  render(<Page />);
  fireEvent.click(screen.getByText('+ New background'));
  fireEvent.change(screen.getByLabelText('Background name'), { target: { value: 'Office' } });
  fireEvent.change(screen.getByLabelText('Describe the place'), { target: { value: 'A desk' } });
  await screen.findByText(/Add your OpenAI key/);
  offer.available = true;
  window.dispatchEvent(new StorageEvent('storage', { key: 'kitta.settings.changed' }));
  await waitFor(() => expect((screen.getByText('Create background') as HTMLButtonElement).disabled).toBe(false));
  expect((screen.getByLabelText('Describe the place') as HTMLTextAreaElement).value).toBe('A desk');
});
