import { ACTION_CLIPS } from '../../shared/svg-rig-motion';
import express from 'express';
import { writeFile } from 'node:fs/promises';
import { buildPerformance } from '../../server/performance';
import * as sceneLibrary from '../../server/scene';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { parseAction, replaceActions } from '../../shared/actions';
import type { Episode } from '../../shared/projects';
import type { PerformanceInput } from '../../shared/performance';
import { execFileSync } from 'node:child_process';
import { ACTION_MS } from '../../shared/marks';
import { SIT_TRANSITION_MS } from '../../shared/types';
import { encodedFrameMs, TRANSITION_MS } from '../../shared/timeline';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { projectRoutes } from '../../server/projects';
import * as rhubarb from '../../server/rhubarb';
import { speakLine } from '../../server/speech';
import type { Project } from '../../shared/projects';

vi.mock(import('../../server/speech'), async original => ({
  ...await original(),
  ttsProviders: () => ['openai' as const],
  speakLine: vi.fn(async () => readFile('tests/fixtures/hello.wav')),
}));

let root: string;
afterEach(async () => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  await rm(root, { force: true, recursive: true });
});

async function setup(realLipSync = false) {
  if (!realLipSync) vi.spyOn(rhubarb, 'runRhubarb').mockResolvedValue([]);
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
  return { api, path, input, audio: body.assets[1].id, base, people: body.characters! };
}

it.each(['silent', 'voices', 'reuse', 'recording'])('keeps the custom action duration or warns on %s', async mode => {
  const { input, audio, people } = await setup();
  const project = { characters: [{ ...people[0], character: { artId: people[0].id } }],
    assets: [{ kind: 'audio', id: audio }] } as Project;
  vi.spyOn(sceneLibrary, 'libraryCharacter').mockResolvedValue({
    kind: 'svg-rig', id: people[0].id, name: 'Haru', packVersion: 1, pack: fixturePack(),
  });
  const episode = { id: 'check', title: 'Check' } as Episode;
  const draft: PerformanceInput = { ...input, cast: input.cast.slice(0, 1),
    source: mode === 'silent' || mode === 'recording' ? mode : 'voices',
    script: '[Mina] [ac: signal] Hi', recordingId: audio };
  replaceActions([parseAction({ name: 'signal', label: 'Signal', duration: 3, play: 'loop', supports: ['svg-rig'],
    keys: [{ t: 0 }], tracks: [{ part: 'arm-left', keys: [{ at: 0 }, { at: .5, rotate: 75 }, { at: 1 }] }] })]);
  try {
    let path = 'tests/fixtures/hello.wav';
    if (mode === 'reuse') {
      const first = await buildPerformance({ ...draft, script: '[Mina] Hi' }, project, episode, () => undefined);
      episode.projectScene = first.record;
      path = join(root, 'saved.wav');
      await writeFile(path, first.media!.bytes);
      vi.clearAllMocks();
    }
    const { record } = await buildPerformance(draft, project, episode, () => path);
    if (mode === 'reuse') expect(speakLine).not.toHaveBeenCalled();
    if (mode === 'recording') expect(record.performance?.warnings.join(' ')).toContain('signal is clipped');
    else expect(record.actors[0].timeline.marks?.actions[0].endMs).toBe(3000);
  } finally { replaceActions([]); }
}, 30000);

function audioDuration(base: string, id: string) {
  const path = join(root, '.checkout', 'projects', base, 'media', id);
  return Math.round(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path])) * 1000);
}

it('pads reused voices through the last stand without shifting any speech', async () => {
  const { api, path, input, base } = await setup();
  input.source = 'voices';
  input.script = '[Rafi] [ac: sit] Hello there\n[Rafi] This is great';
  const url = path + '/performance';
  const first = (await api.put(url).send({ input, revision: null }).expect(200)).body.episodes[0].projectScene;
  vi.clearAllMocks();
  input.script = input.script.replace('great', '[ac: stand] great');
  const scene = (await api.put(url).send({ input, revision: first.id }).expect(200)).body.episodes[0].projectScene;
  expect(speakLine).not.toHaveBeenCalled();
  expect(scene.performance.spans).toEqual(first.performance.spans);
  const { startMs, endMs } = scene.performance.spans[1];
  const standing = startMs + Math.round((endMs - startMs) * 7 / 13) + SIT_TRANSITION_MS;
  expect.soft(audioDuration(base, scene.audioAssetId)).toBeGreaterThanOrEqual(standing);
  expect(encodedFrameMs(scene.durationMs, scene.durationMs)).toBeGreaterThanOrEqual(standing);
}, 30000);

