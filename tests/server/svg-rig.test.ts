import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Resvg } from '@resvg/resvg-js';
import { CHARACTERS_DIR } from '../../server/characters';
import { setSettingsFileForTests, resetSettingsCache } from '../../server/settings';
import { publishRig, readRig, readRigWith, listRigs, RigStorageError } from '../../server/svg-rig-storage';
import { cancelRigJob, discardRigJob, getRigJob, listRigJobs, resumeRigJob, rigJobFile, rigModels, setRigChatForTests, startRigJob, viewProblems } from '../../server/svg-rig-create';
import { hydrateScene, snapshotScene } from '../../server/scene';
import { AnthropicError } from '../../server/anthropic';
import { recordUsage } from '../../server/usage';
import { createApp } from '../../server/index';
import { fixtureArt, fixturePack } from '../../shared/svg-rig-fixture';
import type { RigJob } from '../../shared/svg-rig-job';
import type { ChatBlock, ToolChat } from '../../server/tool-chat';
import type { Scene } from '../../shared/scene';

import { imageProviders, paint } from '../../server/images';
import { skeletonFromMeasure, type BodyMeasure } from '../../shared/svg-rig-measure';
vi.mock('../../server/images', () => ({ paint: vi.fn(), imageProviders: vi.fn(), locateMouth: vi.fn() }));

vi.mock('node:fs/promises', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs/promises')>();
  return { ...fs, readFile: vi.fn(fs.readFile) };
});

