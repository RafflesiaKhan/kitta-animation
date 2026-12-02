import { createCanvas, loadImage, Path2D } from '@napi-rs/canvas';
import { Resvg } from '@resvg/resvg-js';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SvgRigCharacterView } from '../shared/character/SvgRigCharacter';
import { SVG_RIG_VIEWS, type RigShape, type SvgRigViewId } from '../shared/svg-rig';
import { placeParts } from '../shared/svg-rig-eval';
import type { RigSkeleton } from '../shared/svg-rig-measure';
import { assemblePack, bindView, type ViewArt } from '../shared/svg-rig-motion';

const SIZE = 1000;
const GRID = 50;
const LIMBS = [
  ['arm', 'shoulder'], ['forearm', 'elbow'], ['hand', 'wrist'],
  ['leg', 'hip'], ['shin', 'knee'], ['foot', 'ankle'],
] as const;
const JOINTS = new Map<string, keyof RigSkeleton['joints']>([['head', 'neck'], ['body', 'hips']]);
for (const side of ['left', 'right'] as const) {
  for (const [part, joint] of LIMBS) JOINTS.set(`${part}-${side}`, `${joint}-${side}`);
}

export async function pictureOnCanvas(
  picture: Buffer,
  sk: RigSkeleton,
  opts?: { grid?: boolean; joints?: boolean },
): Promise<Buffer> {
  const img = await loadImage(picture);
  const c = createCanvas(SIZE, SIZE);
  const g = c.getContext('2d');
  const { x, y, width, height } = sk.pictureBox;
  g.drawImage(img, x, y, width, height);
  if (opts?.grid) {
    g.strokeStyle = 'rgba(232,48,90,0.45)';
    g.fillStyle = '#B0123F';
    g.font = '14px sans-serif';
    g.lineWidth = 1;
    for (let n = GRID; n < SIZE; n += GRID) {
      g.beginPath();
      g.moveTo(n + 0.5, 0);
      g.lineTo(n + 0.5, SIZE);
      g.moveTo(0, n + 0.5);
      g.lineTo(SIZE, n + 0.5);
      g.stroke();
      g.fillText(String(n), n + 2, 14);
      g.fillText(String(n), 2, n - 2);
    }
  }
  if (opts?.joints) {
    g.fillStyle = '#ff0000';
    for (const joint of Object.values(sk.joints)) {
      g.beginPath();
      g.arc(joint.x, joint.y, 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c.toBuffer('image/png');
}

export async function renderOverlay(front: ViewArt, picture: Buffer, sk: RigSkeleton): Promise<Buffer> {
  const art = Object.fromEntries(SVG_RIG_VIEWS.map(view => [view, front])) as Record<SvgRigViewId, ViewArt>;
  const pack = assemblePack(art, 'human');
  const markup = renderToStaticMarkup(createElement(SvgRigCharacterView, {
    character: { kind: 'svg-rig', id: 'preview', name: '', packVersion: 1, pack, framing: 'full' },
    frame: { expression: 'neutral', mouth: 'X', gesture: 'none', gestureProgress: 0, blink: false, bob: 0, timeMs: 0 },
    width: SIZE,
    height: SIZE,
  }));
  // The reference and grid are in authored coordinates, so interactive framing must not shift the drawing.
  const svg = markup.replace(/\bviewBox="[^"]+"/, `viewBox="0 0 ${SIZE} ${SIZE}"`);
  const drawing = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();

  const base = await pictureOnCanvas(picture, sk, { grid: true, joints: true });
  const c = createCanvas(SIZE, SIZE);
  const g = c.getContext('2d');
  g.drawImage(await loadImage(base), 0, 0);
  g.globalAlpha = 0.5;
  g.drawImage(await loadImage(drawing), 0, 0);
  return c.toBuffer('image/png');
}

function shapeExtent(shape: RigShape): [left: number, right: number] | undefined {
  const x = shape.x ?? 0;
  if (shape.kind === 'ellipse') {
    const rx = shape.rx ?? 0;
    return [x - rx, x + rx];
  }
  if (shape.kind === 'rect') return [x, x + (shape.width ?? 0)];
  try {
    const [left, , right] = new Path2D(shape.d).computeTightBounds();
    return [left, right];
  } catch {
    // Malformed path data contributes no extent.
    return undefined;
  }
}

export function skeletonDrift(art: ViewArt, sk: RigSkeleton, tolerance = 15): string[] {
  const placed = placeParts(bindView(art), {});
  const parents = new Map(art.parts.map(part => [part.id, part.parent]));
  const onTorso = (id: string) => {
    const seen = new Set<string>();
    for (let part: string | null = id; part; part = parents.get(part) ?? null) {
      if (part !== 'body' && JOINTS.has(part)) return false;
      if (seen.has(part)) return false;
      seen.add(part);
    }
    return true;
  };

  const problems: string[] = [];
  let left = Infinity;
  let right = -Infinity;
  for (const { id, matrix, shapes } of placed) {
    const joint = JOINTS.get(id);
    const x = matrix[4];
    const y = matrix[5];
    if (joint) {
      const expected = sk.joints[joint];
      const distance = Math.hypot(x - expected.x, y - expected.y);
      if (distance > tolerance) {
        problems.push(`${id} joint is ${Math.round(distance)} units from ${joint} (${expected.x},${expected.y}); move it`);
      }
    }
    if (!onTorso(id)) continue;
    for (const shape of shapes) {
      const extent = shapeExtent(shape);
      if (!extent) continue;
      left = Math.min(left, x + extent[0]);
      right = Math.max(right, x + extent[1]);
    }
  }
  for (const level of ['waistY', 'groundY'] as const) {
    if (Math.abs(art[level] - sk[level]) > 5) {
      problems.push(`${level} is ${art[level]}; move it to ${sk[level]}`);
    }
  }
  const measured = Math.max(0, ...(['shoulders', 'chest', 'belly', 'hips'] as const).map(level => {
    const row = sk.widths[level];
    return row ? row.right - row.left : 0;
  }));
  const drawn = Math.max(0, right - left);
  if (measured > 0 && (drawn < 0.85 * measured || drawn > 1.15 * measured)) {
    problems.push(`torso width is ${Math.round(drawn)} units; adjust it to match the measured width of ${Math.round(measured)} units`);
  }
  return problems;
}