for (const source of ['silent', 'voices', 'recording']) {
  it.each(['wave', 'walk right', 'happy'])('handles final %s in ' + source, async phrase => {
    const { api, path, input, base, audio } = await setup();
    input.source = source;
    if (source === 'recording') input.recordingId = audio;
    input.script = phrase === 'happy' ? '[Mina] [ex: happy @100%] This is great!' : '[Mina] This is great! [ac: ' + phrase + ']';
    const saved = await api.put(path + '/performance').send({ input, revision: null }).expect(200);
    const scene = saved.body.episodes[0].projectScene;
    const end = scene.performance.spans[0].endMs;
    if (source === 'recording') {
      expect(scene.durationMs).toBe(end);
      expect(scene.performance.warnings.join(' ')).toContain(phrase);
      return;
    }
    const marks = scene.actors[0].timeline.marks;
    if (phrase === 'wave') expect(marks.actions[0]).toMatchObject({ startMs: end, endMs: end + ACTION_MS });
    if (phrase === 'walk right') expect(marks.body[0]).toMatchObject({ startMs: end, endMs: end + 600 });
    if (phrase === 'happy') {
      expect(marks.expressions.at(-1)).toMatchObject({ expression: 'happy', startMs: end });
      expect(encodedFrameMs(scene.durationMs, scene.durationMs)).toBeGreaterThanOrEqual(end + TRANSITION_MS);
    }
    if (source === 'voices') expect(audioDuration(base, scene.audioAssetId)).toBe(scene.durationMs);
  }, 30000);
}

it('warns about a clipped stand-up even when a final wave also misses the recording', async () => {
  const { api, path, input, audio } = await setup();
  input.source = 'recording';
  input.recordingId = audio;
  input.script = '[Rafi] [ac: sit] Hello there\n[Rafi] This is [ac: stand] great! [ac: wave]';
  const saved = await api.put(path + '/performance').send({ input, revision: null }).expect(200);
  const warnings = saved.body.episodes[0].projectScene.performance.warnings.join(' ');
  expect(warnings).toContain('wave');
  expect(warnings).toContain('final stand-up');
}, 30000);

it.each(['unrelated', 'actor', 'narrator'])('keeps dialogue through an in-flight %s change', async change => {
  const { api, path, input, base, people } = await setup();
  input.cast = input.cast.slice(0, 1);
  input.source = 'voices';
  input.narratorId = people[1].id;
  input.script = '[Mina] Hello!\n[Narrator] Welcome.';
  const person = people[change === 'actor' ? 0 : 1];
  const url = path + '/performance';
  vi.mocked(speakLine).mockImplementationOnce(async () => {
    if (change === 'unrelated') await api.post(base + '/characters').send({ ...person, name: 'Sam' }).expect(201);
    else await api.patch(base + '/characters/' + person.id).send({ ...person, anchorY: .9 }).expect(200);
    return readFile('tests/fixtures/hello.wav');
  });
  const save = () => api.put(url).send({ input, revision: null });
  if (change === 'unrelated') {
    const saved = await save().expect(200);
    expect(saved.body.characters).toHaveLength(3);
    return;
  }
  await save().expect(409);
  expect((await api.get(base)).body.episodes[0].projectScene).toBeUndefined();
  vi.clearAllMocks();
  await save().expect(200);
  expect(speakLine).not.toHaveBeenCalled();
}, 30000);

