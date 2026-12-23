import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Router } from 'express';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { costOf } from '../shared/prices';
import { actionFor, builtinActionFor, type ActionJson } from '../shared/actions';
import { MOVE_PARTS, validateTracks, type ActionJob, type ActionRequest, type Tracks } from '../shared/action-tracks';
import { ALL_GESTURES, BODY_STATES, normalizeId } from '../shared/catalog';
import { SVG_RIG_ACTIONS } from '../shared/svg-rig';
import { fixturePack } from '../shared/svg-rig-fixture';
import { SvgRigCharacterView } from '../shared/character/SvgRigCharacter';
import { loadActionLibrary } from './actions';
import { claudeToolChat, anthropicModel } from './anthropic';
import { openaiToolChat, drawModel } from './openai';
import { drawProvider } from './vector-draw';
import { trackUsage } from './usage';
import { setting } from './settings';
import type { ChatBlock, ToolChat, ToolSpec } from './tool-chat';

const spec: ToolSpec = {
  name: 'submit_motion',
  description: 'Send complete motion data or acknowledge a rendered check with done=true.',
  parameters: {
    properties: {
      done: { type: 'boolean' },
      tracks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            part: { type: 'string', enum: MOVE_PARTS },
            keys: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  at: { type: 'number' },
                  rotate: { type: 'number' },
                  x: { type: 'number' },
                  y: { type: 'number' },
                },
                required: ['at'],
              },
            },
          },
          required: ['part', 'keys'],
        },
      },
    },
  },
};
const system =
  'Animate a flat articulated SVG puppet. Return only tool data. The body is rooted at the hips. ' +
  'Arms and legs point down. Left and right mean screen side. Degrees clockwise relative to parent. ' +
  'Each track has part and 2–24 keys. Include at 0 and 1, strictly increasing. ' +
  'Rotate limits: head ±50, body ±35, limbs ±170. Optional x,y offsets ±20 (body ±125), canvas 1000 square. ' +
  'Start and end at rest for once, match endpoints for loop, end in final pose for hold. ' +
  'Examples: ' +
  JSON.stringify(
    ['wave', 'think'].map((id) =>
      fixturePack()
        .gestures[id as 'wave' | 'think'].tracks.slice(0, 2)
        .map((t) => ({ ...t, keys: t.keys.map(({ at, rotate }) => ({ at, rotate })) })),
    ),
  ) +
  '. After seeing frames, check the requested intent, collisions and readability. Send corrected full tracks, or only done:true if satisfied.';
function writer(job: ActionJob) {
  return job.provider === 'anthropic'
    ? claudeToolChat(system, spec, job.model, { singleAttempt: true })
    : openaiToolChat(system, spec, job.model, { singleAttempt: true });
}
export function offer() {
  const provider = drawProvider();
  const model = provider === 'openai' ? drawModel() : anthropicModel();
  return {
    provider,
    model,
    available: !!setting(provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'),
    estimate: costOf(provider, model, { input: 4500, output: 1200 }),
  };
}
function frames(tracks: Tracks) {
  const character = {
    kind: 'svg-rig' as const,
    id: 'sample',
    name: 'Haru',
    packVersion: 1,
    framing: 'full' as const,
    pack: fixturePack(),
  };
  const row = Array.from({ length: 7 }, (_, i) => {
    const frame = {
      gesture: 'draft',
      gestureProgress: i / 6,
      expression: 'neutral' as const,
      mouth: 'X' as const,
      blink: false,
      bob: 0,
      draftMotion: tracks,
    };
    return (
      '<g transform="translate(' +
      i * 200 +
      ' 0)">' +
      renderToStaticMarkup(createElement(SvgRigCharacterView, { character, frame, width: 200, height: 200 })) +
      '</g>'
    );
  });
  return new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="200">' + row.join('') + '</svg>', {
    background: 'white',
  })
    .render()
    .asPng();
}
function write(file: string, data: unknown) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, JSON.stringify(data), { flag: 'wx' });
  renameSync(tmp, file);
}
function labelOf(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > 60) throw Error('Enter a short action name.');
  return value.trim();
}
const reserved = new Set(
  [
    ...ALL_GESTURES,
    ...SVG_RIG_ACTIONS,
    ...BODY_STATES,
    'stand',
    'pause',
    'pauses',
    'none',
    'starterWalk',
    'look-down',
    'constructor',
    'prototype',
  ].map(normalizeId),
);

