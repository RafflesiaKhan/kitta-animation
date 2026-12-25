// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  deleteBackground,
  listBackgrounds,
  readBackground,
  renameBackground,
  saveBackground,
  setReference,
} from '../../server/backgrounds';
import { projectRoutes } from '../../server/projects';
import { listThemes, saveTheme, themeDraft } from '../../server/themes';
import { RoomJobs, draftTheme, type RoomConnect } from '../../server/rooms';
import { roomArt } from '../../server/room-art';
import type { ChatBlock } from '../../server/tool-chat';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'kitta-rooms-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const palette = ['fffafa', '124357', 'ffeaca', 'adefaa', 'cf9898', 'ddbbac', '666666', '44bbaf'].map((c, i) => ({
  name: 'Colour ' + i,
  hex: '#' + c,
}));
const design = {
  name: 'Office',
  palette,
  style: 'Flat',
  lighting: 'Warm',
  cameraHeight: 'Eye level',
  floorLine: 950,
  items: ['Fern'],
};
const theme = { ...design, description: 'Modern office' };
const svg =
  '<svg width="1920" height="1080" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#fffafa"/></svg>';
const mocks =
  (responses: unknown[], calls: ChatBlock[][] = []): RoomConnect =>
  (provider, model) => ({
    provider,
    model,
    async send(blocks) {
      calls.push(blocks);
      const input = responses.shift();
      if (input instanceof Error) throw input;
      return { input, usage: { provider, model, kind: 'draw', at: '', cost: 0.01, input: 1, output: 1, total: 2 } };
    },
  });
