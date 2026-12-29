import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { Projects } from '../../src/Projects';
import { VoiceFields } from '../../src/VoiceFields';
import * as api from '../../src/api';
import type { Studio3D } from '../../shared/studio3d';
import type { Room3D } from '../../shared/rooms3d';
import type { Timeline } from '../../shared/types';

vi.mock('../../src/smallPicture', () => ({ smallPicture: async () => 'data:image/jpeg;base64,small' }));
vi.mock('../../src/three/look', () => ({ pictureOf: () => 'data:image/jpeg;base64,room' }));
vi.mock('../../src/api');
// jsdom has no WebGL; the drawing itself is checked in the browser.
let shown: { studio: Studio3D; rooms: Room3D[]; timeline: Timeline | null } | undefined;
vi.mock('../../src/three/Scene3D', () => ({ default: () => null, Portrait3D: () => null, Cast3D: () => null, LiveScene3D: (props: NonNullable<typeof shown>) => { shown = props; return null; } }));
vi.mock('../../src/three/thumbs', () => ({ thumbs: () => ['data:,'] }));
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); shown = undefined; });
afterEach(() => { cleanup(); vi.resetAllMocks(); localStorage.clear(); });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

it('switches the same person between 2D and 3D and remembers the choice', async () => {
  const page = render(<App />);
  expect(pressed('2D')).toBe('true');
  click('Milo');
  click('3D');
  expect(pressed('Milo')).toBe('true');
  expect((await screen.findByTestId('stage')).dataset.starter).toBe('3d:Milo');
  expect(screen.queryByText('Create with AI')).toBeNull();
  fireEvent.change(screen.getByLabelText(/Body size/), { target: { value: '0.5' } });
  click('2D');
  expect(screen.getByTestId('stage').dataset.starter).toBe('milo');
  click('3D');
  await vi.waitFor(() => expect(shown!.studio.character.person.build).toBe(.5)); // changes survive a look at 2D
  click('Ira');
  expect(pressed('Ira')).toBe('true');
  expect(screen.getByTestId('stage').dataset.starter).toBe('3d:Ira');
  expect(shown!.studio.name).toBe('Ira');
  click('Walter'); // has no 2D version
  expect(shown!.studio.name).toBe('Walter');
  click('Ira');
  click('2D');
  expect(screen.getByTestId('stage').dataset.starter).toBe('ira');
  click('3D');
  page.unmount();
  render(<App />);
  expect(pressed('3D')).toBe('true');
});

it('offers only what 3D can do in every step, and walks and sits in 3D', async () => {
  const body = [{ startMs: 0, endMs: 500, state: 'walk', fromX: .5, toX: .8 }];
  sessionStorage.setItem('kitta.studio.v1', JSON.stringify({ character: { starter: 'kit' }, audioId: 'a', source: 'upload',
    timeline: { durationMs: 3000, cues: [], lines: [], scenes: [{ id: 'mine', name: 'My room', startMs: 0 }], marks: { expressions: [{ startMs: 0, expression: 'neutral' }], actions: [], body } } }));
  localStorage.setItem('kitta.space', '3d');
  render(<App />);
  await vi.waitFor(() => expect(shown).toBeTruthy());
  click('3 Animate');
  expect(screen.getByRole('button', { name: 'Park' })).toBeTruthy();
  expect(screen.getByLabelText('Add walk')).toBeTruthy();
  for (const id of ['jump', 'thinking', 'point-up', 'shake-head', 'clap', 'namaste', 'furious'])
    expect(screen.getByLabelText('Add ' + id)).toBeTruthy();
  expect(screen.queryByTestId('row-scenes')).toBeNull();
  click(/^Add wave/i);
  click('Park');
  expect(shown!.timeline!.marks).toEqual({ expressions: [{ startMs: 0, expression: 'neutral' }], actions: [expect.objectContaining({ gesture: 'wave' })], body });
  expect(shown!.studio.room).toBe('park');
  fireEvent.click(screen.getByLabelText(/starts sitting/));
  expect(shown!.studio.place).toEqual({ x: .5, groundY: .5, sitting: true });
  click('Living room');
  expect(shown!.studio.place).toBeUndefined(); // the furniture is elsewhere there
  const saved = JSON.parse(sessionStorage.getItem('kitta.studio.v1')!);
  expect(saved.timeline.marks.body).toEqual(body);
  expect(saved.timeline.scenes).toHaveLength(1);
  click('4 Export');
  expect(screen.queryByText('WebM')).toBeNull();
  click(/^Circle/);
  click(/^MOV/);
  expect(screen.getByText('MOV')).toBeTruthy();
  expect(screen.getByTestId('stage').className).toContain('circle');
  expect(screen.queryByText(/Transparent background/)).toBeNull();
  expect((screen.getByRole('button', { name: 'Export video' }) as HTMLButtonElement).disabled).toBe(false);
});

