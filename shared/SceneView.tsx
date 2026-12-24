import { sceneAt } from './scenes';
import { stageFrame } from './StudioFrame';
import { STAGE_W, STAGE_H, cameraAt, type Scene } from './scene';
import { encodedFrameMs, frameAt } from './timeline';
import { CharacterView } from './character/CharacterView';
import { isArt } from './types';

export interface SceneViewProps { scene: Scene; ms: number; width?: number; height?: number; resolve?: (characterId: string, file: string) => string;
  /** Export: the picture already drawn for a vector actor at this moment (data URI), by actor id. */
  vectorPictures?: Record<string, string> }

/** Draws a whole scene at one millisecond: the set, then every actor, inside the current shot's camera. Shared by preview and export. */
export function SceneView({ scene, ms: playheadMs, width = STAGE_W, height = STAGE_H, resolve, vectorPictures }: SceneViewProps) {
  const directed = scene.actors.some(actor => actor.timeline.marks?.body !== undefined);
  const ms = directed ? encodedFrameMs(playheadMs, scene.durationMs) : playheadMs;
  const cut = sceneAt(scene.scenes, ms, scene.durationMs);
  const cam = cameraAt(scene, ms);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} width={width} height={height}>
      <rect width={STAGE_W} height={STAGE_H} fill="#ffffff" />
      <g data-part="camera" transform={`translate(${cam.x} ${cam.y}) scale(${cam.zoom})`}>
        <image data-part="set" href={cut ? scene.pictures?.[cut.id] : scene.background} width={STAGE_W} height={STAGE_H} />
        {scene.actors.map((a) => {
          const box = Math.round(STAGE_H * 0.8 * a.scale);
          const source = (ms: number) => frameAt(a.timeline, ms, a.idleOffsetMs, a.x, a.character);
          const frame = stageFrame(source(ms), STAGE_W, box);
          const place = `translate(${(frame.stageX ?? a.x) * STAGE_W - box / 2} ${(a.groundY ?? 1) * STAGE_H - (a.anchorY ?? 1) * box})${a.flip ? ` translate(${box} 0) scale(-1 1)` : ''}`;
          const c = a.character;
          const pick = resolve && isArt(c) ? (file: string) => resolve(c.id, file) : undefined;
          return (
            <g key={a.id} data-actor={a.id} transform={place}>
              <CharacterView config={a.character} frame={frame} flipped={a.flip} width={box} height={box} resolve={pick}
                clockMs={ms + a.idleOffsetMs} frameSource={(clock) => source(clock - a.idleOffsetMs)} picture={vectorPictures?.[a.id]} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
