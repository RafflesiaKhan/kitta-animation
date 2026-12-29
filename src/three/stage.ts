// Draws a whole 3D scene: the room, everyone in it, one light and one camera. Preview and export share it.
import { Color, DirectionalLight, type Group, CylinderGeometry, Mesh, type Object3D, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, Scene as World, Vector2, Vector3, WebGLRenderer } from 'three';
import type { Light3D } from '../../shared/rooms3d';
import type { Scene } from '../../shared/scene';
import { floorOf, movesOf, type Moment, type Moves, type Spot } from '../../shared/floor3d';
import { camera3DAt } from '../../shared/scene3d';
import { sceneAt } from '../../shared/scenes';
import { encodedFrameMs, frameAt } from '../../shared/timeline';
import { is3D, type Character3D, type Expression, type Gesture, type Timeline } from '../../shared/types';
import { makePerson, paint, softLight, type Actor } from './body';
import { moveLegs } from './legs';
import { faceWeights, fingerPose, poseAt } from './map';
import { madeRoom, ROOMS } from './rooms';

const Z = new Vector3(0, 0, 1);
const BACKDROP = '#ffd2a6';
const SUN = new Color(.4, .53, .53);

export function pose(actor: Actor, build: number, timeline: Timeline, ms: number, idleOffsetMs: number, moment?: Moment) {
  const source = (t: number) => frameAt(timeline, Math.max(0, t), idleOffsetMs);
  const { pose } = poseAt(source, ms, ms + idleOffsetMs), { bones } = actor;
  for (const bone of Object.values(bones)) bone.quaternion.identity(); // a pose only names the joints it moves, so keep nothing from the last picture
  for (const [name, q] of Object.entries(pose.bones)) bones[name]?.quaternion.set(...(q as [number, number, number, number]));
  for (const [name, { rotation }] of Object.entries(fingerPose(source, ms))) bones[name]?.quaternion.set(...rotation);
  // Kitta's hanging arms were set for a wider body: let them fall closer to the sides.
  for (const [side, s] of [['left', 1], ['right', -1]] as const) {
    const arm = bones[side + 'UpperArm'].quaternion, down = -new Vector3(s, 0, 0).applyQuaternion(arm).y, k = Math.max(0, Math.min(1, (down - .7) / .2));
    arm.premultiply(new Quaternion().setFromAxisAngle(Z, -s * k * (.17 - .12 * Math.max(0, build))));
  }
  const { gesture, gestureProgress: p } = source(ms);
  const raised = Math.max(0, Math.min(1, p / .2, (1 - p) / .2)), t = raised * raised * (3 - 2 * raised); // in and out of a gesture
  // "celebrate" borrows the arms-out movement of "shrug": lift both arms up as well.
  if (gesture === 'celebrate') {
    const lift = t * 1.05;
    for (const [side, s] of [['left', 1], ['right', -1]] as const) bones[side + 'UpperArm'].quaternion.premultiply(new Quaternion().setFromAxisAngle(Z, s * lift));
  }
  bones.hips.position.copy(actor.hips).add(new Vector3(...pose.hips));
  const free = 1 - (gesture === 'none' ? 0 : t);
  if (moment) moveLegs(actor, moment, free);
  // Hands rest on the thighs instead of hanging through the seat.
  if (moment?.sit) for (const side of ['left', 'right'] as const) reach(actor, side, side + 'UpperLeg', [0, -.27, .1], moment.sit * free, true);
  if (gesture === 'think') reach(actor, 'right', 'head', [-.015, -.075, .125], t);
  const face = faceWeights(source, ms);
  bones.head.rotateZ(face.tilt);
  bones.head.rotateX(face.pitch);
  actor.face(face);
}