it('creates and lists projects for the chosen side', async () => {
  const project = (id: string, name: string, style: string) => ({ id, name, premise: '', style, assets: [], episodes: [] });
  vi.mocked(api.listProjects).mockResolvedValue([project('1', 'Flat show', 'svg'), project('2', 'Deep show', '3d')] as never);
  vi.mocked(api.createProject).mockResolvedValue(project('3', 'New', '3d') as never);
  render(<Projects />);
  await screen.findByText(/Flat show/);
  expect(screen.queryByText(/Deep show/)).toBeNull();
  click('3D');
  expect(screen.getByText(/Deep show/)).toBeTruthy();
  expect(screen.queryByText(/Flat show/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'New' } });
  await act(async () => click('Create project'));
  expect(api.createProject).toHaveBeenCalledWith({ name: 'New', premise: '', style: '3d' });
  await act(async () => click('2D'));
  expect(screen.getByText(/Flat show/)).toBeTruthy(); // an open 3D project closes
});

it('loads the ElevenLabs voices after the key is added in another tab', async () => {
  vi.mocked(api.macVoices).mockResolvedValue([]);
  vi.mocked(api.elevenVoices).mockResolvedValueOnce(null).mockResolvedValue([{ id: 'v1', label: 'Rachel (female)', kind: 'default' }]);
  const { container } = render(<VoiceFields preferMac={false} />);
  fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'elevenlabs' } });
  expect(await screen.findByText(/add a working key/)).toBeTruthy();
  fireEvent.focus(window);
  await screen.findByRole('option', { name: 'Rachel (female)' });
  expect(within(container).queryByText(/add a working key/)).toBeNull();
});

const offer = { available: true, provider: 'openai', model: 'test-model', room: .3, theme: .04 };
const shop: Room3D = { id: 'room3d-1', name: 'Coffee shop', floor: '#aa8866', wall: '#ffeedd', shapes: [] };

it('makes a 3D background in Animate and switches to it when it is ready', async () => {
  localStorage.setItem('kitta.space', '3d');
  vi.mocked(api.rooms3D).mockResolvedValue({ rooms: [], making: [], offer });
  vi.mocked(api.updateRooms3D).mockResolvedValue({ rooms: [], making: [{ id: shop.id, name: shop.name }], offer, started: shop.id });
  render(<App />);
  click('3 Animate');
  click('+ New background');
  await screen.findByText(/estimated \$0.30/);
  fireEvent.change(screen.getByLabelText('Background name'), { target: { value: 'Coffee shop' } });
  fireEvent.change(screen.getByLabelText('Describe the place'), { target: { value: 'Cosy' } });
  await act(async () => click('Create background'));
  expect(api.updateRooms3D).toHaveBeenCalledWith({ op: 'create', name: 'Coffee shop', description: 'Cosy', quote: offer });
  expect(screen.getByText(/Building…/)).toBeTruthy();
  vi.mocked(api.rooms3D).mockResolvedValue({ rooms: [shop], making: [], offer });
  fireEvent.focus(window);
  await vi.waitFor(() => expect(shown!.studio.room).toBe(shop.id));
  expect(shown!.rooms).toEqual([shop]);
  expect(pressed('Coffee shop')).toBe('true');
});

