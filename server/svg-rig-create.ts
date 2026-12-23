import { ageDesign, type AgeGroup } from '../shared/age';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Resvg } from '@resvg/resvg-js';
import { KNOWN_MODELS } from '../shared/prices';
import { SVG_RIG_VIEWS, validateSvgRigPack, validateSvgRigView, type RigPose, type SvgRigViewId } from '../shared/svg-rig';
import { measureProblems, skeletonFromMeasure, restFromPosture, type BodyMeasure, type RigSkeleton } from '../shared/svg-rig-measure';
import { pictureOnCanvas, renderOverlay, skeletonDrift } from './svg-rig-check';
import { imageProviders, paint } from './images';
import { assemblePack, bindView, mirrorView, type ViewArt } from '../shared/svg-rig-motion';
import { RIG_RUNNING_STAGES, type RigJob, type RigModel, type RigProvider } from '../shared/svg-rig-job';
import { SvgRigCharacterView } from '../shared/character/SvgRigCharacter';
import type { FrameState, ImageProvider } from '../shared/types';
import { anthropicModel, claudeToolChat } from './anthropic';
import { CHARACTERS_DIR } from './characters';
import { drawModel, openaiToolChat } from './openai';
import { setting } from './settings';
import type { ChatBlock, ToolChat, ToolSpec } from './tool-chat';
import { trackUsage } from './usage';
import { jobMessage } from './vector-create';
import { publishRig, rigPackFile } from './svg-rig-storage';

// Creating a reference-made SVG character in the background (version 2 planning/reference-svg-character-plan.md §6):
// design → measure → optional full-body painting and measurement → front (validated, rendered and reviewed against the reference) → other views → bind the shared motion →
// validate the whole pack → publish. Every accepted result is saved in data/characters/<id>/work/, so Resume skips
// what is already paid for; meta.json is written last, so the library only lists finished characters.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const RIG_WORK_FILES = ['reference.png', 'painted.png', 'overlay.png', 'check.png', 'sheet.png'] as const;
/** Bounds per run: structural repairs per view, and model calls in all (a resumed run gets a fresh budget). */
const MAX_REPAIRS = 2;
const MAX_CALLS = 16;
const SKILL = join(import.meta.dirname, '../skills/kitta-svg-character');
const skill = (...files: string[]) => files.map((f) => readFileSync(join(SKILL, f), 'utf8')).join('\n\n');

const dirOf = (id: string) => join(CHARACTERS_DIR, id);
const workOf = (id: string) => join(dirOf(id), 'work');
const running = new Map<string, { ac: AbortController; ready: Promise<RigJob>; done: Promise<void> }>();

const discarding = new Set<string>();

export class RigJobError extends Error { constructor(public code: 'not_found' | 'busy' | 'bad_model') { super(code); } }
class StopError extends Error {}

// ---------- models ----------

