import type { FrameState } from './types';
import type { RigPose, RigProportions, SvgRigView } from './svg-rig';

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
  const duty = run ? 0.39 : 0.61;
  const travel = frame.travel ?? 0;
  const cycles = Math.max(1, Math.ceil(travel / (length * (quiet ? 0.64 : run ? 1.52 : 0.98))));
  const period = travel / cycles;
  const phase = (frame.body?.progress ?? 0) * cycles;
  const foot = (offset: number) => {
    const t = (phase + offset) % 1;
    const planted = t <= duty;
    const swing = Math.max(0, (t - duty) / (1 - duty));
    const pitch =
      (quiet ? 10 : 0) +
      22 * (planted ? smooth(Math.max(0, 1 + (t - duty) / 0.12)) : 1 - smooth(Math.min(1, swing * 2)));
    const angle = pitch / degrees;
    const x = period * (duty / 2 - t + smooth(swing)) + toe * (1 - Math.cos(angle));
    const lift = toe * Math.sin(angle) + length * (run ? 0.32 : quiet ? 0.08 : 0.14) * Math.sin(Math.PI * swing) ** 2;
    return { x, lift, pitch, planted };
  };
  const left = foot(0),
    right = foot(0.5);
  const reach = length * 0.995;
  const drop = Math.max(
    0,
    ...[left, right].map((f) => (f.planted ? length - Math.sqrt(Math.max(0, reach ** 2 - f.x ** 2)) - f.lift : 0)),
  );
  const half = phase % 0.5;
  const flight = run && half > duty ? Math.sin((Math.PI * (half - duty)) / (0.5 - duty)) * 0.045 * length : 0;
  return { left, right, drop: drop - flight, swing: Math.cos(phase * 2 * Math.PI) * (run ? 36 : 20) };
}

export function legPose(view: SvgRigView, frame: FrameState, proportions: RigProportions, pose: RigPose) {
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
  const drop = bendInPlace ? Math.min(legs.a * .65, pose.body?.y ?? 0)
    : sittingDown ? legs.a * 0.94 * seat : gait.drop;
  if (drop < 0 && bendInPlace) return; // airborne, keep the clip's leg pose
  pose.body = { y: drop };
  for (const side of ['left', 'right'] as const) {
    const joint = segments(side);
    if (!joint) continue;
    const { a, b, upper, lower } = joint;
    const foot = gait[side];
    const dir = fixed ? (side === 'left' ? -1 : 1) : direction;
    const x = bendInPlace ? 0 : sittingDown ? a * 0.88 * seat : foot.x;
    const y = factor * (upper.y + lower.y) - drop - (fixed ? 0 : foot.lift);
    const dist = Math.max(Math.abs(a - b) + 0.001, Math.min(a + b, Math.hypot(x, y)));
    const bend = Math.acos(Math.max(-1, Math.min(1, (a * a + dist * dist - b * b) / (2 * a * dist))));
    const thigh = Math.atan2(x, y) + bend;
    const shin = Math.atan2(x - a * Math.sin(thigh), y - a * Math.cos(thigh));
    const top = degrees * (Math.atan2(upper.x, upper.y) - dir * thigh);
    const bottom = degrees * (Math.atan2(lower.x, lower.y) - dir * shin);
    pose['leg-' + side] = { rotate: top };
    pose['shin-' + side] = { rotate: bottom - top };
    pose['foot-' + side] = { rotate: (fixed ? 0 : dir * foot.pitch) - bottom };
  }
}