/** Bends an arm until its knuckles reach a place on another bone, whatever the person's size. `t` is how far along. */
function reach({ root, bones }: Actor, side: 'left' | 'right', bone: string, place: [number, number, number], t: number, palmDown = false) {
  const lower = bones[side + 'LowerArm'], arm = [lower, bones[side + 'UpperArm']], before = arm.map(b => b.quaternion.clone());
  const joint = new Vector3(), knuckles = new Vector3(), goal = new Vector3(), above = new Quaternion();
  for (let i = 0; i < 12; i++) for (const part of arm) {
    root.updateWorldMatrix(true, true);
    bones[bone].localToWorld(goal.set(...place));
    bones[side + 'MiddleProximal'].getWorldPosition(knuckles).sub(part.getWorldPosition(joint)).normalize();
    part.parent!.getWorldQuaternion(above);
    const turn = new Quaternion().setFromUnitVectors(knuckles, goal.sub(joint).normalize());
    part.quaternion.premultiply(above).premultiply(turn).premultiply(above.invert());
  }
  if (palmDown) {
    // Roll the forearm along its own length until the palm faces the floor.
    root.updateWorldMatrix(true, true);
    const hand = bones[side + 'Hand'].getWorldQuaternion(above), along = new Vector3(1, 0, 0).applyQuaternion(hand);
    const palm = new Vector3(0, -1, 0).applyQuaternion(hand).projectOnPlane(along), down = new Vector3(0, -1, 0).projectOnPlane(along);
    lower.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.atan2(palm.clone().cross(down).dot(along), palm.dot(down))));
  }
  arm.forEach((part, i) => part.quaternion.copy(before[i].slerp(part.quaternion.clone(), t)));
}

function setUp(canvas: HTMLCanvasElement, width: number, height: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  const world = new World();
  world.background = new Color(BACKDROP);
  const sun = new DirectionalLight(SUN, Math.PI), soft = softLight(), shade = soft.color.clone();
  sun.position.set(2.2, 4.2, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: .5, far: 12 });
  sun.shadow.normalBias = .022;
  sun.shadow.radius = 1.5;
  world.add(soft, sun);
  /** A made room can have its own light. It falls on the people too, so everyone belongs in the room. */
  const light = ({ from, warmth, brightness }: Light3D = { from: 'right', warmth: 0, brightness: 1 }) => {
    const tint = new Color(1 + .06 * warmth, 1, 1 - .16 * warmth).multiplyScalar(brightness);
    sun.position.x = from === 'left' ? -2.2 : 2.2;
    sun.color.copy(SUN).multiply(tint);
    soft.color.copy(shade).multiply(tint);
  };
  const camera = new PerspectiveCamera(30, width / height, .05, 50);
  const dispose = () => {
    discard(world);
    sun.shadow.map?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  return { renderer, world, camera, light, dispose };
}

export interface Stage3D {
  /** `still` keeps the camera where it was. */
  draw(ms: number, still?: boolean): void;
  /** Where a place on the floor is in the picture, 0..1 from the top left. */
  onScreen(spot: Spot): [number, number];
  /** The place on the floor under a point of the picture. */
  floorAt(x: number, y: number): Spot | undefined;
  personAt(x: number, y: number): number;
  feet(i: number): Spot | undefined;
  /** Show a changed scene without starting 3D again. */ update(scene: Scene): void;
  dispose(): void;
}

function discard(o: Object3D) {
  o.traverse(m => { if (m instanceof Mesh) { m.geometry.dispose(); for (const x of [m.material].flat()) x.dispose(); } });
}

