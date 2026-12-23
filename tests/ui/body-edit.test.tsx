import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { AnimateStep } from '../../src/steps/AnimateStep';
import { fixturePack } from '../../shared/svg-rig-fixture';
import type { Marks } from '../../shared/types';
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('inserts, retimes, stretches and removes body moves by keyboard', () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const character = { kind: 'svg-rig' as const, id: 'sample', name: 'Haru', packVersion: 1, pack: fixturePack() };
  let marks: Marks = { expressions: [], actions: [], body: [] };
  const view = () => (
    <AnimateStep
      character={character}
      timeline={{ lines: [], durationMs: 7000, cues: [], marks }}
      audioUrl={null}
      audioRef={createRef()}
      onMarks={(edit) => {
        marks = edit(marks);
      }}
    />
  );
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole('button', { name: 'Add jump' }));
  expect(marks.body?.[0].state).toBe('jump');
  const press = (key: string, shiftKey = false) => {
    rerender(view());
    fireEvent.keyDown(within(screen.getByTestId('row-body')).getByText('jump'), { key, shiftKey });
  };
  press('ArrowRight');
  expect(marks.body?.[0].startMs).toBe(100);
  const end = marks.body![0].endMs;
  press('ArrowRight', true);
  expect(marks.body![0].endMs).toBe(end + 100);
  press('Delete');
  expect(marks.body).toEqual([]);
  rerender(view());
  fireEvent.click(screen.getByRole('button', { name: 'Add walk' }));
  rerender(view());
  fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'left' } });
  expect(marks.body![0].by).toBe(-0.3);
});
