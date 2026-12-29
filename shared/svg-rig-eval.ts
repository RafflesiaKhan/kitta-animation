import { actionFor } from './actions';
import { actionProgress } from './action-tracks';
import { POINT_PEAK, validPointPeak } from './marks';
import { legPose } from './gait';
import { isStride, type FrameState } from './types';
import type { RigClip, RigKey, RigPart, RigPose, RigProportions, RigShape, RigTransform, SvgRigAction, SvgRigCharacter, SvgRigExpression, SvgRigGesture, SvgRigPack, SvgRigView } from './svg-rig';
import { SVG_RIG_ACTIONS, SVG_RIG_GESTURES } from './svg-rig';

// The deterministic pose evaluator (plan §4 "Composition rules"): from one FrameState — which is a pure function of
// scene time — it layers root, body action, expression, blink, gesture, speech and idle motion into a matrix per part.
// No clocks, no randomness: the same frame always draws the same picture, in the preview and the export.

export type Matrix = [number, number, number, number, number, number];
export interface PlacedPart { id: string; matrix: Matrix; /** Scales only this part's own shapes (body proportions). */ shapeScale: [number, number]; shapes: RigShape[] }

const mul = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const local = (x: number, y: number, deg: number, sx: number, sy: number): Matrix => {
  const r = (deg * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  return [cos * sx, sin * sx, -sin * sy, cos * sy, x, y];
};

/** Adds two transforms: offsets and rotation add, scales multiply, the later variant wins. */
export function combine(a: RigTransform = {}, b: RigTransform = {}): RigTransform {
  const out: RigTransform = {};
  for (const k of ['x', 'y', 'rotate'] as const) if (a[k] !== undefined || b[k] !== undefined) out[k] = (a[k] ?? 0) + (b[k] ?? 0);
  for (const k of ['scaleX', 'scaleY'] as const) if (a[k] !== undefined || b[k] !== undefined) out[k] = (a[k] ?? 1) * (b[k] ?? 1);
  const variant = b.variant ?? a.variant;
  if (variant) out.variant = variant;
  return out;
}

/** A transform weighted toward rest (0 = none of it, 1 = all of it). */
function weigh(t: RigTransform, w: number): RigTransform {
  const out: RigTransform = {};
  for (const k of ['x', 'y', 'rotate'] as const) if (t[k] !== undefined) out[k] = t[k]! * w;
  for (const k of ['scaleX', 'scaleY'] as const) if (t[k] !== undefined) out[k] = 1 + (t[k]! - 1) * w;
  if (t.variant && w >= 0.5) out.variant = t.variant;
  return out;
}

const smooth = (u: number) => u * u * (3 - 2 * u);

/** One channel of a clip at progress 0..1: eased between keys; a variant switches halfway between two keys. */
export function sampleKeys(keys: RigKey[], p: number): RigTransform {
  const t = Math.min(1, Math.max(0, p));
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].at <= t) i++;
  const a = keys[i], b = keys[i + 1] ?? a;
  const u = b.at > a.at ? smooth((t - a.at) / (b.at - a.at)) : 1;
  const out: RigTransform = {};
  for (const k of ['x', 'y', 'rotate'] as const) if (a[k] !== undefined || b[k] !== undefined) out[k] = (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * u;
  for (const k of ['scaleX', 'scaleY'] as const) if (a[k] !== undefined || b[k] !== undefined) out[k] = (a[k] ?? 1) + ((b[k] ?? 1) - (a[k] ?? 1)) * u;
  const variant = u < 0.5 ? a.variant : b.variant;
  if (variant) out.variant = variant;
  return out;
}

export function sampleClip(c: RigClip, p: number): RigPose {
  return Object.fromEntries(c.tracks.map((t) => [t.part, sampleKeys(t.keys, p)]));
}

