// Kitta's FrameState -> skeleton pose, face weights and fingers for the 3D body. Pure functions of time.
import { legacyExpression } from '../../shared/catalog';
import type { Expression, FrameState, MouthShape } from '../../shared/types';
import { quatFromEulerDeg } from '../../shared/vector-avator/core/math';
import type { HandShape } from '../../shared/vector-avator/core/pose';
import { faceFor, poseAndFace, poseFor } from '../../shared/vector-avator/kitta';

type Source = (ms: number) => FrameState;

/** Rhubarb shape -> mouth weights. A (M, B, P) and X (rest) are closed. `ih` and `ee` alone barely part the lips, so `aa` opens the jaw. */
const MOUTH: Record<MouthShape, Record<string, number>> = {
  X: {}, A: {}, B: { ih: 0.5, aa: 0.3 }, C: { ee: 0.6, aa: 0.4 }, D: { aa: 1 }, E: { oh: 0.9 }, F: { ou: 0.9 }, G: { ih: 0.45, aa: 0.1 }, H: { ee: 0.4, aa: 0.3 },
};
const FEELING: Record<Expression, Record<string, number>> = {
  neutral: {}, thinking: {}, happy: { smile: 0.8 }, excited: { smile: 1, happy: 0.2 }, wink: { smile: 0.8 }, surprised: { surprised: 0.8 },
  sad: { sad: 0.8 }, worried: { sad: 0.5 }, confused: { sad: 0.35 }, angry: { angry: 0.8 }, sleepy: { relaxed: 0.6 },
};
const NAMES = ['aa', 'ih', 'ou', 'ee', 'oh', 'smile', 'happy', 'sad', 'angry', 'surprised', 'relaxed', 'blink', 'blinkRight'];

/** Kitta switches mouths, blinks and hands instantly; 3D needs in-betweens, so average the moments around `ms`. */
function around(ms: number, reach: number, sample: (ms: number) => Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [at, share] of [[-1, 0.15], [-0.5, 0.2], [0, 0.3], [0.5, 0.2], [1, 0.15]])
    for (const [k, v] of Object.entries(sample(ms + at * reach))) out[k] = (out[k] ?? 0) + v * share;
  return out;
}

export function faceWeights(source: Source, ms: number): Record<string, number> {
  const frame = source(ms), out = Object.fromEntries(NAMES.map((n) => [n, 0]));
  const blend = frame.blend ?? 1;
  const add = (from: Record<string, number>, share = 1) => { for (const [k, v] of Object.entries(from)) out[k] += v * share; };
  add(FEELING[legacyExpression(frame.expression)], blend);
  if (frame.fromExpression) add(FEELING[legacyExpression(frame.fromExpression)], 1 - blend);
  // M, B and P can last under 60 ms, so the average alone would leave the lips open.
  const mouth = around(ms, 30, (t) => MOUTH[source(t).mouth]);
  add(mouth, frame.mouth === 'A' || frame.mouth === 'X' ? 0.3 : 1);
  add(around(ms, 50, (t) => {
    const f = faceFor(source(t));
    return { blink: f.eye === 'closed' ? 1 : f.eye === 'half' ? 0.5 : 0, blinkRight: f.eye !== 'closed' && f.eyeR === 'closed' ? 1 : 0 };
  }));
  return out;
}

/** `clock` is the actor's idle clock, so two people don't sway in step. */
export const poseAt = (source: Source, ms: number, clock = ms) => poseAndFace(source(ms), clock);

/** Degrees each finger joint curls. */
const CURL: Record<HandShape, { index: number; rest: number; thumb: number }> = {
  open: { index: 12, rest: 18, thumb: 8 }, palm: { index: 3, rest: 4, thumb: 0 },
  point: { index: 2, rest: 78, thumb: 35 }, fist: { index: 78, rest: 80, thumb: 35 },
};

export function fingerPose(source: Source, ms: number) {
  const out: Record<string, { rotation: [number, number, number, number] }> = {};
  for (const [side, id, sign] of [['left', 'L', -1], ['right', 'R', 1]] as const) {
    const curl = around(ms, 100, (t) => CURL[poseFor(source(Math.max(0, t)), Math.max(0, t)).hands?.[id] ?? 'open']);
    for (const finger of ['Index', 'Middle', 'Ring', 'Little'])
      for (const joint of ['Proximal', 'Intermediate', 'Distal'])
        out[side + finger + joint] = { rotation: quatFromEulerDeg(0, 0, sign * (finger === 'Index' ? curl.index : curl.rest)) };
    for (const joint of ['Proximal', 'Distal']) out[`${side}Thumb${joint}`] = { rotation: quatFromEulerDeg(0, sign * curl.thumb, 0) };
  }
  return out;
}
