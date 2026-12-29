import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Actor } from './body';

type Side = 'left' | 'right';
type XYZ = [number, number, number];
type Hand = 'relaxed' | 'flat' | 'point' | 'thumb' | 'curl';
const JOINTS = ['Proximal', 'Intermediate', 'Distal'];

/** Pose one arm in chest space. The wrist target is relative to the centre at shoulder
 * height. The pole chooses which way the elbow bends. Both bones keep their lengths. */
export function armTo({ bones }: Actor, side: Side, weight: number, wrist: XYZ, fingers: XYZ, palm: XYZ,
  shape: Hand = 'flat', pole?: XYZ, curl = 0) {
  if (weight <= 0) return;
  const s = side === 'left' ? 1 : -1;
  const upper = bones[side + 'UpperArm'], lower = bones[side + 'LowerArm'], hand = bones[side + 'Hand'];
  const shoulder = bones[side + 'Shoulder'];
  const reach = new Vector3(...wrist);
  reach.x -= upper.position.x + shoulder.position.x;
  const a = lower.position.length(), b = hand.position.length();
  const length = Math.max(a - b + .001, Math.min(a + b - .001, reach.length()));
  const along = reach.normalize();
  const bend = new Vector3(...(pole ?? [s * .68, -1, -.52])).projectOnPlane(along).normalize();
  const d = (a * a + length * length - b * b) / (2 * length);
  const elbow = along.clone().multiplyScalar(d).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - d * d)));
  const axis = new Vector3(s, 0, 0);
  const upperQ = new Quaternion().setFromUnitVectors(axis, elbow.clone().normalize());
  const lowerQ = new Quaternion().setFromUnitVectors(axis, along.multiplyScalar(length).sub(elbow).normalize());

  // In the bind pose fingers extend along +/-X, the palm faces -Y and the thumb is on +Z.
  const x = new Vector3(...fingers).normalize().multiplyScalar(s);
  const y = new Vector3(...palm).negate().projectOnPlane(x).normalize();
  const z = x.clone().cross(y);
  const handQ = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  shoulder.quaternion.slerp(new Quaternion(), weight);
  upper.quaternion.slerp(upperQ, weight);
  lower.quaternion.slerp(upperQ.invert().multiply(lowerQ), weight);
  hand.quaternion.slerp(lowerQ.invert().multiply(handQ), weight);

  for (const finger of ['Index', 'Middle', 'Ring', 'Little']) {
    const angle = shape === 'point' ? (finger === 'Index' ? .016 + curl : 1.26)
      : shape === 'thumb' ? 1.31 : shape === 'curl' ? .18 + curl : shape === 'relaxed' ? .24 : .038;
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -s * angle);
    for (const j of JOINTS) bones[side + finger + j].quaternion.slerp(q, weight);
  }
  const thumb = shape === 'thumb' ? -.75 : shape === 'point' ? .48 : .06;
  bones[side + 'ThumbProximal'].quaternion.slerp(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s * thumb), weight);
}

export const sides = [['left', 1], ['right', -1]] as const;

/** A broader jumper takes more room above the thighs. Keep both wrists outside it. */
export function restHands(actor: Actor, build: number, weight: number) {
  const size = Math.max(0, build);
  for (const [side, s] of sides) {
    armTo(actor, side, weight, [s * (.142 + .075 * size), -.354 + .029 * size, .205 + .10 * size],
      [-s * .23, -.22, 1], [0, -1, 0], 'relaxed', [s * 1.25, -1, -.4]);
  }
}