it('sends a reference picture with the request, and shows AI the room it made', async () => {
  localStorage.setItem('kitta.space', '3d');
  const { shapes, floor, wall } = shop, draft = { floor, wall, shapes };
  vi.mocked(api.rooms3D).mockResolvedValue({ rooms: [], making: [], offer });
  vi.mocked(api.updateRooms3D).mockResolvedValue({ rooms: [], making: [{ id: shop.id, name: shop.name, look: 5, draft }], offer, started: shop.id });
  render(<App />);
  click('3 Animate');
  click('+ New background');
  await screen.findByText(/estimated \$0.30/);
  fireEvent.change(screen.getByLabelText('Background name'), { target: { value: 'Coffee shop' } });
  const make = screen.getByRole('button', { name: 'Create background' }) as HTMLButtonElement;
  expect(make.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Reference picture (optional)'), { target: { files: [new File(['x'], 'office.jpg', { type: 'image/jpeg' })] } });
  await screen.findByAltText('Your reference');
  expect(make.disabled).toBe(false); // the picture is enough
  await act(async () => { fireEvent.click(make); });
  expect(api.updateRooms3D).toHaveBeenCalledWith(expect.objectContaining({ op: 'create', picture: 'data:image/jpeg;base64,small' }));
  expect(screen.getByText(/AI is checking how it looks/)).toBeTruthy();
  await vi.waitFor(() => expect(api.updateRooms3D).toHaveBeenCalledWith({ op: 'look', id: shop.id, look: 5, picture: 'data:image/jpeg;base64,room' }));
  expect(vi.mocked(api.updateRooms3D).mock.calls.filter(([body]) => (body as { op: string }).op === 'look')).toHaveLength(1);
});

it('always lists the voice providers and says how to set one up', async () => {
  vi.mocked(api.health).mockResolvedValue({ rhubarb: true, gemini: false, ttsProviders: [] });
  vi.mocked(api.elevenVoices).mockResolvedValue([{ id: 'v1', label: 'Rachel', kind: 'default' }]);
  render(<App />);
  click('2 Voiceover');
  click('Write script');
  const by = screen.getByLabelText('Voice by') as HTMLSelectElement;
  await vi.waitFor(() => expect([...by.options].map(o => o.text)).toEqual(['Gemini · not set up', 'OpenAI · not set up', 'ElevenLabs · not set up', 'VoiceStudio (local) · not set up']));
  fireEvent.change(by, { target: { value: 'openai' } });
  expect((screen.getByLabelText('Voice') as HTMLSelectElement).options.length).toBeGreaterThan(5);
  fireEvent.change(by, { target: { value: 'elevenlabs' } });
  expect(screen.getByText(/add your ElevenLabs key/)).toBeTruthy();
  expect(api.elevenVoices).not.toHaveBeenCalled();
  vi.mocked(api.health).mockResolvedValue({ rhubarb: true, gemini: false, ttsProviders: ['elevenlabs'] });
  fireEvent.focus(window);
  await screen.findAllByRole('option', { name: 'Rachel' });
  expect(by.value).toBe('elevenlabs');
});

it('opens the 2D background maker from any background choice', async () => {
  vi.mocked(api.listBackgrounds).mockResolvedValue([]);
  vi.mocked(api.roomLibrary).mockResolvedValue({ themes: [], jobs: [], offer });
  render(<App />);
  click('3 Animate');
  expect(screen.queryByLabelText('Room name')).toBeNull();
  click('+ New background');
  const name = await screen.findByLabelText('Room name');
  expect(document.activeElement).toBe(name);
  click('Colour');
  expect(screen.queryByLabelText('Room name')).toBeNull();
});

it('explains substitutions before switching to a starter and retains the original marks', async () => {
  const marks = { expressions: [{ startMs: 0, expression: 'shocked' }], actions: [
    { startMs: 0, endMs: 1000, gesture: 'shake-head' }, { startMs: 1100, endMs: 2000, gesture: 'point-up', peakAt: .4 },
  ], body: [{ state: 'bow', fromX: .5, toX: .5, startMs: 0, endMs: 1200 }] };
  localStorage.setItem('kitta.space', '3d');
  sessionStorage.setItem('kitta.studio.v1', JSON.stringify({ character: { starter: 'kit' }, audioId: 'a', source: 'upload',
    timeline: { durationMs: 3000, cues: [], lines: [], marks } }));
  render(<App />);
  await vi.waitFor(() => expect(shown).toBeTruthy());
  expect(screen.getByText(/Switching to 2D/)).toBeTruthy();
  expect(screen.getByText(/shake-head → nod/)).toBeTruthy();
  click('2D');
  expect(screen.getByText(/point-up → point/)).toBeTruthy();
  expect(screen.getByText(/bow → skipped/)).toBeTruthy();
  click('3D');
  expect(shown?.timeline?.marks).toEqual(marks);
});

it('offers the full face and gesture selectors in 3D voiceover lines', async () => {
  localStorage.setItem('kitta.space', '3d');
  render(<App />);
  click('2 Voiceover');
  click('Write script');
  const select = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
  expect(select('Expression').options).toHaveLength(36);
  expect(select('Gesture').options).toHaveLength(28); // includes none
  fireEvent.change(select('Expression'), { target: { value: 'skeptical' } });
  fireEvent.change(select('Gesture'), { target: { value: 'clap' } });
  expect(select('Expression').value).toBe('skeptical');
  expect(select('Gesture').value).toBe('clap');
});

it('keeps a customised 3D-only person across a visit to 2D and matches a new choice', async () => {
  localStorage.setItem('kitta.space', '3d');
  render(<App />);
  click('Nina');
  fireEvent.change(screen.getByLabelText(/Body size/), { target: { value: '0.5' } });
  click('2D');
  click('3D');
  expect(pressed('Nina')).toBe('true');
  await vi.waitFor(() => expect(shown?.studio.character.person.build).toBe(.5));
  click('2D');
  click('Milo');
  click('3D');
  expect(pressed('Milo')).toBe('true');
});
