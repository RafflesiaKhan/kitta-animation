// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STARTERS_3D } from '../../shared/people3d';
import { STARTERS } from '../../shared/character/starters';
import { projectRoutes } from '../../server/projects';
import { parseMacVoices } from '../../server/mac-voice';

const tone = () => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=1', '-f', 'wav', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
const speakMac = vi.hoisted(() => vi.fn());
vi.mock(import('../../server/mac-voice'), async original => ({ ...await original(), macVoices: async () => [{ id: 'Fred', label: 'Fred' }], speakMac }));

let root: string;
const app = () => request(express().use(express.json()).use('/projects', projectRoutes(root, { rooms3dDir: join(root, 'rooms3d') })));
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'kitta-3d-')); speakMac.mockReset().mockImplementation(async () => tone()); });
afterEach(() => rm(root, { recursive: true, force: true }));
const voice = { provider: 'mac', voice: 'Fred', engine: '', speaker: '', variability: 'steady' };

async function open() {
  const { body: project } = await app().post('/projects').send({ name: 'Show', style: '3d' }).expect(201);
  const path = '/projects/' + project.id;
  await app().post(path + '/characters').send({ name: 'Kit', anchorY: 1, voice, character: STARTERS.kit }).expect(400);
  let saved;
  for (const { name, character } of STARTERS_3D.slice(0, 2)) saved = (await app().post(path + '/characters').send({ name, anchorY: 1, voice, character }).expect(201)).body;
  const { body: episode } = await app().post(path + '/episodes').send({ title: 'One' }).expect(201);
  const cast = saved.characters.map((c: { id: string; name: string }, i: number) => ({ id: c.id, name: c.name, x: .4 + i * .2, scale: 1, groundY: .5, flip: false }));
  const input = { cast, script: '', backgroundAssetId: 'living-room', source: 'silent', recordingId: '', narratorId: '', followSpeaker: false };
  return { path: path + '/episodes/' + episode.id, input };
}

it('directs a 3D scene in a built-in room, holds gestures through the line, walks, and skips moves 3D cannot do', async () => {
  const { path, input } = await open();
  const save = (changes: object, revision: string | null = null) => app().put(path + '/performance').send({ input: { ...input, ...changes }, revision });
  await save({ script: '[Milo] Hi.', backgroundAssetId: 'moon' }).expect(400);
  const long = 'This is a long line that keeps going for quite a while.';
  const { body } = await save({ script: '[Milo] [ac: wave] ' + long + '\n[Ira] [scene: Park] [ac: walk left] Hello. [ac: turn]' }).expect(200);
  const scene = body.episodes[0].projectScene;
  expect(scene).toMatchObject({ space: '3d', backgroundAssetId: 'living-room', scenes: [{ id: 'park' }] });
  expect(scene.performance.warnings).toEqual(['Ira · turn is not available in 3D yet.']);
  const [milo, ira] = scene.actors;
  expect(milo.timeline.marks.actions[0]).toMatchObject({ gesture: 'wave', startMs: 0, endMs: scene.performance.spans[0].endMs });
  expect(ira.timeline.marks.body).toEqual([expect.objectContaining({ state: 'walk', by: -.3 })]);
  const { body: preview } = await app().get(path + '/scene').expect(200);
  expect(preview).toMatchObject({ audioUrl: null, scene: { space: '3d', background: 'living-room' } });
  expect(preview.scene.actors[0].character).toEqual(STARTERS_3D[0].character);
  await app().post(path + '/render').expect(409);
});

it('saves where people start, who sits and named spots, and walks to a spot', async () => {
  const { path, input } = await open();
  const [milo, ira] = input.cast, spots = [{ name: 'Plant', x: 1.02, groundY: .1 }];
  const save = (changes: object) => app().put(path + '/performance').send({ input: { ...input, ...changes }, revision: null });
  const script = '[Milo] [ac: walk to plant] Over here.\n[Ira] [ac: stand] Coming.';
  await save({ script }).expect(400);
  await save({ script, spots: [{ ...spots[0], x: 4 }] }).expect(400);
  await save({ script, spots: [...spots, { ...spots[0], name: 'plant' }] }).expect(400);
  await save({ script: '[Milo] Hi.', cast: [{ ...milo, x: 2 }, ira] }).expect(400);
  const { body } = await save({ script, spots, cast: [milo, { ...ira, x: .5, groundY: -.08, sitting: true }] }).expect(200);
  const { performance, actors } = body.episodes[0].projectScene;
  expect(performance).toMatchObject({ spots, warnings: [], cast: [{ id: milo.id }, { sitting: true, groundY: -.08 }] });
  const [walk] = actors[0].timeline.marks.body;
  expect(walk).toMatchObject({ state: 'walk', toX: 1.02, toY: .1 });
  expect(walk.endMs).toBeGreaterThan(2000); // an easy pace, not the length of the line
  expect(actors[0].timeline.durationMs).toBeGreaterThanOrEqual(walk.endMs);
  expect(actors[1]).toMatchObject({ sitting: true, timeline: { marks: { body: [{ state: 'sit', startMs: -1200 }] } } });
});

