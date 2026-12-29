import { isDeletedAction } from './actions';
import { isRigMove } from './catalog';
import { isStride, isSvgRig, is3D, type AnyCharacter, clampStageX, SIT_TRANSITION_MS, type BodyMark, type FrameState, type Timeline } from './types';
import { analyzeSpeech, beatLevel, blinkAt, drift, talkLevel } from './motion';
import { expressionAt, lastExpressionChange, marksOf } from './marks';

export const FPS = 30;

export function frameCount(durationMs: number): number {
  return Math.ceil((durationMs * FPS) / 1000);
}

/** Timestamp of the encoded frame visible at a playhead, including a hold on the last frame at audio end. */
export function encodedFrameMs(playheadMs: number, durationMs: number): number {
  // A tick converted to milliseconds and back may land just below its integer due to floating-point rounding.
  const tick = Math.floor(playheadMs * FPS / 1000 + 1e-9);
  return Math.max(0, Math.min(tick, frameCount(durationMs) - 1)) * 1000 / FPS;
}

const BOB_PERIOD_MS = 3000;
export const TRANSITION_MS = 250; // how long one expression takes to morph into the next
const GLANCE_PERIOD_MS = 9000; // idle loop: look to one side once per period, alternating sides
const GLANCE_START_MS = 5000;
const GLANCE_MS = 1600;

/** Index of the last item with startMs <= ms, or -1. Items must be sorted by startMs. */
function lastStartedIndex(items: { startMs: number }[], ms: number): number {
  let lo = 0;
  let hi = items.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].startMs <= ms) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Idle side-look, -1..1: eases out and back over GLANCE_MS, alternating left and right. */
function glanceAt(ms: number): number {
  const into = (ms % GLANCE_PERIOD_MS) - GLANCE_START_MS;
  if (into < 0 || into >= GLANCE_MS) return 0;
  const side = Math.floor(ms / GLANCE_PERIOD_MS) % 2 ? -1 : 1;
  return side * smooth(Math.min(1, into / 300, (GLANCE_MS - into) / 300));
}

export function standStartMs(mark: BodyMark, durationMs: number) {
  return mark.standStartMs ?? (mark.endMs < durationMs ? mark.endMs - SIT_TRANSITION_MS : Infinity);
}

function bodyAt(marks: BodyMark[], ms: number, durationMs: number, startX: number): Pick<FrameState, 'stageX' | 'body' | 'facing' | 'stool' | 'travelFraction'> {
  const i = lastStartedIndex(marks, ms);
  const mark = marks[i];
  if (!mark) return { stageX: startX };
  // Replay authored distances from the current placement. Absolute destinations anchor subsequent travel.
  let fromX = startX;
  let stageX = startX;
  for (let j = 0; j <= i; j++) {
    const move = marks[j];
    fromX = stageX;
    if (move.state !== 'sit' && !isRigMove(move.state)) stageX = move.by === undefined ? move.toX : clampStageX(fromX + move.by);
  }
  if (ms >= mark.endMs) return { stageX };
  if (mark.state !== 'sit') {
    const length = mark.endMs - mark.startMs;
    let progress = (ms - mark.startMs) / length;
    if (isRigMove(mark.state)) return {stageX,body:{action:mark.state,progress,durationMs:length}};
    // At the end of the video there is no idle frame at endMs. Land on the
    // last encoded tick while preserving the authored midpoint and earlier steps.
    if (mark.endMs === durationMs && progress > .5) {
      const last = encodedFrameMs(durationMs, durationMs) - mark.startMs;
      progress = last <= length / 2 ? 1 : Math.min(1, .5 + (progress - .5) * length / (2 * last - length));
    }
    return {
      stageX: fromX + (stageX - fromX) * progress,
      travelFraction: Math.abs(stageX - fromX),
      facing: stageX === fromX ? undefined : stageX < fromX ? 'left' : 'right',
      body: { action: mark.state, progress, durationMs: length },
    };
  }
  const standStart = standStartMs(mark, durationMs);
  if (ms >= standStart) return { stageX, stool: mark.stool !== false, body: { action: 'stand-up', progress: (ms - standStart) / SIT_TRANSITION_MS, durationMs: SIT_TRANSITION_MS } };
  const elapsed = ms - mark.startMs;
  if (elapsed < SIT_TRANSITION_MS) return { stageX, stool: mark.stool !== false, body: { action: 'sit-down', progress: elapsed / SIT_TRANSITION_MS, durationMs: SIT_TRANSITION_MS } };
  const seatedMs = Math.min(standStart, mark.endMs) - mark.startMs - SIT_TRANSITION_MS;
  return { stageX, stool: mark.stool !== false, body: { action: 'seated', progress: (elapsed - SIT_TRANSITION_MS) / seatedMs, durationMs: seatedMs } };
}