const full: BodyMeasure = {
  visible: 'full', points: {
    'head-top': { x: .5, y: .04 }, chin: { x: .5, y: .32 },
    'shoulder-left': { x: .32, y: .4 }, 'shoulder-right': { x: .68, y: .4 },
    'elbow-left': { x: .32, y: .54 }, 'elbow-right': { x: .68, y: .54 },
    'wrist-left': { x: .32, y: .65 }, 'wrist-right': { x: .68, y: .65 },
    'hip-left': { x: .43, y: .6 }, 'hip-right': { x: .57, y: .6 },
    'knee-left': { x: .43, y: .77 }, 'knee-right': { x: .57, y: .77 },
    'ankle-left': { x: .43, y: .92 }, 'ankle-right': { x: .57, y: .92 },
  }, widths: { belly: { left: .28, right: .72, y: .52 } }, posture: { headTilt: 4, lean: 2, weightShift: .5 },
};
const partial: BodyMeasure = { ...full, visible: 'head-shoulders', widths: {}, points: {
  ...full.points, 'hip-left': null, 'hip-right': null, 'knee-left': null, 'knee-right': null, 'ankle-left': null, 'ankle-right': null,
} };
// Fit Haru's authored parts to the scripted measurement like the drawing model should.
function fitted(measure: BodyMeasure) {
  const views = fixtureArt();
  const sk = skeletonFromMeasure(measure, 1);
  for (const view of Object.values(views)) {
    view.waistY = sk.waistY;
    view.groundY = sk.groundY;
  }
  const pivots: Record<string, { x: number; y: number }> = { head: sk.joints.neck, body: sk.joints.hips };
  for (const side of ['left', 'right'] as const) {
    for (const [part, landmark] of [['arm','shoulder'],['forearm','elbow'],['hand','wrist'],['leg','hip'],['shin','knee'],['foot','ankle']] as const)
      pivots[part + '-' + side] = sk.joints[landmark + '-' + side as keyof typeof sk.joints];
  }
  for (const p of views.front.parts) if (pivots[p.id]) {
    const parent = p.parent ? pivots[p.parent] : { x: 0, y: 0 };
    p.x = pivots[p.id].x - parent.x;
    p.y = pivots[p.id].y - parent.y;
  }
  return views;
}
const made: string[] = [];
let art = fitted(full);
const png = Buffer.from(new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#c98d68"/></svg>').render().asPng());

beforeAll(() => {
  setSettingsFileForTests(join(tmpdir(), `kitta-settings-${randomUUID()}.json`));
  resetSettingsCache();
  process.env.ANTHROPIC_API_KEY = 'test-key';
});
afterAll(() => {
  delete process.env.ANTHROPIC_API_KEY;
  for (const id of made) rmSync(join(CHARACTERS_DIR, id), { recursive: true, force: true });
});

async function published(name = 'Haru test') {
  const id = randomUUID();
  made.push(id);
  await mkdir(join(CHARACTERS_DIR, id), { recursive: true });
  await publishRig(id, name, fixturePack());
  return id;
}

describe('svg rig library storage', () => {
  it('publishes, lists and reads a validated pack, and rejects an invalid or damaged one', async () => {
    const id = await published();
    expect((await listRigs()).map((c) => c.id)).toContain(id);
    const c = await readRig(id);
    expect(c).toMatchObject({ kind: 'svg-rig', id, name: 'Haru test', packVersion: 1 });
    expect(c.pack?.views.front.parts.length).toBeGreaterThan(19);
    await expect(publishRig(id, 'x', { ...fixturePack(), views: {} as never })).rejects.toBeInstanceOf(RigStorageError);
    writeFileSync(join(CHARACTERS_DIR, id, 'rig-v1.json'), JSON.stringify({ version: 1 }));
    await expect(readRig(id)).rejects.toMatchObject({ code: 'invalid' });
    await publishRig(id, 'Haru test', fixturePack());
  });

  it('keeps per-use options through scene save and load, with the artwork from disk', async () => {
    const id = await published();
    const character = await readRigWith(id, { view: 'profile-left', framing: 'full', proportions: { headScale: 1.1 } });
    const scene: Scene = { title: 't', audioId: 'a', durationMs: 100, background: '', shots: [], actors: [{ id: 'h', character, x: 0.5, scale: 1, idleOffsetMs: 0, timeline: { durationMs: 100, cues: [], lines: [] } }] };
    const saved = snapshotScene(scene);
    expect(saved.actors[0].character).toEqual({ artId: id, view: 'profile-left', framing: 'full', proportions: { headScale: 1.1 } });
    const back = await hydrateScene(saved);
    expect(back.actors[0].character).toMatchObject({ kind: 'svg-rig', id, view: 'profile-left', framing: 'full', proportions: { headScale: 1.1 } });
    expect((back.actors[0].character as { pack?: unknown }).pack).toBeDefined();
  });

  it('serves the pack to the browser, adds the sample once and never takes artwork from an export request', async () => {
    const app = createApp();
    const id = await published();
    const pack = await request(app).get(`/api/characters/${id}/rig.json`);
    expect(pack.status).toBe(200);
    expect(pack.body.version).toBe(1);
    expect((await request(app).get(`/api/characters/${randomUUID()}/rig.json`)).status).toBe(404);
    const existed = (await listRigs()).some((c) => c.name === 'Haru (sample)');
    const first = await request(app).post('/api/rig-characters/sample');
    if (!existed) made.push(first.body.character.id); // never delete a sample that was already in the library
    expect((await request(app).post('/api/rig-characters/sample')).body.character.id).toBe(first.body.character.id);
    const missing = await request(app).post('/api/export').send({ audioId: 'nope' });
    expect(missing.status).toBe(404); // the audio check comes first; validation of the character is covered below
    const { validateExport } = await import('../../server/validate');
    const input = validateExport({ character: { kind: 'svg-rig', id, pack: { evil: true }, view: 'back' }, timeline: { durationMs: 1000, cues: [], lines: [] }, format: { aspect: '16:9', transparent: false } });
    expect(input?.character).toEqual({ kind: 'svg-rig', id, name: '', packVersion: 1, view: 'back' });
  });
});

// ---------- generation jobs, with a scripted model ----------

type Turn = (blocks: ChatBlock[]) => unknown | Promise<unknown>;
let script: { design: Turn; measure: Turn; view: Turn };
const calls: { tool: string; blocks: ChatBlock[] }[] = [];
const viewOf = (blocks: ChatBlock[]) => {
  const text = blocks.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join(' ');
  return (['three-quarter-left', 'profile-left', 'back', 'front'] as const).find((v) => text.includes(`Draw the ${v} view`));
};
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  calls.length = 0;
  art = fitted(full);
  vi.mocked(imageProviders).mockReturnValue(['openai']);
  vi.mocked(paint).mockReset();
  script = {
    measure: () => full,
    design: () => ({ name: 'Haru', bodyFamily: 'human', symmetric: true, handPose:'relaxed', design: 'Round head, teal kurta.', inferred: 'back' }),
    view: (blocks) => art[viewOf(blocks) ?? 'front'],
  };
  setRigChatForTests((_provider, _system, tool): ToolChat => {
    let current: keyof typeof art = 'front';
    return {
      provider: 'anthropic', model: 'test',
      async send(blocks) {
        calls.push({ tool: tool.name, blocks });
        recordUsage({ provider: 'anthropic', model: 'claude-opus-5-5', kind: 'draw', input: 1000, output: 2000 });
        if (tool.name === 'describe_character') return { input: await script.design(blocks), usage: {} as never };
        if (tool.name === 'measure_body') return { input: await script.measure(blocks), usage: {} as never };
        current = viewOf(blocks) ?? current;
        // a repair or review turn continues the view the conversation is about
        return { input: await script.view(viewOf(blocks) ? blocks : [{ type: 'text', text: `Draw the ${current} view` }, ...blocks]), usage: {} as never };
      },
    };
  });
});

