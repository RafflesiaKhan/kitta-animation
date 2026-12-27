import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PerformanceEditor } from '../../src/PerformanceEditor';
import { ProjectCharacters } from '../../src/ProjectCharacters';
import { STARTERS_3D } from '../../shared/people3d';
import type { Project } from '../../shared/projects';

// jsdom has no WebGL; the drawing itself is checked in the browser.
vi.mock('../../src/three/Scene3D', () => ({ default: () => null, Portrait3D: () => null }));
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
  expect(options('Insert action')).not.toContain('sit');
  expect(options('Insert shot')).toContain('group');
  fireEvent.click(screen.getByText('Try example'));
  fireEvent.click(screen.getByText('Save & preview'));
  expect(onSave.mock.calls[0][0]).toMatchObject({ backgroundAssetId: 'living-room', cast: [{ x: .275 }, { x: .5 }, { x: .725 }] });
});
