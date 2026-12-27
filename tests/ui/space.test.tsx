import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { Projects } from '../../src/Projects';
import { VoiceFields } from '../../src/VoiceFields';
import * as api from '../../src/api';
import type { Studio3D } from '../../shared/studio3d';
import type { Timeline } from '../../shared/types';

vi.mock('../../src/api');
// jsdom has no WebGL; the drawing itself is checked in the browser.
let shown: { studio: Studio3D; timeline: Timeline | null } | undefined;
vi.mock('../../src/three/Scene3D', () => ({ default: () => null, Portrait3D: () => null, LiveScene3D: (props: NonNullable<typeof shown>) => { shown = props; return null; } }));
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
  click('2D');
  expect(screen.getByTestId('stage').dataset.starter).toBe('ira');
  click('3D');
  page.unmount();
  render(<App />);
  expect(pressed('3D')).toBe('true');
});

it('offers only what 3D can do in every step, and keeps 2D body moves safe', async () => {
  const body = [{ startMs: 0, endMs: 500, state: 'walk', fromX: .5, toX: .8 }];
  sessionStorage.setItem('kitta.studio.v1', JSON.stringify({ character: { starter: 'kit' }, audioId: 'a', source: 'upload',
    timeline: { durationMs: 3000, cues: [], lines: [], scenes: [{ id: 'mine', name: 'My room', startMs: 0 }], marks: { expressions: [{ startMs: 0, expression: 'neutral' }], actions: [], body } } }));
  localStorage.setItem('kitta.space', '3d');
  render(<App />);
  await vi.waitFor(() => expect(shown).toBeTruthy());
  click('3 Animate');
  expect(screen.getByRole('button', { name: 'Park' })).toBeTruthy();
  expect(screen.queryByText('Body moves')).toBeNull();
  expect(screen.queryByTestId('row-scenes')).toBeNull();
  click(/^Add wave/i);
  click('Park');
  expect(shown!.timeline!.marks).toEqual({ expressions: [{ startMs: 0, expression: 'neutral' }], actions: [expect.objectContaining({ gesture: 'wave' })] });
  expect(shown!.studio.room).toBe('park');
  const saved = JSON.parse(sessionStorage.getItem('kitta.studio.v1')!);
  expect(saved.timeline.marks.body).toEqual(body);
  expect(saved.timeline.scenes).toHaveLength(1);
  click('4 Export');
  expect(screen.queryByText('Circle')).toBeNull();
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
