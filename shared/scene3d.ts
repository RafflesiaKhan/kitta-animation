import type { Scene, SceneActor } from './scene';
import { is3D, type ExportFormat } from './types';

// Where Kitta's 2D-style scene numbers land in the 3D room, in metres. x is right, y is up, z is towards the camera.

const STAGE_WIDTH = 4, STAGE_DEPTH = 2;
/** Video size in pixels. */
export const frameSize = (aspect: ExportFormat['aspect']): [number, number] => aspect === '16:9' ? [1920, 1080] : aspect === '9:16' ? [1080, 1920] : [1080, 1080];

export interface Camera3D { eye: [number, number, number]; look: [number, number, number]; fov: number }

/** People at the sides turn a little towards the middle. */
export function spotFor(actor: Pick<SceneActor, 'x' | 'groundY'>) {
  const x = (actor.x - .5) * STAGE_WIDTH;
  return { x, z: ((actor.groundY ?? .5) - .5) * STAGE_DEPTH, turn: Math.max(-.6, Math.min(.6, -x / 3)) };
}

const lastStarted = <T extends { startMs: number }>(items: T[], ms: number) => {
  let found = items[0];
  for (const item of items) if (item.startMs <= ms) found = item;
  return found;
};

/** The shot at `ms`: everyone head to toe, everyone a little closer, or one person's head and shoulders. */
export function camera3DAt(scene: Pick<Scene, 'shots' | 'actors'>, ms: number, aspect = 16 / 9): Camera3D {
  const narrow = aspect / (16 / 9); // a square or vertical picture shows less at the sides, so step back
  const shot = lastStarted(scene.shots, ms);
  if (shot.zoom > 1.5) {
    const actor = scene.actors.reduce((a, b) => Math.abs(b.x - shot.focusX) < Math.abs(a.x - shot.focusX) ? b : a);
    const { x, z } = spotFor(actor), size = actor.scale * (is3D(actor.character) ? actor.character.person.height : 1);
    // Look slightly across the stage, so the person turned towards the middle faces the camera.
    const back = Math.max(1, .5 / (.9 * narrow));
    return { eye: [.35 - x * .12, 1.5 * size, 3.2 * back + z], look: [x - .03, 1.4 * size, z], fov: 18 };
  }
  // Step back when the cast is wider or taller than the usual shot.
  const reach = Math.max(...scene.actors.map(a => Math.abs(spotFor(a).x) + .7)), tall = Math.max(...scene.actors.map(a => a.scale));
  const [half, eye, look, fov]: [number, Camera3D['eye'], Camera3D['look'], number] = shot.zoom > 1
    ? [1.65, [-.5, 1.5, 4.6], [0, 1.15, 0], 23] : [1.95, [0, 1.4, 5.2], [0, 1, 0], 24];
  const back = Math.max(1, reach / (half * narrow), tall / 1.15);
  return { eye: [eye[0] * back, eye[1], eye[2] * back], look, fov };
}
