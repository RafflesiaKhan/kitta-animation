import { describe, expect, it } from 'vitest';
import { measureProblems, restFromPosture, skeletonFromMeasure, type BodyMeasure, type Pt } from '../../shared/svg-rig-measure';

const full: BodyMeasure = {
  visible: 'full',
  points: {
    'head-top': { x: 0.52, y: 0.06 }, chin: { x: 0.50, y: 0.24 },
    'shoulder-left': { x: 0.24, y: 0.28 }, 'shoulder-right': { x: 0.75, y: 0.30 },
    'elbow-left': { x: 0.20, y: 0.39 }, 'elbow-right': { x: 0.79, y: 0.42 },
    'wrist-left': { x: 0.17, y: 0.51 }, 'wrist-right': { x: 0.83, y: 0.55 },
    'hip-left': { x: 0.33, y: 0.54 }, 'hip-right': { x: 0.65, y: 0.56 },
    'knee-left': { x: 0.31, y: 0.72 }, 'knee-right': { x: 0.66, y: 0.74 },
    'ankle-left': { x: 0.29, y: 0.92 }, 'ankle-right': { x: 0.67, y: 0.92 },
  },
  widths: { head: { y: 0.16, left: 0.30, right: 0.71 }, belly: { y: 0.45, left: 0.24, right: 0.79 } },
  posture: { headTilt: 0, lean: 0, weightShift: 0 },
};

const shoulders: BodyMeasure = {
  visible: 'head-shoulders',
  points: {
    'head-top': { x: 0.48, y: 0.08 }, chin: { x: 0.51, y: 0.44 },
    'shoulder-left': { x: 0.16, y: 0.60 }, 'shoulder-right': { x: 0.88, y: 0.62 },
    'elbow-left': null, 'elbow-right': null,
    'wrist-left': { x: 0.13, y: 0.28 }, 'wrist-right': null,
    'hip-left': null, 'hip-right': null,
    'knee-left': null, 'knee-right': null,
    'ankle-left': null, 'ankle-right': null,
  },
  widths: {},
  posture: { headTilt: 0, lean: 0, weightShift: 0 },
};

function toCanvas({ x, y }: Pt, { pictureBox }: ReturnType<typeof skeletonFromMeasure>) {
  return { x: pictureBox.x + x * pictureBox.width, y: pictureBox.y + y * pictureBox.height };
}

describe('body measurement validation', () => {
  it('accepts full and cropped measurements', () => {
    expect(measureProblems(full)).toEqual([]);
    expect(measureProblems(shoulders)).toEqual([]);
    expect(measureProblems({ ...full, widths: {} }).join()).toMatch(/trunk/);
    expect(measureProblems({ ...full, widths: { head: full.widths.head } }).join()).toMatch(/trunk/);
  });

  it('reports missing points, invalid fractions, and inconsistent landmarks', () => {
    const problems = (points: Partial<BodyMeasure['points']>) =>
      measureProblems({ ...full, points: { ...full.points, ...points } });
    expect(problems({ 'head-top': null })).toContain('points.head-top: required');
    expect(problems({ 'wrist-right': { x: 1.1, y: -0.1 } }).join()).toMatch(/points\.wrist-right.*0\.\.1/);
    expect(problems({ chin: { x: 0.5, y: 0.03 } })).toContain('chin above head-top');
    expect(problems({ 'shoulder-left': full.points['shoulder-right'] }))
      .toContain('shoulder-left must be left of shoulder-right');
    expect(problems({ 'hip-left': null, 'hip-right': null }).join()).toMatch(/knee.*hip/);
    expect(measureProblems({ ...full, widths: { belly: { y: 0.5, left: 0.2, right: 1.1 } } }).join())
      .toMatch(/widths\.belly.*0\.\.1/);
  });

  it('accepts and preserves raised arms and crossed legs', () => {
    const posed: BodyMeasure = {
      ...full,
      points: {
        ...full.points,
        'wrist-left': { x: 0.13, y: 0.09 },
        'knee-left': { x: 0.58, y: 0.72 },
        'knee-right': { x: 0.42, y: 0.74 },
      },
    };
    expect(measureProblems(posed)).toEqual([]);
    const { joints } = skeletonFromMeasure(posed, 0.5);
    expect(joints['wrist-left'].y).toBeLessThan(joints['shoulder-left'].y);
    expect(joints['knee-left'].x).toBeGreaterThan(joints['knee-right'].x);
  });
});

