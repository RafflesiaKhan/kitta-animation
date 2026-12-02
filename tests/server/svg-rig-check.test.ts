import { createCanvas, loadImage } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { pictureOnCanvas, renderOverlay, skeletonDrift } from '../../server/svg-rig-check';
import type { RigShape } from '../../shared/svg-rig';
import { placeParts } from '../../shared/svg-rig-eval';
import { fixtureArt } from '../../shared/svg-rig-fixture';
import type { RigSkeleton } from '../../shared/svg-rig-measure';
import { bindView } from '../../shared/svg-rig-motion';

function haru() {
  const front = fixtureArt().front;
  const joints = Object.fromEntries(placeParts(bindView(front), {}).map(({ id, matrix }) =>
    [id, { x: matrix[4], y: matrix[5] }]));
  const limbJoints = (side: 'left' | 'right') => ({
    [`shoulder-${side}`]: joints[`arm-${side}`],
    [`elbow-${side}`]: joints[`forearm-${side}`],
    [`wrist-${side}`]: joints[`hand-${side}`],
    [`hip-${side}`]: joints[`leg-${side}`],
    [`knee-${side}`]: joints[`shin-${side}`],
    [`ankle-${side}`]: joints[`foot-${side}`],
  });
  const skeleton: RigSkeleton = {
    joints: { neck: joints.head, hips: joints.body, ...limbJoints('left'), ...limbJoints('right') } as RigSkeleton['joints'],
    headTop: 38,
    chin: 358,
    waistY: front.waistY,
    groundY: front.groundY,
    widths: {
      shoulders: { y: 375, left: 325, right: 675 },
      chest: { y: 425, left: 320, right: 680 },
      belly: { y: 505, left: 285, right: 715 },
      hips: { y: 600, left: 317, right: 682 },
    },
    pictureBox: { x: 200, y: 125, width: 600, height: 750 },
    inferred: [],
  };
  return { front, skeleton };
}

function referencePicture(): Buffer {
  const canvas = createCanvas(4, 5);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 4, 5);
  return canvas.toBuffer('image/png');
}

function expectCanvasPng(png: Buffer) {
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(png.toString('ascii', 12, 16)).toBe('IHDR');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1000, 1000]);
}

