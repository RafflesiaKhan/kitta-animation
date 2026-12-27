// Draws a whole 3D scene: the room, everyone in it, one light and one camera. Preview and export share it.
import { Color, DirectionalLight, type Group, Mesh, type Object3D, PerspectiveCamera, PlaneGeometry, Quaternion, Scene as World, Vector3, WebGLRenderer } from 'three';
import type { Scene } from '../../shared/scene';
import { camera3DAt, spotFor } from '../../shared/scene3d';
import { sceneAt } from '../../shared/scenes';
import { encodedFrameMs, frameAt } from '../../shared/timeline';
import { is3D, type Character3D, type Timeline } from '../../shared/types';
import { makePerson, paint, softLight, type Actor } from './body';
import { faceWeights, fingerPose, poseAt } from './map';
import { ROOMS } from './rooms';

const Z = new Vector3(0, 0, 1);

function pose(actor: Actor, build: number, timeline: Timeline, ms: number, idleOffsetMs: number) {
  const source = (t: number) => frameAt(timeline, Math.max(0, t), idleOffsetMs);
  const { pose } = poseAt(source, ms, ms + idleOffsetMs), { bones } = actor;
  for (const [name, q] of Object.entries(pose.bones)) bones[name]?.quaternion.set(...(q as [number, number, number, number]));
  for (const [name, { rotation }] of Object.entries(fingerPose(source, ms))) bones[name]?.quaternion.set(...rotation);
  // Kitta's hanging arms were set for a wider body: let them fall closer to the sides.
  for (const [side, s] of [['left', 1], ['right', -1]] as const) {
    const arm = bones[side + 'UpperArm'].quaternion, down = -new Vector3(s, 0, 0).applyQuaternion(arm).y, k = Math.max(0, Math.min(1, (down - .7) / .2));
    arm.premultiply(new Quaternion().setFromAxisAngle(Z, -s * k * (.17 - .12 * Math.max(0, build))));
  }
  bones.hips.position.copy(actor.hips).add(new Vector3(...pose.hips));
  actor.face(faceWeights(source, ms));
}

function setUp(canvas: HTMLCanvasElement, width: number, height: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  const world = new World();
  world.background = new Color('#ffd2a6');
  const sun = new DirectionalLight(new Color(.4, .53, .53), Math.PI);
  sun.position.set(2.2, 4.2, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: .5, far: 12 });
  sun.shadow.normalBias = .022;
  sun.shadow.radius = 1.5;
  world.add(softLight(), sun);
  const camera = new PerspectiveCamera(30, width / height, .05, 50);
  const dispose = () => {
    world.traverse((o: Object3D) => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) m.dispose(); } });
    sun.shadow.map?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  return { renderer, world, camera, dispose };
}

export interface Stage3D { draw(ms: number): void; dispose(): void }

export function openScene(canvas: HTMLCanvasElement, scene: Scene, width: number, height: number): Stage3D {
  const { renderer, world, camera, dispose } = setUp(canvas, width, height);
  const rooms: Record<string, Group> = {};
  for (const id of new Set([scene.background, ...(scene.scenes ?? []).map(s => s.id)])) if (ROOMS[id]) world.add(rooms[id] = ROOMS[id]());
  const cast = scene.actors.flatMap(a => {
    if (!is3D(a.character)) return [];
    const actor = makePerson(a.character.person), spot = spotFor(a);
    actor.root.position.set(spot.x, 0, spot.z);
    actor.root.rotation.y = spot.turn;
    actor.root.scale.multiplyScalar(a.scale);
    world.add(actor.root);
    return [{ ...a, actor, build: a.character.person.build }];
  });
  return {
    draw(playheadMs) {
      const ms = encodedFrameMs(playheadMs, scene.durationMs); // the preview shows exactly the exported frames
      const room = sceneAt(scene.scenes, ms, scene.durationMs)?.id ?? scene.background;
      for (const [id, group] of Object.entries(rooms)) group.visible = id === room;
      for (const c of cast) pose(c.actor, c.build, c.timeline, ms, c.idleOffsetMs);
      const { eye, look, fov } = camera3DAt(scene, ms);
      camera.position.set(...eye);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.lookAt(...look);
      renderer.render(world, camera);
    },
    dispose,
  };
}

const RESTING: Timeline = { durationMs: 60_000, cues: [], lines: [], marks: { expressions: [{ startMs: 0, expression: 'happy' }], actions: [] } };

/** One person on a plain floor, for the character editor. */
export function openPortrait(canvas: HTMLCanvasElement, width: number, height: number) {
  const { renderer, world, camera, dispose } = setUp(canvas, width, height);
  world.background = new Color('#ffbd8f');
  const floor = new Mesh(new PlaneGeometry(40, 40).rotateX(-Math.PI / 2), paint('#ffbd8f'));
  floor.receiveShadow = true;
  world.add(floor);
  camera.position.set(0, 1.15, 8);
  camera.fov = 15.5;
  camera.updateProjectionMatrix();
  camera.lookAt(0, .98, 0);
  return {
    draw({ person }: Character3D, turn: number) {
      const actor = makePerson(person);
      actor.root.rotation.y = turn;
      pose(actor, person.build, RESTING, 1000, 0);
      world.add(actor.root);
      renderer.render(world, camera);
      world.remove(actor.root);
      actor.root.traverse(o => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) m.dispose(); } });
    },
    dispose,
  };
}