/** What a frame's gesture plays on this rig: today's Animate names map onto the rig's catalog. */
const LEGACY: Record<string, { gesture?: SvgRigGesture; action?: SvgRigAction }> = {
  wave: { gesture: 'wave' }, nod: { gesture: 'nod' }, lookDown: { action: 'bow' }, celebrate: { action: 'celebrate' },
  shrug: { gesture: 'shrug' }, think: { gesture: 'think' }, point: { gesture: 'point-right' }, explain: { gesture: 'explain' },
  starterWalk: { action: 'walk' },
};
export function rigMotionFor(name: string): { gesture?: SvgRigGesture; action?: SvgRigAction } {
  if (LEGACY[name]) return LEGACY[name];
  if ((SVG_RIG_GESTURES as readonly string[]).includes(name)) return { gesture: name as SvgRigGesture };
  if ((SVG_RIG_ACTIONS as readonly string[]).includes(name)) return { action: name as SvgRigAction };
  return {};
}

/** Progress through a clip: looping clips run whole cycles across the mark's duration. */
function clipProgress(c: RigClip, progress: number, durationMs?: number): number {
  if (!c.loop) return progress;
  const cycles = Math.max(1, Math.round((durationMs ?? c.durationMs) / c.durationMs));
  const p = progress * cycles;
  return p >= cycles ? 1 : p % 1;
}

// Published packs already contain the original three-track point. Shape its
// transitions at playback so existing actors benefit without rewriting artwork.
function samplePointUp(clip: RigClip, frame: FrameState): RigPose {
  const peak = validPointPeak(frame.gesturePeakAt) ? frame.gesturePeakAt : POINT_PEAK;
  const p = frame.gestureProgress;
  // Hold through 69% and finish by 93%, leaving a resting frame even on a 500 ms action.
  const lift = Math.max(0, Math.min(1, p / peak, (0.93 - p) / 0.24));
  const pose = sampleClip(clip, lift * POINT_PEAK);
  const bend = 4 * lift * (1 - lift);
  pose['forearm-right'] = { rotate: -65 * bend };
  // Spread the shoulder turn over the lift. The elbow leads and the finger opens last.
  const arm = pose['arm-right'];
  const fullTurn = clip.tracks[0].keys[1].rotate!;
  arm.rotate = ((arm.rotate ?? 0) + fullTurn * lift) / 2;
  arm.y = -5 * bend;
  if (lift < 0.78) delete pose['hand-right'].variant;
  return pose;
}

function isStockPoint(clip: RigClip) {
  const [arm, hand, head] = clip.tracks;
  return !clip.loop && clip.tracks.length === 3 && arm.part === 'arm-right' && hand.part === 'hand-right' &&
    head.part === 'head' && clip.tracks.every(t =>
      t.keys.length === 4 && t.keys[1].at === POINT_PEAK && t.keys[2].at === 0.8) &&
    [1, 2].every(i => arm.keys[i].rotate === -165 && head.keys[i].y === -4 &&
      (hand.keys[i].variant === 'point' || hand.keys[i].variant === undefined));
}

const ARM = /^(arm|forearm|hand)-/;
const clampScale = (v: number | undefined) => Math.min(1.25, Math.max(0.8, v ?? 1));

export function viewForFrame(pack: SvgRigPack, character: Pick<SvgRigCharacter, 'view'>, frame: FrameState): SvgRigView {
  if (frame.body?.action === 'turn') {
    const index = Math.min(4, Math.floor(frame.body.progress * 5));
    const turn = ['front','three-quarter-right','profile-right','three-quarter-right','front'] as const;
    return pack.views[turn[index]] ?? pack.views.front;
  }
  if (frame.facing && isStride(frame.body?.action)) return pack.views[`profile-${frame.facing}`] ?? pack.views.front;
  return pack.views[character.view ?? 'front'] ?? pack.views.front;
}

