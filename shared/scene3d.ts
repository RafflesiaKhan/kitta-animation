import { movesOf, type Moves } from './floor3d';
import type { Scene } from './scene';
import { is3D, type ExportFormat } from './types';

// Where Kitta's 2D-style scene numbers land in the 3D room, in metres. x is right, y is up, z is towards the camera.

/** Video size in pixels. */
export const frameSize = (aspect: ExportFormat['aspect']): [number, number] => aspect === '16:9' ? [1920, 1080] : aspect === '9:16' ? [1080, 1920] : [1080, 1080];

export interface Camera3D { eye: [number, number, number]; look: [number, number, number]; fov: number }

const lastStarted = <T extends { startMs: number }>(items: T[], ms: number) => {
  let found = items[0];
  for (const item of items) if (item.startMs <= ms) found = item;
  return found;
};

/** The shot at `ms`: everyone head to toe, everyone a little closer, or one person's head and shoulders. */
export function camera3DAt(scene: Pick<Scene, 'shots' | 'actors'>, ms: number, aspect = 16 / 9,
  /** What everyone does, in the order of `scene.actors`. */
  moves: Moves[] = scene.actors.map(a => movesOf({ x: a.x, groundY: a.groundY ?? .5 }, a.timeline, { blocks: [], seats: [] }))): Camera3D {
  const narrow = aspect / (16 / 9); // a square or vertical picture shows less at the sides, so step back
  const shot = lastStarted(scene.shots, ms);
  if (shot.zoom > 1.5) {
    const actor = scene.actors.find(a => a.id === shot.actor) ?? scene.actors.reduce((a, b) => Math.abs(b.x - shot.focusX) < Math.abs(a.x - shot.focusX) ? b : a);
    const { x, z, sit, seat } = moves[scene.actors.indexOf(actor)].at(ms), size = actor.scale * (is3D(actor.character) ? actor.character.person.height : 1);
    // Look slightly across the stage, so the person turned towards the middle faces the camera.
    const back = Math.max(1, .5 / (.9 * narrow));
    const low = sit * Math.max(0, .865 * size - seat); // sitting down lowers the face
    return { eye: [.35 - x * .12, 1.5 * size - low, 3.2 * back + z], look: [x - .03, 1.4 * size - low, z - sit * .35], fov: 18 };
  }
  // Step back when the cast is wider or taller than the usual shot.
  const sizes = scene.actors.map(a => a.scale * (is3D(a.character) ? a.character.person.height : 1));
  // Frame the whole path and arm span once. Otherwise a wide gesture can clip in portrait
  // or make the camera zoom in and out every time the wrists move.
  const reach = Math.max(...moves.flatMap((m, i) => m.places.map(p => Math.abs(p.x) + .94 * sizes[i] + Math.max(0, p.z) * aspect * .22)));
  const [half, eye, look, fov]: [number, Camera3D['eye'], Camera3D['look'], number] = shot.zoom > 1
    ? [1.65, [-.5, 1.5, 4.6], [0, 1.15, 0], 23] : [1.95, [0, 1.4, 5.2], [0, 1, 0], 24];
  // A jumping actor rises by another 22.5 cm and the hands are closer to the lens.
  const height = Math.max(...scene.actors.map((a, i) => {
    const jumps = a.timeline.marks?.body?.some(m => m.state === 'jump');
    const near = Math.max(0, ...moves[i].places.map(p => p.z));
    return sizes[i] * (jumps ? (shot.zoom > 1 ? 1.18 : 1.13) : 1 / 1.02) + near / eye[2];
  }));
  const back = Math.max(1, reach / (half * narrow), height);
  return { eye: [eye[0] * back, eye[1], eye[2] * back], look, fov };
}
