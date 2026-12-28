import { lazy, Suspense, useMemo } from 'react';
import { floorOf, nudge, settle, toMetres, type Place } from '../shared/floor3d';
import type { StageSpot } from '../shared/performance';
import type { Room3D } from '../shared/rooms3d';
import type { Scene } from '../shared/scene';
import { IDLE_3D } from '../shared/studio3d';
import type { Character3D, Timeline } from '../shared/types';

const Cast3D = lazy(() => import('./three/Scene3D').then(m => ({ default: m.Cast3D })));
const WAITING: Timeline = { ...IDLE_3D, marks: { expressions: [{ startMs: 0, expression: 'happy' }], actions: [] } };

export interface Placed extends Place { id: string; name: string; character: Character3D; scale?: number }

/** Where everyone starts: drag people in the picture. With `onSpots`, also named places to walk to. */
export function PlaceStage({ room, rooms, people, onPlace, spots = [], onSpots }: {
  room: string; rooms: Room3D[]; people: Placed[]; onPlace: (id: string, place: Place) => void;
  spots?: StageSpot[]; /** `renamed` says which name in the script changed. */ onSpots?: (spots: StageSpot[], renamed?: [from: string, to: string]) => void;
}) {
  const floor = floorOf(room, rooms);
  const scene = useMemo<Scene>(() => ({ space: '3d', title: '', audioId: '', durationMs: IDLE_3D.durationMs, background: room, rooms,
    shots: [{ startMs: 0, name: 'Wide', zoom: 1, focusX: .5, focusY: .5 }],
    actors: people.map(({ id, character, x, groundY, sitting, scale = 1 }, i) => ({ id, character, x, groundY, sitting, scale, idleOffsetMs: i * 1379, timeline: WAITING })),
  }), [JSON.stringify(people), room, rooms]);
  const change = (i: number, next: Partial<StageSpot>) => spots.map((s, k) => k === i ? { ...s, ...next } : s);
  /** Someone sitting on their own stool takes it along. */
  const keepStool = (p: Placed, place: Place): Place => p.sitting && !place.sitting && settle(floor, toMetres(p)).sitting !== true ? { ...place, sitting: true } : place;
  const addSpot = () => {
    let n = spots.length + 1;
    while (spots.some(s => s.name === 'spot ' + n)) n++;
    onSpots!([...spots, { name: 'spot ' + n, ...settle(floor, { x: ((n * 7) % 5 - 2) * .6, z: .4 }, false) }]);
  };
  return <div className="place-stage">
    <Suspense fallback={<p role="status">Loading 3D…</p>}><Cast3D scene={scene}
      handles={[...people.map(p => ({ name: p.name })), ...spots.map(s => ({ name: s.name, at: toMetres(s) }))]}
      onMove={(i, { to, by }) => {
        const p = people[i], s = spots[i - people.length];
        if (p) onPlace(p.id, keepStool(p, by ? nudge(floor, p, by) : settle(floor, to!)));
        else if (s) onSpots!(change(i - people.length, by ? nudge(floor, s, by, false) : settle(floor, to!, false)));
      }} /></Suspense>
    <p className="hint">Drag people to where they start. Drop someone on a chair or sofa to sit them down.</p>
    <div className="place-row">{people.map(p => <label key={p.id}><input type="checkbox" checked={!!p.sitting}
      onChange={e => onPlace(p.id, e.target.checked ? { x: p.x, groundY: p.groundY, sitting: true } : settle(floor, toMetres(p), false))} /> {p.name || 'This person'} starts sitting</label>)}</div>
    {onSpots && <>
      {spots.map((s, i) => <div className="place-row" key={s.name}>
        <label>Spot <input defaultValue={s.name} maxLength={40} onBlur={e => {
          const name = e.target.value.trim();
          if (!name || name === s.name || spots.some((o, k) => k !== i && o.name.toLowerCase() === name.toLowerCase())) { e.target.value = s.name; return; }
          onSpots(change(i, { name }), [s.name, name]);
        }} /></label>
        <code>[ac: walk to {s.name}]</code>
        <button type="button" className="mini" aria-label={'Remove spot ' + s.name} onClick={() => onSpots(spots.filter((_, k) => k !== i))}>Remove</button>
      </div>)}
      <div className="place-row"><button type="button" className="mini" disabled={spots.length >= 12} onClick={addSpot}>+ Spot to walk to</button>
        {!spots.length && <span className="hint">Name a place, like “plant”, then use it in the script.</span>}</div>
    </>}
  </div>;
}

/** A renamed spot keeps its name in the script. */
export const renameSpot = (script: string, [from, to]: [string, string]) =>
  script.replace(/((?:walk|run|tiptoe)\s+to\s+)([^\[\],@]+?)(?=\s*(?:@[\d.]+%\s*)?\])/gi, (all, lead, name) => name.trim().toLowerCase() === from.toLowerCase() ? lead + to : all);
