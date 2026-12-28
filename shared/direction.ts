import { SCENE_TAG } from './scenes';
import { ACTION_CLIPS } from './svg-rig-motion';
import { actionFor, isDeletedAction } from './actions';
import { isRigMove, type RigMove, ALL_EXPRESSIONS, ALL_GESTURES, normalizeId, type AnyExpression } from './catalog';
import { clampStageX, EXPRESSIONS, GESTURES, SIT_TRANSITION_MS } from './types';
import type { ActionMark, BodyMark, Expression, Marks } from './types';
import { ACTION_MS, addAction, addExpression } from './marks';

// Stage directions in a script: [expression: …] and [action: …], in any wording. They are never spoken. Here: finding
// them, turning pause actions into real silence, placing each in time, and a keyword fallback for matching the wording
// to what the character can do (the AI director does that better, see server/director.ts).

export type DirectionKind = 'expression' | 'action';
export interface Direction { kind: DirectionKind; phrase: string; short: boolean }
type Movement = 'walk' | 'run' | 'tiptoe';
export type BodyTag =
  | { state: Movement; to: number; toY?: number }
  | { state: Movement; by: number }
  | { state: 'sit' }
  | { state: RigMove; fallback?: 'celebrate' }
  | { state: 'stand' };
export type Exact = { expression: AnyExpression } | { gesture: string } | { body: BodyTag } | { unknown: true };
/** at: how far through the line's spoken words the direction sits, 0..1. */
export interface Placed extends Direction { at: number; line: number; exact?: Exact; token?: string }
/** What a direction's wording maps to; null when nothing the character has fits it. */
export type Match = Expression | ActionMark['gesture'] | null;

const TAG = new RegExp(SCENE_TAG.source + '|' + /\[\s*(expression|action|ex|ac)\s*:\s*([^\]]*)\]/.source, 'gi');
const isShortLabel = (label: string) => label.toLowerCase() === 'ex' || label.toLowerCase() === 'ac';

/** Auto-tag can use the dialogue and free wording; short directions are interpreted locally. */
export function withoutShortDirections(text: string): string {
  return text.replace(TAG, (token, room, label: string) => room !== undefined || isShortLabel(label) ? ' ' : token).trim();
}

const MAX_PAUSE_MS = 10_000;
const MAX_LINE = 500;
const MAX_LINES = 50;
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

export const directionKey = (d: Direction) => `${d.kind}:${d.phrase.trim().toLowerCase()}`;
/** Characters actually spoken (same rule as the lip-sync text): brackets and <tags> out, whitespace collapsed. */
const spokenLength = (text: string) => text.replace(SCENE_TAG, ' ').replace(/\[[^\]]*\]|<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().length;

const PAUSE_DURATION = /(\d+(?:\.\d+)?|\b(?:an?|one|two|three|four|five|six|seven|eight|nine|ten)\b)\s*-?\s*(ms|milliseconds?|s|secs?|seconds?)\b/i;
const SHORT_PAUSE = new RegExp(
  String.raw`^pauses?(?:\s+(?:briefly|(?:for\s+)?(?:half (?:a|one) second|${PAUSE_DURATION.source})))?$`,
  'i',
);

/** Length of a pause action ("pauses for two seconds", "pause 1.5s", "pauses briefly"); null when it isn't one. */
export function pauseMsOf(phrase: string): number | null {
  if (!/\bpaus/i.test(phrase)) return null;
  if (/\bhalf (a|one) second\b/i.test(phrase)) return 500;
  const m = phrase.match(PAUSE_DURATION);
  if (!m) return 500;
  const n = WORDS[m[1].toLowerCase()] ?? parseFloat(m[1]);
  return Math.min(MAX_PAUSE_MS, Math.round(n * (/^m/i.test(m[2]) ? 1 : 1000)));
}

const STAGE_TARGETS: Record<string, number> = { left: 0.2, center: 0.5, right: 0.8 };