it('drafts once, validates including bad replies, and edits without dropping fields', async () => {
  const calls: ChatBlock[][] = [];
  const draft = await draftTheme(theme.description, mocks([design], calls));
  expect(draft).toMatchObject({ theme, cost: 0.01 });
  expect(calls).toHaveLength(1);
  const saved = await saveTheme(root, draft.theme);
  await saveTheme(root, { ...saved, style: 'Pastels' });
  expect(await listThemes(root)).toEqual([{ ...saved, style: 'Pastels' }]);
  for (const bad of [
    { style: [] },
    { palette: [] },
    { name: '' },
    { floorLine: 0 },
    { items: [2] },
    { cameraHeight: 5 },
    { lighting: null },
    { description: '' },
    { extra: 1 },
  ]) {
    expect(() => themeDraft({ ...theme, ...bad })).toThrow();
  }
  await expect(draftTheme('Test', mocks([{}]))).rejects.toThrow();
});
it('matches extension, case and whitespace while tolerating duplicate legacy metadata', async () => {
  const a = await saveBackground('image/svg+xml', Buffer.from(svg), 'Meeting Room.png', root);
  await expect(saveBackground('image/svg+xml', Buffer.from(svg), '  meeting   ROOM.WeBp ', root)).rejects.toThrow(
    /ROOM 2/,
  );
  const b = await saveBackground('image/svg+xml', Buffer.from(svg), 'Desk', root);
  await expect(renameBackground(root, b.id, 'Meeting room')).rejects.toThrow(/2/);
  for (const name of ['bad[', 'line\nbreak', 'bad]', ' .svg'])
    await expect(renameBackground(root, b.id, name)).rejects.toThrow();
  await writeFile(join(root, 'meta.json'), JSON.stringify([a, { ...b, name: a.name }]));
  expect(await listBackgrounds(root)).toHaveLength(2);
  await renameBackground(root, b.id, 'Desk 2');
}, 20000);
it('rejects unsafe and palette-changing markup, and corrects all three paints', () => {
  for (const tag of [
    '<script/>',
    '<filter/>',
    '<path style="mix-blend-mode:multiply"/>',
    '<path filter="none"/>',
    '<text>Hi</text>',
  ]) {
    expect(() => roomArt(svg.replace('</svg>', tag + '</svg>'), theme)).toThrow();
  }
  const art = roomArt(
    svg.replace(
      '</svg>',
      '<linearGradient id="a"><stop stop-color="#fffafb"/></linearGradient><path fill="#fffafb" stroke="#fffafb"/></svg>',
    ),
    theme,
  );
  expect(art.svg).not.toContain('#fffafb');
  expect(art.offPalette).toContain('#fffafb');
});
async function wait(j: { status: string }) {
  await vi.waitFor(() => expect(j.status).not.toBe('running'), { timeout: 20000 });
}
it('reviews the corrected image, keeps a valid draft at the limit, shares the first reference, saves source and switches reference', async () => {
  const t = await saveTheme(root, theme);
  const calls: ChatBlock[][] = [];
  const jobs = new RoomJobs(
    root,
    mocks([{ svg: svg.replace('#fffafa', '#fffafb') }, { svg: '<script/>' }, {}, {}, { svg }, { done: true }], calls),
  );
  const first = await jobs.start({ name: 'Meeting', themeId: t.id });
  await wait(first);
  expect(first).toMatchObject({ rounds: 4, status: 'preview', cost: 0.04 });
  expect(first.error).toMatch(/check/i);
  expect(calls[1][0]).toMatchObject({ text: expect.stringContaining('#fffafb') });
  expect(calls[1][1].type).toBe('image');
  expect(await listBackgrounds(root)).toEqual([]);
  const a = await jobs.approve(first.id);
  const second = await jobs.start({ name: 'Desk', themeId: t.id });
  await wait(second);
  expect(calls[4][1]).toEqual({ type: 'image', png: (await readBackground(a.id, root)).png });
  const b = await jobs.approve(second.id);
  for (const rec of [a, b]) {
    expect(rec.floorLine).toBe(theme.floorLine);
    const source = await readFile(join(root, rec.id + '.svg'), 'utf8');
    expect(source).not.toContain('#fffafb');
    expect(source).not.toContain('image');
  }
  await setReference(root, b.id);
  expect((await listBackgrounds(root)).find((r) => r.reference)?.id).toBe(b.id);
}, 40000);
it('stops on provider failure and resumes after restart without resetting calls', async () => {
  const jobs = new RoomJobs(root, mocks([new Error('secret')]));
  const j = await jobs.start({ name: 'Desk' });
  await wait(j);
  expect(j).toMatchObject({ rounds: 1, status: 'failed' });
  expect(j.error).not.toContain('secret');
  const restarted = new RoomJobs(root, mocks([{ svg }, { done: true }]));
  const resumed = restarted.resume(j.id);
  await wait(resumed);
  expect(resumed).toMatchObject({ rounds: 3, status: 'preview' });
  const another = await restarted.start({ name: 'Hall' });
  restarted.cancel(another.id);
  expect(another.status).toBe('cancelled');
}, 25000);
it('copies a library picture into a project independent of the original', async () => {
  const a = await saveBackground('image/svg+xml', Buffer.from(svg), 'Office', root);
  const t = await saveTheme(root, theme);
  const api = request(
    express()
      .use(express.json())
      .use(projectRoutes(join(root, 'projects'), { backgroundsDir: root })),
  );
  const { body: p } = await api.post('/').send({ name: 'P', style: 'svg' }).expect(201);
  await api
    .post('/' + p.id + '/theme')
    .send({ themeId: t.id })
    .expect(200);
  const { body } = await api
    .post('/' + p.id + '/background')
    .send({ id: a.id })
    .expect(201);
  expect(body.themeId).toBe(t.id);
  await deleteBackground(a.id, root);
  await api.get('/' + p.id + '/assets/' + body.assets[0].id).expect(200);
}, 10000);

