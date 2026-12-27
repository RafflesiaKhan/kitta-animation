import { createCanvas } from '@napi-rs/canvas';
import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { STARTERS_3D } from '../../shared/people3d';
import { person3DRoutes } from '../../server/people3d';
import type { RoomConnect } from '../../server/rooms';

const photo = createCanvas(16, 9).toDataURL('image/jpeg');
const { person } = STARTERS_3D[2].character;

function setUp(...answers: unknown[]) {
  const sent: string[] = [];
  const writer: RoomConnect = (provider, model) => ({ provider, model, send: async blocks => {
    sent.push(blocks.map(b => b.type === 'text' ? b.text : '<picture>').join());
    const input = answers.shift();
    if (input instanceof Error) throw input;
    return { input, usage: {} as never };
  } });
  const app = express().use(express.json(), person3DRoutes(writer));
  const post = async (body: object) => request(app).post('/').send({ quote: (await request(app).get('/')).body, ...body });
  return { sent, post };
}

it('turns words and a photo into a person that can be changed by hand', async () => {
  const { sent, post } = setUp({ ...person, note: 'Kitta has no hats yet.', name: 'Someone' });
  const { status, body } = await post({ description: 'An older man', picture: photo });
  expect(status).toBe(200);
  expect(body).toEqual({ character: { kind: '3d', person }, note: 'Kitta has no hats yet.' });
  expect(sent).toEqual([expect.stringMatching(/An older man.*<picture>/)]);
});

it('accepts only a photo, and no beard', async () => {
  const { beard: _beard, ...shaved } = person, { sent, post } = setUp({ ...person, beard: 'none' });
  expect((await post({ picture: photo })).body).toEqual({ character: { kind: '3d', person: shaved }, note: '' });
  expect(sent[0]).toContain('like the person in the picture');
});

it('keeps a short beard', async () => {
  const { post } = setUp({ ...person, beard: 'short' });
  expect((await post({ picture: photo })).body.character.person.beard).toBe('short');
});

it('asks once more when the answer cannot be drawn, then says so', async () => {
  const { sent, post } = setUp({ ...person, skin: 'brown' }, person, {}, {});
  expect((await post({ description: 'A man' })).status).toBe(200);
  expect(sent[1]).toContain('correction');
  expect((await post({ description: 'A man' })).body.error).toMatch(/more simply/);
  expect(sent).toHaveLength(4);
});

it('explains an empty picture, a changed price and a failed call without calling again', async () => {
  const { sent, post } = setUp({ nobody: true }, new Error('401 secret'));
  expect((await post({ picture: photo })).body.error).toMatch(/nobody to draw/);
  expect((await post({ description: 'A man' })).body.error).toMatch(/Check your key/);
  expect((await post({ description: 'A man', quote: {} })).body.error).toMatch(/settings changed/);
  expect((await post({})).status).toBe(400);
  expect((await post({ picture: 'data:image/png;base64,xx' })).status).toBe(400);
  expect(sent).toHaveLength(2);
});