/** Every part placed for this frame, in draw order. */
export function poseRig(pack: SvgRigPack, character: Pick<SvgRigCharacter, 'view' | 'proportions' | 'framing'>, frame: FrameState, intensity = 1): PlacedPart[] {
  const view = viewForFrame(pack, character, frame);
  const pose = performancePose(pack, view, frame, intensity);
  // Stored clips use fixed offsets regardless of leg length. Keep ground contacts
  // on the character's own baseline through anticipation, crouch and landing.
  if (frame.body?.action === 'bow') {
    const dip = smooth(Math.min(1, frame.body.progress / .35, (1 - frame.body.progress) / .3));
    pose.body = view.rest?.body ?? {};
    pose.torso = combine(pose.torso, { scaleY: 1 - .25 * dip });
    pose.head = combine(pose.head, { y: 76 * dip, scaleY: 1 - .22 * dip });
    for (const side of ['left', 'right']) {
      const arm = 'arm-' + side;
      pose[arm] = combine(pose[arm], { y: 48 * dip });
    }
  }
  if (frame.travel !== undefined || frame.stool !== undefined ||
      frame.body?.action === 'crouch' || frame.body?.action === 'jump') {
    const travel = (frame.travel ?? 0) * rigViewBox(view, character.framing)[2];
    const viewId = view === pack.views['profile-left'] ? 'profile-left'
      : view === pack.views['profile-right'] ? 'profile-right' : 'front';
    const gait = legPose(view, { ...frame, travel }, character.proportions ?? {}, pose, viewId);
    if (gait && (gait.left.stance || gait.right.stance)) {
      // A measured lean or weight shift changes the standing contacts. Transfer
      // each offset to the walking view and release it only during that foot's swing.
      const restView = pack.views[character.view ?? 'front'] ?? pack.views.front;
      const rest = placeParts(restView, restView.rest ?? {}, character.proportions);
      const straight = placeParts(view, {}, character.proportions);
      for (const side of ['left', 'right'] as const) {
        const foot = 'foot-' + side, leg = 'leg-' + side;
        const idle = rest.find(p => p.id === foot)?.matrix;
        const hip = straight.find(p => p.id === leg)?.matrix;
        const ankle = straight.find(p => p.id === foot)?.matrix;
        const weight = gait[side].stance;
        if (weight && idle && hip && ankle) {
          pose[leg] = combine(pose[leg], { x: (idle[4] - hip[4]) * weight, y: (idle[5] - ankle[5]) * weight });
        }
      }
    }
  }
  return placeParts(view, pose, character.proportions);
}

