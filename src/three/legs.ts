// Walking and sitting for the shared 3D body: hips, legs, feet and swinging arms.
import { Quaternion, Vector3 } from 'three';
import { GAIT, type Moment } from '../../shared/floor3d';
import type { FrameState } from '../../shared/types';
import { isRigMove } from '../../shared/catalog';
import { armTo, sides } from './arms';
import { ease } from './gestures';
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
    }
    bones.hips.position.y += (THIGH * Math.cos(angle) + SHIN + ANKLE + SOCKET) - HIPS;
    bones.hips.position.z -= THIGH * Math.sin(angle);
    turnX('spine', .55 * Math.sin(sit * lift * 2)); // lean forward on the way down and up
  }
}
/** How far someone's head is lowered by sitting. */
export const sunk = (sit: number, seat: number, size: number) => sit * Math.max(0, HIPS * size - seat - SEAT * size);

/** Non-travelling actions share the timeline clock with the hands. They leave the
 * room position untouched. An explicit hand action takes priority over arm accents. */
export function bodyMove(actor: Actor, body: FrameState['body'], free: number) {
  if (!body || !isRigMove(body.action)) return;
  const { bones } = actor, { progress: p } = body;
  const hold = ease(Math.min(p / .35, (1 - p) / .32));
  const bendKnees = (bend: number, height = 0) => {
    // Match the horizontal projections of the thigh and shin so the ankle stays put.
    const shin = Math.asin(THIGH / SHIN * Math.sin(bend));
    for (const [side] of sides) {
      bones[side + 'UpperLeg'].quaternion.setFromAxisAngle(X, -bend);
      bones[side + 'LowerLeg'].quaternion.setFromAxisAngle(X, bend + shin);
      bones[side + 'Foot'].quaternion.setFromAxisAngle(X, -shin);
    }
    bones.hips.position.y += height - THIGH * (1 - Math.cos(bend)) - SHIN * (1 - Math.cos(shin));
  };
  switch (body.action) {
    case 'turn':
      bones.spine.rotateY(.55 * hold);
      bones.chest.rotateY(.53 * hold);
      bones.head.rotateY(.38 * ease(Math.min(p / .24, (1 - p) / .36)));
      break;
    case 'reach':
      bones.spine.rotateX(.21 * hold);
      bones.chest.rotateY(.25 * hold);
      armTo(actor, 'right', free * hold, [-.23, .18, .46], [-.2, .4, 1], [1, -.4, 0]);
      break;
    case 'crouch':
      bendKnees(.89 * hold);
      bones.spine.rotateX(.35 * hold);
      for (const [side, s] of sides) armTo(actor, side, free * hold, [s * .28, -.19, .36], [s * .12, .43, 1], [0, -1, 0]);
      break;
    case 'jump': {
      // Compression, a ballistic arc, then a soft knee bend as the feet land.
      const flight = Math.max(0, Math.min(1, (p - .25) / .46));
      const height = 4 * flight * (1 - flight);
      const load = ease(Math.min(p / .15, (.25 - p) / .1));
      const land = ease(Math.min((p - .71) / .095, (1 - p) / .195));
      bendKnees(.6 * load + .37 * height + .51 * land, .225 * height);
      bones.spine.rotateX(.26 * (load + land) - .065 * height);
      for (const [side, s] of sides) armTo(actor, side, free * ease(Math.min((p - .14) / .21, (.87 - p) / .23)),
        [s * .5, .31, .17], [s * .62, 1, .1], [0, 0, 1]);
      break;
    }
    case 'bow':
      bones.spine.rotateX(.78 * hold);
      bones.chest.rotateX(.21 * hold);
      bones.head.rotateX(.26 * hold);
      for (const [side, s] of sides) armTo(actor, side, free * hold, [s * .23, -.28, .36], [0, -.62, 1], [-s, 0, 0], 'relaxed');
      break;
    case 'recoil': {
      const flinch = ease(Math.min(p / .16, (1 - p) / .62));
      bendKnees(.37 * flinch);
      bones.spine.rotateX(-.42 * flinch);
      bones.head.rotateX(.18 * flinch);
      for (const [side, s] of sides) armTo(actor, side, free * flinch, [s * .26, -.04, .29], [s * .28, 1, .1], [0, 0, 1]);
      break;
    }
  }
}
