import { sceneAt } from '../../shared/scenes';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ACTION_CLIPS } from '../../shared/svg-rig-motion';
import { createApp } from '../../server/index';
import { validateExport } from '../../server/validate';
import { renderVideo } from '../../server/render';
import { directAll } from '../../server/director';
import { speakLine } from '../../server/speech';
import { runRhubarb } from '../../server/rhubarb';
import { wrapPcm } from '../../server/gemini';
import { actionsForLibrary, parseAction, registerActions, replaceActions } from '../../shared/actions';
import { StudioFrame } from '../../shared/StudioFrame';
import { fixturePack } from '../../shared/svg-rig-fixture';
import type { SvgRigCharacter } from '../../shared/svg-rig';
import { FPS, frameAt, frameCount } from '../../shared/timeline';
import { DEFAULT_COMPOSITION, type Timeline } from '../../shared/types';

vi.mock('../../server/director', () => ({ directAll: vi.fn() }));
vi.mock('../../server/rhubarb', () => ({ runRhubarb: vi.fn(), rhubarbAvailable: vi.fn() }));
vi.mock('../../server/speech', async (original) => ({ ...await original<typeof import('../../server/speech')>(), speakLine: vi.fn() }));

const app = createApp();
const audioFiles: string[] = [];
const character: SvgRigCharacter = { kind: 'svg-rig', id: '00000000-0000-4000-8000-000000000001', name: 'Haru', packVersion: 1, pack: fixturePack() };
const format = { aspect: '16:9', transparent: false } as const;
const speech = wrapPcm(Buffer.alloc(24000 * 2 * 2, 20)); // two seconds of non-silent PCM
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(speakLine).mockResolvedValue(speech);
  vi.mocked(runRhubarb).mockResolvedValue([]);
  vi.mocked(directAll).mockResolvedValue({ by: 'keywords', matches: new Map([['action:waves goodbye', 'wave']]) });
});
afterEach(() => { for (const path of audioFiles.splice(0)) rmSync(path, { force: true }); });

async function generate(texts: string[], startX?: unknown) {
  const lines = texts.map(text => ({ text, expression: 'sad', gesture: 'nod', voice: 'Kore' }));
  const r = await request(app).post('/api/tts').send({ lines, startX });
  if (r.body.audioId) audioFiles.push(join('data/audio', r.body.audioId + '.wav'));
  return r;
}

