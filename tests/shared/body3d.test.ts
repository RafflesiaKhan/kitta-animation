import { Mesh, MeshToonMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { makePerson } from '../../src/three/body';
import { pose } from '../../src/three/stage';
import { STARTERS_3D } from '../../shared/people3d';
import { GESTURES } from '../../shared/types';

it('keeps the shirt in front of an open jacket at every body size', () => {
  for (const build of [-1, -.5, 0, .5, .75, 1]) {
    const { root } = makePerson({ build, height: 1, skin: '#704531', hair: { style: 'bald', color: '#211d1c' }, top: { kind: 'jacket', color: '#ef8539', under: '#fafaf8' }, legs: '#4c7298' });
    root.updateMatrixWorld(true);
    const cloth = root.children.filter((o): o is Mesh<any, MeshToonMaterial> => o instanceof Mesh && o.material instanceof MeshToonMaterial);
    for (let y = .87; y < 1.38; y += .01) for (const x of [-.02, 0, .02]) {
      const [hit] = new Raycaster(new Vector3(x, y, 2), new Vector3(0, 0, -1)).intersectObjects(cloth, false);
      expect((hit.object as Mesh<any, MeshToonMaterial>).material.color.getHexString(), `build ${build}, height ${y.toFixed(2)}`).toBe('fafaf8');
    }
  }
});

it('looks the same after a gesture whether it was played or skipped', () => {
  const { person } = STARTERS_3D[0].character;
  for (const gesture of GESTURES) {
    const timeline = { durationMs: 6000, cues: [], lines: [], marks: { expressions: [], actions: [{ startMs: 500, endMs: 2500, gesture }] } };
    const played = makePerson(person), skipped = makePerson(person);
    for (let ms = 0; ms <= 4000; ms += 250) pose(played, person.build, timeline, ms, 0);
    pose(skipped, person.build, timeline, 4000, 0);
    for (const [name, bone] of Object.entries(played.bones)) expect(bone.quaternion.angleTo(skipped.bones[name].quaternion), gesture + ' ' + name).toBeLessThan(.001);
  }
});
