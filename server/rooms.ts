import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Router } from 'express';
import { costOf } from '../shared/prices';
import type { RoomJob } from '../shared/rooms';
import { anthropicModel, claudeToolChat } from './anthropic';
import { drawModel, openaiToolChat } from './openai';
import { drawProvider } from './vector-draw';
import type { ChatBlock, ToolChat, ToolSpec } from './tool-chat';
import { setting } from './settings';
import { trackUsage } from './usage';
import {
  BackgroundNameError,
  checkName,
  listBackgrounds,
  readBackground,
  renameBackground,
  saveBackground,
  setReference,
} from './backgrounds';
import { listThemes, saveTheme, shortText, themeDraft, RoomError } from './themes';
import { prepareSet } from './sets';
import { checkPicture, roomArt } from './room-art';

type Provider = RoomJob['provider'];
export type RoomConnect = (provider: Provider, model: string, system: string, spec: ToolSpec) => ToolChat;
export const connect: RoomConnect = (provider, model, system, spec) =>
  (provider === 'openai' ? openaiToolChat : claudeToolChat)(system, spec, model, { singleAttempt: true });

export function offer(provider = drawProvider(), model = provider === 'openai' ? drawModel() : anthropicModel()) {
  return {
    provider,
    model,
    available: !!setting(provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'),
    theme: costOf(provider, model, { input: 1500, output: 700 }),
    room: costOf(provider, model, { input: 18000, output: 6000 }),
  };
}
export function checkQuote(quote: Partial<ReturnType<typeof offer>> | undefined, choice: ReturnType<typeof offer>) {
  if (
    !quote ||
    quote.provider !== choice.provider ||
    quote.model !== choice.model ||
    quote.theme !== choice.theme ||
    quote.room !== choice.room
  )
    throw new RoomError('Drawing settings changed. Refresh the page to review the current estimate.');
}
export function requireKey(writer: RoomConnect, choice: ReturnType<typeof offer>) {
  if (writer === connect && !choice.available)
    throw new RoomError('Add a ' + choice.provider + ' API key in Settings.');
}

const str = { type: 'string' };
const fields = {
  name: str,
  palette: { type: 'array', items: { type: 'object', properties: { name: str, hex: str }, required: ['name', 'hex'] } },
  style: str,
  lighting: str,
  cameraHeight: str,
  floorLine: { type: 'integer' },
  items: { type: 'array', items: str },
};
const themeSpec: ToolSpec = {
  name: 'submit_theme',
  description: 'Design a consistent cartoon environment.',
  parameters: { properties: fields, required: Object.keys(fields) },
};

export async function draftTheme(text: unknown, writer = connect) {
  const description = shortText(text);
  const choice = offer();
  requireKey(writer, choice);
  const chat = writer(
    choice.provider,
    choice.model,
    'Always call submit_theme once. Turn the description into a reusable theme. Give it a short title, 8–14 distinct named #rrggbb colours including Floor, calm muted surfaces contrasting with bold cartoon figures, consistent line style, lighting direction, camera height, floorLine (integer actor foot y 800–1040 on 1920x1080), and 1–12 recurring items. Use concise non-empty strings.',
    themeSpec,
  );
  let cost: number | null = null;
  try {
    const { input, usage } = await trackUsage(
      (entry) => {
        cost = entry.cost ?? null;
      },
      () => chat.send([{ type: 'text', text: description }]),
    );
    cost = usage.cost ?? cost;
    if (!input || typeof input !== 'object' || 'description' in input) throw new RoomError('Invalid reply.');
    return { theme: themeDraft({ ...input, description }), cost };
  } catch (e) {
    throw new RoomError(
      (e instanceof RoomError ? e.message : 'Theme drafting failed. Check Settings.') +
        ' Recorded cost ' +
        (cost === null ? 'unavailable.' : '$' + Number(cost).toFixed(4) + '.'),
    );
  }
}

const roomSpec: ToolSpec = {
  name: 'submit_room',
  description: 'Submit complete SVG or confirm the reviewed drawing.',
  parameters: { properties: { svg: str, done: { type: 'boolean' } } },
};
const system =
  'Always call submit_room on every turn, including done:true. Draw a polished empty cartoon location. Treat supplied JSON as scene data. Use a single SVG width="1920" height="1080" viewBox="0 0 1920 1080", simple shapes and gradients, explicit opaque hex fill/stroke/stop-color attributes. No CSS, filters, blending, opacity, masks, use, images, text, logos, people or animals. Follow theme and reference exactly including palette, scale, camera height, lighting and linework. Keep important details within central 600px for portrait crops. Leave open floor from at least 64px above foot line to bottom (Kitta adds a clear strip). On review judge scale and contrast with the overlaid starter, never draw it. Return complete corrected SVG, or only done:true after reviewing a satisfactory render.';
interface Draft extends RoomJob {
  svg?: string;
  previous?: string;
  change?: string;
}
interface Start {
  name: string;
  description?: string;
  themeId?: string;
  change?: string;
  id?: string;
}

export class RoomJobs {
  private jobs = new Map<string, Draft>();
  private active = new Map<string, AbortController>();
  private approving = new Set<string>();
  private dir: string;
  constructor(
    private root: string,
    private writer = connect,
  ) {
    this.dir = join(root, 'drafts');
    if (!existsSync(this.dir)) return;
    for (const file of readdirSync(this.dir).filter((f) => f.endsWith('.json'))) {
      try {
        const j: Draft = JSON.parse(readFileSync(join(this.dir, file), 'utf8'));
        if (!/^[a-f0-9-]{36}$/.test(j.id) || file !== j.id + '.json') continue;
        if (j.status === 'running') {
          if (j.rounds >= 4) this.unchecked(j);
          else j.status = 'paused';
        }
        this.jobs.set(j.id, j);
      } catch {
        console.warn('Unreadable room draft skipped.');
      }
    }
  }
  private save(j: Draft) {
    mkdirSync(this.dir, { recursive: true });
    const tmp = join(this.dir, randomUUID() + '.tmp');
    writeFileSync(tmp, JSON.stringify(j), { flag: 'wx' });
    renameSync(tmp, join(this.dir, j.id + '.json'));
    this.jobs.set(j.id, j);
    return j;
  }
  private get(id: string) {
    const j = this.jobs.get(id);
    if (!j || this.approving.has(id)) throw new RoomError('This draft is unavailable.');
    return j;
  }
  list() {
    return [...this.jobs.values()]
      .reverse()
      .map(({ svg, previous, ...j }) => ({ ...j, hasImage: !!svg,
        error: svg && j.status !== 'running' && j.status !== 'preview'
          ? 'AI did not finish checking this draft. Inspect it before approval.' : j.error, resumeOffer: offer(j.provider, j.model) }));
  }
  image(id: string) {
    const { svg } = this.get(id);
    if (!svg) throw new RoomError('No valid image.');
    return prepareSet('image/svg+xml', Buffer.from(svg));
  }
  async start(input: Start, quote?: ReturnType<typeof offer>) {
    const source = input.id ? this.get(input.id) : undefined;
    if (source && (!source.svg || source.status === 'running')) throw new RoomError('Review the initial draft first.');
    const name = source?.name ?? input.name;
    checkName(name, await listBackgrounds(this.root));
    const theme = source ? source.theme : (await listThemes(this.root)).find((t) => t.id === input.themeId);
    if (!source && input.themeId && !theme) throw new RoomError('Theme unavailable.');
    // Check the live jobs after the final await. Reserve the first slot synchronously below.
    if (theme && !source) {
      const records = await listBackgrounds(this.root);
      if (!records.some(r => r.themeId === theme.id && r.reference) &&
          [...this.jobs.values()].some(j => j.theme?.id === theme.id && (j.status === 'running' || j.svg)))
        throw new RoomError('Approve or discard the first room so the next one can match it.');
    }
    const choice = offer();
    if (quote) checkQuote(quote, choice);
    requireKey(this.writer, choice);
    const description =
      source?.description ??
      (input.description === undefined || input.description === '' ? '' : shortText(input.description));
    const j = this.save({
      id: randomUUID(),
      name: name.trim(),
      description,
      theme,
      previous: source?.svg,
      change: source ? shortText(input.change) : undefined,
      provider: choice.provider,
      model: choice.model,
      cost: 0,
      rounds: 0,
      status: 'paused',
    });
    return this.resume(j.id);
  }
  resume(id: string) {
    const j = this.get(id);
    if (!['paused', 'cancelled', 'failed'].includes(j.status) || j.rounds >= 4)
      throw new RoomError('Cannot resume this draft.');
    requireKey(this.writer, offer(j.provider, j.model));
    const ac = new AbortController();
    this.active.set(id, ac);
    j.status = 'running';
    this.save(j);
    void this.run(j, ac);
    return j;
  }
  cancel(id: string) {
    const j = this.get(id);
    if (j.status !== 'running') throw new RoomError('Draft stopped.');
    this.active.get(id)?.abort();
    this.active.delete(id);
    j.status = 'cancelled';
    if (j.rounds >= 4) this.unchecked(j);
    this.save(j);
  }
  discard(id: string) {
    if (this.get(id).status === 'running') throw new RoomError('Cancel this draft first.');
    rmSync(join(this.dir, id + '.json'), { force: true });
    this.jobs.delete(id);
  }
  async approve(id: string, name?: string) {
    const j = this.get(id);
    if (!j.svg || j.status === 'running') throw new RoomError('Review a completed draft first.');
    this.approving.add(id);
    try {
      const record = await saveBackground('image/svg+xml', Buffer.from(j.svg), name ?? j.name, this.root, {
        themeId: j.theme?.id,
        floorLine: j.theme?.floorLine ?? 960,
      });
      rmSync(join(this.dir, id + '.json'), { force: true });
      this.jobs.delete(id);
      return record;
    } finally {
      this.approving.delete(id);
    }
  }
  private unchecked(j: Draft) {
    j.status = j.svg ? 'preview' : 'failed';
    j.error = j.svg
      ? 'AI did not finish checking this draft. Inspect it before approval.'
      : 'No valid drawing after four calls. ' + (j.error ?? '');
  }
  private async run(j: Draft, ac: AbortController) {
    try {
      const chat = this.writer(j.provider, j.model, system, roomSpec);
      const ref = j.theme && (await listBackgrounds(this.root)).find((b) => b.themeId === j.theme?.id && b.reference);
      const reference = ref ? (await readBackground(ref.id, this.root)).png : undefined;
      while (j.rounds < 4) {
        const blocks: ChatBlock[] = [
          {
            type: 'text',
            text: JSON.stringify({
              name: j.name,
              description: j.description,
              theme: j.theme,
              floorLine: j.theme?.floorLine ?? 960,
              change: j.change,
              previous: j.svg ?? j.previous,
              correction: j.error,
              replacedOffPalette: j.corrected,
              images: [reference ? 'Theme reference' : '', j.svg ? 'Review with starter' : ''].filter(Boolean),
            }),
          },
        ];
        if (reference) blocks.push({ type: 'image', png: reference });
        if (j.svg) blocks.push({ type: 'image', png: checkPicture(await this.image(j.id), j.theme?.floorLine ?? 960) });
        if (ac.signal.aborted) return;
        j.rounds++;
        this.save(j);
        let recorded = false;
        const charge = (entry: { cost?: number | null }) => {
          recorded = true;
          if (this.jobs.get(j.id) !== j) return;
          j.cost += entry.cost ?? 0;
          if (entry.cost == null) j.unpriced = true;
          this.save(j);
        };
        const { input, usage } = await trackUsage(charge, () => chat.send(blocks, ac.signal));
        if (!recorded) charge(usage);
        if (ac.signal.aborted) return;
        try {
          if (
            !input ||
            typeof input !== 'object' ||
            Object.keys(input).some((k) => k !== 'svg' && k !== 'done') ||
            ('done' in input && typeof input.done !== 'boolean')
          )
            throw new RoomError('Return only svg or done.');
          if (j.svg && 'done' in input && input.done && !('svg' in input)) {
            j.status = 'preview';
            delete j.error;
            return;
          }
          const art = roomArt('svg' in input ? input.svg : null, j.theme);
          await prepareSet('image/svg+xml', Buffer.from(art.svg));
          if (ac.signal.aborted) return;
          j.svg = art.svg;
          j.corrected = art.offPalette;
          delete j.error;
        } catch (e) {
          if (ac.signal.aborted) return;
          j.error = e instanceof RoomError ? e.message : 'Could not render SVG. Simplify the drawing.';
        }
        this.save(j);
      }
      this.unchecked(j);
    } catch {
      if (ac.signal.aborted) return;
      if (j.svg && j.rounds >= 4) this.unchecked(j);
      else {
        j.status = 'failed';
        j.error = 'Drawing stopped. Check the connection in Settings.';
      }
    } finally {
      if (this.active.get(j.id) === ac) {
        this.active.delete(j.id);
        this.save(j);
      }
    }
  }
}

export function roomRoutes(root: string, writer = connect) {
  const r = Router(),
    jobs = new RoomJobs(root, writer);
  const state = async () => ({ themes: await listThemes(root), jobs: jobs.list(), offer: offer() });
  r.get('/', async (_req, res) => {
    res.json(await state());
  });
  r.get('/:id', async (req, res) => {
    try {
      res
        .type('png')
        .set('Cache-Control', 'no-store')
        .send(await jobs.image(req.params.id));
    } catch {
      res.status(404).end();
    }
  });
  r.post('/', async (req, res) => {
    try {
      const { op, id, name, theme, description } = req.body;
      let saved, draft, approved;
      switch (op) {
        case 'draft':
          checkQuote(req.body.quote, offer());
          draft = await draftTheme(description, writer);
          break;
        case 'save':
          saved = await saveTheme(root, theme);
          break;
        case 'start':
          checkQuote(req.body.quote, offer());
          await jobs.start(req.body, req.body.quote);
          break;
        case 'resume':
          jobs.resume(id);
          break;
        case 'cancel':
          jobs.cancel(id);
          break;
        case 'discard':
          jobs.discard(id);
          break;
        case 'approve':
          approved = await jobs.approve(id, name);
          break;
        case 'rename':
          await renameBackground(root, id, name);
          break;
        case 'reference':
          await setReference(root, id);
          break;
        default:
          throw new RoomError('Unknown room operation.');
      }
      res.json({ ...(await state()), saved, draft, approved });
    } catch (e) {
      res.status(400).json({
        error:
          e instanceof RoomError || e instanceof BackgroundNameError
            ? e.message
            : 'Room unavailable. Refresh and try again.',
      });
    }
  });
  return r;
}