it('compiles the spec example from the supplied placement and plays its final stand over real silence', async () => {
  const r = await generate([
    "[ex: happy] Hi everyone! [ac: wave] Today I'll show you the shop.",
    '[ac: walk right] Over here we keep the sweets, [ac: explain] fresh every morning.',
    '[ac: sit] [ex: thinking] Now, let me tell you a secret… [ac: stand]',
  ], 0.25);
  expect(r.status).toBe(200);
  expect(r.body.directedBy).toBe('exact');
  expect(directAll).not.toHaveBeenCalled();
  expect(r.body.marks.expressions.map((e: { expression: string }) => e.expression)).toEqual(['happy', 'thinking']);
  expect(r.body.marks.actions.map((g: { gesture: string }) => g.gesture)).toEqual(['wave', 'explain']);
  const [walk, sit] = r.body.marks.body;
  expect(walk).toMatchObject({ state: 'walk', fromX: 0.25, toX: 0.55, by: 0.3 });
  const speechEnd = r.body.lines[2].endMs;
  expect(sit).toMatchObject({ state: 'sit', fromX: 0.55, toX: 0.55, endMs: speechEnd + 1200 });
  expect(frameAt(r.body, speechEnd).body?.action).toBe('stand-up');
  expect(r.body.durationMs).toBeGreaterThan(sit.endMs);
  expect(r.body.durationMs).toBeLessThanOrEqual(sit.endMs + Math.ceil(1000 / FPS));
  expect(frameAt(r.body, (frameCount(r.body.durationMs) - 1) * 1000 / FPS).body).toBeUndefined();
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', audioFiles[0], '-f', 's16le', '-']);
  expect(Math.round(pcm.length / 2 / 44.1)).toBe(r.body.durationMs);
  expect(pcm.subarray(Math.ceil((speechEnd + 5) * 44.1) * 2).every(byte => byte === 0)).toBe(true);
  expect(vi.mocked(speakLine).mock.calls.map(([, line]) => line.text).join(' ')).not.toMatch(/\[/);
});

it('finishes a short sit-down before the final stand-up', async () => {
  const { body } = await generate(['Almost finished [ac: sit] now [ac: stand]']);
  const sit = body.marks.body[0];
  expect(sit.endMs).toBe(sit.startMs + 2400);
  expect(body.durationMs).toBeGreaterThan(sit.endMs);
});

it('pads only the missing part of a stand overlapping the last word', async () => {
  const { body } = await generate(['[ac: sit] Nearly all the words are here [ac: stand] Bye']);
  const sit = body.marks.body[0];
  const speechEnd = body.lines[0].endMs;
  expect(sit.endMs).toBeGreaterThan(speechEnd);
  expect(sit.endMs).toBeLessThan(speechEnd + 1200);
  expect(body.durationMs).toBeGreaterThan(sit.endMs);
  expect(frameAt(body, speechEnd).body?.action).toBe('stand-up');
});

it('preserves speech duration if a stand is redundant or has already finished', async () => {
  for (const texts of [['Hello [ac: stand]'], ['[ac: sit] Take a seat.', '[ac: stand] Now we have time.']]) {
    const { body } = await generate(texts);
    expect(body.durationMs).toBe(body.lines.at(-1).endMs);
  }
});

it('sends only free wording to the director and retains the original warning token and line', async () => {
  const { body } = await generate(['[expression: FURIOUS] Hello', '[ac: thumbs up] More [action: waves goodbye] words [AC: WaVee ]']);
  expect(vi.mocked(directAll).mock.calls[0][0].map(d => d.phrase)).toEqual(['waves goodbye']);
  expect(body.directedBy).toBe('keywords');
  expect(body.warnings).toEqual(['Line 2: [AC: WaVee ] is not a known action']);
  expect(body.marks.actions.map((g: { gesture: string }) => g.gesture)).toEqual(['thumbs-up', 'wave']);
  expect(body.marks.body).toEqual([]);
  expect(body.durationMs).toBe(body.lines[1].endMs);
});

it('keeps the original opening blend and suppresses overlapping gestures for legacy long-form tags', async () => {
  const { body } = await generate(['[expression: happy] [action: wave] Hi [action: waves goodbye] there']);
  expect(vi.mocked(directAll).mock.calls[0][0].map(d => d.phrase)).toEqual(['waves goodbye']);
  expect(body.marks).toEqual({ expressions: [{ startMs: 0, expression: 'happy' }], actions: [{ startMs: 0, endMs: 2000, gesture: 'wave' }] });
  expect(frameAt(body, 0)).toMatchObject({ fromExpression: 'neutral', expression: 'happy', blend: 0 });
  expect(frameAt(body, 0).exactGesture).toBeUndefined();
  expect(frameAt(body, 0).stageX).toBeUndefined();
});

it('opts expanded long-form IDs into directed rendering and keeps legacy gesture provenance in mixed scripts', async () => {
  const { body } = await generate(['[expression: furious] [action: wave] Hi [action: thumbs up] there']);
  expect(directAll).not.toHaveBeenCalled();
  expect(body.directedBy).toBe('exact');
  expect(body.marks.body).toEqual([]);
  expect(body.marks.actions).toHaveLength(2);
  expect(body.marks.actions[0].exact).toBeUndefined();
  expect(body.marks.actions[1]).toMatchObject({ gesture: 'thumbs-up', exact: true });
});

it('preserves line choices for unknown-only and undirected scripts', async () => {
  for (const [text, warnings] of [['Hello [ex: ]', ['Line 1: [ex: ] is not a known expression']], ['Hello', undefined]] as const) {
    const { body } = await generate([text]);
    expect(body.warnings).toEqual(warnings);
    expect(body.marks).toBeUndefined();
    expect(body.directedBy).toBeUndefined();
    expect(body.lines[0]).toMatchObject({ gesture: 'nod', expression: 'sad', endMs: body.durationMs });
  }
  expect(directAll).not.toHaveBeenCalled();
});

it('rejects invalid starting positions before synthesizing speech', async () => {
  for (const startX of [1.01, -0.01, null, '0.5']) expect((await generate(['Hello'], startX)).status).toBe(400);
  expect(speakLine).not.toHaveBeenCalled();
});

const walk = { startMs: 0, endMs: 800, state: 'walk', fromX: 0.4, toX: 0.7, by: 0.3 };
const sit = { startMs: 800, endMs: 2500, state: 'sit', fromX: 0.7, toX: 0.7, standStartMs: 2000 };
const catalogMarks = { expressions: [{ startMs: 0, expression: 'furious' }], actions: [{ startMs: 50, endMs: 600, gesture: 'thumbs-up', exact: true }], body: [walk, sit] };
const validate = (marks: unknown) => validateExport({ character, format, timeline: { durationMs: 2500, cues: [], lines: [], marks } });

it('round trips the expanded catalog, optional mark fields and an empty body lane', () => {
  for (const marks of [catalogMarks, { ...catalogMarks, body: [] }]) expect(validate(marks)?.timeline.marks).toEqual(marks);
});
it('continues to accept a saved gesture from the custom action registry', () => {
  const previous = actionsForLibrary();
  try {
    registerActions([parseAction({ name: 'custom-bow', label: 'Bow', duration: 1, loop: false, keys: [{ t: 0 }] })]);
    const marks = { expressions: [{ startMs: 0, expression: 'neutral' }], actions: [{ startMs: 0, endMs: 800, gesture: 'custom-bow' }] };
    expect(validate(marks)?.timeline.marks).toEqual(marks);
  } finally { replaceActions(previous); }
});

it('rejects malformed, overlapping and out-of-range body marks', () => {
  const old = { expressions: [{ startMs: 0, expression: 'neutral' }], actions: [] };
  for (const body of [null, {}, [null], [walk, { ...sit, startMs: 799 }], [{ ...walk, fromX: -0.1 }], [{ ...walk, toX: 1.01 }],
    [{ ...walk, state: 'fly' }], [{ ...walk, by: 1 }], [{ ...sit, by: 0.3 }], [{ ...walk, standStartMs: 500 }],
    [{ ...sit, standStartMs: 799 }], [{ ...sit, toX: 0.4 }], [{ ...walk, endMs: 0 }], [{ ...sit, endMs: 2501 }]]) {
    expect(validate({ ...old, body })).toBeNull();
  }
  expect(validate({ ...old, actions: [{ startMs: 0, endMs: 50, gesture: 'wave', exact: false }] })).toBeNull();
});

it('preserves saved no-body wave and expression frames from baseline 0a376ad', () => {
  const legacy: Timeline = { durationMs: 2000, cues: [{ startMs: 0, endMs: 1000, shape: 'D' }],
    lines: [{ text: 'Hello', startMs: 0, endMs: 2000, expression: 'happy', gesture: 'wave' }],
    marks: { expressions: [{ startMs: 0, expression: 'happy' }, { startMs: 1200, expression: 'thinking' }], actions: [{ startMs: 0, endMs: 1500, gesture: 'wave' }] } };
  const timeline = validateExport({ character, format, timeline: legacy })!.timeline;
  const digests = [0, 450, 1250, 1800].map(ms => {
    const svg = renderToStaticMarkup(createElement(StudioFrame, { character, frame: frameAt(timeline, ms), width: 1920, height: 1080, ...DEFAULT_COMPOSITION }));
    return createHash('sha256').update(svg).digest('hex');
  });
  expect(digests).toEqual([
    '12f11044dbabd837b26df36b3833bd4433583d4f9057f6e0c93b397fed34f20a',
    'e127730241b109b12cb930dc965c7b7a8b1f9587e8d232860393ba8a4d49ab39',
    '27c650b6d8a92fe669959d1e69dcd839931fe06d3dfec097bbe7c5866ab416d4',
    '675feda221b6159d2c9cc7052e8015d2ec91b231aff6030661704c10c008d9b1',
  ]);
});

it('moves Haru across the first and last encoded frames of a three-second walk', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kitta-haru-walk-'));
  const outPath = join(dir, 'walk.mp4');
  try {
    await renderVideo({ character: { ...character, framing: 'full' }, format, audioPath: join(__dirname, '../fixtures/hello.wav'), outPath,
      timeline: { durationMs: 3000, cues: [], lines: [], marks: { expressions: [{ startMs: 0, expression: 'happy' }], actions: [],
        body: [{ state: 'walk', startMs: 0, endMs: 2900, fromX: 0.5, toX: 0.8 }] } } });
    const pixels = execFileSync('ffmpeg', ['-v', 'error', '-i', outPath, '-vf', "select='eq(n,0)+eq(n,89)',scale=192:108", '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    const size = 192 * 108;
    expect(pixels.length).toBe(size * 2);
    const center = (frame: Buffer) => {
      let sum = 0, count = 0;
      frame.forEach((value, i) => { if (value < 150) { sum += i % 192; count++; } });
      expect(count).toBeGreaterThan(50);
      return sum / count;
    };
    expect(center(pixels.subarray(size)) - center(pixels.subarray(0, size))).toBeGreaterThan(45);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 60_000);

it('makes room for a trailing SVG body move',async()=>{
  const {body}=await generate(['Hello [ac: jump]']);
  expect(body.marks.body[0]).toMatchObject({state:'jump'});
  expect(body.marks.body[0].endMs-body.marks.body[0].startMs).toBe(ACTION_CLIPS.jump.durationMs);
  expect(body.durationMs).toBeGreaterThan(body.marks.body[0].endMs);
});

it('makes room for a trailing saved SVG action',async()=>{
  registerActions([parseAction({name:'signal',label:'Signal',duration:2,keys:[{t:0}],supports:['svg-rig'],
    tracks:[{part:'head',keys:[{at:0,rotate:0},{at:1,rotate:30}]}]})]);
  try {
    const {body}=await generate(['Hello [ac: signal]']);
    expect(body.marks.actions[0]).toMatchObject({gesture:'signal',startMs:2000,endMs:4000});
  } finally {replaceActions([])}
});

it('keeps invalid room tags out of speech, preview and lip sync', async () => {
  const line = { text: '[scene: ] Hello', expression: 'sad', gesture: 'nod', voice: 'Kore' };
  const { body } = await generate([line.text]);
  expect(body.warnings).toHaveLength(1);
  expect(runRhubarb).toHaveBeenCalledWith(expect.any(String), 'Hello');
  await request(app).post('/api/tts/preview').send({ line }).expect(200);
  expect(vi.mocked(speakLine).mock.calls.map(([, l]) => l.text)).toEqual(['Hello', 'Hello']);
});

it('validates cut order, IDs, bounds and opaque exports including Circle', () => {
  const scene = { id: character.id, name: 'Room', startMs: 100 };
  const valid = (scenes: unknown[], aspect = '16:9', transparent = false) => validateExport({
    character, timeline: { durationMs: 200, lines: [], cues: [], scenes }, format: { aspect, transparent },
  });
  for (const aspect of ['16:9', '9:16', '1:1', 'circle']) {
    expect(valid([scene], aspect)).toBeTruthy();
    expect(valid([scene], aspect, true)).toBeNull();
  }
  for (const patch of [{ id: 'bad' }, { startMs: -1 }, { startMs: 200 }, { startMs: NaN }])
    expect(valid([{ ...scene, ...patch }])).toBeNull();
  expect(valid([scene, scene])).toBeNull();
  expect(valid([scene, { ...scene, startMs: 0 }])).toBeNull();
});

it.each(['16:9', '9:16', '1:1', 'circle'] as const)('matches the first encoded cut and opaque white matte in %s', async aspect => {
  const dir = mkdtempSync(join(tmpdir(), 'kitta-scenes-'));
  const outPath = join(dir, 'cut.mp4');
  const scenes = [{ startMs: 65, id: character.id, name: 'Red' }];
  const png = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=32x32', '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-']);
  try {
    await renderVideo({ character, format: { aspect, transparent: false }, audioPath: join(__dirname, '../fixtures/hello.wav'), outPath,
      pictures: { [character.id]: 'data:image/png;base64,' + png.toString('base64') },
      timeline: { durationMs: 130, cues: [], lines: [], scenes } });
    const rgb = execFileSync('ffmpeg', ['-v', 'error', '-i', outPath, '-vf', 'scale=100:100', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    for (const frame of [1, 2, 3]) {
      const room = sceneAt(scenes, frame * 1000 / FPS, 130);
      const green = (x: number, y: number) => rgb[3 * (frame * 10000 + y * 100 + x) + 1];
      expect(green(50, 7) < 30).toBe(!!room);
      expect(green(1, 1) > 225).toBe(!room || aspect === 'circle');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 30000);