function bodyOf(phrase: string): BodyTag | null {
  const command = phrase.toLowerCase();
  if (isRigMove(command)) return { state: command };
  if (command === 'sit' || command === 'stand') return { state: command };
  const movement = command.match(/^(walk|run|tiptoe)\s+(left|right|to\s+(left|center|right|[+-]?(?:\d+(?:\.\d+)?|\.\d+)))$/);
  if (!movement) return null;
  const state = movement[1] as Movement;
  const [, , direction, target] = movement;
  if (target === undefined) return { state, by: direction === 'left' ? -0.3 : 0.3 };
  const x = STAGE_TARGETS[target] ?? Number(target);
  return { state, to: clampStageX(x) };
}

/** A known catalog id or body command. Unmatched long wording can go to the director. */
export function exactOf(d: Direction): Exact | null {
  const id = normalizeId(d.phrase);
  if (d.kind === 'expression') {
    const expression = ALL_EXPRESSIONS.find((candidate) => candidate === id);
    if (expression) return { expression };
  } else {
    if (ALL_GESTURES.includes(id)) return { gesture: id };
    const body = bodyOf(d.phrase.trim());
    if (body?.state === 'jump' && !d.short) return { body: { ...body, fallback: 'celebrate' } };
    if (body) return { body };
    if (isDeletedAction(id) || actionFor(id)?.supports.includes('svg-rig')) return { gesture:id };
  }
  return d.short ? { unknown: true } : null;
}

/** The line as it is spoken (directions out, pause actions in as [pause Ns]) and its directions, placed. */
export function prepareLine(text: string, line = 0): { spoken: string; tags: Placed[] } {
  let spoken = '';
  let at = 0;
  const found: Placed[] = [];
  for (const m of text.matchAll(TAG)) {
    spoken += text.slice(at, m.index);
    at = m.index! + m[0].length;
    if (m[1] !== undefined) { spoken += ' '; continue; }
    const label = m[2].toLowerCase();
    const d: Direction = {
      kind: label === 'ex' || label === 'expression' ? 'expression' : 'action',
      phrase: m[3].trim(),
      short: isShortLabel(label),
    };
    const pause = d.kind === 'action' && (!d.short || SHORT_PAUSE.test(d.phrase))
      ? pauseMsOf(d.phrase)
      : null;
    if (pause !== null) spoken += ` [pause ${pause / 1000}s] `;
    else if (d.phrase || d.short) {
      const exact = exactOf(d);
      found.push({ ...d, at: spokenLength(spoken), line, token: m[0], ...(exact ? { exact } : {}) });
    }
  }
  spoken = (spoken + text.slice(at)).replace(/\s+/g, ' ').trim();
  const total = spokenLength(spoken);
  return { spoken, tags: found.map((tag) => ({ ...tag, at: total ? Math.min(1, tag.at / total) : 0 })) };
}

export function tagWarnings(lines: Placed[][]): string[] {
  return lines.flat().flatMap((tag) => {
    if (!tag.exact || !('unknown' in tag.exact)) return [];
    const token = tag.token ?? '[' + (tag.kind === 'expression' ? 'ex' : 'ac') + ': ' + tag.phrase + ']';
    return ['Line ' + (tag.line + 1) + ': ' + token + ' is not a known ' + tag.kind];
  });
}

const isOnlyTags = (s: string) => !s.replace(TAG, '').trim();

// Match complete tags first so punctuation in their wording cannot split a sentence.
const SENTENCE_TOKEN = new RegExp(TAG.source + String.raw`|(?<=[.!?…]["'”’)]*)\s+(?=\S)`, 'gi');

function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (const token of text.matchAll(SENTENCE_TOKEN)) {
    if (token[0].startsWith('[')) continue;
    sentences.push(text.slice(start, token.index));
    start = token.index + token[0].length;
  }
  sentences.push(text.slice(start));
  return sentences;
}

