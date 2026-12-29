import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { STARTERS } from '../../shared/character/starters';
import { STARTERS_3D } from '../../shared/people3d';
import type { ExportFormat } from '../../shared/types';
import { ExportStep } from '../../src/steps/ExportStep';
import { ExportStep3D } from '../../src/steps/Studio3DSteps';
import { useThumbs3D } from '../../src/useThumbs3D';

vi.mock('../../src/three/thumbs', () => ({ thumbs: () => ['data:,portrait'] }));
vi.mock('../../src/three/render', () => ({ renderStudio3D: async () => new Blob() }));
vi.mock('../../src/api', () => ({ exportVideo: async () => '/api/exports/test.mp4' }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const props = { audioId: 'abc', timeline: { durationMs: 2000, cues: [], lines: [] } };
const studio = { ...STARTERS_3D[0], shot: 'full', room: 'park' } as const;

it('drops 3D portraits immediately when switching back to 2D', async () => {
  const { result, rerender } = renderHook((on: boolean) => useThumbs3D(on ? [{ character: studio.character, look: {} }] : []), { initialProps: true });
  await waitFor(() => expect(result.current).toEqual(['data:,portrait']));
  rerender(false);
  expect(result.current).toEqual([]);
});

function Panel({ three }: { three: boolean }) {
  const [aspect, onAspect] = useState<ExportFormat['aspect']>('9:16');
  return three ? <ExportStep3D {...props} studio={studio} rooms={[]} aspect={aspect} onAspect={onAspect} />
    : <ExportStep {...props} character={STARTERS.kit} aspect={aspect} onAspect={onAspect} />;
}

it.each([true, false])('hides the previous export when the aspect or container changes (3D = %s)', async three => {
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL { static createObjectURL = () => 'blob:video'; static revokeObjectURL = revoke; });
  render(<Panel three={three} />);
  const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  click(/Export video/);
  await screen.findByRole('link');
  click(/Circle/);
  expect(screen.queryByRole('link')).toBeNull();
  if (three) expect(revoke).toHaveBeenCalledWith('blob:video');
  click(/Export video/);
  await screen.findByRole('link');
  click(/MOV/);
  expect(screen.queryByRole('link')).toBeNull();
});
