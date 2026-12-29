import { LEGACY_ACTION_IDS } from '../../shared/actions';
import { ALL_GESTURES } from '../../shared/catalog';
import { pointLift } from '../../shared/marks';
import type { FrameState } from '../../shared/types';
import type { Actor } from './body';
import { armTo, sides } from './arms';

const clips: ReadonlySet<string> = new Set(LEGACY_ACTION_IDS);
const native = new Set(ALL_GESTURES.filter(id => !clips.has(id)));

/** The vector player substitutes legacy clips. Start procedural gestures from idle instead. */
export function baseFrame(frame: FrameState): FrameState {
  return native.has(frame.gesture) ? { ...frame, gesture: 'none' } : frame;
}

export function ease(t: number) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

export function strength({ gesture, gestureProgress: p, gesturePeakAt }: FrameState) {
  if (gesture === 'point-up') return ease(pointLift(p, gesturePeakAt));
  return gesture === 'none' ? 0 : ease(Math.min(p / .2, (1 - p) / .2));
}

const up: [number, number, number] = [0, 1, 0];

/** Screen directions are for a front-facing actor. Keep the arms relative to the chest
 * so the same gesture also follows a walk, turn, seated pose or bow. */
export function gestureAt(actor: Actor, build: number, frame: FrameState, t: number) {
  if (!t) return;
  const { bones } = actor, { gesture: id, gestureProgress: p } = frame;
  const size = Math.max(0, build), width = .18 + .068 * size;
  const right = 'right', left = 'left';
  const beat = Math.sin(2 * Math.PI * p);
  switch (id) {
    case 'shake-head':
      bones.head.rotateY(.48 * t * Math.cos(5 * Math.PI * (p - .3)));
      bones.head.rotateZ(.055 * t * beat);
      break;
    case 'point-up': {
      // Solve a rising wrist arc. Interpolating directly to the final rotations
      // can carry the fingertip above the peak a frame early.
      const lift = pointLift(p, frame.gesturePeakAt), bend = Math.sin(Math.PI * t);
      const open = ease((lift - .58) / .42);
      bones.head.rotateZ(-.09 * t);
      bones.head.rotateX(-.09 * t);
      armTo(actor, right, ease(lift / .34),
        [-width - .055 - .05 * t - .104 * bend, -.47 + .66 * t, .055 + .175 * t + .18 * bend],
        [-.32 * bend, -Math.cos(Math.PI * t), bend], [1, 0, .35], 'point', [-1, -1, -.6], .95 * (1 - open));
      break;
    }
    case 'point-down':
      bones.head.rotateX(.21 * t);
      armTo(actor, right, t, [-width - .145, -.295, .26], [.03, -1, .06], [1, 0, .3], 'point', [-1, .35, -.48]);
      break;
    case 'point-left':
    case 'point-right': {
      const s = id === 'point-left' ? -1 : 1;
      bones.head.rotateY(s * .32 * t);
      armTo(actor, s < 0 ? right : left, t, [s * (.64 + .025 * size), .018, .125], [s, .025, 0], [0, -1, .25], 'point');
      break;
    }
    case 'present-left':
    case 'present-right': {
      const s = id === 'present-left' ? -1 : 1;
      bones.head.rotateY(s * .18 * t);
      armTo(actor, s < 0 ? right : left, t, [s * (.52 + .04 * size), -.12 - .05 * beat, .25], [s, .25, .35], up);
      break;
    }
    case 'palms-up':
      for (const [side, s] of sides) armTo(actor, side, t, [s * (width + .12), -.16 + .034 * beat, .32], [s * .58, .24, 1], up);
      break;
    case 'stop':
      bones.chest.rotateX(-.12 * t);
      armTo(actor, right, t, [-width - .055, .004, .46], [0, 1, -.12], [0, 0, 1]);
      break;
    case 'beckon': {
      const curl = .5 + .5 * Math.cos(6 * Math.PI * p);
      armTo(actor, right, t, [-width - .08, -.04, .38 - .095 * curl], [.08, .68 + curl, 1 - curl], [0, 1, -1], 'curl', undefined, .94 * curl);
      break;
    }
    case 'thumbs-up':
      armTo(actor, right, t, [-width - .12, -.04 + .028 * beat, .32], [.75, .04, 1], [1, 0, -.75], 'thumb');
      break;
    case 'clap':
    case 'namaste': {
      // Two contacts with a release in between. Keep a little space for the thickness of the palms.
      const apart = id === 'namaste' ? 0 : ease((Math.abs(p - .5) - .15) ** 2 / .0225);
      const z = (id === 'namaste' ? .235 : .357) + .053 * size;
      for (const [side, s] of sides) {
        const x = .023 + .205 * apart;
        armTo(actor, side, t, [s * x, -.093 - apart * .047, z], [0, 1, id === 'namaste' ? .05 : .55], [-s, 0, 0], 'flat', [s * .92, -1, 0]);
      }
      if (id === 'namaste') bones.head.rotateX(.24 * t);
      break;
    }
    case 'folded-arms':
      for (const [side, s] of sides) {
        armTo(actor, side, t, [-s * .055, -.175 + .057 * s, .205 + .10 * size + .018 * s],
          [-s, .38, -.4], [0, 0, -1], 'relaxed', [s, -.7, .39]);
      }
      break;
    case 'hands-on-hips':
      for (const [side, s] of sides) armTo(actor, side, t, [s * (width + .03), -.245, .066 + .055 * size],
        [-s * .36, -.56, 1], [-s, 0, 0], 'relaxed', [s, .15, -.4]);
      break;
    case 'hand-to-chest':
      armTo(actor, right, t, [-.091, -.10, .171 + .09 * size], [1, .6, -.15], [0, 0, -1], 'flat', [-1, -1, .8]);
      bones.head.rotateX(.12 * t);
      break;
    case 'salute':
      armTo(actor, right, t, [-.195 - .016 * size, .325, .107], [1, .28, .32], [0, -1, .2], 'flat', [-1, -.4, .18]);
      break;
    case 'scratch-head': {
      const rub = Math.sin(p * Math.PI * 8);
      bones.head.rotateZ(.13 * t);
      armTo(actor, right, t, [-.22 - .014 * size, .353 + .024 * rub, .02], [.72, 1, .15], [1, -.25, 0], 'curl', [-1, -.4, 0], .38 + .18 * rub);
      break;
    }
    case 'facepalm':
      bones.head.rotateX(.24 * t);
      armTo(actor, right, t, [-.047, .244, .218], [.25, 1, .09], [0, 0, -1], 'relaxed', [-.7, -1, .45]);
      break;
  }
}