// Treat directions and voice cues as whole tokens while looking for word breaks.
const WRAP_TOKEN = new RegExp(SCENE_TAG.source + '|' + /\[[^\]]*\]|<[^>]*>|\s+/.source, 'gi');

function wrap(s: string): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > MAX_LINE) {
    let cut = 0;
    let hardCut = 0;
    let end = 0;
    for (const token of rest.matchAll(WRAP_TOKEN)) {
      if (token.index - end > 1) hardCut = Math.min(MAX_LINE, token.index - 1);
      if (token.index > MAX_LINE) break;
      // A line may end after a complete tag when both resulting lines contain speech.
      if (/^\s/.test(token[0]) && spokenLength(rest.slice(0, token.index)) && spokenLength(rest.slice(token.index))) {
        cut = token.index;
      }
      end = token.index + token[0].length;
    }
    // Hard-break a word only when a word break can't keep speech on both sides.
    if (!cut) cut = end < MAX_LINE && rest.length - end > 1 ? MAX_LINE : hardCut;
    if (!cut) break;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return rest ? [...out, rest] : out;
}

/**
 * A whole script as script lines: one per sentence (a paragraph or title on its own line counts as one), directions
 * kept with the words after them, directions at the very end kept with the last sentence. Short neighbours are joined
 * so there are at most 50 lines, none over 500 characters.
 */