async function pixels(png: Buffer) {
  const ctx = createCanvas(1000, 1000).getContext('2d');
  ctx.drawImage(await loadImage(png), 0, 0);
  return (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
}

describe('skeletonDrift', () => {
  it('accepts Haru against its authored joints even when rest applies a pose', () => {
    const { front, skeleton } = haru();
    front.rest = { body: { x: 20, rotate: 6 }, head: { rotate: 10 } };
    for (const parent of ['head', 'hand-right', 'foot-left']) {
      front.parts.push({
        id: `detail-${parent}`, parent, x: -250, y: 0,
        shapes: [{ kind: 'rect', width: 500, height: 10, fill: '#000000' }],
      });
    }
    expect(skeletonDrift(front, skeleton)).toEqual([]);
  });

  it('names the shifted shoulder and expected coordinates', () => {
    const { front, skeleton } = haru();
    front.parts.find(p => p.id === 'arm-left')!.x += 40;
    // Keep the child chain in place to isolate the shoulder drift.
    front.parts.find(p => p.id === 'forearm-left')!.x -= 40;
    expect(skeletonDrift(front, skeleton)).toEqual([
      'arm-left joint is 40 units from shoulder-left (325,375); move it',
    ]);
  });

  it('compares the torso against the widest measured torso row', () => {
    const { front, skeleton } = haru();
    skeleton.widths.belly!.right = 500;
    expect(skeletonDrift(front, skeleton)).toEqual([expect.stringMatching(/torso width/i)]);
  });

  it.each(['tail', 'tail-base', 'fox-tail', 'fox-tail-base'])(
    'keeps trunk clothing but ignores unrelated roots and the %s subtree', tailId => {
      const { front, skeleton } = haru();
      front.parts.find(p => p.id === 'torso')!.shapes = [
        { kind: 'rect', x: -180, width: 360, height: 100, fill: '#000' },
      ];
      front.parts.push(
        { id: 'tailcoat', parent: 'torso', x: 180, y: 0, shapes: [{ kind: 'rect', width: 50, height: 20, fill: '#000' }] },
        { id: 'backdrop', parent: null, x: 0, y: 0, shapes: [{ kind: 'rect', width: 1000, height: 1000, fill: '#000' }] },
        { id: tailId, parent: 'body', x: 200, y: 0, shapes: [] },
        { id: 'tuft', parent: tailId, x: 250, y: 0, shapes: [{ kind: 'ellipse', rx: 30, ry: 30, fill: '#000' }] },
      );
      expect(skeletonDrift(front, skeleton)).toEqual([]);
    },
  );

  it.each<RigShape>([
    { kind: 'rect', x: -215, width: 430, height: 100, fill: 'none' },
    { kind: 'rect', x: -215, width: 430, height: 100, fill: 'transparent', stroke: '#0000' },
    { kind: 'rect', x: -215, width: 430, height: 100, fill: '#ff00', stroke: '#000', strokeWidth: 0 },
    { kind: 'ellipse', rx: 215, ry: 50, fill: '#ffffff00' },
    { kind: 'ellipse', rx: 215, ry: 0, fill: '#fff', stroke: '#000' },
    { kind: 'rect', x: -215, width: 430, height: 0, fill: '#fff', stroke: '#000' },
    { kind: 'path', d: 'M -215 0 L 215 10', fill: '#fff', stroke: 'none' },
    { kind: 'path', d: 'M -215 0 M 215 10', fill: 'none', stroke: '#000' },
  ])('does not let invisible geometry mask a narrow torso (%j)', decoration => {
    const { front, skeleton } = haru();
    front.parts.find(p => p.id === 'torso')!.shapes = [
      { kind: 'rect', x: -80, width: 160, height: 100, fill: '#000' },
      decoration,
    ];
    expect(skeletonDrift(front, skeleton)).toEqual([expect.stringMatching(/torso width is 160 units/i)]);
  });

  it.each<RigShape>([
    { kind: 'path', d: 'M 195 0 L 300 0', fill: '#fff0', stroke: '#000', strokeWidth: 20 },
    { kind: 'path', d: 'M 300 0 L 300 0', fill: 'none', stroke: '#000', strokeWidth: 20 },
  ])('includes visible strokes with round caps (%j)', decoration => {
    const { front, skeleton } = haru();
    front.parts.find(p => p.id === 'torso')!.shapes = [
      { kind: 'rect', x: -185, width: 385, height: 100, fill: '#000' },
      decoration,
    ];
    expect(skeletonDrift(front, skeleton)).toEqual([expect.stringMatching(/torso width is 495 units/i)]);
  });

  it('flags waist and ground drift above five units', () => {
    const { front, skeleton } = haru();
    front.waistY += 5;
    front.groundY -= 6;
    expect(skeletonDrift(front, skeleton)).toEqual([expect.stringMatching(/groundY/)]);
  });
});

describe('comparison pictures', () => {
  it('positions the reference in pictureBox on a 1000-square canvas', async () => {
    const { skeleton } = haru();
    const png = await pictureOnCanvas(referencePicture(), skeleton);
    expectCanvasPng(png);
    const pixel = await pixels(png);
    expect(pixel(201, 126)).toEqual([255, 255, 255, 255]);
    expect(pixel(199, 126)[3]).toBe(0);
  });

  it('overlays the rig at half opacity in canvas coordinates and retains the grid and joints', async () => {
    const { front, skeleton } = haru();
    front.parts.push({
      id: 'check-marker', parent: null, x: 721, y: 321,
      shapes: [{ kind: 'rect', width: 10, height: 10, fill: '#000000' }],
    });
    const png = await renderOverlay(front, referencePicture(), skeleton);
    expectCanvasPng(png);
    const pixel = await pixels(png);
    const [r, g, b, a] = pixel(725, 325);
    expect(Math.abs(r - 127.5)).toBeLessThanOrEqual(2);
    expect([g, b, a]).toEqual([r, r, 255]);
    expect(pixel(750, 325)).not.toEqual([255, 255, 255, 255]);
    const [jointR, jointG, jointB] = pixel(325, 375);
    expect(jointR).toBeGreaterThan(jointG);
    expect(jointR).toBeGreaterThan(jointB);
  });
});
