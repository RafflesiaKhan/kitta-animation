// Walking and sitting for the shared 3D body: hips, legs, feet and swinging arms.
import { Quaternion, Vector3 } from 'three';
import { GAIT, type Moment } from '../../shared/floor3d';
import type { Actor } from './body';

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const THIGH = .41, SHIN = .405, ANKLE = .085, HIPS = .95, SOCKET = .05; // of the skeleton in body.ts
const SEAT = .085; // from the hips' middle down to what they sit on
const lift = Math.PI / 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** How each gait swings: thigh, knee when passing, lean, arms, bent elbows, heel off the floor. */
const STYLE = { walk: [.44, .95, .03, .42, .2, 0], run: [.78, 1.7, .16, .75, 1.35, .1], tiptoe: [.3, .8, .1, .12, .5, .5] } as const;

/** Call after the pose of the arms and head. `free` is 1 when the hands have nothing else to do. */
export function moveLegs({ bones, root }: Actor, { gait, sit, seat }: Moment, free: number) {
  const size = root.scale.y, turnX = (name: string, angle: number) => bones[name].quaternion.premultiply(new Quaternion().setFromAxisAngle(X, angle));
  for (const side of ['left', 'right']) for (const part of ['UpperLeg', 'LowerLeg', 'Foot']) bones[side + part].quaternion.identity(); // nothing left over from the last step
  const effort = gait?.effort ?? 0;
  if (gait && effort > 0) {
    const [thigh, knee, lean, arms, elbow, heel] = STYLE[gait.kind], step = gait.distance / (GAIT[gait.kind].stride * size) * 2 * Math.PI;
    const legs = ([['left', step], ['right', step + Math.PI]] as const).map(([side, phase]) => {
      const swing = -thigh * Math.cos(phase) * effort; // forward is negative
      const bend = (.08 + knee * Math.max(0, -Math.sin(phase + .4))) * effort;
      bones[side + 'UpperLeg'].quaternion.setFromAxisAngle(X, swing);
      bones[side + 'LowerLeg'].quaternion.setFromAxisAngle(X, bend);
      // Flat on the floor while standing on it, toes down while pushing off.
      const push = Math.max(0, Math.sin(phase - .5)) * .3 * Math.max(0, -Math.cos(phase));
      bones[side + 'Foot'].quaternion.setFromAxisAngle(X, -(swing + bend) * .85 + (push + heel) * effort);
      turnX(side + 'UpperArm', arms * Math.cos(phase) * effort * free);
      turnX(side + 'LowerArm', -elbow * effort * free);
      return THIGH * Math.cos(swing) + SHIN * Math.cos(swing + bend);
    });
    // The lower foot stays on the floor.
    bones.hips.position.y -= THIGH + SHIN - Math.max(...legs) - heel * .11 * effort;
    turnX('spine', lean * effort);
  }
  if (sit > 0) {
    const down = Math.acos(Math.max(-.5, Math.min(.98, (seat / size + SEAT - SOCKET - SHIN - ANKLE) / THIGH)));
    const angle = mix(0, down, sit);
    for (const side of ['left', 'right']) {
      const out = new Quaternion().setFromAxisAngle(Y, (side === 'left' ? 1 : -1) * .1 * sit);
      bones[side + 'UpperLeg'].quaternion.setFromAxisAngle(X, -angle).premultiply(out);
      bones[side + 'LowerLeg'].quaternion.setFromAxisAngle(X, angle);
      // Hands rest on the thighs instead of hanging through the seat.
      turnX(side + 'UpperArm', -.42 * sit * free);
      turnX(side + 'LowerArm', -.85 * sit * free);
      bones[side + 'LowerArm'].quaternion.premultiply(new Quaternion().setFromAxisAngle(Y, (side === 'left' ? -1 : 1) * .55 * sit * free));
    }
    bones.hips.position.y += (THIGH * Math.cos(angle) + SHIN + ANKLE + SOCKET) - HIPS;
    bones.hips.position.z -= THIGH * Math.sin(angle);
    turnX('spine', .55 * Math.sin(sit * lift * 2)); // lean forward on the way down and up
  }
}
/** How far someone's head is lowered by sitting. */
export const sunk = (sit: number, seat: number, size: number) => sit * Math.max(0, HIPS * size - seat - SEAT * size);
