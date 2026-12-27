import { useState } from 'react';

export type Space = '2d' | '3d';
const KEY = 'kitta.space';

/** 2D or 3D for the whole app, remembered between pages and visits. */
export function useSpace(): [Space, (space: Space) => void] {
  const [space, setSpace] = useState<Space>(() => {
    try { return localStorage.getItem(KEY) === '3d' ? '3d' : '2d'; } catch { return '2d'; }
  });
  return [space, next => {
    setSpace(next);
    try { localStorage.setItem(KEY, next); } catch { /* Storage can be disabled. */ }
  }];
}

export function SpaceToggle({ space, onChange, disabled }: { space: Space; onChange: (space: Space) => void; disabled?: boolean }) {
  return <div className="space-toggle" role="group" aria-label="2D or 3D">
    {(['2d', '3d'] as const).map(s => <button type="button" key={s} disabled={disabled} aria-pressed={space === s} onClick={() => { if (s !== space) onChange(s); }}>{s.toUpperCase()}</button>)}
  </div>;
}
