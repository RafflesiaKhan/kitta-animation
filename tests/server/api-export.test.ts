import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from '../../server/index';
import * as render from '../../server/render';

vi.mock('../../server/render', async (orig) => {
  const actual = await orig<typeof import('../../server/render')>();
  return { ...actual, renderVideo: vi.fn(actual.renderVideo) };
});
import { STARTERS } from '../../shared/character/starters';

const id = '11111111-1111-4111-8111-111111111111';
const wav = join('data', 'audio', `${id}.wav`);
const { name: _n, ...character } = STARTERS.kit;
const timeline = { durationMs: 600, cues: [{ startMs: 0, endMs: 300, shape: 'D' }], lines: [{ text: '', startMs: 0, endMs: 600, expression: 'neutral', gesture: 'none' }] };
const body = { character, timeline, audioId: id, format: { aspect: '16:9', transparent: false } };
const made: string[] = [];
beforeAll(() => {
  mkdirSync(join('data', 'audio'), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(__dirname, '../fixtures/hello.wav'), '-ac', '1', '-ar', '44100', wav]);
});
afterAll(() => { rmSync(wav, { force: true }); made.forEach((f) => rmSync(join('data', 'exports', f), { force: true })); });

describe('export API', () => {
  it('starts a 3D video for a saved voiceover', async () => {
    const app = createApp();
    await request(app).post('/api/export3d').send({ audioId: '22222222-2222-4222-8222-222222222222', durationMs: 600 }).expect(404);
    await request(app).post('/api/export3d').send({ audioId: id, durationMs: 1e9 }).expect(400);
    const { body: job } = await request(app).post('/api/export3d').send({ audioId: id, durationMs: 600 }).expect(201);
    expect(job).toEqual({ id: expect.any(String), total: 18 });
    await request(app).post(`/api/projects/render3d/${job.id}/finish`).expect(400); // the browser must send its frames first
  });

  it.each(['webm', 'mov'] as const)('cuts a 3D video into a see-through circle as %s', async (circle) => {
    const app = createApp();
    await request(app).post('/api/export3d').send({ audioId: id, durationMs: 200, circle: 'gif' }).expect(400);
    const { body: job } = await request(app).post('/api/export3d').send({ audioId: id, durationMs: 200, circle }).expect(201);
    const jpeg = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=0xff6633:s=1080x1080', '-frames:v', '1', '-f', 'mjpeg', '-']);
    const url = `/api/projects/render3d/${job.id}`;
    await request(app).post(`${url}/frames?first=0&sizes=${Array(job.total).fill(jpeg.length)}`).set('Content-Type', 'image/jpeg').send(Buffer.concat(Array(job.total).fill(jpeg))).expect(204);
    const res = await request(app).post(`${url}/finish`).buffer(true).parse((r, done) => {
      const parts: Buffer[] = []; r.on('data', d => parts.push(d)); r.on('end', () => done(null, Buffer.concat(parts)));
    }).expect(200);
    expect(res.headers['content-disposition']).toContain('scene.' + circle);
    const file = join('data', 'exports', `circle-test.${circle}`);
    mkdirSync(join('data', 'exports'), { recursive: true });
    writeFileSync(file, res.body);
    made.push(`circle-test.${circle}`);
    expect(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames', '-of', 'csv=p=0', file]).toString()).toMatch(new RegExp(`video,${job.total}\\b[^]*audio`));
    const last = execFileSync('ffmpeg', ['-v', 'error', ...(circle === 'webm' ? ['-c:v', 'libvpx-vp9'] : []), '-i', file, '-vf', `select=eq(n\\,${job.total - 1})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1e8 });
    const at = (x: number, y: number) => [...last.subarray((y * 1080 + x) * 4, (y * 1080 + x) * 4 + 4)];
    expect(at(5, 5)[3]).toBe(0);
    expect(at(1074, 1074)[3]).toBe(0);
    expect(at(540, 3)[3]).toBeGreaterThan(250);
    const [r, g, b, a] = at(540, 540);
    expect(a).toBeGreaterThan(250);
    for (const [got, want] of [[r, 0xff], [g, 0x66], [b, 0x33]]) expect(Math.abs(got - want)).toBeLessThan(8);
  }, 30000);

  it('404s an unknown audioId and 400s bad bodies', async () => {
    const app = createApp();
    await request(app).post('/api/export').send({ ...body, audioId: '22222222-2222-4222-8222-222222222222' }).expect(404, { error: 'Audio not found' });
    await request(app).post('/api/export').send({ ...body, format: { aspect: '4:3', transparent: false } }).expect(400, { error: 'Invalid request' });
    await request(app).post('/api/export').send({ ...body, timeline: { durationMs: 'x', cues: [], lines: [] } }).expect(400, { error: 'Invalid request' });
  });

  it('streams NDJSON progress then done, and serves the file as a download', async () => {
    const app = createApp();
    const res = await request(app).post('/api/export').send(body).expect(200);
    expect(res.headers['content-type']).toMatch(/application\/x-ndjson/);
    const lines = res.text.trim().split('\n').map((l) => JSON.parse(l));
    const last = lines.at(-1);
    expect(last).toMatchObject({ done: true, url: expect.stringMatching(/^\/api\/exports\/[0-9a-f-]{36}\.mp4$/) });
    expect(lines.length).toBeLessThanOrEqual(22);
    lines.slice(0, -1).forEach((l) => expect(l.progress).toBeGreaterThanOrEqual(0));
    made.push(last.url.split('/').pop());
    const dl = await request(app).get(last.url).expect(200);
    expect(dl.headers['content-disposition']).toMatch(/attachment/);
    expect(existsSync(join('data', 'exports', made[0]))).toBe(true);
  }, 60_000);

  it('ends with an error line and leaves no partial file when rendering fails', async () => {
    const dir = join('data', 'exports');
    mkdirSync(dir, { recursive: true });
    const before = readdirSync(dir);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(render.renderVideo).mockImplementationOnce(async ({ outPath, onProgress }) => {
      onProgress?.(1, 100);
      writeFileSync(outPath, 'partial');
      throw new Error('boom: secret detail');
    });
    const res = await request(createApp()).post('/api/export').send(body).expect(200);
    const lines = res.text.trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.at(-1)).toEqual({ error: 'Export failed. Please try again.' });
    expect(res.text).not.toContain('boom');
    expect(readdirSync(dir)).toEqual(before);
    log.mockRestore();
  });

  it('serves only uuid.mp4/webm names', async () => {
    const app = createApp();
    await request(app).get('/api/exports/..%2Fpackage.json').expect(404);
    await request(app).get('/api/exports/notes.txt').expect(404);
    await request(app).get('/api/exports/11111111-1111-4111-8111-111111111111.mp4').expect(404);
  });
});

it('ignores an empty or deleted base only when a room covers frame zero', async () => {
  const {validateExport} = await import('../../server/validate');
  const {readBackground} = await import('../../server/backgrounds');
  const module = await import('../../server/backgrounds');
  const read = vi.spyOn(module,'readBackground').mockImplementation(async key=>{
    if(key!==id) throw Error();
    return {png:Buffer.from('stub')} as Awaited<ReturnType<typeof readBackground>>;
  });
  const app = createApp();
  try {
    for(const base of ['', '22222222-2222-4222-8222-222222222222']){
      const input = {...body,timeline:{...timeline,scenes:[{startMs:0,id,name:'Room'}]},
        composition:{background:{kind:'picture',id:base},placement:{x:.5,bottom:0,scale:1,flip:false}}};
      expect(validateExport(input)).toBeTruthy();
      vi.mocked(render.renderVideo).mockResolvedValueOnce(undefined);
      await request(app).post('/api/export').send(input).expect(200);
      input.timeline.scenes[0].startMs=100;
      const response=await request(app).post('/api/export').send(input).expect(400);
      expect(response.body.error).toMatch(/start of the video/i);
    }
  } finally { read.mockRestore(); }
});
