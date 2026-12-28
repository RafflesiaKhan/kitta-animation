import { lazy, Suspense } from 'react';
import { EXTRAS, HAIR_STYLES, HEIGHTS, STARTERS_3D, TOPS, type Person } from '../shared/people3d';
import type { Character3D } from '../shared/types';
import { DescribePerson } from './DescribePerson';
import { useThumbs3D } from './useThumbs3D';

const Portrait3D = lazy(() => import('./three/Scene3D').then(m => ({ default: m.Portrait3D })));
const HAIR_NAMES: Record<Person['hair']['style'], string> = { short: 'Short', spiky: 'Spiky', curly: 'Curly', bob: 'Bob', long: 'Long', bun: 'Bun', ponytail: 'Ponytail', bald: 'None' };
const TOP_NAMES: Record<Person['top']['kind'], string> = { tshirt: 'T-shirt', hoodie: 'Hoodie', jacket: 'Jacket', overalls: 'Overalls', sweater: 'Jumper' };
const EXTRA_NAMES: Record<typeof EXTRAS[number], string> = { goggles: 'Goggles', headphones: 'Headphones', plaster: 'Plaster' };

// The 2D starters first, in the order the 2D page shows them.
const ORDER = ['Kit', 'Milo', 'Pip', 'Kai', 'Ira', 'Rohan', 'Baba', 'Mochi'];
const PEOPLE = [...STARTERS_3D].sort((a, b) => (ORDER.indexOf(a.name) + 1 || 99) - (ORDER.indexOf(b.name) + 1 || 99));
const PICTURES = PEOPLE.map(({ character }) => ({ character, look: {} }));

/** What a person from a photo or words is called until they get a name. */
export const MADE = 'New person';

/** The ready-made 3D people as pictures to choose from, or someone new. */
export function PersonTiles({ selected, onPick }: { selected?: string; onPick: (name: string, character: Character3D) => void }) {
  const pictures = useThumbs3D(PICTURES);
  return <><div className="tiles">{PEOPLE.map((s, i) => <button type="button" key={s.name} className={`tile${s.name === selected ? ' selected' : ''}`} aria-pressed={s.name === selected} onClick={() => onPick(s.name, s.character)}>
    {pictures[i] ? <img src={pictures[i]} alt="" width={84} height={84} /> : <span className="tile-blank" />}<span>{s.name}</span></button>)}</div>
    <DescribePerson onMade={character => onPick(MADE, character)} /></>;
}

/** Pick a ready-made 3D person, then change only what you want. */
export function Person3D({ character, selected, portrait = true, onChange, onPick }: {
  character: Character3D; /** The ready-made person this one started from. */ selected?: string; portrait?: boolean; onChange: (character: Character3D) => void; onPick: (name: string, character: Character3D) => void;
}) {
  const { person } = character;
  const change = (changes: Partial<Person>) => onChange({ kind: '3d', person: { ...person, ...changes } });
  const colour = (label: string, value: string, set: (color: string) => void) =>
    <label className="field">{label} <input type="color" value={value} onChange={e => set(e.target.value)} /></label>;
  return <>
    <h2>Pick a character</h2>
    <PersonTiles selected={selected} onPick={onPick} />
    <div className={portrait ? 'person-3d' : undefined}>
    {portrait && <Suspense fallback={<p role="status">Loading 3D…</p>}><Portrait3D character={character} /></Suspense>}
    <div>
      <h3>Customize</h3>
      <label className="field">Body size, skinny to heavy <input type="range" min={-1} max={1} step={.05} value={person.build} onChange={e => change({ build: Number(e.target.value) })} /></label>
      <details open={!portrait}><summary>Change the look</summary>
        <div className="fields">
          <label className="field">Height <input type="range" min={HEIGHTS.min} max={HEIGHTS.max} step={.01} value={person.height} onChange={e => change({ height: Number(e.target.value) })} /></label>
          {colour('Skin', person.skin, skin => change({ skin }))}
          <label className="field">Hair <select value={person.hair.style} onChange={e => change({ hair: { ...person.hair, style: e.target.value as Person['hair']['style'] } })}>
            {HAIR_STYLES.map(s => <option key={s} value={s}>{HAIR_NAMES[s]}</option>)}</select></label>
          {colour('Hair colour', person.hair.color, color => change({ hair: { ...person.hair, color } }))}
          <label className="field">Beard <select value={person.beard ?? ''} onChange={e => change({ beard: (e.target.value || undefined) as Person['beard'] })}>
            <option value="">None</option><option value="moustache">Moustache</option><option value="short">Short beard</option><option value="full">Full beard</option></select></label>
          <label className="field">Top <select value={person.top.kind} onChange={e => change({ top: { ...person.top, kind: e.target.value as Person['top']['kind'] } })}>
            {TOPS.map(t => <option key={t} value={t}>{TOP_NAMES[t]}</option>)}</select></label>
          {colour('Top colour', person.top.color, color => change({ top: { ...person.top, color } }))}
          {(person.top.kind === 'jacket' || person.top.kind === 'overalls') && colour('Shirt colour', person.top.under ?? '#f8f3e6', under => change({ top: { ...person.top, under } }))}
          {person.top.kind !== 'overalls' && colour('Trousers', person.legs ?? (person.cat ? person.skin : '#3d3b47'), legs => change({ legs }))}
        </div>
        <div className="person-3d-checks">
          <label><input type="checkbox" checked={!!person.glasses} onChange={e => change({ glasses: e.target.checked })} /> Glasses</label>
          {EXTRAS.map(x => <label key={x}><input type="checkbox" checked={!!person.extras?.includes(x)}
            onChange={e => change({ extras: EXTRAS.filter(y => y === x ? e.target.checked : person.extras?.includes(y)) })} /> {EXTRA_NAMES[x]}</label>)}
          <label><input type="checkbox" checked={!!person.cat} onChange={e => change({ cat: e.target.checked ? { light: '#ffe9c6' } : undefined })} /> Cat</label>
        </div>
      </details>
    </div>
    </div>
  </>;
}
