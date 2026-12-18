import express from 'express';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { projectRoutes } from '../../server/projects';
import { speakLine } from '../../server/speech';
import type { Project } from '../../shared/projects';

vi.mock(import('../../server/speech'), async original => ({
  ...await original(),
  ttsProviders: () => ['openai' as const],
  speakLine: vi.fn(async () => readFile('tests/fixtures/hello.wav')),
}));

let root: string;
afterEach(async () => {
  vi.clearAllMocks();
  await rm(root, { force: true, recursive: true });
});

async function setup() {
  root = await mkdtemp(join(tmpdir(), 'kitta-dialogue-'));
  const api = request(express().use(express.json()).use(projectRoutes(join(root, '.checkout', 'projects'))));
  const { body: project } = await api.post('/').send({ name: 'Courtyard', style: 'svg' }).expect(201);
  const base = '/' + project.id;
  const sample = JSON.parse(await readFile('samples/first-scene/scene.json', 'utf8'));
  for (const actor of sample.actors) {
    await api.post(base + '/characters').send({ name: actor.id, anchorY: 1, character: actor.character,
      voice: { provider: 'openai', voice: actor.id === 'mina' ? 'coral' : 'ash', engine: '', speaker: '', variability: 'steady' } }).expect(201);
  }
  await api.post(base + '/assets').attach('media', 'samples/first-scene/set.svg', { contentType: 'image/svg+xml' }).expect(201);
  const { body }: { body: Project } = await api.post(base + '/assets').attach('media', 'tests/fixtures/hello.wav', { contentType: 'audio/wav' }).expect(201);
  const { body: episode } = await api.post(base + '/episodes').send({ title: 'Market' }).expect(201);
  const cast = body.characters!.map(({ id, name }, i) => ({ id, name, x: .3 + .4 * i, groundY: 1, scale: .8, flip: !!i }));
  const path = base + '/episodes/' + episode.id;
  const input = { cast, backgroundAssetId: body.assets[0].id, script: '[Mina] [ac: wave] Hello!\n[Rafi] Hey!', source: 'silent',
    recordingId: '', followSpeaker: true, narratorId: '' };
  return { api, path, input, audio: body.assets[1].id };
}

it('persists an editable silent scene, rejects stale or invalid edits and splits a real recording', async () => {
  const { api, path, input, audio } = await setup();
  const url = path + '/performance';
  const save = await api.put(url).send({ input, revision: null }).expect(200);
  const revision = save.body.episodes[0].projectScene.id;
  const silent = await api.get(path + '/scene').expect(200);
  expect(silent.body.audioUrl).toBeNull();
  expect(silent.body.scene.actors).toHaveLength(2);
  await api.put(url).send({ input, revision: null }).expect(409);
  await api.put(url).send({ input: { ...input, script: '[Ghost] Hello' }, revision }).expect(400);
  await api.put(url).send({ input: { ...input, cast: [input.cast[0], input.cast[0]] }, revision }).expect(400);
  await api.put(url).send({ input: { ...input, source: 'recording', recordingId: input.backgroundAssetId }, revision }).expect(400);
  const recorded = await api.put(url).send({ input: { ...input, source: 'recording', recordingId: audio }, revision }).expect(200);
  expect(recorded.body.episodes[0].projectScene.performance.warnings.join(' ')).toContain('estimated');
  const scene = await api.get(path + '/scene').expect(200);
  expect(scene.body.audioUrl).toContain(audio);
  await api.get(scene.body.audioUrl.replace('/api/projects', '')).set('Range', 'bytes=0-63')
    .expect(206).expect('Content-Type', /audio\/wav/).expect('Content-Length', '64');
  expect(scene.body.scene.actors[0].timeline.cues.length).toBeGreaterThan(0);
  expect(speakLine).not.toHaveBeenCalled();
}, 30000);

it('routes only dialogue to cast voices and reuses the saved audio for a new camera or reaction', async () => {
  const { api, path, input } = await setup();
  input.source = 'voices';
  const url = path + '/performance';
  const saved = await api.put(url).send({ input, revision: null }).expect(200);
  const record = saved.body.episodes[0].projectScene;
  expect(vi.mocked(speakLine).mock.calls.map(([, line]) => [line.voice, line.text])).toEqual([['coral', 'Hello!'], ['ash', 'Hey!']]);
  input.script = '[Mina] Hello! [react: Rafi, happy @40%]\n[Rafi] Hey!';
  input.followSpeaker = false;
  const updated = await api.put(url).send({ input, revision: record.id }).expect(200);
  expect(updated.body.episodes[0].projectScene.audioAssetId).toBe(record.audioAssetId);
  expect(speakLine).toHaveBeenCalledTimes(2);
  expect(updated.body.assets).toHaveLength(3);
  const preview = await api.get(path + '/scene').expect(200);
  expect(preview.body.scene.shots).toHaveLength(1);
  expect(preview.body.audioUrl).toContain(record.audioAssetId);
}, 30000);
