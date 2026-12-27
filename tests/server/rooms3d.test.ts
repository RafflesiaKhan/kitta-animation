import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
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
  const sent: string[] = [], pictures: number[] = [];
  const writer: RoomConnect = (provider, model) => ({ provider, model, send: async (blocks) => {
    pictures.push(blocks.filter(b => b.type === 'image' && b.png.subarray(1, 4).toString() === 'PNG').length);
    sent.push(blocks.map(b => b.type === 'text' ? b.text : '').join());
    const input = answers.shift();
    if (input instanceof Error) throw input;
    if (input instanceof Promise) return { input: await input, usage: {} as never };
    return { input, usage: {} as never };
  } });
  const app = express().use(express.json(), room3DRoutes(dir, writer));
  const quote = async () => (await request(app).get('/')).body.offer;
  const post = async (body: object) => request(app).post('/').send({ quote: await quote(), ...body });
  /** What an open page does: draw the room so far and send the picture. */
  const show = async (body = {}) => {
    const job = await vi.waitFor(async () => { const { making } = (await request(app).get('/')).body; expect(making[0]?.look).toBeTruthy(); return making[0]; });
    await post({ op: 'look', id: job.id, look: job.look, picture: photo, ...body });
    return job;
  };
  return { app, sent, pictures, post, show };
}
const photo = createCanvas(16, 9).toDataURL('image/jpeg');
const done = { done: true };
const create = { op: 'create', name: 'Coffee shop', description: 'A cosy coffee shop' };

it('builds a room, asking again when something is in the way', async () => {
  const { sent, post, show } = setUp({ ...shop, shapes: [...shop.shapes, { shape: 'box', color: '#ff0000', size: [1, 1, 1], at: [0, 0, 0] }] }, shop, done);
  const res = await post(create);
  expect(res.status).toBe(201);
  await show();
  await vi.waitFor(() => expect(listRooms3D(dir)).toHaveLength(1));
  expect(listRooms3D(dir)[0]).toEqual({ id: res.body.started, name: 'Coffee shop', ...shop });
  expect(sent[0]).toContain('A cosy coffee shop');
  expect(sent[1]).toMatch(/reaches z 0.50/);
});

it('makes a changed copy, and a deleted room stays on disk for saved scenes', async () => {
  const { sent, post, show } = setUp(shop, done, shop, done);
  const { started } = (await post(create)).body;
  await show();
  await vi.waitFor(() => expect(listRooms3D(dir)).toHaveLength(1));
  expect((await post(create)).body.error).toMatch(/already used/);
  expect((await post({ ...create, name: 'Park' })).body.error).toMatch(/already used/);
  await post({ op: 'create', id: started, change: 'Make it evening' });
  await show();
  await vi.waitFor(() => expect(listRooms3D(dir).map(r => r.name).sort()).toEqual(['Coffee shop', 'Coffee shop 2']));
  expect(JSON.parse(sent[2])).toMatchObject({ change: 'Make it evening', previous: { floor: shop.floor } });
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

it('sends the reference picture, then shows AI its room and saves the improved one', async () => {
  const better = { ...shop, floor: '#112233', light: { from: 'left', warmth: .5, brightness: .9 } };
  const { sent, pictures, post, show } = setUp(shop, better, done);
  await post({ ...create, picture: photo });
  expect((await show()).draft.floor).toBe(shop.floor);
  expect((await show()).draft.floor).toBe('#112233');
  await vi.waitFor(() => expect(listRooms3D(dir)[0]).toMatchObject(better));
  expect(pictures).toEqual([1, 1, 1]);
  expect(sent[0]).toContain('"reference":"attached picture"');
});

it('needs no words when there is a picture, and refuses anything that is not one', async () => {
  const { sent, post } = setUp(shop);
  for (const picture of ['data:image/jpeg;base64,AAAA', 'https://example.com/a.jpg', 7, null]) expect((await post({ ...create, picture })).body.error).toMatch(/can’t be used/);
  expect(sent).toEqual([]);
  expect((await post({ op: 'create', name: 'Studio', picture: photo })).status).toBe(201);
});

it('stops after four tries, and keeps a finished room when a later try fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const four = setUp(shop, shop, shop, shop, shop);
  await four.post(create);
  for (let i = 0; i < 3; i++) await four.show();
  await vi.waitFor(() => expect(listRooms3D(dir)).toHaveLength(1));
  expect(four.sent).toHaveLength(4);
  const broken = setUp(shop, new Error('no credit'));
  await broken.post({ ...create, name: 'Library' });
  await broken.show();
  await vi.waitFor(() => expect(listRooms3D(dir)).toHaveLength(2));
});

it('keeps the room as it is when no page is open to draw it', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const { sent, post } = setUp(shop);
    await post(create);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(listRooms3D(dir)).toHaveLength(1);
    expect(sent).toHaveLength(1);
  } finally { vi.useRealTimers(); }
});