it('refreshes starter art on rebuild and only regenerates when the voice changes', async () => {
  const { api, path, input, base, people: [mina] } = await setup();
  input.source = 'voices';
  input.script = '[Mina] Hello!';
  const save = async (revision: string | null) =>
    (await api.put(path + '/performance').send({ input, revision }).expect(200)).body.episodes[0].projectScene;
  const first = await save(null);
  const character = { ...mina.character, outfitColor: '#112233' };
  const patch = base + '/characters/' + mina.id;
  await api.patch(patch).send({ ...mina, character }).expect(200);
  const changed = await save(first.id);
  expect(changed.actors[0].character).toEqual(character);
  expect(changed.audioAssetId).toBe(first.audioAssetId);
  expect(speakLine).toHaveBeenCalledTimes(1);
  await api.patch(patch).send({ ...mina, character, voice: { ...mina.voice, voice: 'nova' } }).expect(200);
  const voiced = await save(changed.id);
  expect(voiced.audioAssetId).not.toBe(first.audioAssetId);
  expect(speakLine).toHaveBeenCalledTimes(2);
  expect(vi.mocked(speakLine).mock.calls[1][1].voice).toBe('nova');
}, 30000);

it('rejects clearly overlong dialogue before any provider call', async () => {
  const { api, path, input } = await setup();
  input.source = 'voices';
  input.script = Array(50).fill('[Mina] ' + 'Hello '.repeat(20)).join('\n');
  const result = await api.put(path + '/performance').send({ input, revision: null });
  expect(speakLine).not.toHaveBeenCalled();
  expect(result.status).toBe(400);
  expect(result.body.error).toMatch(/three minutes/i);
}, 60000);

it('accepts a borderline estimate but stops as soon as actual audio plus gaps exceeds three minutes', async () => {
  const { api, path, input } = await setup();
  input.source = 'voices';
  input.script = Array(6).fill('[Mina] ' + 'Hello '.repeat(69)).join('\n');
  const file = join(root, 'slow.wav');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '45', file]);
  const slow = await readFile(file);
  for (let i = 0; i < 4; i++) vi.mocked(speakLine).mockResolvedValueOnce(slow);
  await api.put(path + '/performance').send({ input, revision: null }).expect(400);
  expect(speakLine).toHaveBeenCalledTimes(4);
}, 30000);

it('persists an editable silent scene, rejects stale or invalid edits and splits a real recording', async () => {
  const { api, path, input, audio } = await setup(true);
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
  const { api, path, input } = await setup(true);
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

it('pads a final scripted jump through its entire clip', async () => {
  const {api,path,input}=await setup();
  input.script='[Mina] Hello [ac: jump]';
  const saved=await api.put(path+'/performance').send({input,revision:null}).expect(200);
  const scene=saved.body.episodes[0].projectScene;
  const jump=scene.actors[0].timeline.marks.body[0];
  expect(jump.endMs-jump.startMs).toBe(ACTION_CLIPS.jump.durationMs);
  expect(scene.durationMs).toBeGreaterThan(jump.endMs);
});

it('allows a full trailing gesture after a jump',async()=>{
  const {api,path,input}=await setup();
  input.script='[Mina] [ac: jump] Hi [ac: wave]';
  const saved=await api.put(path+'/performance').send({input,revision:null}).expect(200);
  const scene=saved.body.episodes[0].projectScene;
  expect(scene.durationMs).toBeGreaterThanOrEqual(scene.performance.spans[0].endMs+ACTION_MS);
});

it('reuses cast voices across a scene edit and reports a deleted room in preview and export', async () => {
  const { api, path, input, base } = await setup();
  const project = (await api.post(base + '/assets').attach('media', 'samples/first-scene/set.svg',
    { filename: 'My desk.svg', contentType: 'image/svg+xml' }).expect(201)).body;
  const desk = project.assets.at(-1);
  input.source = 'voices';
  const save = (revision: string | null) => api.put(path + '/performance').send({ input, revision }).expect(200);
  const first = (await save(null)).body.episodes[0].projectScene;
  vi.clearAllMocks();
  input.script = input.script.replace('[Rafi]', '[Rafi] [scene: my desk]');
  const next = (await save(first.id)).body.episodes[0].projectScene;
  expect(speakLine).not.toHaveBeenCalled();
  expect(next.audioAssetId).toBe(first.audioAssetId);
  expect(next.scenes).toEqual([{ name: desk.name, id: desk.id, startMs: first.performance.spans[1].startMs }]);
  expect((await api.get(path + '/scene').expect(200)).body.scene.pictures[desk.id]).toMatch(/^data:/);
  await rm(join(root, '.checkout', 'projects', base, desk.location));
  expect((await api.get(path + '/scene').expect(400)).body.error).toContain(desk.name);
  expect((await api.post(path + '/render').expect(400)).body.error).toContain(desk.name);
}, 30000);