const hasKey = (p: RigProvider) => Boolean(setting(p === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY'));
/** Models that can draw from a reference, for providers with a key; the configured drawing model comes first. */
export function rigModels(): RigModel[] {
  const out: RigModel[] = [];
  const add = (provider: RigProvider, model: string | undefined) => {
    if (model && hasKey(provider) && !out.some((m) => m.provider === provider && m.model === model)) out.push({ provider, model, label: `${provider === 'anthropic' ? 'Claude' : 'OpenAI'} · ${model}` });
  };
  add('anthropic', anthropicModel());
  add('openai', drawModel());
  for (const m of KNOWN_MODELS) if (m.jobs.includes('vector') && (m.provider === 'anthropic' || m.provider === 'openai')) add(m.provider, m.id);
  return out;
}

/** The conversation for one stage; tests replace it. */
export let chatFor = (provider: RigProvider, system: string, tool: ToolSpec, model: string): ToolChat =>
  provider === 'anthropic' ? claudeToolChat(system, tool, model) : openaiToolChat(system, tool, model);
export function setRigChatForTests(f: typeof chatFor) { chatFor = f; }

// ---------- tools ----------

const DESIGN_TOOL: ToolSpec = {
  name: 'describe_character',
  description: 'Describe the character in the reference so every view can be drawn consistently.',
  parameters: {
    properties: {
      name: { type: 'string', description: 'A short name for the character.' },
      bodyFamily: { type: 'string', enum: ['human', 'upright-animal', 'quadruped', 'bird', 'other'] },
      handPose: { type:'string', enum:['relaxed','holding','raised','joined','hidden'], description:'Report hands holding an object, raised, joined together, hidden or relaxed.' },
      symmetric: { type: 'boolean', description: 'true when mirroring the left-facing views gives correct right-facing views.' },
      design: { type: 'string', description: 'Silhouette, observed proportions, palette (hex), face, costume, asymmetric items.' },
      inferred: { type: 'string', description: 'What the reference does not show and what you assumed.' },
    },
    required: ['bodyFamily', 'symmetric', 'design', 'handPose'],
  },
};
const PAINT_PROMPT = 'Repaint exactly this character full-body: standing relaxed, facing the viewer, arms at the sides, the whole figure from head to feet with a margin, plain white background. Keep the art style, colours, outlines, face and the proportions of every visible part; infer only what the picture does not show.';
const MEASURE_TOOL: ToolSpec = {
  name: 'measure_body', description: 'Measure the visible character in this picture.',
  parameters: {
    properties: {
      visible: { type: 'string', enum: ['full', 'to-knees', 'to-waist', 'head-shoulders'] },
      points: { type: 'object' }, widths: { type: 'object' }, posture: { type: 'object' },
    },
    required: ['visible', 'points', 'widths', 'posture'],
  },
};
const VIEW_TOOL: ToolSpec = {
  name: 'draw_view',
  description: 'Submit the complete artwork of one view (every part, not a diff).',
  parameters: {
    properties: {
      parts: { type: 'array', items: { type: 'object' }, description: 'Parts in draw order: {id, parent, x, y, shapes, variants?}.' },
      mouthPart: { type: ['string', 'null'], description: '"mouth", or null for the back view.' },
      waistY: { type: 'number' },
      groundY: { type: 'number' },
      notes: { type: 'string', description: 'One or two lines: what you drew or changed.' },
    },
    required: ['parts', 'mouthPart', 'waistY', 'groundY'],
  },
};

interface Design { handPose?: string; name?: string; bodyFamily: string; symmetric: boolean; design: string; inferred?: string }

/** Problems with one submitted view, in words the model can act on. */
export function viewProblems(value: unknown, view: SvgRigViewId, sk?: Pick<RigSkeleton, 'waistY' | 'groundY'> | RigSkeleton): string[] {
  const v = value as Partial<ViewArt> | null;
  if (!v || typeof v !== 'object' || !Array.isArray(v.parts)) return ['parts: expected an array of parts'];
  const art: ViewArt = { parts: v.parts, mouthPart: v.mouthPart ?? null, waistY: Number(v.waistY), groundY: Number(v.groundY) };
  // Only new submissions must use the limb hierarchy that shared motions animate.
  const parents = new Map(art.parts.map(p => [p?.id, p?.parent]));
  const chainProblems: string[] = [];
  for (const side of ['left', 'right']) {
    for (const chain of [['arm', 'forearm', 'hand'], ['leg', 'shin', 'foot']]) {
      let parent = 'body';
      for (const segment of chain) {
        const part = segment + '-' + side;
        if (parents.has(part) && parents.get(part) !== parent) chainProblems.push(part + ': parent must be ' + parent);
        parent = part;
      }
    }
  }
  if (chainProblems.length) return chainProblems;
  const out = validateSvgRigView(bindView(art));
  if (view !== 'back' && art.mouthPart === null) out.push('mouthPart: this view speaks, so it needs "mouth"');
  if (out.length === 0 && sk) {
    if (view === 'front' && 'joints' in sk) out.push(...skeletonDrift(art, sk));
    else for (const level of ['waistY', 'groundY'] as const) {
      if (Math.abs(art[level] - sk[level]) > 5) out.push(level + ' must match ' + sk[level]);
    }
  }
  return out;
}
const artOf = (v: Record<string, unknown>): ViewArt => ({ parts: v.parts as ViewArt['parts'], mouthPart: (v.mouthPart as string | null) ?? null, waistY: Number(v.waistY), groundY: Number(v.groundY) });

// ---------- check pictures ----------

const REST: FrameState = { expression: 'neutral', mouth: 'X', gesture: 'none', gestureProgress: 0, blink: false, bob: 0, timeMs: 0 };
/** A sheet of the art rendered by Kitta's own renderer, as PNG (missing views fall back to the front, for previews). */
export function renderSheet(art: Partial<Record<SvgRigViewId, ViewArt>>, cells: { view?: SvgRigViewId; framing?: 'waist' | 'full'; frame?: Partial<FrameState> }[], rest?: RigPose): Buffer {
  const front = art.front!;
  const pack = assemblePack(Object.fromEntries(SVG_RIG_VIEWS.map((v) => [v, art[v] ?? front])) as Record<SvgRigViewId, ViewArt>, 'human', rest);
  const S = 320, cols = Math.min(cells.length, 6), rows = Math.ceil(cells.length / cols);
  const inner = cells.map((c, i) => `<g transform="translate(${(i % cols) * S} ${Math.floor(i / cols) * S})">${renderToStaticMarkup(createElement(SvgRigCharacterView, {
    character: { kind: 'svg-rig', id: 'preview', name: '', packVersion: 1, pack, view: c.view, framing: c.framing }, frame: { ...REST, ...c.frame }, width: S, height: S,
  }))}</g>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * S}" height="${rows * S}"><rect width="100%" height="100%" fill="#f4f1ea"/>${inner}</svg>`;
  return Buffer.from(new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng());
}
const FRONT_CHECK: Parameters<typeof renderSheet>[1] = [
  { framing: 'full' }, { frame: { expression: 'happy' } }, { frame: { expression: 'angry', mouth: 'C' } },
  { frame: { expression: 'surprised', mouth: 'D' } }, { framing: 'full', frame: { gesture: 'wave', gestureProgress: 0.5 } }, { framing: 'full', frame: { gesture: 'explain', gestureProgress: 0.5 } },
];
const FINAL_SHEET: Parameters<typeof renderSheet>[1] = [
  ...SVG_RIG_VIEWS.map((view) => ({ view, framing: 'full' as const })),
  { frame: { expression: 'happy' } }, { frame: { expression: 'sad' } }, { frame: { expression: 'angry', mouth: 'C' } },
  { frame: { expression: 'surprised', mouth: 'D' } }, { framing: 'full', frame: { gesture: 'wave', gestureProgress: 0.5 } }, { view: 'profile-left', framing: 'full', frame: { gesture: 'walk', gestureProgress: 0.125, gestureDurationMs: 2000 } },
  ...(['think', 'facepalm', 'hand-to-chest'] as const).map(gesture => ({
    framing: 'full' as const, frame: { gesture, gestureProgress: 0.5 },
  })),
];

// ---------- jobs ----------

function jobId(id: string): string {
  if (!UUID_RE.test(id)) throw new RigJobError('not_found');
  return id.toLowerCase();
}

export async function getRigJob(rawId: string): Promise<RigJob> {
  const id = jobId(rawId);
  const path = join(workOf(id), 'rig-job.json');
  const readCheckpoint = async (): Promise<RigJob> => {
    try { return JSON.parse(await readFile(path, 'utf8')) as RigJob; } catch { throw new RigJobError('not_found'); }
  };
  let job = await readCheckpoint();
  // The first read may hold the old inode while the runner saves its terminal checkpoint and exits.
  if (RIG_RUNNING_STAGES.includes(job.stage) && !running.has(id)) job = await readCheckpoint();
  job.paintFront ??= 'auto';
  job.painter ??= null;
  job.painted ??= false;
  job.hasOverlay ??= false;
  return RIG_RUNNING_STAGES.includes(job.stage) && !running.has(id) ? { ...job, stage: 'interrupted', message: 'Stopped when Kitta closed. Resume to carry on.' } : job;
}

/** Unfinished jobs (running, failed, cancelled or interrupted), newest first. */
export async function listRigJobs(): Promise<RigJob[]> {
  if (!existsSync(CHARACTERS_DIR)) return [];
  const ids = (await readdir(CHARACTERS_DIR)).filter(d => UUID_RE.test(d)).map(d => d.toLowerCase())
    .filter(id => existsSync(join(workOf(id), 'rig-job.json')));
  const jobs = await Promise.all(ids.map((id) => getRigJob(id).catch(() => null)));
  return jobs.filter((j): j is RigJob => j !== null && j.stage !== 'done').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function rigJobFile(id: string, file: string): string | null {
  if (!UUID_RE.test(id) || !(RIG_WORK_FILES as readonly string[]).includes(file)) return null;
  const p = join(workOf(id.toLowerCase()), file);
  return existsSync(p) ? p : null;
}

export interface StartRigInput { ageGroup?: AgeGroup; name: string; description: string; provider: RigProvider; model: string; reference: Buffer; paintFront?: RigJob['paintFront']; painter?: ImageProvider | null }

/** `reference` is a PNG (the route converts uploads). The model must be one rigModels() offers. */
export async function startRigJob(inp: StartRigInput): Promise<RigJob> {
  if (inp.ageGroup && inp.ageGroup !== 'auto' && (inp.paintFront === 'never' || !(inp.painter === undefined ? imageProviders().length : inp.painter && imageProviders().includes(inp.painter))))
    throw new StopError('Choose an available painter for the selected age.');
  if (!rigModels().some((m) => m.provider === inp.provider && m.model === inp.model)) throw new RigJobError('bad_model');
  const id = randomUUID();
  await mkdir(workOf(id), { recursive: true });
  await writeFile(join(workOf(id), 'reference.png'), inp.reference);
  const now = new Date().toISOString();
  const job: RigJob = {
    id, name: inp.name || 'New character', description: inp.description, ageGroup: inp.ageGroup, provider: inp.provider, model: inp.model, stage: 'design',
    viewsDone: [], viewsPlanned: ['front', 'three-quarter-left', 'profile-left', 'back'], calls: 0, repairs: 0, input: 0, output: 0, cost: 0,
    paintFront: inp.paintFront ?? 'auto', painter: inp.painter === undefined ? imageProviders()[0] ?? null : inp.painter,
    painted: false, hasOverlay: false, hasCheck: false, hasSheet: false, startedAt: now, updatedAt: now,
  };
  return launch(id, async () => { await saveJob(job); return job; });
}

async function checkpoint(path: string, value: string | Buffer) {
  const tmp = path + '-' + randomUUID() + '.tmp';
  await writeFile(tmp, value);
  await rename(tmp, path);
}

async function saveJob(job: RigJob): Promise<void> {
  await checkpoint(join(workOf(job.id), 'rig-job.json'), JSON.stringify(job, null, 2));
}

// Keep rejected paintings out of the checkpoint Resume reuses.
async function archiveCroppedPainting(work: string) {
  await rename(join(work, 'painted.png'), join(work, 'cropped-' + randomUUID() + '.png'));
}

export async function resumeRigJob(rawId: string): Promise<RigJob> {
  const id = jobId(rawId);
  return launch(id, async () => {
    const job = await getRigJob(id);
    if (job.stage === 'done') throw new RigJobError('busy');
    const { message: _m, ...rest } = job;
    const has = (file: string) => existsSync(join(workOf(id), file));
    let stage: RigJob['stage'] = 'design';
    if (await rigPackFile(id)) stage = 'done';
    else if (has('view-front.json')) stage = 'views';
    else if (has('measure.json')) stage = 'front';
    else if (has('painted.png')) {
      // Older jobs kept the rejected image. Other measurement failures can reuse it.
      if (job.stage === 'failed' && job.message === 'The painting was cropped. Retry with a full-body reference.') {
        await archiveCroppedPainting(workOf(id));
        rest.painted = false;
      }
      stage = 'paint';
    } else if (has('design.json')) stage = 'measure';
    const resumed = { ...rest, stage, updatedAt: new Date().toISOString() };
    await saveJob(resumed);
    return resumed;
  });
}

export async function cancelRigJob(rawId: string): Promise<RigJob> {
  const id = jobId(rawId);
  const job = await getRigJob(id);
  const r = running.get(id);
  if (r) { r.ac.abort(); await r.done; }
  else if (job.stage !== 'done' && job.stage !== 'cancelled') await saveJob({ ...job, stage: 'cancelled', message: 'Cancelled.', updatedAt: new Date().toISOString() });
  return getRigJob(id);
}

export async function discardRigJob(rawId: string): Promise<void> {
  const id = jobId(rawId);
  if (discarding.has(id)) throw new RigJobError('busy');
  discarding.add(id);
  const active = running.get(id);
  try {
    const assertUnpublished = async () => {
      if ((await getRigJob(id)).stage === 'done' || await rigPackFile(id)) throw new RigJobError('busy');
    };
    await assertUnpublished();
    if (active) {
      active.ac.abort();
      await active.done;
      // Publication may have passed its last cancellation check before we reserved discard.
      await assertUnpublished();
    }
    await rm(dirOf(id), { recursive: true, force: true });
  } finally {
    discarding.delete(id);
  }
}

function launch(id: string, prepare: () => Promise<RigJob>): Promise<RigJob> {
  if (discarding.has(id)) throw new RigJobError('busy');
  const active = running.get(id);
  if (active) return active.ready.then(() => getRigJob(id));

  // Reserve this id before the first read or write, including resume preflight.
  const ac = new AbortController();
  const ready = Promise.resolve().then(prepare);
  const done = ready.then(
    job => job.stage === 'done' ? undefined : run(id, ac.signal),
    () => undefined, // The request receives the preparation error through ready.
  ).finally(() => {
    if (running.get(id)?.ac === ac) running.delete(id);
  });
  running.set(id, { ac, ready, done });
  return ready;
}

async function run(id: string, signal: AbortSignal): Promise<void> {
  const work = workOf(id);
  let job = JSON.parse(await readFile(join(work, 'rig-job.json'), 'utf8')) as RigJob;
  const save = (patch: Partial<RigJob>) => { job = { ...job, ...patch, message: patch.message, updatedAt: new Date().toISOString() }; return saveJob(job); };
  const stop = () => { if (signal.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  let callsThisRun = 0;
  const countCall = () => {
    if (++callsThisRun > MAX_CALLS) throw new StopError(`Stopped at the limit of ${MAX_CALLS} model calls for one run. Resume to continue; finished views are kept.`);
    stop();
  };
  const send = async (chat: ToolChat, blocks: ChatBlock[], repair = false) => {
    countCall();
    const r = await chat.send(blocks, signal);
    await save({ calls: job.calls + 1, repairs: job.repairs + (repair ? 1 : 0) });
    return r.input as Record<string, unknown>;
  };
  try {
    await trackUsage((e) => { job.cost += e.cost ?? 0; job.input += e.input ?? 0; job.output += e.output ?? 0; }, async () => {
      const reference = await readFile(join(work, 'reference.png'));
      const refBlock: ChatBlock = { type: 'image', png: reference };
      const changeAge = !!job.ageGroup && job.ageGroup !== 'auto';
      const age = changeAge ? ageDesign(job.ageGroup) : 'Preserve the age in the reference.';
      const notes = '\n\n' + age + (job.description ? `\n\nThe person's notes about the character: ${job.description}` : '');

      // 1. design
      let design: Design;
      const designPath = join(work, 'design.json');
      if (existsSync(designPath)) design = JSON.parse(await readFile(designPath, 'utf8')) as Design;
      else {
        await save({ stage: 'design' });
        const chat = chatFor(job.provider, `${skill('SKILL.md', 'reference-to-design.md')}\n\nAnswer by calling describe_character exactly once.`, DESIGN_TOOL, job.model);
        design = await send(chat, [refBlock, { type: 'text', text: `Describe the character in this reference picture.${notes}` }]) as unknown as Design;
        if (design?.bodyFamily === 'human' && !['relaxed','holding','raised','joined','hidden'].includes(design.handPose ?? ''))
          throw new StopError('The model did not identify the hand pose. Resume to try again.');
        if (typeof design?.design !== 'string') throw new StopError('The model did not describe the character. Resume to try again.');
        await writeFile(designPath, JSON.stringify(design, null, 2));
        const planned = design.symmetric === false ? ['front', 'three-quarter-left', 'three-quarter-right', 'profile-left', 'profile-right', 'back'] : job.viewsPlanned;
        await save({ viewsPlanned: planned, inferred: design.inferred, name: job.name === 'New character' && design.name ? String(design.name).slice(0, 40) : job.name });
      }
      if (design.bodyFamily !== 'human' && design.bodyFamily !== 'upright-animal') {
        throw new StopError(`This looks like a ${design.bodyFamily} character. Only people and two-legged animals are supported for now.`);
      }
      const posed = ['holding','raised','joined'].includes(design.handPose ?? '');
      const designText = `Use the supplied picture for pose and proportions. Preserve identity and colours from these notes:\n${design.design}${design.inferred ? `\nInferred: ${design.inferred}` : ''}${notes}`;

      // 2 + 3. views, each validated and repaired; the front is also rendered and reviewed against the reference
      const art: Partial<Record<SvgRigViewId, ViewArt>> = {};
      for (const v of job.viewsPlanned as SvgRigViewId[]) {
        const p = join(work, `view-${v}.json`);
        if (existsSync(p)) art[v] = JSON.parse(await readFile(p, 'utf8')) as ViewArt;
      }
      // An accepted front from an older job keeps its authored geometry.
      let picture: Buffer = reference;
      let skeleton: RigSkeleton | undefined;
      let rest: RigPose | undefined;
      const measurePath = join(work, 'measure.json');
      if (!art.front || existsSync(measurePath)) {
        const measure = async (png: Buffer, stage: 'measure' | 'paint'): Promise<BodyMeasure> => {
          await save({ stage });
          const chat = chatFor(job.provider, skill('measure.md'), MEASURE_TOOL, job.model);
          let value = await send(chat, [{ type: 'image', png }, { type: 'text', text: 'Measure the character in this picture. ' + age }]);
          for (let i = 0; ; i++) {
            const problems = measureProblems(value);
            if (!problems.length) return value as unknown as BodyMeasure;
            if (i === MAX_REPAIRS) throw new StopError('The body measurement still had problems: ' + problems.join('; '));
            value = await send(chat, [{ type: 'text', text: 'Correct the complete measurement: ' + problems.join('; ') }], true);
          }
        };
        const refPath = join(work, 'measure-reference.json');
        const repaint = changeAge || (posed && job.paintFront === 'auto' && !existsSync(refPath));
        const original: BodyMeasure | undefined = repaint ? undefined : existsSync(refPath) ? JSON.parse(await readFile(refPath, 'utf8')) : await measure(reference, 'measure');
        if (original && !existsSync(refPath)) await checkpoint(refPath, JSON.stringify(original));
        await save({ visible: original?.visible, paintReason: changeAge ? 'age' : posed && job.paintFront === 'auto' ? 'posed' : undefined });
        const paintedPath = join(work, 'painted.png');
        const shouldPaint = changeAge || job.paintFront === 'always' || (job.paintFront === 'auto' && (posed || original?.visible !== 'full'));
        if (existsSync(paintedPath)) picture = await readFile(paintedPath);
        else if (!existsSync(measurePath) && shouldPaint && job.painter && imageProviders().includes(job.painter)) {
          await save({ stage: 'paint' });
          countCall();
          const prompt = changeAge ? 'Repaint this character full-body at the requested age, facing forward on white. Show head to feet with a margin. Keep the identity, colours and art style.' : PAINT_PROMPT;
          const raw = await paint(job.painter, prompt + '\n\nPreserve identity and colours only. Ignore any pose or props in these notes: ' + design.design + notes + '\nRelax both arms down by the sides, with empty hands apart and no props. ' + age, [{ data: reference, mimeType: 'image/png' }], 'portrait', signal);
          picture = raw;
          if (!raw.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
            const img = await loadImage(raw);
            const canvas = createCanvas(img.width, img.height);
            canvas.getContext('2d').drawImage(img, 0, 0);
            picture = canvas.toBuffer('image/png');
          }
          await checkpoint(paintedPath, picture);
          await save({ calls: job.calls + 1 });
        }
        const painted = existsSync(paintedPath);
        if (!painted && (changeAge || (posed && job.paintFront === 'auto' && !existsSync(measurePath))))
          throw new StopError('A relaxed full-body front is required. Restore the selected painter and resume.');
        await save({ painted });
        stop();
        let drawing: BodyMeasure;
        if (existsSync(measurePath)) drawing = JSON.parse(await readFile(measurePath, 'utf8'));
        else {
          drawing = painted || !original ? await measure(picture, 'paint') : original;
          if (repaint && drawing.visible !== 'full') {
            await archiveCroppedPainting(work);
            await save({ painted: false });
            throw new StopError('The painting was cropped. Choose Resume to paint again using the saved design.');
          }
          await checkpoint(measurePath, JSON.stringify(drawing));
        }
        if (repaint) await save({visible:drawing.visible});
        // Both picture inputs are PNGs; IHDR contains their unscaled dimensions.
        skeleton = skeletonFromMeasure(drawing, picture.readUInt32BE(16) / picture.readUInt32BE(20));
        rest = restFromPosture(drawing.posture);
        const inference = skeleton.inferred.length ? 'Inferred from proportions: ' + skeleton.inferred.join(', ') + '.' : '';
        const previous = job.inferred ?? design.inferred ?? '';
        if (inference && !previous.includes(inference)) await save({ inferred: [previous, inference].filter(Boolean).join(' ') });
      }
      const drawView = async (view: SvgRigViewId): Promise<ViewArt> => {
        const front = view !== 'front' ? art.front : undefined;
        const system = `${skill('SKILL.md', 'rig-contract.md', ...(front ? ['views.md'] : []))}\n\nAnswer every turn by calling draw_view exactly once with the complete view.`;
        const chat = chatFor(job.provider, system, VIEW_TOOL, job.model);
        const blocks: ChatBlock[] = [{ type: 'image', png: picture }, { type: 'text', text: `${designText}\n\nDraw the ${view} view.` }];
        if (skeleton) {
          blocks.push({ type: 'text', text: 'Measured front skeleton in canvas coordinates. Use its waistY and groundY for every view.\n' + JSON.stringify(skeleton) });
          if (!front) blocks.push({ type: 'image', png: await pictureOnCanvas(picture, skeleton, { grid: true, joints: true }) });
        }
        if (front) blocks.push({ type: 'text', text: `The accepted front view (same ids, joints, colours and line weight):\n${JSON.stringify(front)}` }, { type: 'image', png: renderSheet({ front }, [{ framing: 'full' }]) });
        const attempt = async (first: ChatBlock[]) => {
          let out = await send(chat, first);
          for (let i = 0; ; i++) {
            const problems = viewProblems(out, view, skeleton ?? front);
            if (!problems.length) return artOf(out);
            if (i >= MAX_REPAIRS) throw new StopError(`The ${view} view still had problems after ${MAX_REPAIRS} repairs (${problems.slice(0, 2).join('; ')}). Resume to try again.`);
            out = await send(chat, [{ type: 'text', text: `Kitta's check found these problems:\n- ${problems.slice(0, 25).join('\n- ')}\n\nCall draw_view again with the complete corrected view.` }], true);
          }
        };
        let accepted = await attempt(blocks);
        if (view === 'front') {
          // visual review: the model sees its drawing as Kitta renders it, next to the reference
          const check = renderSheet({ front: accepted }, FRONT_CHECK);
          await writeFile(join(work, 'check.png'), check);
          await save({ hasCheck: true });
          const overlay = skeleton ? await renderOverlay(accepted, picture, skeleton) : undefined;
          const reviewed = await send(chat, [
            { type: 'text', text: 'Your view as Kitta renders it: full body, happy, angry talking, surprised talking, waving, explaining. Compare it with the reference: likeness, proportions, detached or misplaced joints, wrong layering, mouths and hands. Call draw_view with the complete improved view (or the same one if it is right).' },
            { type: 'image', png: check },
            ...(overlay ? [{ type: 'text' as const, text: 'Compare the overlay with the measured joints and silhouette.' }, { type: 'image' as const, png: overlay }] : []),
            { type: 'text', text: age + ' Compare with this drawing reference for likeness:' },
            { type: 'image', png: picture },
            ...(!changeAge && !posed && picture !== reference ? [refBlock] : []),
          ], true);
          if (!viewProblems(reviewed, view, skeleton).length) accepted = artOf(reviewed);
          if (skeleton) {
            await checkpoint(join(work, 'overlay.png'), await renderOverlay(accepted, picture, skeleton));
            await save({ hasOverlay: true });
          }
          await writeFile(join(work, 'check.png'), renderSheet({ front: accepted }, FRONT_CHECK));
        }
        return accepted;
      };
      for (const v of job.viewsPlanned as SvgRigViewId[]) {
        if (art[v]) continue;
        await save({ stage: v === 'front' ? 'front' : 'views' });
        art[v] = await drawView(v);
        await writeFile(join(work, `view-${v}.json`), JSON.stringify(art[v]));
        await save({ viewsDone: [...new Set([...job.viewsDone, v])] });
        stop();
      }

      // 4. bind the shared motion, check the whole pack, publish
      await save({ stage: 'assemble' });
      art['three-quarter-right'] ??= mirrorView(art['three-quarter-left']!);
      art['profile-right'] ??= mirrorView(art['profile-left']!);
      const pack = assemblePack(art as Record<SvgRigViewId, ViewArt>, design.bodyFamily, rest);
      const errors = validateSvgRigPack(pack);
      if (errors.length) throw new StopError(`The finished character did not pass the check (${errors.slice(0, 2).join('; ')}).`);
      await writeFile(join(work, 'sheet.png'), renderSheet(art, FINAL_SHEET, rest));
      await save({ hasSheet: true });
      stop();
      await publishRig(id, job.name, pack);
      await save({ stage: 'done' });
    });
  } catch (e) {
    if (signal.aborted || (e as { name?: string })?.name === 'AbortError') await save({ stage: 'cancelled', message: 'Cancelled. Resume to carry on; finished views are kept.' });
    else if (e instanceof StopError) await save({ stage: 'failed', message: e.message });
    else {
      console.error(`svg character job ${id} failed`, e);
      await save({ stage: 'failed', message: jobMessage(e).replace('pictures are kept', 'views are kept') });
    }
  }
}