function finishUnchecked(j: ActionJob, failure: string) {
  j.status = j.tracks ? 'preview' : 'failed';
  j.error = j.tracks ? 'The AI did not finish checking this draft. Review it before approving.' : failure;
}

export class ActionJobs {
  private active = new Map<string, AbortController>();
  private jobs = new Map<string, ActionJob>();
  private dir: string;
  constructor(
    private root = resolve('data/motions'),
    private connect: (j: ActionJob) => ToolChat = writer,
  ) {
    this.dir = join(root, 'drafts');
    if (!existsSync(this.dir)) return;
    for (const file of readdirSync(this.dir).filter((s) => s.endsWith('.json'))) {
      try {
        const job: ActionJob = JSON.parse(readFileSync(join(this.dir, file), 'utf8'));
        if (!/^[a-f0-9-]{36}$/.test(job.id) || file !== job.id + '.json' || !/^[a-z][a-z0-9-]{0,59}$/.test(job.name))
          continue;
        if (job.tracks) validateTracks(job.tracks, job.play);
        if (job.status === 'running') {
          if (job.rounds >= 4) finishUnchecked(job, 'The final call was interrupted. Retry for a fresh draft.');
          else job.status = 'paused';
        }
        this.jobs.set(job.id, job);
      } catch {
        console.warn('Unreadable action draft skipped.');
      }
    }
  }
  private save(job: ActionJob) {
    mkdirSync(this.dir, { recursive: true });
    write(join(this.dir, job.id + '.json'), job);
    this.jobs.set(job.id, job);
    return job;
  }
  get(id: string) {
    const job = this.jobs.get(id);
    if (!job) throw Error('No such action job.');
    return job;
  }
  list() {
    return [...this.jobs.values()].reverse();
  }
  start(input: ActionRequest) {
    const label = labelOf(input?.label),
      name = normalizeId(label);
    if (
      !/^[a-z][a-z0-9-]{0,59}$/.test(name) ||
      reserved.has(name) ||
      this.list().some((j) => j.name === name) ||
      builtinActionFor(name) ||
      actionFor(name) ||
      existsSync(join(this.root, name + '.json'))
    )
      throw Error('Use a unique English name starting with a letter. Built-in names are reserved.');
    if (
      typeof input.prompt !== 'string' ||
      !input.prompt.trim() ||
      input.prompt.length > 600 ||
      !['once', 'loop', 'hold'].includes(input.play) ||
      !Number.isFinite(input.duration) ||
      input.duration < 0.5 ||
      input.duration > 15
    )
      throw Error('Describe a move and choose 0.5–15 seconds.');
    const { provider, model, available } = offer();
    if (this.connect === writer && !available) throw Error('Configure a drawing provider in Settings first.');
    const job = this.save({
      id: randomUUID(),
      label,
      name,
      prompt: input.prompt.trim(),
      play: input.play,
      duration: input.duration,
      status: 'paused',
      rounds: 0,
      cost: 0,
      provider,
      model,
    });
    return this.resume(job.id);
  }
  resume(id: string) {
    const j = this.get(id);
    if (this.active.has(id) || !['paused', 'cancelled', 'failed'].includes(j.status) || j.rounds >= 4)
      throw Error('Cannot resume. Retry for a fresh draft.');
    const ac = new AbortController();
    this.active.set(id, ac);
    j.status = 'running';
    this.save(j);
    void this.run(j, ac);
    return j;
  }
  cancel(id: string) {
    const j = this.get(id);
    if (j.status !== 'running') throw Error('Job is no longer running.');
    this.active.get(id)?.abort();
    this.active.delete(id);
    j.status = 'cancelled';
    return this.save(j);
  }
  private async run(j: ActionJob, ac: AbortController) {
    try {
      const chat = this.connect(j);
      while (j.rounds < 4) {
        const blocks: ChatBlock[] = [
          {
            type: 'text',
            text: JSON.stringify({
              move: j.prompt,
              play: j.play,
              seconds: j.duration,
              parts: MOVE_PARTS,
              previous: j.tracks,
              correction: j.error,
            }),
          },
        ];
        if (j.tracks) blocks.push({ type: 'image', png: frames(j.tracks) });
        j.rounds++;
        this.save(j);
        let recorded = false;
        const charge = (usage: { cost?: number | null }) => {
          recorded = true;
          if (this.jobs.get(j.id) !== j) return;
          j.cost += usage.cost ?? 0;
          if (usage.cost == null) j.unpriced = true;
          this.save(j);
        };
        const { input, usage } = await trackUsage(charge, () => chat.send(blocks, ac.signal));
        if (!recorded) charge(usage);
        if (ac.signal.aborted) return;
        const data = input as { done?: boolean; tracks?: unknown };
        try {
          if (
            !data ||
            Object.keys(data).some((k) => k !== 'tracks' && k !== 'done') ||
            (data.done !== undefined && typeof data.done !== 'boolean')
          )
            throw Error('Return only tracks or acknowledge a rendered check.');
          // Only the tracks sent as frames on this call have been checked.
          if (j.tracks && data.done && (data.tracks === undefined || isDeepStrictEqual(data.tracks, j.tracks))) {
            j.status = 'preview';
            delete j.error;
            return;
          }
          j.tracks = validateTracks(data.tracks, j.play);
          delete j.error;
        } catch (e) {
          j.error = (e as Error).message;
        }
        this.save(j);
      }
      finishUnchecked(j, 'Four calls reached without a valid draft. ' + (j.error ?? 'Retry with a simpler movement.'));
    } catch {
      if (ac.signal.aborted) return;
      finishUnchecked(j, 'Action generation stopped. Check the drawing connection and resume.');
    } finally {
      if (this.active.get(j.id) === ac) {
        this.active.delete(j.id);
        this.save(j);
      }
    }
  }
  private file(j: ActionJob) {
    return join(this.root, j.name + '.json');
  }
  private owned(j: ActionJob) {
    if (j.status !== 'approved' || JSON.parse(readFileSync(this.file(j), 'utf8')).source?.jobId !== j.id)
      throw Error('Only actions you approved can be edited.');
  }
  private record(j: ActionJob): ActionJson {
    return {
      name: j.name,
      label: j.label,
      duration: j.duration,
      play: j.play,
      supports: ['svg-rig'],
      tracks: validateTracks(j.tracks, j.play),
      keys: [{ t: 0 }],
      source: { route: 'describe', model: j.model, jobId: j.id },
    };
  }
  approve(id: string) {
    const j = this.get(id);
    if (j.status !== 'preview' || reserved.has(j.name) || actionFor(j.name))
      throw Error('Check the draft and choose a unique name.');
    writeFileSync(this.file(j), JSON.stringify(this.record(j)), { flag: 'wx' });
    j.status = 'approved';
    loadActionLibrary(this.root);
    return this.save(j);
  }
  rename(id: string, label: string) {
    const j = this.get(id);
    this.owned(j);
    j.label = labelOf(label);
    write(this.file(j), this.record(j));
    loadActionLibrary(this.root);
    return this.save(j);
  }
  remove(id: string) {
    const j = this.get(id);
    if (j.status === 'running') throw Error('Cancel before deleting.');
    if (j.status === 'approved') {
      this.owned(j);
      // Only a name is retained. Never expose the prompt or motion in the deletion record.
      mkdirSync(join(this.root, 'deleted'), { recursive: true });
      writeFileSync(join(this.root, 'deleted', j.name), '');
      unlinkSync(this.file(j));
      loadActionLibrary(this.root);
    }
    unlinkSync(join(this.dir, id + '.json'));
    this.jobs.delete(id);
  }
}

export function newActionRoutes() {
  const r = Router(),
    jobs = new ActionJobs();
  const response = () => ({ jobs: jobs.list(), offer: offer() });
  r.get('/', (_req, res) => res.json(response()));
  r.post('/', (req, res) => {
    try {
      const { id, op, label } = req.body;
      switch (op) {
        case 'start':
          jobs.start(req.body);
          break;
        case 'cancel':
          jobs.cancel(id);
          break;
        case 'resume':
          jobs.resume(id);
          break;
        case 'approve':
          jobs.approve(id);
          break;
        case 'rename':
          jobs.rename(id, label);
          break;
        case 'delete':
          jobs.remove(id);
          break;
        default:
          throw Error('Unknown action request.');
      }
      res.json(response());
    } catch (e) {
      res
        .status(400)
        .json({
          error:
            e instanceof Error && !('code' in e) && !(e instanceof TypeError) ? e.message : 'Could not update action.',
        });
    }
  });
  return r;
}
