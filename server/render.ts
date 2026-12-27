import { spawn } from 'node:child_process';
import { createElement } from 'react';
import { Resvg } from '@resvg/resvg-js';
import { renderToStaticMarkup } from 'react-dom/server';
import { StudioFrame, studioDimensions } from '../shared/StudioFrame';
import { CharacterView } from '../shared/character/CharacterView';
import { SceneView } from '../shared/SceneView';
import { STAGE_W, STAGE_H, cameraAt, type Scene } from '../shared/scene';
import { sceneAt } from '../shared/scenes';
import { FPS, frameAt, frameCount } from '../shared/timeline';
import { isVector, type AnyCharacter, type ExportFormat, type StudioComposition, type Timeline } from '../shared/types';
import { openStage, openSceneStages, stageDataUri } from './vector';

export interface RenderOptions {
  character: AnyCharacter;
  /** Data URIs by file name for an AI character's images (resvg can't fetch URLs). */
  images?: Record<string, string>;
  timeline: Timeline;
  audioPath: string;
  format: ExportFormat;
  composition?: StudioComposition;
  background?: string;
  pictures?: Record<string, string>;
  outPath: string;
  onProgress?: (frame: number, total: number) => void;
}

/** The character's square box is 80% of the frame height, centred horizontally and anchored to the bottom edge (portrait-style crop). */
function frameSvg(character: AnyCharacter, frame: ReturnType<typeof frameAt>, w: number, h: number, images: Record<string, string>, composition: StudioComposition, background?: string, picture?: string, circle = false) {
  return renderToStaticMarkup(createElement(StudioFrame, { character, frame, width: w, height: h, placement: composition.placement,
    background: composition.background, picture: background, resolve: (f: string) => images[f] ?? '', characterPicture: picture, shape: circle ? 'circle' : 'rect' }));
}

/** resvg returns premultiplied RGBA; ffmpeg's rgba input expects straight alpha. */
function unpremultiply(px: Buffer) {
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a === 0 || a === 255) continue;
    px[i] = Math.min(255, Math.round((px[i] * 255) / a));
    px[i + 1] = Math.min(255, Math.round((px[i + 1] * 255) / a));
    px[i + 2] = Math.min(255, Math.round((px[i + 2] * 255) / a));
  }
}

/** ffmpeg settings for video with transparency. */
export const SEE_THROUGH = {
  mov: ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-c:a', 'pcm_s16le'],
  webm: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-c:a', 'libopus'],
};

/** Pipes rasterized frames into ffmpeg. `keyAt(i)` names a frame's state so identical consecutive frames are rasterized once. */
async function encodeFrames(
  [w, h]: [number, number], format: ExportFormat, audioPath: string | undefined, outPath: string, total: number,
  keyAt: (i: number) => string, svgAt: (i: number) => string, onProgress?: (frame: number, total: number) => void,
): Promise<void> {
  const codec = format.transparent
    ? SEE_THROUGH[format.container ?? 'webm']
    : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart'];
  const ff = spawn('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(FPS), '-i', '-',
    ...(audioPath ? ['-i', audioPath] : []), ...codec, outPath,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let stderr = '';
  ff.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  const closed = new Promise<void>((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0) return resolve();
      console.error('ffmpeg failed:', stderr.split('\n').slice(-10).join('\n'));
      reject(new Error('ffmpeg failed'));
    });
  });
  closed.catch(() => {}); // surfaced below; avoid unhandled rejection while writing
  ff.stdin.on('error', () => {}); // EPIPE if ffmpeg dies early; `closed` reports it

  try {
    // Consecutive frames often share state, so a frame equal to the previous one is rasterized once.
    let lastKey = '';
    let rgba: Buffer | undefined;
    for (let i = 0; i < total; i++) {
      const key = keyAt(i);
      if (!rgba || key !== lastKey) {
        rgba = Buffer.from(new Resvg(svgAt(i), { background: format.transparent ? undefined : '#ffffff', font: { loadSystemFonts: false } }).render().pixels);
        if (format.transparent) unpremultiply(rgba);
        lastKey = key;
      }
      if (!ff.stdin.write(rgba)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), closed]);
      onProgress?.(i + 1, total);
    }
    ff.stdin.end();
  } catch (e) {
    ff.kill();
    throw e;
  }
  await closed;
}

export async function renderVideo({ character, images = {}, timeline, audioPath, format, composition = { background: { kind: 'transparent' }, placement: { x: .5, bottom: 0, scale: 1, flip: false } }, background, pictures = {}, outPath, onProgress }: RenderOptions): Promise<void> {
  const size = studioDimensions(format.aspect);
  const source = (ms: number) => frameAt(timeline, ms, 0, composition.placement.x, character);
  const frameAtI = (i: number) => source((i * 1000) / FPS);
  // A vector character is drawn by a stateful stage (springs), stepped once per frame in order; no frame can be skipped.
  const stage = isVector(character) ? await openStage(character.id) : undefined;
  const picture = (i: number) => {
    if (!stage) return undefined;
    stage.draw(source, (i * 1000) / FPS);
    return stageDataUri(stage);
  };
  const cutAt = (i: number) => sceneAt(timeline.scenes, i * 1000 / FPS, timeline.durationMs);
  return encodeFrames(size, format, audioPath, outPath, frameCount(timeline.durationMs),
    (i) => JSON.stringify([stage ? i : frameAtI(i), cutAt(i)?.id]),
    (i) => {
      const cut = cutAt(i);
      const current: StudioComposition = cut ? { ...composition, background: { kind: 'picture', id: cut.id } } : composition;
      return frameSvg(character, frameAtI(i), size[0], size[1], images, current, cut ? pictures[cut.id] : background, picture(i), format.aspect === 'circle');
    },
    onProgress);
}

export interface RenderSceneOptions {
  scene: Scene;
  /** Data URIs keyed by character id, then file name, for art characters' images. */
  images?: Record<string, Record<string, string>>;
  audioPath?: string;
  outPath: string;
  onProgress?: (frame: number, total: number) => void;
}

export async function renderScene({ scene, images = {}, audioPath, outPath, onProgress }: RenderSceneOptions): Promise<void> {
  const msAt = (i: number) => (i * 1000) / FPS;
  // One stateful stage per vector actor, each with its own springs; they are stepped in frame order, so no frame is deduplicated.
  const stages = await openSceneStages(scene.actors);
  const vector = Object.keys(stages).length > 0;
  const pictures = (i: number) => {
    const out: Record<string, string> = {};
    for (const a of scene.actors) {
      const stage = stages[a.id];
      if (!stage) continue;
      stage.draw((clock) => frameAt(a.timeline, clock - a.idleOffsetMs, a.idleOffsetMs, a.x, a.character), msAt(i) + a.idleOffsetMs);
      out[a.id] = stageDataUri(stage);
    }
    return out;
  };
  return encodeFrames([STAGE_W, STAGE_H], { aspect: '16:9', transparent: false }, audioPath, outPath, frameCount(scene.durationMs),
    (i) => (vector ? String(i) : JSON.stringify([scene.actors.map((a) => frameAt(a.timeline, msAt(i), a.idleOffsetMs, a.x, a.character)), cameraAt(scene, msAt(i)), sceneAt(scene.scenes, msAt(i), scene.durationMs)?.id])),
    (i) => renderToStaticMarkup(createElement(SceneView, { scene, ms: msAt(i), resolve: (id: string, file: string) => images[id]?.[file] ?? '', vectorPictures: vector ? pictures(i) : undefined })),
    onProgress);
}