export function openScene(canvas: HTMLCanvasElement, first: Scene, width: number, height: number): Stage3D {
  const { renderer, world, camera, light, dispose } = setUp(canvas, width, height);
  const rooms: Record<string, Group> = {};
  let scene = first, cast: { actor: Actor; look: string; source: Scene['actors'][number]; build: number; moves: Moves; stool?: Mesh }[] = [];
  const update = (next: Scene) => {
    scene = next;
    for (const id of new Set([scene.background, ...(scene.scenes ?? []).map(s => s.id)])) {
      const made = scene.rooms?.find(r => r.id === id);
      if (!rooms[id] && (made || ROOMS[id])) world.add(rooms[id] = made ? madeRoom(made) : ROOMS[id]());
    }
    const before = cast, floor = floorOf(scene.background, scene.rooms);
    const cuts = scene.scenes?.map(s => ({ startMs: s.startMs, floor: floorOf(s.id, scene.rooms) }));
    cast = scene.actors.flatMap((source, i) => {
      if (!is3D(source.character)) return [];
      const { person } = source.character, look = JSON.stringify(person), same = before[i]?.look === look;
      const actor = same ? before[i].actor : makePerson(person), size = same ? actor.root.userData.size as number : actor.root.scale.x;
      if (!same) { actor.root.userData.size = size; world.add(actor.root); }
      actor.root.scale.setScalar(size * source.scale);
      const moves = movesOf({ x: source.x, groundY: source.groundY ?? .5, sitting: source.sitting }, source.timeline, floor, cuts);
      return [{ actor, look, source, build: person.build, moves, stool: same ? before[i].stool : undefined }];
    });
    for (const { actor } of before) if (!cast.some(c => c.actor === actor)) { world.remove(actor.root); discard(actor.root); }
    for (const { stool } of before) if (stool && !cast.some(c => c.stool === stool)) { world.remove(stool); discard(stool); }
  };
  update(first);
  const ray = new Raycaster(), aim = (x: number, y: number) => ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), camera);
  let shownMs = 0;
  return {
    update,
    onScreen({ x, z }) { const p = new Vector3(x, 0, z).project(camera); return [(p.x + 1) / 2, (1 - p.y) / 2]; },
    floorAt(x, y) {
      aim(x, y);
      const { origin: o, direction: d } = ray.ray;
      return d.y < -.01 ? { x: o.x - d.x * o.y / d.y, z: o.z - d.z * o.y / d.y } : undefined;
    },
    personAt(x, y) {
      aim(x, y);
      const hits = cast.map(c => ray.intersectObject(c.actor.root, true)[0]?.distance ?? Infinity), near = Math.min(...hits);
      return near < Infinity ? hits.indexOf(near) : -1;
    },
    feet: i => cast[i]?.moves.at(shownMs),
    draw(playheadMs, still) {
      const ms = encodedFrameMs(playheadMs, scene.durationMs); // the preview shows exactly the exported frames
      shownMs = ms;
      const room = sceneAt(scene.scenes, ms, scene.durationMs)?.id ?? scene.background;
      for (const [id, group] of Object.entries(rooms)) group.visible = id === room;
      light(rooms[room]?.userData.light);
      (world.background as Color).set(rooms[room]?.userData.backdrop ?? BACKDROP); // beyond the edges of the wall or sky
      for (const person of cast) {
        const { actor, build, source, moves } = person, now = moves.at(ms);
        actor.root.position.set(now.x, 0, now.z);
        actor.root.rotation.y = now.turn;
        pose(actor, build, source.timeline, ms, source.idleOffsetMs, now);
        if (now.stool && !person.stool) {
          const stool = person.stool = new Mesh(new CylinderGeometry(.19, .16, 1, 32).translate(0, .5, 0), paint('#a5673f'));
          stool.castShadow = stool.receiveShadow = true;
          world.add(stool);
        }
        if (person.stool) person.stool.visible = !!now.stool;
        if (now.stool) { person.stool!.position.set(now.stool.x, 0, now.stool.z); person.stool!.scale.y = now.seat; }
      }
      if (!still) {
        const { eye, look, fov } = camera3DAt(scene, ms, width / height, cast.map(c => c.moves));
        camera.position.set(...eye);
        camera.fov = fov;
        camera.updateProjectionMatrix();
        camera.lookAt(...look);
        camera.updateMatrixWorld();
      }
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
  return {
    canvas,
    /** The whole person, or closer for a `look`: the face for an expression, head and hands for a gesture. */
    draw({ person }: Character3D, turn: number, look?: { expression?: Expression; gesture?: Gesture }) {
      const [eye, middle, fov] = !look ? [1.15, 1.1, 17.6] : look.expression ? [1.6, 1.57 * person.height, 3.6] : look.gesture ? [1.4, 1.36 * person.height, 8.6] : [1.4, 1.42 * person.height, 6.6];
      camera.position.set(0, eye, 8);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.lookAt(0, middle, 0);
      const timeline: Timeline = look ? { ...RESTING, marks: { expressions: [{ startMs: 0, expression: look.expression ?? 'happy' }], actions: look.gesture ? [{ startMs: 0, endMs: 2000, gesture: look.gesture }] : [] } } : RESTING;
      const actor = makePerson(person);
      actor.root.rotation.y = turn;
      pose(actor, person.build, timeline, 1000, 0);
      world.add(actor.root);
      renderer.render(world, camera);
      world.remove(actor.root);
      discard(actor.root);
    },
    dispose,
  };
}
