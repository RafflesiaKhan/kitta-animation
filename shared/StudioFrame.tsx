import { createElement, type ReactNode } from 'react';
import { CharacterView } from './character/CharacterView';
import type { AnyCharacter, CharacterPlacement, ExportFormat, FrameState, StudioBackground } from './types';

export function studioDimensions(aspect: ExportFormat['aspect']): [number, number] {
  return aspect === '16:9' ? [1920, 1080] : aspect === '9:16' ? [1080, 1920] : [1080, 1080];
}

export interface StudioFrameProps {
  character: AnyCharacter;
  frame: FrameState;
  width: number;
  height: number;
  placement: CharacterPlacement;
  background: StudioBackground;
  picture?: string;
  characterPicture?: string;
  resolve?: (file: string) => string;
  clockMs?: number;
  frameSource?: (ms: number) => FrameState;
  shape?: 'rect' | 'circle';
}

export function stageFrame(frame: FrameState, width: number, size: number): FrameState {
  return frame.travelFraction === undefined ? frame : { ...frame, travel: frame.travelFraction * width / size };
}

/** The single studio composition path used by browser preview and server export. */
export function StudioFrame({ character, frame, width, height, placement, background, picture, characterPicture, resolve, clockMs, frameSource, shape = 'rect' }: StudioFrameProps) {
  const size = Math.round(height * 0.8 * placement.scale);
  const rawX = width * (frame.stageX ?? placement.x) - size / 2;
  const x = frame.travelFraction === undefined ? Math.round(rawX) : rawX;
  const y = Math.round(height - placement.bottom * height - size);
  const bg: ReactNode = background.kind === 'color'
    ? createElement('rect', { key: 'background', 'data-part': 'background', width, height, fill: background.color })
    : background.kind === 'picture' && picture
      ? createElement('image', { key: 'background', 'data-part': 'background', width, height, href: picture, preserveAspectRatio: 'xMidYMid slice' })
      : createElement('rect', { key: 'background', 'data-part': 'background', width, height, fill: background.kind === 'picture' ? '#fbe6e7' : 'transparent', 'data-background-missing': background.kind === 'picture' ? 'true' : undefined });
  const child = createElement(CharacterView, {
    config: character, frame: stageFrame(frame, width, size), flipped: placement.flip, width: size, height: size, resolve, picture: characterPicture, clockMs, frameSource,
  });
  const content = [bg, createElement('g', { key: 'character', transform: placement.flip ? `translate(${x + size} ${y}) scale(-1 1)` : `translate(${x} ${y})`, 'data-part': 'placed-character' }, child)];
  if (shape === 'circle') {
    return createElement('svg', { xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: `0 0 ${width} ${height}`, 'data-part': 'studio-frame', 'data-shape': 'circle' },
      createElement('defs', null, createElement('clipPath', { id: 'studio-circle' }, createElement('circle', { cx: width / 2, cy: height / 2, r: Math.min(width, height) / 2 }))),
      createElement('g', { 'clip-path': 'url(#studio-circle)' }, content));
  }
  return createElement('svg', { xmlns: 'http://www.w3.org/2000/svg', width, height, viewBox: `0 0 ${width} ${height}`, 'data-part': 'studio-frame' }, content);
}