/** The frame as one transform per part (before proportions). */
export function performancePose(pack: SvgRigPack, view: SvgRigView, frame: FrameState, intensity = 1): RigPose {
  const ids = new Set(view.parts.map((p) => p.id));
  const expr = (name: string) => view.expressions[name as SvgRigExpression] ?? view.expressions.neutral ?? {};
  const blend = frame.fromExpression !== undefined && frame.blend !== undefined ? Math.min(1, Math.max(0, frame.blend)) : 1;
  const pose: RigPose = {};
  const add = (p: RigPose, replaceArms = false) => {
    for (const [id, t] of Object.entries(p)) {
      if (!ids.has(id)) continue;
      const prior = pose[id];
      // On a gesturing arm, discard prior motion but keep the view's rest transform and the current variant.
      const base = replaceArms && ARM.test(id) ? { ...view.rest?.[id], variant: prior?.variant } : prior;
      pose[id] = combine(base, t);
    }
  };
  if (view.rest) add(view.rest);
  // body action (idle when nothing plays), then the gesture, which owns the arm channels it moves
  const motion = rigMotionFor(frame.gesture);
  const time = frame.timeMs ?? 0;
  const action = motion.action ? pack.actions[motion.action] : undefined;
  if (frame.body) {
    const { action: name, progress, durationMs } = frame.body;
    const clip = pack.actions[name];
    add(sampleClip(clip, clipProgress(clip, progress, durationMs)));
  } else if (action) add(sampleClip(action, clipProgress(action, frame.gestureProgress, frame.gestureDurationMs)));
  else add(sampleClip(pack.actions.idle, (time % pack.actions.idle.durationMs) / pack.actions.idle.durationMs));
  // expression: the change animates from the previous face
  const face: RigPose = {};
  for (const [name, w] of [[frame.fromExpression, 1 - blend], [frame.expression, blend]] as const) {
    if (!name || w <= 0) continue;
    for (const [id, t] of Object.entries(expr(name))) face[id] = combine(face[id], weigh(t, w * intensity));
  }
  // Enhance stored packs too. Speech still selects the phoneme below.
  if (frame.stageX !== undefined || frame.timeMs === undefined) for (const [name, weight] of [[frame.fromExpression, 1-blend], [frame.expression, blend]] as const) {
    if (!name || !weight) continue;
    const emotion = { happy: [-7,-9,.82,1.3,-4,-7], sad: [-12,2,.8,.82,6,9],
      angry: [10,5,.78,1.06,3,7], furious: [14,6,.71,1.19,6,9] }[name as 'happy'|'sad'|'angry'|'furious'];
    if (!emotion) continue;
    const [angle, y, eyes, mouth, tilt, slump] = emotion;
    const accent: RigPose = { head: { rotate:tilt, y:slump }, mouth: { scaleX:mouth, scaleY: eyes + .18 },
      'brow-left': { rotate:angle, y, scaleY:1.55 }, 'brow-right': { rotate:-angle, y, scaleY:1.55 },
      'eye-left': { scaleY:eyes }, 'eye-right': { scaleY:eyes } };
    if (!frame.body && !action) accent.body = {rotate:tilt * .32, y:slump * .3};
    for (const [id,t] of Object.entries(accent)) face[id] = combine(face[id], weigh(t,weight*intensity));
  }
  add(face);
  if (frame.blink) add(view.blink);
  const gesture = motion.gesture ? pack.gestures[motion.gesture] : undefined;
  const overlay = gesture ?? (frame.body ? action : undefined);
  if (overlay) {
    const channels = motion.gesture === 'point-up' && isStockPoint(overlay)
      ? samplePointUp(overlay, frame)
      : sampleClip(overlay, clipProgress(overlay, frame.gestureProgress, frame.gestureDurationMs));
    // Legacy gestures such as celebrate include a hop. During a body action the hips and legs keep their own clip.
    if (frame.body) for (const id of Object.keys(channels)) {
      if (id === 'body' || /^(leg|shin|foot)-/.test(id)) delete channels[id];
    }
    add(channels, true);
  }
  const custom = actionFor(frame.gesture);
  const tracks = frame.draftMotion ?? (custom?.supports.includes('svg-rig') ? custom.json.tracks : undefined);
  if (tracks) {
    const p = frame.draftMotion ? frame.gestureProgress : actionProgress(custom!.play,custom!.duration,frame.gestureProgress,frame.gestureDurationMs ?? custom!.duration * 1000);
    const channels:RigPose = {};
    for (const {part,keys} of tracks) {
      if (frame.body && /^(body|leg-|shin-|foot-)/.test(part)) continue;
      channels[part] = sampleKeys(keys,p);
    }
    add(channels,true);
  }
  const talk = frame.talk ?? 0;
  if (frame.stageX !== undefined && frame.gesture === 'none' && talk > 0) {
    const angle = 8 * Math.min(1, talk) * Math.max(0, Math.min(1, frame.beat ?? 0));
    add({ 'forearm-left': { rotate: -angle }, 'forearm-right': { rotate: angle } });
  }
  // speech owns the mouth's aperture while talking; silent, the expression's mouth shows
  if (view.mouthPart && ids.has(view.mouthPart)) {
    const speaking = frame.mouth !== 'X';
    const variant = speaking ? frame.mouth : pose[view.mouthPart]?.variant ?? 'X';
    pose[view.mouthPart] = { ...pose[view.mouthPart], variant };
  }
  // natural motion from the timeline (all optional)
  const extra: RigPose = {
    body: { y: frame.bob ?? 0, x: frame.sway ?? 0 },
    head: { y: (frame.nod ?? 0) * 1.5, rotate: frame.tilt ?? 0 },
  };
  if (frame.glance) {
    if (ids.has('pupil-left') || ids.has('pupil-right')) { extra['pupil-left'] = { x: frame.glance * 8 }; extra['pupil-right'] = { x: frame.glance * 8 }; }
    else extra.head = combine(extra.head, { x: frame.glance * 5 });
  }
  if (frame.browLift) { extra['brow-left'] = { y: -6 * frame.browLift }; extra['brow-right'] = { y: -6 * frame.browLift }; }
  add(extra);
  return pose;
}

