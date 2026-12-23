import type { FrameState } from './types';
import type { RigPose, RigProportions, SvgRigView, SvgRigViewId } from './svg-rig';

// Independent implementation following the stance, toe release and hip reach
// ideas in JDhruv14/line-art-animation, lib/gait.ts @ f9be468823ce9efa763be038dca1a90077d2404e.
const smooth = (p: number) => p * p * (3 - 2 * p);
const degrees = 180 / Math.PI;
export function sitting(frame: FrameState) {
  const b = frame.body;
  if (!b) return 0;
  if (b.action === 'seated') return 1;
  if (b.action === 'sit-down') return smooth(b.progress);
  if (b.action === 'stand-up') return smooth(1 - b.progress);
  return 0;
}

/** All lengths and travel are in local drawing units. A support toe
 * cancels exactly the stage displacement, including on resized blocks. */
export function steps(frame: FrameState, length: number, toe: number) {
  const run = frame.body?.action === 'run',
    quiet = frame.body?.action === 'tiptoe';
  const travel = frame.travel ?? 0;
  // Each leg alternates between fixed stage contacts. The first and last
  // swings cover a half step, with both legs resting at the same endpoint.
  const count = Math.max(1, Math.ceil(travel / (length * (quiet ? .40 : run ? .82 : .60))));
  const stride = travel / count;
  const phase = (frame.body?.progress ?? 0) * count;
  const extent = run ? .56 : .44;
  const clamp = (p: number) => Math.min(1, Math.max(0, p));
  const strength = Math.min(1, stride / (length * .32));
  const weight = strength * smooth(clamp(Math.min(phase, count - phase) / extent));
  const foot = (offset: number) => {
    const center = 2 * Math.floor((phase - offset + 1) / 2) + offset;
    const start = Math.max(0, center - extent);
    const end = Math.min(count, center + extent);
    const from = Math.max(0, center - 1);
    const to = Math.min(count, center + 1);
    const swing = clamp((phase - start) / (end - start));
    const planted = swing === 0 || swing === 1;
    const release = smooth(clamp(1 + (phase - start) / .11)) * (1 - smooth(clamp(2 * swing)));
    const pitch = weight * ((quiet ? 10 : 0) + 22 * release);
    const angle = pitch / degrees;
    const x = stride * (from + (to - from) * smooth(swing) - phase) + toe * (1 - Math.cos(angle));
    const height = length * (run ? .32 : quiet ? .08 : .14) * strength * (to - from) / 2;
    const lift = toe * Math.sin(angle) + height * Math.sin(Math.PI * swing) ** 2;
    // Move between the standing and profile stance only while this foot swings.
    const stance = (from === 0 ? 1 - smooth(swing) : 0) + (to === count ? smooth(swing) : 0);
    return { x, lift, pitch, planted, stance };
  };
  const left = foot(1), right = foot(0);
  const reach = length * (1 - .005 * weight);
  const drop = Math.max(0, ...[left, right].map(f =>
    length - Math.sqrt(Math.max(0, reach ** 2 - f.x ** 2)) - f.lift));
  const flight = run && !left.planted && !right.planted
    ? Math.min(left.lift, right.lift) * .35 : 0;
  return { left, right, drop: drop - flight, swing: Math.cos(phase * Math.PI) * weight * (run ? 36 : 20) };
}

export function legPose(view: SvgRigView, frame: FrameState, proportions: RigProportions, pose: RigPose, viewId: SvgRigViewId, restView: SvgRigView) {
  const factor = Math.min(1.25, Math.max(0.8, proportions.legLength ?? 1));
  const part = (id: string) => view.parts.find((p) => p.id === id);
  const segments = (side: string) => {
    const upper = part('shin-' + side),
      lower = part('foot-' + side);
    if (!upper || !lower) return;
    const a = factor * Math.hypot(upper.x, upper.y),
      b = factor * Math.hypot(lower.x, lower.y);
    if (Math.min(a, b) < 1) return;
    return { a, b, upper, lower };
  };
  const legs = segments('left');
  if (!legs) return;
  const seat = sitting(frame),
    direction = frame.facing === 'left' ? -1 : 1;
  const gait = steps(frame, legs.a + legs.b, legs.b * 0.27);
  const sittingDown = frame.stool !== undefined;
  const bendInPlace = frame.body?.action === 'crouch' || frame.body?.action === 'jump';
  const fixed = sittingDown || bendInPlace;
  const profile = viewId === 'profile-left' ? -1 : viewId === 'profile-right' ? 1 : 0;
  const drop = bendInPlace ? Math.min(legs.a * .65, pose.body?.y ?? 0)
    : sittingDown ? legs.a * 0.94 * seat : gait.drop;
  const airborne = drop < 0 && bendInPlace;
  if (airborne && !profile) return; // keep the front and back clip silhouettes
  pose.body = { y: drop };
  for (const side of ['left', 'right'] as const) {
    const joint = segments(side);
    if (!joint) continue;
    const { a, b, upper, lower } = joint;
    const foot = gait[side];
    const dir = fixed ? profile || (side === 'left' ? -1 : 1) : direction;
    const x = bendInPlace ? 0 : sittingDown ? a * 0.88 * seat : foot.x;
    const tuck = airborne ? Math.min(-drop * .3, a * .25) : drop;
    const y = factor * (upper.y + lower.y) - tuck - (fixed ? 0 : foot.lift);
    const dist = Math.max(Math.abs(a - b) + 0.001, Math.min(a + b, Math.hypot(x, y)));
    const bend = Math.acos(Math.max(-1, Math.min(1, (a * a + dist * dist - b * b) / (2 * a * dist))));
    const thigh = Math.atan2(x, y) + bend;
    const shin = Math.atan2(x - a * Math.sin(thigh), y - a * Math.cos(thigh));
    const top = degrees * (Math.atan2(upper.x, upper.y) - dir * thigh);
    const bottom = degrees * (Math.atan2(lower.x, lower.y) - dir * shin);
    const id = 'leg-' + side;
    const hip = part(id), rest = restView.parts.find(p => p.id === id);
    const shift = !fixed && hip && rest ? (rest.x - hip.x) * (proportions.torsoWidth ?? 1) * foot.stance : 0;
    pose[id] = { rotate: top, x: shift };
    pose['shin-' + side] = { rotate: bottom - top };
    pose['foot-' + side] = { rotate: (fixed ? 0 : dir * foot.pitch) - bottom };
  }
}
