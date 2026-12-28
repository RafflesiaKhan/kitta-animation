import { Mesh, MeshToonMaterial, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { makePerson } from '../../src/three/body';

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