/** World matrices from the hierarchy; proportions scale segments locally and move descendants' joints with them. */
export function placeParts(view: SvgRigView, pose: RigPose, proportions: RigProportions = {}): PlacedPart[] {
  const torso = clampScale(proportions.torsoWidth), head = clampScale(proportions.headScale);
  const arm = clampScale(proportions.armLength), leg = clampScale(proportions.legLength);
  const byId = new Map(view.parts.map((p) => [p.id, p]));
  // longer legs lift the hips by exactly the added knee-to-ankle length, so the feet stay on the ground
  const lift = ((byId.get('shin-left')?.y ?? 0) + (byId.get('foot-left')?.y ?? 0)) * (leg - 1);
  const world = new Map<string, Matrix>();
  const seg = (p: RigPart): { joint: [number, number]; own: [number, number]; scale: number } => {
    const id = p.id;
    if (/^(arm|forearm)-/.test(id)) return { joint: /^forearm-/.test(id) ? [arm, arm] : [torso, 1], own: [1, arm], scale: 1 };
    if (/^hand-/.test(id)) return { joint: [arm, arm], own: [1, 1], scale: 1 };
    if (/^(leg|shin)-/.test(id)) return { joint: /^shin-/.test(id) ? [leg, leg] : [torso, 1], own: [1, leg], scale: 1 };
    if (/^foot-/.test(id)) return { joint: [leg, leg], own: [1, 1], scale: 1 };
    if (id === 'head') return { joint: [1, 1], own: [1, 1], scale: head };
    if (p.parent === null || id === 'torso') return { joint: [1, 1], own: [torso, 1], scale: 1 };
    return { joint: [1, 1], own: [1, 1], scale: 1 };
  };
  const matrixOf = (p: RigPart, seen: Set<string>): Matrix => {
    const cached = world.get(p.id);
    if (cached) return cached;
    if (seen.has(p.id)) return [1, 0, 0, 1, 0, 0];
    seen.add(p.id);
    const t = pose[p.id] ?? {};
    const s = seg(p);
    const x = p.x * s.joint[0] + (t.x ?? 0), y = p.y * s.joint[1] + (t.y ?? 0) - (p.parent === null ? lift : 0);
    const m = local(x, y, t.rotate ?? 0, (t.scaleX ?? 1) * s.scale, (t.scaleY ?? 1) * s.scale);
    const parent = p.parent ? byId.get(p.parent) : undefined;
    const out = parent ? mul(matrixOf(parent, seen), m) : m;
    world.set(p.id, out);
    return out;
  };
  return view.parts.map((p) => {
    const variant = pose[p.id]?.variant;
    // a closed eye drawing replaces the whole eye, so its pupil hides
    const hidden = !!p.parent && pose[p.parent]?.variant === 'closed';
    return { id: p.id, matrix: matrixOf(p, new Set()), shapeScale: seg(p).own, shapes: hidden ? [] : (variant && p.variants?.[variant]) || p.shapes };
  });
}

/** The square part of the canvas a framing shows: the whole figure, or head to waist. */
export function rigViewBox(view: Pick<SvgRigView, 'waistY' | 'groundY'>, framing: 'waist' | 'full' = 'waist'): [number, number, number, number] {
  if (framing === 'full') { const s = Math.max(1000, view.groundY + 30); return [500 - s / 2, view.groundY + 30 - s, s, s]; }
  const s = Math.min(1000, view.waistY + 70);
  return [500 - s / 2, 0, s, s];
}
