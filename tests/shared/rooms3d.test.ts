import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { room3DFrom, roomChoices, type Shape3D } from '../../shared/rooms3d';
import { timelineIn } from '../../shared/studio3d';

const shop = JSON.parse(readFileSync('tests/fixtures/coffee-shop-3d.json', 'utf8'));
const with1 = (shape: Partial<Shape3D>) => ({ ...shop, shapes: [...shop.shapes, { shape: 'box', color: '#ff0000', size: [1, 1, .2], at: [0, 0, -1.2], ...shape }] });

it('accepts a complete room and drops unknown fields', () => {
  expect(room3DFrom({ ...shop, script: 'x' })).toEqual(shop);
});
it('keeps people clear of furniture, also when it is turned', () => {
  expect(() => room3DFrom(with1({ at: [0, 0, 0] }))).toThrow(/reaches z 0.10/);
  expect(() => room3DFrom(with1({}))).not.toThrow();
  expect(() => room3DFrom(with1({ turn: [0, 90, 0] }))).toThrow(/reaches z -0.70/);
  expect(() => room3DFrom(with1({ at: [0, 0, 1], size: [2, .02, 2] }))).not.toThrow(); // a rug
  expect(() => room3DFrom(with1({ at: [0, 0, -3] }))).toThrow(/behind the wall/);
});
it('refuses anything it cannot draw', () => {
  for (const bad of [null, { ...shop, sky: '#aaddff' }, { ...shop, wall: undefined }, { ...shop, shapes: [] }, with1({ color: 'red' }), with1({ size: [1, 1, 99] }), with1({ shape: 'mesh' as never })])
    expect(() => room3DFrom(bad)).toThrow();
});
it('hides a deleted room from the choices but never mixes it up with a 2D picture', () => {
  const made = [{ id: 'room3d-a', name: 'Shop', hidden: true, ...shop }];
  expect(roomChoices(made).map(r => r.name)).toEqual(['Living room', 'Park']);
  expect(roomChoices(made, 'room3d-a').at(-1)!.name).toBe('Shop');
  const timeline = { durationMs: 1000, cues: [], lines: [], scenes: [{ id: 'room3d-a', name: 'Shop', startMs: 0 }] };
  expect(timelineIn('3d', timeline)!.scenes).toHaveLength(1);
  expect(timelineIn('2d', timeline)!.scenes).toBeUndefined();
});
it('keeps a room’s light and glowing shapes, and refuses a light it cannot use', () => {
  const light = { from: 'left', warmth: .5, brightness: .9 };
  expect(room3DFrom({ ...shop, light }).light).toEqual(light);
  expect(room3DFrom(with1({ shape: 'softbox', glow: true })).shapes.at(-1)).toMatchObject({ shape: 'softbox', glow: true });
  for (const bad of [{ ...light, from: 'up' }, { ...light, warmth: 3 }, { ...light, brightness: 0 }]) expect(() => room3DFrom({ ...shop, light: bad })).toThrow(/light/);
});
