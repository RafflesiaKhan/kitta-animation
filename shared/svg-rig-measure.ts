import { validRigFraming, type RigPose } from './svg-rig';

export const LANDMARKS = ['head-top','chin','shoulder-left','shoulder-right','elbow-left','elbow-right','wrist-left','wrist-right','hip-left','hip-right','knee-left','knee-right','ankle-left','ankle-right'] as const;
export type Landmark = typeof LANDMARKS[number];
export const WIDTH_LEVELS = ['head','shoulders','chest','belly','hips','thighs','calves'] as const;
export const TRUNK_WIDTH_LEVELS = ['shoulders', 'chest', 'belly', 'hips'] as const;
export type WidthLevel = typeof WIDTH_LEVELS[number];
export type Pt = { x: number; y: number };

export interface BodyMeasure {
  visible: 'full' | 'to-knees' | 'to-waist' | 'head-shoulders';
  points: Record<Landmark, Pt | null>;
  widths: Partial<Record<WidthLevel, { y: number; left: number; right: number }>>;
  posture: { headTilt: number; lean: number; weightShift: number };
}

export interface RigSkeleton {
  joints: Record<'neck' | 'hips' | Exclude<Landmark, 'head-top' | 'chin'>, Pt>;
  headTop: number;
  chin: number;
  waistY: number;
  groundY: number;
  widths: BodyMeasure['widths'];
  pictureBox: { x: number; y: number; width: number; height: number };
  inferred: string[];
}

const REQUIRED = ['head-top', 'chin', 'shoulder-left', 'shoulder-right'] as const;
const SIDES = ['left', 'right'] as const;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fraction = (v: unknown): v is number => finite(v) && v >= 0 && v <= 1;

export function measureProblems(v: unknown): string[] {
  if (!object(v)) return ['measure: expected object'];
  const errors: string[] = [];
  if (v.visible !== 'full' && v.visible !== 'to-knees' && v.visible !== 'to-waist' && v.visible !== 'head-shoulders') {
    errors.push('visible: expected full, to-knees, to-waist, or head-shoulders');
  }
  if (!object(v.points)) errors.push('points: expected object');
  else {
    const points: Partial<Record<Landmark, Pt>> = {};
    for (const landmark of LANDMARKS) {
      const point = v.points[landmark];
      if (point === undefined || point === null && REQUIRED.some((name) => name === landmark)) {
        errors.push(`points.${landmark}: required`);
      } else if (point !== null) {
        if (object(point) && fraction(point.x) && fraction(point.y)) points[landmark] = { x: point.x, y: point.y };
        else errors.push(`points.${landmark}: expected x and y in 0..1`);
      }
    }
    const { 'head-top': head, chin, 'shoulder-left': left, 'shoulder-right': right } = points;
    if (head && chin && chin.y <= head.y) errors.push('chin above head-top');
    if (chin && (left && left.y <= chin.y || right && right.y <= chin.y)) errors.push('shoulders must be below chin');
    if (left && right && left.x >= right.x) errors.push('shoulder-left must be left of shoulder-right');
    for (const side of SIDES) {
      if (points[`knee-${side}`] && v.points[`hip-${side}`] === null) {
        errors.push(`points.knee-${side}: requires hip-${side}`);
      }
    }
  }
  if (!object(v.widths)) errors.push('widths: expected object');
  else {
    const widths = v.widths;
    if (v.visible === 'full' && !TRUNK_WIDTH_LEVELS.some(level => widths[level] !== undefined)) {
      errors.push('widths: a full body needs a measured trunk width at the shoulders, chest, belly or hips');
    }
    for (const level of WIDTH_LEVELS) {
      const width = widths[level];
      if (width === undefined) continue;
      if (!object(width) || !fraction(width.y) || !fraction(width.left) || !fraction(width.right)) {
        errors.push(`widths.${level}: expected y, left and right in 0..1`);
      } else if (width.left >= width.right) errors.push(`widths.${level}: left must be less than right`);
    }
  }
  if (!object(v.posture)) errors.push('posture: expected object');
  else for (const field of ['headTilt', 'lean', 'weightShift']) {
    if (!finite(v.posture[field])) errors.push(`posture.${field}: finite number required`);
  }
  if (!errors.length) {
    // Waist and ground depend only on the vertical measurements.
    const { waistY, groundY } = skeletonFromMeasure(v as unknown as BodyMeasure, 1);
    if (!validRigFraming(waistY, groundY)) {
      errors.push('points: the measured hip line (waistY) must be on the canvas and above the ground; recheck the hips, crown and ankles');
    }
  }
  return errors;
}

function between(from: Pt, to: Pt, fraction: number): Pt {
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
}