/** `idleOffsetMs` shifts only the idle motion (bob, sway, tilt drift, glance, regular blinks) so characters differ. */
export function frameAt(t: Timeline, ms: number, idleOffsetMs = 0, startX = 0.5, actor?: AnyCharacter): FrameState {
  const idle = ms + idleOffsetMs;
  const ci = lastStartedIndex(t.cues, ms);
  const cue = ci >= 0 && ms < t.cues[ci].endMs ? t.cues[ci] : undefined;

  const li = lastStartedIndex(t.lines, ms);
  const line = li >= 0 ? t.lines[li] : undefined;
  const inLine = line !== undefined && ms < line.endMs;

  // Expressions and actions come from the marks (hand-placed, or the lines' own). An expression morphs in from the one
  // before it over its first TRANSITION_MS; an action's progress runs 0..1 over its clip.
  const marks = marksOf(t);
  // An expression that ends morphs back the same way into the one before it.
  const expression = expressionAt(marks, ms);
  const changed = lastExpressionChange(marks, ms);
  const fromExpression = changed > 0 ? expressionAt(marks, changed - 1) : marks.body ? expression : 'neutral';
  const blend = fromExpression !== expression ? smooth(Math.min(1, (ms - changed) / TRANSITION_MS)) : 1;
  const ai = lastStartedIndex(marks.actions, ms);
  let action = ai >= 0 && ms < marks.actions[ai].endMs ? marks.actions[ai] : undefined;

  if (action && isDeletedAction(action.gesture)) action = undefined;
  const movement = marks.body || t.expressive ? bodyAt(marks.body ?? [], ms, t.durationMs, startX) : undefined;
  // Resolve long-form jump on each replay so changing the actor never rewrites the script.
  if (movement?.body?.action === 'jump' && actor && !isSvgRig(actor) && !is3D(actor) && marks.body) {
    const mark = marks.body[lastStartedIndex(marks.body, ms)];
    if (mark.fallback) {
      action = { startMs: mark.startMs, endMs: mark.endMs, gesture: mark.fallback };
      delete movement.body;
    }
  }

  // Speech-driven motion: nods and hand beats on stressed syllables, brow lifts on phrase openers, sway while talking.
  const speech = analyzeSpeech(t);
  const talk = talkLevel(speech, ms);
  // Resume idle sway gradually after a planted finish.
  const last = marks.body?.[lastStartedIndex(marks.body, ms)];
  const settle = last && last.state !== 'sit' && isStride(last.state) && ms >= last.endMs
    ? smooth(Math.min(1, (ms - last.endMs) / 180)) : 1;

  return {
    ...movement,
    ...(action?.exact ? { exactGesture: true as const } : {}),
    ...(action?.peakAt !== undefined ? { gesturePeakAt: action.peakAt } : {}),
    timeMs: ms,
    expression,
    fromExpression,
    blend,
    glance: inLine ? 0 : glanceAt(idle),
    mouth: cue ? cue.shape : 'X',
    gesture: action ? action.gesture : 'none',
    gestureProgress: action ? (ms - action.startMs) / (action.endMs - action.startMs) : 0,
    gestureDurationMs: action ? action.endMs - action.startMs : undefined,
    blink: blinkAt(speech, ms, idleOffsetMs, encodedFrameMs(t.durationMs, t.durationMs)),
    bob: 2 * Math.sin((2 * Math.PI * idle) / BOB_PERIOD_MS),
    talk,
    nod: 7 * beatLevel(speech, ms, 320),
    beat: talk > 0 ? beatLevel(speech, ms, 420) : 0,
    browLift: beatLevel(speech, ms, 450, 0.9),
    tilt: drift(idle, 2300, 3700, 1.3) * (0.8 + 1.6 * talk), // degrees
    sway: settle * drift(idle, 4100, 6700, 0.7) * 4, // px
  };
}
