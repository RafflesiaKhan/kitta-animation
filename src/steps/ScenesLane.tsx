import { useRef, useState } from 'react';
import type { SceneCut, Picture } from '../../shared/scenes';
import { encodedFrameMs, FPS } from '../../shared/timeline';

interface Props {
  cuts: SceneCut[];
  pictures: Picture[];
  total: number;
  change: (cuts: SceneCut[]) => void;
}

export function ScenesLane({ cuts, pictures, total, change }: Props) {
  const [index, select] = useState(0);
  const drag = useRef<{ x: number; start: number; width: number }>();
  const current = cuts[index];
  const replace = (i: number, patch: Partial<SceneCut>) =>
    change(cuts.map((cut, j) => i === j ? { ...cut, ...patch } : cut));
  function remove(i: number) {
    select(Math.max(0, i - 1));
    change(cuts.filter((_, j) => i !== j));
  }
  function move(i: number, ms: number) {
    // A cut is first visible on the encoded frame at or after its timestamp.
    const tick = (cut: SceneCut) => Math.ceil(cut.startMs * FPS / 1000);
    const min = i ? Math.floor(tick(cuts[i - 1]) * 1000 / FPS) + 1 : 0;
    const max = cuts[i + 1] ? Math.floor((tick(cuts[i + 1]) - 1) * 1000 / FPS) : Math.floor(encodedFrameMs(total, total));
    replace(i, { startMs: Math.max(min, Math.min(max, Math.round(ms))) });
  }
  return <>
    <div className="track"><span className="track-label">Scenes</span>
      <div className="lane" data-testid="row-scenes">
        {cuts.map((cut, i) => <div key={i} className={'mark scene-cut' + (i === index ? ' selected' : '')}
          style={{ left: 100 * cut.startMs / total + '%', width: 100 * ((cuts[i + 1]?.startMs ?? total) - cut.startMs) / total + '%' }}>
          <button className="mark-body" aria-pressed={i === index} onClick={() => select(i)}
            title="Drag or use arrow keys to move. Delete removes a scene."
            onKeyDown={e => {
              if (e.key === 'Delete' || e.key === 'Backspace') remove(i);
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                select(i);
                move(i, cut.startMs + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1000 : 100));
              } else return;
              e.preventDefault();
            }}
            onPointerDown={e => {
              select(i);
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, start: cut.startMs, width: e.currentTarget.closest('.lane')!.clientWidth };
            }}
            onPointerMove={e => {
              const d = drag.current;
              if (d && e.currentTarget.hasPointerCapture(e.pointerId)) move(i, d.start + (e.clientX - d.x) * total / d.width);
            }}
            onLostPointerCapture={() => { drag.current = undefined; }}>{cut.name}</button>
        </div>)}
      </div>
    </div>
    {current && <div className="scene-tools">
      <select aria-label="Change scene" value={current.id} onChange={e => {
        const picture = pictures.find(p => p.id === e.target.value);
        if (picture) replace(index, { id: picture.id, name: picture.name });
      }}>
        {!pictures.some(p => p.id === current.id) && <option value={current.id}>{current.name}</option>}
        {pictures.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <span>{(current.startMs / 1000).toFixed(3)}s</span>
      <button className="mini" onClick={() => remove(index)}>Remove scene</button>
      <span className="hint">Drag or use ← → to move</span>
    </div>}
  </>;
}