export function skeletonFromMeasure(m: BodyMeasure, aspect: number): RigSkeleton {
  const { points } = m;
  const { 'head-top': head, chin, 'shoulder-left': leftShoulder, 'shoulder-right': rightShoulder } = points;
  if (!head || !chin || !leftShoulder || !rightShoulder) throw new Error('Head, chin and shoulders are required');
  const headHeight = chin.y - head.y;
  const neck = between(chin, between(leftShoulder, rightShoulder, 0.5), 0.5);
  const inferred: string[] = [];

  const measuredLeftHip = points['hip-left'];
  const measuredRightHip = points['hip-right'];
  if (!measuredLeftHip || !measuredRightHip) inferred.push('torso');
  const hipHalfWidth = (rightShoulder.x - leftShoulder.x) / 4;
  const hipY = measuredLeftHip?.y ?? measuredRightHip?.y ?? neck.y + 1.6 * headHeight;
  const hipCenterX = measuredLeftHip ? measuredLeftHip.x + hipHalfWidth
    : measuredRightHip ? measuredRightHip.x - hipHalfWidth : neck.x;
  const leftHip = measuredLeftHip ?? { x: hipCenterX - hipHalfWidth, y: hipY };
  const rightHip = measuredRightHip ?? { x: hipCenterX + hipHalfWidth, y: hipY };
  const hips = between(leftHip, rightHip, 0.5);

  const legOffset = m.visible === 'head-shoulders'
    ? { x: 0, y: 1.2 * headHeight }
    : { x: 0.9 * (hips.x - neck.x), y: 0.9 * (hips.y - neck.y) };
  function leg(side: typeof SIDES[number], hip: Pt) {
    const knee = points[`knee-${side}`];
    const ankle = points[`ankle-${side}`] ?? (knee
      ? between(hip, knee, 2)
      : { x: hip.x + legOffset.x, y: hip.y + legOffset.y });
    return { knee: knee ?? between(hip, ankle, 0.5), ankle };
  }
  const leftLeg = leg('left', leftHip);
  const rightLeg = leg('right', rightHip);
  if (SIDES.some((side) => !points[`knee-${side}`] || !points[`ankle-${side}`])) inferred.push('legs');
  if (SIDES.some((side) => !points[`elbow-${side}`] || !points[`wrist-${side}`])) inferred.push('arms');

  const measuredLeftAnkle = points['ankle-left'];
  const measuredRightAnkle = points['ankle-right'];
  const ankleY = measuredLeftAnkle && measuredRightAnkle
    ? (measuredLeftAnkle.y + measuredRightAnkle.y) / 2
    : measuredLeftAnkle?.y ?? measuredRightAnkle?.y ?? (leftLeg.ankle.y + rightLeg.ankle.y) / 2;
  const span = ankleY - head.y;
  const torsoBottom = Math.max(leftShoulder.y, rightShoulder.y, leftHip.y, rightHip.y);
  // A folded pose can put the ankle line inside the torso.
  const scale = 880 / (ankleY > torsoBottom && span > Number.EPSILON ? span : 1);
  const width = scale * aspect;
  const scaleX = finite(width) && width > 0 ? width : scale;
  const pictureBox = { x: 500 - hips.x * scaleX, y: 40 - head.y * scale, width: scaleX, height: scale };
  const x = (value: number) => pictureBox.x + value * scaleX;
  const y = (value: number) => pictureBox.y + value * scale;
  const toCanvas = (point: Pt): Pt => ({ x: x(point.x), y: y(point.y) });
  const joints: RigSkeleton['joints'] = {
    neck: toCanvas(neck), hips: toCanvas(hips),
    'shoulder-left': toCanvas(leftShoulder), 'shoulder-right': toCanvas(rightShoulder),
    'elbow-left': toCanvas(points['elbow-left'] ?? between(leftShoulder, leftHip, 0.45)),
    'elbow-right': toCanvas(points['elbow-right'] ?? between(rightShoulder, rightHip, 0.45)),
    'wrist-left': toCanvas(points['wrist-left'] ?? between(leftShoulder, leftHip, 0.9)),
    'wrist-right': toCanvas(points['wrist-right'] ?? between(rightShoulder, rightHip, 0.9)),
    'hip-left': toCanvas(leftHip), 'hip-right': toCanvas(rightHip),
    'knee-left': toCanvas(leftLeg.knee), 'knee-right': toCanvas(rightLeg.knee),
    'ankle-left': toCanvas(leftLeg.ankle), 'ankle-right': toCanvas(rightLeg.ankle),
  };
  const widths: RigSkeleton['widths'] = {};
  for (const level of WIDTH_LEVELS) {
    const width = m.widths[level];
    if (width) widths[level] = { y: y(width.y), left: x(width.left), right: x(width.right) };
  }
  return { joints, headTop: y(head.y), chin: y(chin.y), waistY: joints.hips.y, groundY: 950, widths, pictureBox, inferred };
}

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

export function restFromPosture(p: BodyMeasure['posture']): RigPose {
  return { head: { rotate: clamp(p.headTilt, 10) }, body: { rotate: clamp(p.lean, 6), x: clamp(p.weightShift, 1) * 20 } };
}