it('voices the cast and turns browser frames into a video with sound', async () => {
  const { path, input } = await open();
  await app().put(path + '/performance').send({ input: { ...input, source: 'voices', script: '[Milo] Hi.\n[Ira] Hello.' }, revision: null }).expect(200);
  expect(speakMac.mock.calls).toEqual([['Hi.', 'Fred'], ['Hello.', 'Fred']]);
  const { body: job } = await app().post(path + '/render3d').expect(201);
  expect(job.total).toBe(96); // 1 s + 0.3 s gap + 1 s + 0.9 s hold
  const jpeg = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=0xff6633:s=64x36', '-frames:v', '1', '-f', 'mjpeg', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const url = '/projects/render3d/' + job.id;
  const send = (first: number, count: number, body = Buffer.concat(Array(count).fill(jpeg))) =>
    app().post(url + '/frames?first=' + first + '&sizes=' + Array(count).fill(jpeg.length)).set('Content-Type', 'image/jpeg').send(body);
  await send(5, 1).expect(400); // out of order
  await send(0, 1, Buffer.alloc(jpeg.length)).expect(400); // not a picture
  await send(0, 97).expect(400); // too many
  await send(0, 60).expect(204);
  await app().post(url + '/finish').expect(400); // incomplete
  await send(60, 36).expect(204);
  const { body: video } = await app().post(url + '/finish').buffer(true).parse((res, done) => {
    const parts: Buffer[] = []; res.on('data', d => parts.push(d)); res.on('end', () => done(null, Buffer.concat(parts)));
  }).expect(200);
  const file = join(root, 'out.mp4');
  await writeFile(file, video);
  const streams = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,nb_frames', '-of', 'csv=p=0', file]).toString();
  expect(streams).toMatch(/video,96/);
  expect(streams).toMatch(/audio/);
  const [r, g, b] = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=1:1:in_color_matrix=bt709', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  for (const [got, want] of [[r, 0xff], [g, 0x66], [b, 0x33]]) expect(Math.abs(got - want)).toBeLessThan(6);
  await app().post(url + '/finish').expect(404);
});

it('films in a background made in Kitta, also after it is deleted from the list', async () => {
  const { path, input } = await open();
  const id = 'room3d-1', shop = JSON.parse(await readFile('tests/fixtures/coffee-shop-3d.json', 'utf8'));
  await mkdir(join(root, 'rooms3d'));
  const store = (hidden?: boolean) => writeFile(join(root, 'rooms3d', id + '.json'), JSON.stringify({ id, name: 'Coffee shop', at: 1, hidden, ...shop }));
  await store();
  const save = (changes: object, revision: string | null = null) => app().put(path + '/performance').send({ input: { ...input, ...changes }, revision });
  const { body } = await save({ script: '[Milo] Hi.\n[scene: Coffee shop] [Milo] Coffee?' }).expect(200);
  const { body: preview } = await app().get(path + '/scene').expect(200);
  expect(preview.scene.scenes.at(-1)).toMatchObject({ id });
  expect(preview.scene.rooms).toEqual([{ id, name: 'Coffee shop', ...shop }]);
  const saved = (await save({ script: '[Milo] Hi.', backgroundAssetId: id }, body.episodes[0].projectScene.id).expect(200)).body.episodes[0].projectScene.id;
  await store(true);
  await save({ script: '[Milo] Hi again.', backgroundAssetId: id }, saved).expect(200);
  expect((await app().get(path + '/scene').expect(200)).body.scene.rooms[0].hidden).toBe(true);
});

it('lists each Mac voice once, English first', () => {
  expect(parseMacVoices('Alice               it_IT    # Ciao!\nFred                en_US    # Hi!\nDaniel (English (UK)) en_GB    # Hi!\nFred                en_US    # Hi!\n'))
    .toEqual([{ id: 'Fred', label: 'Fred · en-US' }, { id: 'Daniel (English (UK))', label: 'Daniel (English (UK)) · en-GB' }, { id: 'Alice', label: 'Alice · it-IT' }]);
});