describe('rig skeleton from body measurement', () => {
  it('normalizes full measurements and preserves their ratios and silhouette widths', () => {
    const rig = skeletonFromMeasure(full, 0.5);
    const { joints, pictureBox } = rig;
    expect(rig.headTop).toBeCloseTo(40);
    expect(joints['ankle-left'].y).toBeCloseTo(920);
    expect(joints['ankle-right'].y).toBeCloseTo(920);
    expect(rig.groundY).toBe(950);
    expect(joints.hips.x).toBeCloseTo(500);
    expect(rig.waistY).toBe(joints.hips.y);
    const measuredRatio = (0.55 - 0.265) / (0.92 - 0.55);
    expect((joints.hips.y - joints.neck.y) / (joints['ankle-left'].y - joints.hips.y))
      .toBeCloseTo(measuredRatio, 2);
    expect(rig.inferred).toEqual([]);
    const wrist = joints['wrist-right'];
    expect((wrist.x - pictureBox.x) / pictureBox.width).toBeCloseTo(0.83);
    expect((wrist.y - pictureBox.y) / pictureBox.height).toBeCloseTo(0.55);
    expect(pictureBox.width / pictureBox.height).toBeCloseTo(0.5);
    const bellyLeft = toCanvas({ x: 0.24, y: 0.45 }, rig);
    const bellyRight = toCanvas({ x: 0.79, y: 0.45 }, rig);
    expect(rig.widths.belly).toEqual({ y: bellyLeft.y, left: bellyLeft.x, right: bellyRight.x });
  });

  it('normalizes to the mean of differently positioned ankles without flattening them', () => {
    const rig = skeletonFromMeasure({
      ...full, points: { ...full.points, 'ankle-left': { x: 0.29, y: 0.86 }, 'ankle-right': { x: 0.67, y: 0.98 } },
    }, 0.5);
    const { joints, pictureBox } = rig;
    expect((joints['ankle-left'].y + joints['ankle-right'].y) / 2).toBeCloseTo(920);
    expect(joints['ankle-right'].y - joints['ankle-left'].y).toBeCloseTo(0.12 * pictureBox.height);
  });

  it('extends knee crops along each measured thigh', () => {
    const rig = skeletonFromMeasure({
      ...full, visible: 'to-knees', points: { ...full.points, 'ankle-left': null, 'ankle-right': null },
    }, 0.5);
    expect(rig.inferred).toContain('legs');
    const expectedAnkle = toCanvas({ x: 0.29, y: 0.90 }, rig);
    expect(rig.joints['ankle-left'].x).toBeCloseTo(expectedAnkle.x);
    expect(rig.joints['ankle-left'].y).toBeCloseTo(expectedAnkle.y);
  });

  it('extends waist crops by 0.9 times the measured torso height', () => {
    const rig = skeletonFromMeasure({
      ...full, visible: 'to-waist',
      points: { ...full.points, 'knee-left': null, 'knee-right': null, 'ankle-left': null, 'ankle-right': null },
    }, 0.5);
    const { joints } = rig;
    expect(rig.inferred).toContain('legs');
    expect(joints['ankle-left'].y - joints['hip-left'].y).toBeCloseTo(0.9 * (joints.hips.y - joints.neck.y));
  });

  it('infers the torso, legs, and missing arm joints without moving measured points', () => {
    const rig = skeletonFromMeasure(shoulders, 0.75);
    const { joints } = rig;
    const headHeight = rig.chin - rig.headTop;
    expect(rig.inferred).toEqual(expect.arrayContaining(['torso', 'legs']));
    expect(joints.hips.y - joints.neck.y).toBeCloseTo(1.6 * headHeight);
    expect(joints['ankle-left'].y - joints.hips.y).toBeCloseTo(1.2 * headHeight);
    expect(joints['wrist-left']).toEqual(toCanvas(shoulders.points['wrist-left']!, rig));
    expect(joints['shoulder-right']).toEqual(toCanvas(shoulders.points['shoulder-right']!, rig));
    const armSpan = joints['hip-right'].y - joints['shoulder-right'].y;
    expect(joints['elbow-right'].y - joints['shoulder-right'].y).toBeCloseTo(0.45 * armSpan);
    expect(joints['wrist-right'].y - joints['shoulder-right'].y).toBeCloseTo(0.9 * armSpan);
    expect(Object.values(joints).every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });

  it.each([
    ['hip-left', 'hip-right', { x: 0.90, y: 0.54 }],
    ['hip-right', 'hip-left', { x: 0.10, y: 0.56 }],
  ] as const)('uses the measured %s to place the missing %s', (measured, missing, point) => {
    const m: BodyMeasure = {
      ...full, visible: 'to-waist',
      points: {
        ...full.points, [measured]: point, [missing]: null,
        'knee-left': null, 'knee-right': null, 'ankle-left': null, 'ankle-right': null,
      },
    };
    expect(measureProblems(m)).toEqual([]);
    const rig = skeletonFromMeasure(m, 0.5);
    expect(rig.joints[measured]).toEqual(toCanvas(point, rig));
    expect(rig.joints['hip-left'].x).toBeLessThan(rig.joints['hip-right'].x);
    expect(rig.joints['hip-left'].y).toBeCloseTo(rig.joints['hip-right'].y);
  });

  it('preserves ankles near the crown without blowing up the transform', () => {
    const left = { x: 0.29, y: 0.06005 };
    const right = { x: 0.67, y: 0.06015 };
    const m: BodyMeasure = {
      ...full, points: { ...full.points, 'ankle-left': left, 'ankle-right': right },
    };
    expect(measureProblems(m)).toEqual([]);
    const rig = skeletonFromMeasure(m, 0.5);
    expect(rig.pictureBox.height).toBe(880);
    expect(rig.joints.hips.y).toBeLessThan(rig.groundY);
    expect(rig.joints['ankle-left']).toEqual(toCanvas(left, rig));
    expect(rig.joints['ankle-right']).toEqual(toCanvas(right, rig));
    expect(rig.joints['ankle-left'].y).toBeLessThan(rig.joints['ankle-right'].y);
  });

  it('keeps the transform finite and upright when measured ankles give a degenerate scale', () => {
    const rig = skeletonFromMeasure({
      ...full,
      points: { ...full.points, 'ankle-left': { x: 0.29, y: 0.06 }, 'ankle-right': { x: 0.67, y: 0.06 } },
    }, 0.5);
    expect(rig.headTop).toBeCloseTo(40);
    expect(rig.joints.hips.y).toBeGreaterThan(rig.joints.neck.y);
    expect(Number.isFinite(rig.pictureBox.height)).toBe(true);
  });
});

it('clamps posture to rest pose bounds', () => {
  expect(restFromPosture({ headTilt: 30, lean: -20, weightShift: 2 }))
    .toEqual({ head: { rotate: 10 }, body: { rotate: -6, x: 20 } });
});
