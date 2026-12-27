import type { Character3D } from './types';

/** Everything that makes one 3D person different. The skeleton, hands, legs and movements are shared by everyone. */
export interface Person {
  /** -1 skinny .. 0 average .. 1 heavy */
  build: number;
  /** 1 = average height */
  height: number;
  skin: string;
  hair: { style: HairStyle; color: string };
  beard?: typeof BEARDS[number];
  glasses?: boolean;
  top: { kind: TopKind; color: string; /** The shirt under a jacket or overalls. */ under?: string };
  /** Trousers. Absent = dark, or fur on a cat. */
  legs?: string;
  extras?: Extra[];
  /** A cat's head and tail on the same body. */
  cat?: { light: string };
}
export const HAIR_STYLES = ['short', 'spiky', 'curly', 'bob', 'long', 'bun', 'ponytail', 'bald'] as const;
export const TOPS = ['tshirt', 'hoodie', 'jacket', 'overalls', 'sweater'] as const;
export const BEARDS = ['moustache', 'short', 'full'] as const;
export const EXTRAS = ['goggles', 'headphones', 'plaster'] as const;
type HairStyle = typeof HAIR_STYLES[number];
type TopKind = typeof TOPS[number];
type Extra = typeof EXTRAS[number];
export const HEIGHTS = { min: .85, max: 1.15 };

/** One neutral skin colour unless a character already has its own. */
export const NEUTRAL_SKIN = '#eebb8a';

const person = (p: Omit<Person, 'height' | 'skin'> & Partial<Person>): Character3D =>
  ({ kind: '3d', person: { height: 1, skin: NEUTRAL_SKIN, ...p } });

/** Ready-made people: Kitta's 2D starters, grown up, and two new ones. */
export const STARTERS_3D: { name: string; character: Character3D }[] = [
  { name: 'Milo', character: person({ build: -0.3, height: 1.04, skin: '#e0ac69', hair: { style: 'curly', color: '#2b2b2b' }, glasses: true, top: { kind: 'hoodie', color: '#2a9d8f' } }) },
  { name: 'Ira', character: person({ build: -0.5, skin: '#f8bf83', hair: { style: 'ponytail', color: '#fff0d0' }, top: { kind: 'jacket', color: '#36343a', under: '#e9dfcd' }, extras: ['goggles'] }) },
  { name: 'Walter', character: person({ build: 1, height: 0.98, hair: { style: 'short', color: '#b9b4ad' }, beard: 'moustache', glasses: true, top: { kind: 'sweater', color: '#a63d40' }, legs: '#6b5b4b' }) },
  { name: 'Nina', character: person({ build: -0.9, height: 1.05, hair: { style: 'long', color: '#7a3b22' }, top: { kind: 'jacket', color: '#e0a526', under: '#fdf6ea' }, legs: '#2f4368' }) },
  { name: 'Kit', character: person({ build: 0, skin: '#ffd23f', hair: { style: 'spiky', color: '#4a2c2a' }, top: { kind: 'tshirt', color: '#3a86ff' } }) },
  { name: 'Kai', character: person({ build: 0, skin: '#ffc485', hair: { style: 'spiky', color: '#302b32' }, top: { kind: 'hoodie', color: '#eb8026' }, extras: ['plaster'] }) },
  { name: 'Rohan', character: person({ build: 0.1, skin: '#f3bf8c', hair: { style: 'curly', color: '#3d3532' }, top: { kind: 'hoodie', color: '#267e80' } }) },
  { name: 'Baba', character: person({ build: 0.75, skin: '#dba266', hair: { style: 'bun', color: '#453127' }, beard: 'full', glasses: true, top: { kind: 'tshirt', color: '#454449' }, extras: ['headphones'] }) },
  { name: 'Pip', character: person({ build: -0.5, height: 0.94, skin: '#f4a259', hair: { style: 'spiky', color: '#c8553d' }, top: { kind: 'overalls', color: '#8e7dbe', under: '#f8f3e6' }, legs: '#8e7dbe', cat: { light: '#fdeacb' } }) },
  { name: 'Mochi', character: person({ build: 0.2, height: 0.95, skin: '#ffb539', hair: { style: 'bald', color: '#c77d27' }, top: { kind: 'sweater', color: '#d8473a' }, cat: { light: '#ffe9c6' } }) },
];

/** 3D places to film in. The ids are saved in scenes, so don't rename them. */
export const ROOMS_3D = [{ id: 'living-room', name: 'Living room' }, { id: 'park', name: 'Park' }];

const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const colour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const between = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;

/** Keep only a complete, drawable description from a request. */
export function character3DFrom(v: unknown): Character3D | undefined {
  if (!object(v) || v.kind !== '3d' || !object(v.person)) return;
  const { build, height, skin, hair, beard, glasses, top, legs, extras, cat } = v.person;
  if (!between(build, -1, 1) || !between(height, HEIGHTS.min, HEIGHTS.max) || !colour(skin) || !object(hair) || !object(top)) return;
  const style = HAIR_STYLES.find(s => s === hair.style), kind = TOPS.find(t => t === top.kind);
  if (!style || !colour(hair.color) || !kind || !colour(top.color)) return;
  const facial = BEARDS.find(b => b === beard);
  if (beard !== undefined && !facial) return;
  if ((top.under !== undefined && !colour(top.under)) || (legs !== undefined && !colour(legs))) return;
  if (cat !== undefined && !(object(cat) && colour(cat.light))) return;
  if (extras !== undefined && !Array.isArray(extras)) return;
  return { kind: '3d', person: { build, height, skin, hair: { style, color: hair.color },
    top: { kind, color: top.color, ...(top.under ? { under: top.under as string } : {}) },
    ...(facial ? { beard: facial } : {}), ...(glasses === true ? { glasses: true } : {}), ...(legs ? { legs: legs as string } : {}),
    ...(extras?.length ? { extras: EXTRAS.filter(e => extras.includes(e)) } : {}), ...(cat ? { cat: { light: (cat as { light: string }).light } } : {}) } };
}
