import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listRooms3D, room3DRoutes } from '../../server/rooms3d';
import type { RoomConnect } from '../../server/rooms';

const shop = JSON.parse(readFileSync('tests/fixtures/coffee-shop-3d.json', 'utf8'));
let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'rooms3d-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function setUp(...answers: unknown[]) {
  const sent: string[] = [];
  const writer: RoomConnect = (provider, model) => ({ provider, model, send: async (blocks) => {
    sent.push(blocks.map(b => b.type === 'text' ? b.text : '').join());
    const input = answers.shift();
    if (input instanceof Error) throw input;
    if (input instanceof Promise) return { input: await input, usage: {} as never };
    return { input, usage: {} as never };
  } });
  const app = express().use(express.json(), room3DRoutes(dir, writer));
  const quote = async () => (await request(app).get('/')).body.offer;
  const post = async (body: object) => request(app).post('/').send({ quote: await quote(), ...body });
  return { app, sent, post };
}
const create = { op: 'create', name: 'Coffee shop', description: 'A cosy coffee shop' };

it('builds a room, asking again when something is in the way', async () => {
  const { sent, post } = setUp({ ...shop, shapes: [...shop.shapes, { shape: 'box', color: '#ff0000', size: [1, 1, 1], at: [0, 0, 0] }] }, shop);
  const res = await post(create);
  expect(res.status).toBe(201);
  await vi.waitFor(() => expect(listRooms3D(dir)).toHaveLength(1));
  expect(listRooms3D(dir)[0]).toEqual({ id: res.body.started, name: 'Coffee shop', ...shop });
  expect(sent[0]).toContain('A cosy coffee shop');
  expect(sent[1]).toMatch(/reaches z 0.50/);
});

it('makes a changed copy, and a deleted room stays on disk for saved scenes', async () => {
  const { sent, post } = setUp(shop, shop);
  const { started } = (await post(create)).body;
  await vi.waitFor(() => expect(listRooms3D(dir)).toHaveLength(1));
  expect((await post(create)).body.error).toMatch(/already used/);
  expect((await post({ ...create, name: 'Park' })).body.error).toMatch(/already used/);
  await post({ op: 'create', id: started, change: 'Make it evening' });
  await vi.waitFor(() => expect(listRooms3D(dir).map(r => r.name).sort()).toEqual(['Coffee shop', 'Coffee shop 2']));
  expect(JSON.parse(sent[1])).toMatchObject({ change: 'Make it evening', previous: { floor: shop.floor } });
  await post({ op: 'delete', id: started });
  expect(listRooms3D(dir).find(r => r.id === started)!.hidden).toBe(true);
});

it('reports a failure, and a cancelled room never appears', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  let finish!: (v: unknown) => void;
  const { app, post } = setUp(new Error('no credit'), new Promise(r => { finish = r; }));
  await post(create);
  const failed = await vi.waitFor(async () => { const { making } = (await request(app).get('/')).body; expect(making[0].error).toMatch(/Settings/); return making[0]; });
  await post({ op: 'cancel', id: failed.id });
  const { started } = (await post(create)).body;
  expect((await post({ op: 'cancel', id: started })).body.making).toEqual([]);
  finish(shop);
  await new Promise(r => setTimeout(r, 20));
  expect(listRooms3D(dir)).toEqual([]);
});

it('checks the price shown and the words before asking AI', async () => {
  const { sent, post } = setUp();
  expect((await post({ ...create, quote: {} })).status).toBe(400);
  expect((await post({ ...create, description: ' ' })).status).toBe(400);
  expect((await post({ op: 'delete', id: '../x' })).status).toBe(400);
  expect(sent).toEqual([]);
});