export function splitScript(text: string): string[] {
  const unwrapped: string[] = [];
  const pendingTags: string[] = [];
  const markdown = new RegExp(SCENE_TAG.source + '|' + /\*\*|__/.source, 'gi');
  for (const para of text.replace(markdown, s => s.startsWith('[') ? s : '').split(/\n+/)) {
    const clean = para.replace(/^\s*#+\s*/, '').trim();
    if (!clean) continue;
    for (const s of splitSentences(clean)) {
      if (isOnlyTags(s)) pendingTags.push(s);
      else {
        unwrapped.push([...pendingTags, s].join(' '));
        pendingTags.length = 0;
      }
    }
  }
  if (pendingTags.length) unwrapped.push([unwrapped.pop(), ...pendingTags].filter(Boolean).join(' '));
  const sentences = unwrapped.flatMap(wrap);
  while (sentences.length > MAX_LINES) {
    let best = -1;
    for (let i = 0; i + 1 < sentences.length; i++) {
      if (/\[\s*scene\s*:/i.test(sentences[i + 1])) continue;
      const len = sentences[i].length + 1 + sentences[i + 1].length;
      if (len <= MAX_LINE && (best < 0 || len < sentences[best].length + 1 + sentences[best + 1].length)) best = i;
    }
    if (best < 0) break;
    sentences.splice(best, 2, `${sentences[best]} ${sentences[best + 1]}`);
  }
  return sentences;
}

// First matching rule wins; an expression nothing matches keeps the one before it, an action nothing matches is skipped.
const EXPRESSION_WORDS: [RegExp, Expression][] = [
  [/surpris|astonish|amaz|shock|eyes? wid|gasp|wow/, 'surprised'],
  [/excit|delight|thrill|enthusias|ecsta|overjoy|eager/, 'excited'],
  [/confus|puzzl|baffl|perplex/, 'confused'],
  [/worr|nervous|anxi|scared|afraid|fear|concern/, 'worried'],
  [/angr|furious|mad\b|annoy|frustrat|irritat/, 'angry'],
  [/sad|unhappy|tear|sorrow|gloom|disappoint|cry/, 'sad'],
  [/wink|cheeky|playful/, 'wink'],
  [/sleep|tired|yawn|drows/, 'sleepy'],
  [/curious|thought|think|ponder|wonder|raised eyebrow|sincere|serious|reflect/, 'thinking'],
  [/smil|happy|warm|hope|joy|cheer|glad|kind|friendly|grin|proud/, 'happy'],
  [/neutral|calm|blank|plain/, 'neutral'],
];
const ACTION_WORDS: [RegExp, ActionMark['gesture']][] = [
  [/wave|waving/, 'wave'],
  [/point/, 'point'],
  [/shrug/, 'shrug'],
  [/\bnod/, 'nod'],
  [/look(s|ing)? down|glanc\w* down|lowers? (his |her |their )?(head|gaze|eyes)/, 'lookDown'],
  [/celebrat|cheer|spread\w* (his |her |their )?arms|arms? (up|wide|out)|jump|fist pump/, 'celebrate'],
  [/chin|tilt|scratch\w* (his |her |their )?head|think/, 'think'],
  [/open\w* (his |her |their )?hands|explain|gestur|palms?|presents?/, 'explain'],
];

/** The names a director may answer with, per kind; 'none' = nothing fits. */
export const DIRECTION_CHOICES: Record<DirectionKind, string[]> = {
  expression: [...EXPRESSIONS, 'none'],
  action: [...GESTURES.filter((g) => g !== 'none'), 'none'],
};
/** What the director should hear: each direction numbered with its kind. */
export const directionPrompt = (ds: Direction[]) =>
  'A cartoon character performs a script. For each numbered stage direction, pick the closest thing the character can do. ' +
  `Expressions: ${DIRECTION_CHOICES.expression.join(', ')}. Actions: ${DIRECTION_CHOICES.action.join(', ')}. ` +
  "Answer 'none' when nothing is a reasonable fit (an action like leaning or touching the heart has no match). " +
  'Reply with a JSON array of the chosen names, one per direction, in order.\n\n' +
  ds.map((d, i) => `${i + 1}. ${d.kind}: ${d.phrase}`).join('\n');
/** A director's answer for one direction, checked against its kind (anything else counts as no answer). */
export function toMatch(d: Direction, answer: unknown): Match | undefined {
  if (answer === 'none') return null;
  return typeof answer === 'string' && DIRECTION_CHOICES[d.kind].includes(answer) ? (answer as Match) : undefined;
}

/** The built-in, offline matcher: plain keyword rules. */
export function keywordMatch(d: Direction): Match {
  const p = d.phrase.toLowerCase();
  const rules: [RegExp, Exclude<Match, null>][] = d.kind === 'expression' ? EXPRESSION_WORDS : ACTION_WORDS;
  return rules.find(([re]) => re.test(p))?.[1] ?? null;
}

/**
 * The animation a directed script describes: neutral until the first expression, each direction at its place in its
 * line's span (one at the very end of a line goes to the next line's start). Actions get the Animate step's clips.
 */
export function marksFromDirections(lines: { startMs: number; endMs: number; tags: Placed[] }[], matches: Map<string, Match>, durationMs: number, startX = 0.5, floor?: Pacing): Marks {
  let marks: Marks = { expressions: [{ startMs: 0, expression: 'neutral' }], actions: [] };
  const gestures: ActionMark[] = [];
  const commands: BodyCommand[] = [];
  let directed = false;
  lines.forEach((line, i) => {
    for (const tag of line.tags) {
      const exact = tag.exact ?? exactOf(tag);
      if (exact && 'unknown' in exact) continue;
      const nextLine = tag.at >= 1 ? lines[i + 1] : undefined;
      const startMs = Math.round(nextLine?.startMs ?? (line.startMs + tag.at * (line.endMs - line.startMs)));
      if (exact) {
        // Long-form legacy IDs still use the original opening blend, gesture registry and overlap rules.
        if ('body' in exact) {
          directed = true;
          commands.push({ startMs, lineEndMs: (nextLine ?? line).endMs, body: exact.body });
        } else if ('expression' in exact) {
          directed ||= tag.short || !EXPRESSIONS.some(id => id === exact.expression);
          marks = addExpression(marks, startMs, exact.expression);
        } else {
          const exactGesture = tag.short || !GESTURES.some(id => id === exact.gesture);
          directed ||= exactGesture;
          const saved = actionFor(exact.gesture);
          const length = saved?.supports.includes('svg-rig') ? Math.round(saved.duration*1000) : ACTION_MS;
          gestures.push({ startMs, endMs: startMs + length, gesture: exact.gesture, ...(exactGesture ? { exact: true } : {}) });
        }
      } else {
        const match = matches.get(directionKey(tag));
        if (!match) continue;
        if (tag.kind === 'expression') marks = addExpression(marks, startMs, match as Expression);
        else gestures.push({ startMs, endMs: startMs + ACTION_MS, gesture: match });
      }
    }
  });
  if (!directed) {
    for (const g of gestures) marks = addAction(marks, g.startMs, g.gesture, durationMs) ?? marks;
    return marks;
  }
  marks.actions = gestures.flatMap((g, i) => {
    const endMs = Math.min(g.endMs, gestures[i + 1]?.startMs ?? durationMs, durationMs);
    return endMs > g.startMs ? [{ ...g, endMs }] : [];
  });
  marks.body = scheduleBody(commands, durationMs, startX, floor);
  return marks;
}

/** In 3D: where someone starts from front to back, and how long a walk takes at an easy pace. */
export interface Pacing { groundY: number; sitting?: boolean; walkMs(from: { x: number; groundY: number }, to: { x: number; groundY: number }, state: Movement, startMs: number): number }
interface BodyCommand { startMs: number; lineEndMs: number; body: BodyTag }

function scheduleBody(commands: BodyCommand[], durationMs: number, startX: number, floor?: Pacing): BodyMark[] {
  const marks: BodyMark[] = [];
  let x = startX, y = floor?.groundY ?? 0;
  let availableMs = 0;
  let seated: BodyMark | undefined;
  if (floor?.sitting) marks.push(seated = { startMs: -SIT_TRANSITION_MS, endMs: durationMs, state: 'sit', fromX: x, toX: x });
  for (const [i, command] of commands.entries()) {
    const { body, lineEndMs } = command;
    let startMs = Math.max(command.startMs, availableMs);
    if (startMs >= durationMs) break;
    if (body.state === 'sit') {
      if (!seated) {
        seated = { startMs, endMs: durationMs, state: 'sit', fromX: x, toX: x };
        marks.push(seated);
        availableMs = startMs + SIT_TRANSITION_MS;
      }
      continue;
    }
    if (seated) {
      seated.endMs = Math.min(startMs + SIT_TRANSITION_MS, durationMs);
      if (seated.endMs === durationMs) seated.standStartMs = startMs;
      availableMs = seated.endMs;
      startMs = availableMs;
      seated = undefined;
    }
    if (body.state === 'stand') continue;
    const next = commands[i + 1]?.startMs ?? durationMs;
    if (!('by' in body || 'to' in body)) {
      const endMs = Math.min(durationMs, next, startMs + ACTION_CLIPS[body.state].durationMs);
      if (endMs <= startMs) continue;
      marks.push({ ...body, startMs, endMs, fromX: x, toX: x });
      availableMs = endMs;
      continue;
    }
    const relative = 'by' in body;
    const toY = !relative && body.toY !== undefined ? body.toY : y;
    const toX = !relative && body.toY !== undefined ? body.to : clampStageX(relative ? x + body.by : body.to);
    const endMs = Math.min(durationMs, floor ? startMs + floor.walkMs({ x, groundY: y }, { x: toX, groundY: toY }, body.state, startMs) : Math.max(startMs + 600, Math.min(lineEndMs, next)));
    if (endMs - startMs < 300) continue;
    marks.push({ startMs, endMs, state: body.state, fromX: x, toX, ...(relative ? { by: body.by } : {}), ...(floor && !relative && body.toY !== undefined ? { toY } : {}) });
    x = toX;
    y = toY;
    availableMs = endMs;
  }
  return marks;
}
