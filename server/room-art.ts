import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { STARTERS } from '../shared/character/starters';
import { StudioFrame } from '../shared/StudioFrame';
import type { ThemeDraft } from '../shared/rooms';
import { staticSvg } from './set-svg';
import { RoomError } from './themes';

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

export function roomArt(input: unknown, theme?: ThemeDraft) {
  if (typeof input !== 'string' || input.length > 240000)
    throw new RoomError('Return a complete SVG under 240,000 characters.');
  // Work only on canonical double-quoted output from the existing static SVG allowlist.
  let svg: string;
  try {
    svg = staticSvg(Buffer.from(input));
  } catch {
    throw new RoomError('Unsafe or malformed SVG. Use simple SVG shapes only.');
  }
  const header = svg.slice(0, svg.indexOf('>'));
  if (
    !/ width="1920"/.test(header) ||
    !/ height="1080"/.test(header) ||
    !/ viewBox="0 0 1920 1080"/.test(header) ||
    /<(?:style|filter|fe\w+|use|mask|pattern|symbol)\b| (?:style|filter|mix-blend-mode|opacity|fill-opacity|stroke-opacity|stop-opacity|href)=/.test(
      svg,
    ) ||
    /<svg\b/.test(svg.slice(header.length)) ||
    / (?:transform|x|y|clip-path|display|visibility)=/.test(header)
  )
    throw new RoomError(
      'Use one 1920 × 1080 SVG with matching viewBox. No CSS, opacity, filters, blending, masks or reuse.',
    );
  const palette = theme?.palette.map((c) => c.hex);
  const changes = new Set<string>();
  const cache = new Map<string, string>();
  const paint = (value: string) => {
    const hex = value.toLowerCase().replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, '#$1$1$2$2$3$3');
    if (!/^#[a-f0-9]{6}$/.test(hex)) throw new RoomError('Use opaque hex colours only.');
    if (!palette || palette.includes(hex)) return hex;
    if (cache.has(hex)) return cache.get(hex)!;
    changes.add(hex);
    const target = rgb(hex);
    const distance = (c: string) => rgb(c).reduce((sum, v, i) => sum + (target[i] - v) ** 2, 0);
    const nearest = palette.reduce((best, c) => (distance(c) < distance(best) ? c : best));
    cache.set(hex, nearest);
    return nearest;
  };
  svg = svg.replace(/ (stroke|fill|stop-color|color|flood-color|lighting-color)="([^"]*)"/g, (attr, k, v) => {
    if ((k === 'fill' || k === 'stroke') && (v === 'none' || v.startsWith('url('))) return attr;
    return ' ' + k + '="' + paint(v) + '"';
  });
  // Cover implicit black paints and keep the strip under the actor clear on every crop.
  if (!header.includes(' fill=')) svg = svg.replace('<svg ', '<svg fill="' + paint('#000000') + '" ');
  svg = svg.replace(/<stop\b[^>]*>/g, (tag) =>
    tag.includes(' stop-color=') ? tag : tag.replace('<stop', '<stop stop-color="' + paint('#000000') + '"'),
  );
  const floor = theme?.palette.find((c) => /floor/i.test(c.name))?.hex ?? palette?.[0] ?? '#e9e3da';
  const y = (theme?.floorLine ?? 960) - 64;
  svg = svg.replace(
    /<\/svg>$/,
    '<rect x="0" y="' + y + '" width="1920" height="' + (1080 - y) + '" fill="' + floor + '" stroke="none"/></svg>',
  );
  return { svg, offPalette: [...changes] };
}

export function checkPicture(png: Buffer, floorLine: number) {
  const view = createElement(StudioFrame, {
    character: { ...STARTERS.kit, framing: 'full' },
    frame: { gesture: 'none', gestureProgress: 0, expression: 'neutral', mouth: 'X', blink: false, bob: 0 },
    width: 1920,
    height: 1080,
    placement: { x: 0.5, bottom: 1 - floorLine / 1080 - (0.8 * 60) / 1450, scale: 1, flip: false },
    background: { kind: 'picture', id: 'review' },
    picture: 'data:image/png;base64,' + png.toString('base64'),
  });
  return new Resvg(renderToStaticMarkup(view), { fitTo: { mode: 'width', value: 1024 } }).render().asPng();
}