it.each(['openai', 'anthropic'] as const)(
  'uses only the selected %s drawing model and rejects stale estimates',
  async (provider) => {
    const settings = await import('../../server/settings');
    const openai = await import('../../server/openai');
    const anthropic = await import('../../server/anthropic');
    const { roomRoutes } = await import('../../server/rooms');
    const model = provider === 'openai' ? 'gpt-6.2-astra' : 'claude-opus-5-5';
    const connection = mocks([design, { svg }, { done: true }]);
    const mock = (system: string, spec: import('../../server/tool-chat').ToolSpec) =>
      connection(provider, model, system, spec);
    const o = vi.spyOn(openai, 'openaiToolChat').mockImplementation(mock);
    const a = vi.spyOn(anthropic, 'claudeToolChat').mockImplementation(mock);
    vi.spyOn(settings, 'setting').mockImplementation((key) =>
      key === 'VECTOR_DRAW_PROVIDER' ? provider : key.endsWith('_MODEL') ? model : 'mock',
    );
    try {
      const api = request(express().use(express.json()).use(roomRoutes(root)));
      const {
        body: { offer },
      } = await api.get('/');
      expect(offer).toMatchObject({ model, provider, available: true });
      await api
        .post('/')
        .send({ op: 'draft', description: 'Office', quote: { ...offer, model: 'other' } })
        .expect(400);
      await api.post('/').send({ op: 'draft', description: 'Office', quote: offer }).expect(200);
      await api.post('/').send({ op: 'start', name: 'Room', quote: offer }).expect(200);
      await vi.waitFor(async () => expect((await api.get('/')).body.jobs[0].status).toBe('preview'), {
        timeout: 10000,
      });
      expect(provider === 'openai' ? a : o).not.toHaveBeenCalled();
      const calls = (provider === 'openai' ? o : a).mock.calls;
      expect(calls).toHaveLength(2);
      for (const [system, spec, selected, options] of calls) {
        expect(system).toContain(spec.name);
        expect(selected).toBe(model);
        expect(options?.singleAttempt).toBe(true);
      }
    } finally {
      vi.restoreAllMocks();
    }
  },
  15000,
);

it('deduplicates project copies and checks imported and renamed picture names', async () => {
  const a=await saveBackground('image/svg+xml',Buffer.from(svg),'Office',root);
  const api=request(express().use(express.json()).use(projectRoutes(join(root,'projects'),{backgroundsDir:root})));
  const {body:p}=await api.post('/').send({name:'P',style:'svg'});
  const path='/'+p.id;
  const first=await api.post(path+'/background').send({id:a.id}).expect(201);
  const again=await api.post(path+'/background').send({id:a.id}).expect(200);
  expect(again.body.alreadyAdded).toBe(true);
  expect(again.body.assets).toEqual(first.body.assets);
  const duplicate=await api.post(path+'/assets').attach('media',Buffer.from(svg),'OFFICE.svg').expect(400);
  expect(duplicate.body.error).toMatch(/OFFICE 2/i);
  const asset=first.body.assets[0];
  const rename=path+'/assets/'+asset.id+'/rename';
  await api.post(rename).send({name:'bad]'}).expect(400);
  const changed=await api.post(rename).send({name:'Lobby'}).expect(200);
  expect(changed.body.assets[0]).toMatchObject({name:'Lobby',id:asset.id});
  await api.get(path+'/assets/'+asset.id).expect(200);
},15000);

it.each(['cancel','restart'])('keeps a valid drawing available after %s',async mode=>{
  const jobs=new RoomJobs(root,mocks([]));
  const j=await jobs.start({name:'Office'});
  await wait(j);
  const file=join(root,'drafts',j.id+'.json');
  await writeFile(file,JSON.stringify({...j,svg,status:'running',rounds:2}));
  const recovered=new RoomJobs(root,()=>({provider:'openai',model:'test',send:()=>new Promise(()=>{})}));
  if(mode==='cancel'){recovered.resume(j.id);recovered.cancel(j.id);}
  expect(recovered.list()[0].error).toMatch(/finish checking/i);
  expect((await recovered.approve(j.id)).name).toBe('Office');
},15000);

it('serializes competing first rooms until a reference exists',async()=>{
  const t=await saveTheme(root,theme);
  const jobs=new RoomJobs(root,()=>({provider:'openai',model:'test',send:()=>new Promise(()=>{})}));
  const attempts=await Promise.allSettled(['A','B'].map(name=>jobs.start({name,themeId:t.id})));
  expect(attempts.filter(a=>a.status==='fulfilled')).toHaveLength(1);
  expect(attempts.find(a=>a.status==='rejected')?.reason.message).toMatch(/Approve or discard/);
});

it('offers a manual resume when the provider fails during review', async () => {
  const jobs = new RoomJobs(root, mocks([{svg}, new Error('offline'), {done:true}]));
  const job = await jobs.start({name:'Office'});
  await wait(job);
  expect(jobs.list()[0]).toMatchObject({status:'failed', hasImage:true, rounds:2});
  jobs.resume(job.id);
  await wait(job);
  expect(job).toMatchObject({status:'preview', rounds:3});
}, 20000);