const settle = async (id: string): Promise<RigJob> => {
  for (let i = 0; i < 500; i++) {
    const j = await getRigJob(id);
    if (!['design', 'measure', 'paint', 'front', 'views', 'assemble'].includes(j.stage)) return j;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('job did not settle');
};
const start = async (patch: Partial<Parameters<typeof startRigJob>[0]> = {}) => {
  const j = await startRigJob({ name: '', description: 'a shopkeeper', provider: 'anthropic', model: 'claude-opus-5-5', reference: png, ...patch });
  made.push(j.id);
  return j;
};

describe('svg rig generation job', () => {
  it.each(['child', 'teen', 'young-adult', 'adult', 'older-adult'] as const)('paints before measuring and reviews the %s painting after resume', async ageGroup => {
    const painting = Buffer.from(new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>').render().asPng());
    vi.mocked(paint).mockResolvedValue(painting);
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const { id } = await start({ ageGroup });
    expect(await settle(id)).toMatchObject({ stage: 'failed', ageGroup, painted: true });
    script.measure = () => full;
    await resumeRigJob(id);
    expect(await settle(id)).toMatchObject({ stage: 'done', ageGroup });
    expect(paint).toHaveBeenCalledTimes(1);
    const label = ageGroup.replace('-', ' ');
    expect(vi.mocked(paint).mock.calls[0][1].toLowerCase()).toContain(label);
    for (const { tool, blocks } of calls) {
      expect(blocks.filter(b => b.type === 'text').map(b => b.text).join(' ').toLowerCase()).toContain(label);
      if (tool !== 'describe_character') {
        expect(blocks).toContainEqual({ type: 'image', png: painting });
        expect(blocks).not.toContainEqual({ type: 'image', png });
      }
    }
  }, 20000);

  it('validates age on every route and rejects changing age without a painter before any call', async () => {
    const app = createApp();
    for (const path of ['characters', 'vector-jobs', 'rig-jobs']) {
      const r = await request(app).post('/api/' + path).field('ageGroup', 'senior');
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/age group/i);
    }
    for (const mode of ['never', 'auto']) {
      if (mode === 'auto') vi.mocked(imageProviders).mockReturnValue([]);
      const r = await request(app).post('/api/rig-jobs').field('provider', 'anthropic').field('model', 'claude-opus-5-5')
        .field('ageGroup', 'teen').field('paintFront', mode).attach('reference', png, 'reference.png');
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/paint/i);
    }
    expect(calls).toHaveLength(0);
  });

  it('repaints a cropped result only on Resume and reuses the finished design', async () => {
    script.design = () => ({ bodyFamily: 'human', symmetric: true, design: 'Teacher', handPose: 'raised' });
    const cropped = Buffer.from(new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>').render().asPng());
    vi.mocked(paint).mockResolvedValueOnce(cropped).mockResolvedValueOnce(png);
    script.measure = blocks => blocks.some(b => b.type === 'image' && b.png.equals(cropped)) ? partial : full;
    const { id } = await start();
    const failed = await settle(id);
    expect(failed.stage).toBe('failed');
    expect(paint).toHaveBeenCalledTimes(1);
    expect(calls.filter(c => c.tool === 'measure_body').map(c => c.blocks[0])).toEqual([{ type: 'image', png: cropped }]);
    await resumeRigJob(id);
    expect(await settle(id)).toMatchObject({ stage: 'done', painted: true });
    expect(paint).toHaveBeenCalledTimes(2);
    expect(calls.filter(c => c.tool === 'describe_character')).toHaveLength(1);
    expect(failed.painted).toBe(false);
    expect(failed.message).toMatch(/painting.*cropped.*resume.*paint again/i);
    expect(failed.message).not.toMatch(/reference/i);
  });

  it('repaints a legacy cropped checkpoint on the first Resume without measuring it again', async () => {
    const cropped = Buffer.from(new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>').render().asPng());
    vi.mocked(paint).mockResolvedValueOnce(cropped).mockResolvedValueOnce(png);
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const job = await settle((await start({ ageGroup: 'adult' })).id);
    expect(job).toMatchObject({ stage: 'failed', painted: true });
    const message = 'The painting was cropped. Retry with a full-body reference.';
    writeFileSync(join(CHARACTERS_DIR, job.id, 'work', 'rig-job.json'), JSON.stringify({ ...job, message }));
    script.measure = blocks => blocks.some(b => b.type === 'image' && b.png.equals(cropped)) ? partial : full;
    await resumeRigJob(job.id);
    expect(await settle(job.id)).toMatchObject({ stage: 'done', painted: true });
    expect(paint).toHaveBeenCalledTimes(2);
    expect(calls.filter(c => c.tool === 'describe_character')).toHaveLength(1);
    expect(calls.filter(c => c.tool === 'measure_body').map(c => c.blocks[0])).toEqual([
      { type: 'image', png: cropped }, { type: 'image', png },
    ]);
  });

  it.each(['holding', 'raised', 'joined'])('relaxes %s hands before rigging a full-body picture', async handPose => {
    script.design = () => ({ bodyFamily: 'human', symmetric: true, handPose, design: 'Teacher' });
    vi.mocked(paint).mockResolvedValue(png);
    expect(await settle((await start()).id)).toMatchObject({ stage: 'done', painted: true, paintReason: 'posed' });
    expect(vi.mocked(paint).mock.calls[0][1]).toMatch(/empty hands/i);
  });
  it('offers only models whose provider has a key', () => {
    const models = rigModels();
    expect(models.length).toBeGreaterThan(0);
    expect(models.every((m) => m.provider === 'anthropic')).toBe(true);
  });

  it('designs, draws, reviews and publishes a complete character, tallying usage', async () => {
    const job = await settle((await start()).id);
    expect(job).toMatchObject({ stage: 'done', name: 'Haru', viewsDone: ['front', 'three-quarter-left', 'profile-left', 'back'], hasCheck: true, hasSheet: true, inferred: 'back' });
    // design + measure + front + review + 3 views
    expect(job.calls).toBe(7);
    expect(job.input).toBe(7000);
    expect(job).toMatchObject({ painted: false, hasOverlay: true, visible: 'full' });
    expect(paint).not.toHaveBeenCalled();
    const draw = calls.find(c => viewOf(c.blocks) === 'front')!;
    expect(draw.blocks.some(b => b.type === 'text' && b.text.includes(JSON.stringify(skeletonFromMeasure(full, 1))))).toBe(true);
    expect(job.cost).toBeGreaterThan(0);
    const c = await readRig(job.id);
    expect(c.pack?.views['profile-right'].parts.find((p) => p.id === 'arm-left')).toBeDefined(); // mirrored
    expect(calls[0].blocks[0]).toMatchObject({ type: 'image' }); // the reference goes to the design step
    expect(calls.find((c) => c.blocks.some((b) => b.type === 'text' && b.text.includes('as Kitta renders it')))).toBeDefined();
    expect((await listRigJobs()).map((j) => j.id)).not.toContain(job.id);
  });

  it.each(['unavailable', 'never'] as const)('infers hidden legs when paint is %s', async mode => {
    if (mode === 'unavailable') vi.mocked(imageProviders).mockReturnValue([]);
    script.measure = () => partial;
    art = fitted(partial);
    const job = await settle((await start({ paintFront: mode === 'never' ? 'never' : 'auto' })).id);
    expect(job).toMatchObject({ stage: 'done', painted: false, visible: 'head-shoulders' });
    expect(job.inferred).toMatch(/back.*legs/);
    expect(paint).not.toHaveBeenCalled();
  });

  it('measures a painting and resumes a failed drawing without repeating accepted work', async () => {
    const painting = Buffer.from(new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>').render().asPng());
    vi.mocked(paint).mockResolvedValue(painting);
    script.measure = blocks => blocks.some(b => b.type === 'image' && b.png.equals(painting)) ? full : partial;
    const good = script.view;
    script.view = () => ({ parts: [] });
    const job = await settle((await start()).id);
    expect(job).toMatchObject({ stage: 'failed', painted: true, visible: 'head-shoulders' });
    script.view = good;
    await resumeRigJob(job.id);
    expect((await settle(job.id)).stage).toBe('done');
    expect(paint).toHaveBeenCalledExactlyOnceWith('openai', expect.stringContaining('Repaint exactly this character full-body'), [{ data: png, mimeType: 'image/png' }], 'portrait', expect.any(AbortSignal));
    const measures = calls.filter(c => c.tool === 'measure_body');
    expect(measures).toHaveLength(2);
    expect(measures[1].blocks).toContainEqual({ type: 'image', png: painting });
    const review = calls.find(c => c.blocks.some(b => b.type === 'text' && b.text.includes('as Kitta renders it')))!;
    expect(review.blocks).toContainEqual({ type: 'image', png });
    expect(review.blocks.filter(b => b.type === 'image').length).toBeGreaterThanOrEqual(3);
    expect((await readRig(job.id)).pack?.views.front.rest?.head?.rotate).toBe(4);
  });

  it.each(['same', 'upper'])('shares one run between concurrent Resume calls (%s case)', async casing => {
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const failed = await settle((await start({ paintFront: 'always' })).id);
    expect(failed.stage).toBe('failed');
    calls.length = 0;
    script.measure = () => full;
    vi.mocked(paint).mockResolvedValue(png);
    await Promise.all([resumeRigJob(failed.id), resumeRigJob(casing === 'upper' ? failed.id.toUpperCase() : failed.id)]);
    expect((await settle(failed.id)).stage).toBe('done');
    expect(calls.filter(c => c.tool === 'measure_body')).toHaveLength(2);
    expect(paint).toHaveBeenCalledTimes(1);
  });

  it('recovers a published pack when the final job update was interrupted', async () => {
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const job = await settle((await start()).id);
    await publishRig(job.id, job.name, fixturePack());
    const path = join(CHARACTERS_DIR, job.id, 'rig-v1.json');
    const before = readFileSync(path);
    script.measure = () => full;
    calls.length = 0;
    await resumeRigJob(job.id);
    expect((await settle(job.id)).stage).toBe('done');
    expect(readFileSync(path).equals(before)).toBe(true);
    expect(calls).toHaveLength(0);
    expect(paint).not.toHaveBeenCalled();
  });

  it('rejects discard of a published character whose job update was interrupted', async () => {
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const job = await settle((await start()).id);
    await publishRig(job.id, job.name, fixturePack());
    const path = join(CHARACTERS_DIR, job.id, 'rig-v1.json');
    const before = readFileSync(path);
    calls.length = 0;
    await expect(discardRigJob(job.id)).rejects.toMatchObject({ code: 'busy' });
    expect(readFileSync(path)).toEqual(before);
    expect(calls).toHaveLength(0);
    expect(paint).not.toHaveBeenCalled();
  });

  it('blocks resume while discarding an unfinished job', async () => {
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const job = await settle((await start()).id);
    calls.length = 0;
    const [discarded, resumed] = await Promise.allSettled([discardRigJob(job.id), resumeRigJob(job.id)]);
    expect(discarded.status).toBe('fulfilled');
    expect(resumed).toMatchObject({ status: 'rejected', reason: { code: 'busy' } });
    expect(existsSync(join(CHARACTERS_DIR, job.id))).toBe(false);
    expect(calls).toHaveLength(0);
    expect(paint).not.toHaveBeenCalled();
  });

  it('uses the same work files and discard reservation for uppercase IDs', async () => {
    script.measure = () => { throw new AnthropicError('no_credit'); };
    const job = await settle((await start()).id);
    const upper = job.id.toUpperCase();
    expect((await getRigJob(upper)).id).toBe(job.id);
    expect(rigJobFile(upper, 'reference.png')).toBe(join(CHARACTERS_DIR, job.id, 'work', 'reference.png'));
    expect(rigJobFile(upper, 'rig-job.json')).toBeNull();
    calls.length = 0;
    const [discarded, resumed, discardedAgain] = await Promise.allSettled([
      discardRigJob(job.id), resumeRigJob(upper), discardRigJob(upper),
    ]);
    expect(discarded.status).toBe('fulfilled');
    for (const result of [resumed, discardedAgain])
      expect(result).toMatchObject({ status: 'rejected', reason: { code: 'busy' } });
    expect(calls).toHaveLength(0);
  });

  it('aborts an in-flight painting before measurement or drawing', async () => {
    vi.mocked(paint).mockImplementation((_provider, _prompt, _refs, _shape, signal) =>
      new Promise((_resolve, reject) => {
        if (!signal) { reject(new Error('missing paint cancellation signal')); return; }
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }));
    const job = await start({ paintFront: 'always' });
    await vi.waitFor(() => expect(paint).toHaveBeenCalledTimes(1));
    try {
      expect((await getRigJob(job.id.toUpperCase())).stage).toBe('paint');
      expect((await cancelRigJob(job.id.toUpperCase())).stage).toBe('cancelled');
    } finally { await cancelRigJob(job.id); }
    expect(vi.mocked(paint).mock.calls[0][4]?.aborted).toBe(true);
    expect(calls.map(c => c.tool)).toEqual(['describe_character', 'measure_body']);
    expect(existsSync(join(CHARACTERS_DIR, job.id, 'work', 'painted.png'))).toBe(false);
  });

  it('keeps an always-requested painting when its own measurement fails', async () => {
    vi.mocked(paint).mockResolvedValue(png);
    let measured = false;
    script.measure = () => { if (measured) throw new AnthropicError('no_credit'); measured = true; return full; };
    const job = await settle((await start({ paintFront: 'always' })).id);
    expect(job).toMatchObject({ stage: 'failed', painted: true });
    script.measure = async () => {
      expect((await getRigJob(job.id)).stage).toBe('paint');
      return full;
    };
    await resumeRigJob(job.id);
    expect((await settle(job.id)).stage).toBe('done');
    expect(paint).toHaveBeenCalledTimes(1);
    expect(calls.filter(c => c.tool === 'measure_body')).toHaveLength(3);
  });

  it.each([true, false])('resumes pre-feature jobs with an accepted front: %s', async accepted => {
    const id = randomUUID();
    made.push(id);
    const dir = join(CHARACTERS_DIR, id, 'work');
    await mkdir(dir, { recursive: true });
    const planned = ['front', 'three-quarter-left', 'profile-left', 'back'];
    const now = new Date().toISOString();
    writeFileSync(join(dir, 'rig-job.json'), JSON.stringify({
      id, name: 'Legacy', description: '', provider: 'anthropic', model: 'claude-opus-5-5', stage: 'failed',
      viewsDone: accepted ? ['front'] : [], viewsPlanned: planned, input: 0, output: 0, cost: 0, calls: 0, repairs: 0,
      hasCheck: accepted, hasSheet: false, startedAt: now, updatedAt: now,
    }));
    writeFileSync(join(dir, 'reference.png'), png);
    writeFileSync(join(dir, 'design.json'), JSON.stringify({ design: 'Haru', bodyFamily: 'human', symmetric: true }));
    if (accepted) {
      art = fixtureArt();
      writeFileSync(join(dir, 'view-front.json'), JSON.stringify(art.front));
      let wrong = true;
      script.view = blocks => {
        const view = art[viewOf(blocks)!];
        if (!wrong) return view;
        wrong = false;
        return { ...view, waistY: view.waistY + 40 };
      };
    }
    expect(await getRigJob(id)).toMatchObject({ painted: false, hasOverlay: false, painter: null, paintFront: 'auto' });
    await resumeRigJob(id);
    const job = await settle(id);
    expect(job.stage).toBe('done');
    expect(calls.filter(c => c.tool === 'measure_body')).toHaveLength(accepted ? 0 : 1);
    expect(paint).not.toHaveBeenCalled();
    if (accepted) {
      expect((await readRig(id)).pack?.views.front.parts).toEqual(art.front.parts);
      expect(calls.some(c => c.blocks.some(b => b.type === 'text' && b.text.includes('waistY must match')))).toBe(true);
    }
  });

  it('repairs malformed measurement and joint drift', async () => {
    let measured = false, drawn = false;
    script.measure = () => { if (measured) return full; measured = true; return {}; };
    script.view = blocks => {
      const v = viewOf(blocks) ?? 'front';
      if (drawn) return art[v];
      drawn = true;
      return { ...art.front, parts: art.front.parts.map(p => p.id === 'arm-left' ? { ...p, x: p.x + 60 } : p) };
    };
    expect((await settle((await start()).id)).stage).toBe('done');
    expect(calls.filter(c => c.tool === 'measure_body')).toHaveLength(2);
    expect(calls.some(c => c.blocks.some(b => b.type === 'text' && b.text.includes('arm-left joint')))).toBe(true);
  });

  it('returns completion to a poll that read the previous running checkpoint', async () => {
    let finishDesign!: (design: unknown) => void;
    script.design = () => new Promise(resolve => { finishDesign = resolve; });
    const job = await start();
    await vi.waitFor(() => expect(finishDesign).toBeTypeOf('function'));
    const path = join(CHARACTERS_DIR, job.id, 'work', 'rig-job.json');
    const old = await readFile(path, 'utf8');
    expect(JSON.parse(old).stage).toBe('design');
    let release!: () => void;
    vi.mocked(readFile).mockImplementationOnce(() => new Promise<string>(resolve => { release = () => resolve(old); }));
    const delayedPoll = getRigJob(job.id);
    finishDesign({ handPose:'relaxed', design: 'Haru', bodyFamily: 'human', symmetric: true });
    expect((await settle(job.id)).stage).toBe('done');
    await cancelRigJob(job.id); // joins the runner if its terminal write has just finished
    release();
    expect((await delayedPoll).stage).toBe('done');
  });

  it('accepts a measured short-legged front with a waist beyond 900', async () => {
    const m = structuredClone(full);
    m.points['head-top']!.y = .10;
    for (const side of ['left', 'right'] as const) {
      m.points[`hip-${side}`]!.y = .89;
      m.points[`knee-${side}`]!.y = .895;
      m.points[`ankle-${side}`]!.y = .90;
    }
    script.measure = () => m;
    art = fitted(m);
    const job = await settle((await start()).id);
    expect(job.stage).toBe('done');
    expect((await readRig(job.id)).pack?.views.front.waistY).toBeCloseTo(909);
  });

  it('rejects unrepresentable waist framing before caching or drawing', async () => {
    const m = structuredClone(full);
    m.points['head-top']!.y = .2;
    m.points['hip-left']!.y = m.points['hip-right']!.y = .05;
    script.measure = () => m;
    const job = await settle((await start()).id);
    expect(job.stage).toBe('failed');
    expect(job.message).toMatch(/measurement.*waist/i);
    expect(calls.map(c => c.tool)).toEqual(['describe_character', 'measure_body', 'measure_body', 'measure_body']);
    for (const file of ['measure.json', 'measure-reference.json'])
      expect(existsSync(join(CHARACTERS_DIR, job.id, 'work', file))).toBe(false);
  });

  it('repairs missing full-body trunk widths and a mismatched front silhouette', async () => {
    script.measure = () => calls.filter(c => c.tool === 'measure_body').length === 1
      ? { ...full, widths: { head: full.widths.belly } } : full;
    let first = true;
    script.view = blocks => {
      if (!first) return art[viewOf(blocks) ?? 'front'];
      first = false;
      return { ...art.front, parts: art.front.parts.map(p => p.id === 'torso' ? { ...p, shapes: [] } : p) };
    };
    expect((await settle((await start()).id)).stage).toBe('done');
    expect(calls.some(c => c.tool === 'measure_body' && c.blocks.some(b => b.type === 'text' && /trunk/i.test(b.text)))).toBe(true);
    expect(calls.some(c => c.tool === 'draw_view' && c.blocks.some(b => b.type === 'text' && /torso width is 0/.test(b.text)))).toBe(true);
  });

  it('repairs a detached hand that is at the measured wrist in world coordinates', async () => {
    const wrist = skeletonFromMeasure(full, 1).joints['wrist-right'];
    let first = true;
    script.view = blocks => {
      if (!first) return art[viewOf(blocks) ?? 'front'];
      first = false;
      return { ...art.front, parts: art.front.parts.map(p => p.id === 'hand-right' ? { ...p, parent: null, ...wrist } : p) };
    };
    const job = await settle((await start()).id);
    expect(job.stage).toBe('done');
    expect(calls.some(c => c.blocks.some(b => b.type === 'text' && b.text.startsWith("Kitta's check") && /hand-right.*parent.*forearm-right/.test(b.text)))).toBe(true);
    expect((await readRig(job.id)).pack?.views.front.parts.find(p => p.id === 'hand-right')?.parent).toBe('forearm-right');
  });

  it('keeps fixed character layout out of prompts', () => {
    const dir = join(import.meta.dirname, '../../skills/kitta-svg-character');
    for (const file of readdirSync(dir).filter(f => f.endsWith('.md')))
      expect(readFileSync(join(dir, file), 'utf8')).not.toMatch(/y≈|\(500, ?600\)/);
  });

  it('sends structural problems back for a targeted repair', async () => {
    let bad = true;
    script.view = (blocks) => {
      const v = viewOf(blocks) ?? 'front';
      if (v === 'front' && bad) { bad = false; const { variants: _v, ...mouth } = art.front.parts.find((p) => p.id === 'mouth')!; return { ...art.front, parts: art.front.parts.map((p) => (p.id === 'mouth' ? mouth : p)) }; }
      return art[v];
    };
    const job = await settle((await start()).id);
    expect(job.stage).toBe('done');
    expect(job.repairs).toBeGreaterThanOrEqual(2); // the mouth repair and the visual review
    expect(calls.some((c) => c.blocks.some((b) => b.type === 'text' && /mouth: missing A/.test(b.text)))).toBe(true);
  });

  it('fails visibly on output that stays malformed, and Resume skips what is already accepted', async () => {
    let broken = true;
    script.view = (blocks) => (viewOf(blocks) === 'profile-left' && broken ? { parts: 'nonsense' } : art[viewOf(blocks)!]);
    const failed = await settle((await start()).id);
    expect(failed.stage).toBe('failed');
    expect(failed.message).toMatch(/profile-left view still had problems/);
    expect(failed.viewsDone).toEqual(['front', 'three-quarter-left']);
    expect(existsSync(join(CHARACTERS_DIR, failed.id, 'meta.json'))).toBe(false);
    broken = false;
    const before = calls.length;
    await resumeRigJob(failed.id);
    const done = await settle(failed.id);
    expect(done.stage).toBe('done');
    expect(calls.slice(before).every((c) => c.tool === 'draw_view')).toBe(true); // no new design
    expect(calls.slice(before).some((c) => c.blocks.some((b) => b.type === 'text' && b.text.includes('Draw the front view')))).toBe(false);
  });

  it('refuses body families it cannot animate yet, in words for the person', async () => {
    script.design = () => ({ bodyFamily: 'quadruped', symmetric: true, design: 'a horse' });
    const job = await settle((await start()).id);
    expect(job).toMatchObject({ stage: 'failed' });
    expect(job.message).toMatch(/Only people and two-legged animals/);
  });

  it('reports provider errors and cancels a request in flight', async () => {
    script.design = () => { throw new AnthropicError('no_credit'); };
    const failed = await settle((await start()).id);
    expect(failed.message).toMatch(/out of credit/);
    script.design = () => new Promise(() => {});
    setRigChatForTests((_p, _s, _t): ToolChat => ({ provider: 'anthropic', model: 't', send: (_b, signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')))) }));
    const job = await start();
    const cancelled = await cancelRigJob(job.id);
    expect(cancelled.stage).toBe('cancelled');
  });

  it('rejects a model that is not offered', async () => {
    await expect(startRigJob({ name: '', description: '', provider: 'openai', model: 'gpt-6.2-astra', reference: png })).rejects.toMatchObject({ code: 'bad_model' });
  });

  it('explains view problems in words the model can act on', () => {
    expect(viewProblems({ parts: [] }, 'front').join()).toMatch(/expected 1–100 parts/);
    expect(viewProblems({ ...art.front, mouthPart: null }, 'front').join()).toMatch(/needs "mouth"/);
    expect(viewProblems(art.back, 'back')).toEqual([]);
  });
});

describe('svg rig job routes', () => {
  it('requires a reference picture and a known provider', async () => {
    const app = createApp();
    expect((await request(app).get('/api/rig-models')).body.painters).toEqual(['openai']);
    expect((await request(app).post('/api/rig-jobs').field('provider', 'anthropic').field('model', 'claude-opus-5-5')
      .field('painter', 'gemini').attach('reference', png, 'reference.png')).status).toBe(400);
    expect((await request(app).post('/api/rig-jobs').field('provider', 'anthropic').field('model', 'claude-opus-5-5')).status).toBe(400);
    expect((await request(app).get('/api/rig-models')).body.models.length).toBeGreaterThan(0);
    expect((await request(app).get(`/api/rig-jobs/${randomUUID()}`)).status).toBe(404);
  });
});
