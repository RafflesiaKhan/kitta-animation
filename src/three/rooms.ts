// 3D places, built from simple shapes. The front of the stage is +z; people stand around z = 0 on the floor (y = 0).
import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WALL_Z, type Room3D } from '../../shared/rooms3d';
import { paint } from './body';

function kit() {
  const g = new Group();
  const put = (geo: BufferGeometry, color: string, x: number, y: number, z: number, cast = true) => { const m = new Mesh(geo, paint(color)); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const box = (w: number, h: number, d: number, c: string, x: number, y: number, z: number, cast = true) => put(new BoxGeometry(w, h, d), c, x, y, z, cast);
  return { g, put, box };
}

function livingRoom() {
  const { g, put, box } = kit();
  box(9, 0.1, 6, '#c9825a', 0, -0.05, 0, false);
  for (let i = -8; i <= 8; i++) box(0.012, 0.002, 6, '#ad6a47', i * 0.5, 0.001, 0, false);
  box(9, 3.4, 0.1, '#ffd2a6', 0, 1.7, -1.8, false); box(9, 0.14, 0.04, '#fff0da', 0, 0.07, -1.73);
  put(new CylinderGeometry(1.5, 1.5, 0.02, 64).scale(1.25, 1, 0.62), '#2f9c95', 0, 0.01, 0.15, false); put(new CylinderGeometry(1.3, 1.3, 0.024, 64).scale(1.25, 1, 0.62), '#6cc6bd', 0, 0.011, 0.15, false);
  // window
  box(1.3, 1.25, 0.06, '#fff4e2', -1.75, 1.85, -1.74); box(1.14, 1.09, 0.07, '#a9dcea', -1.75, 1.85, -1.735, false);
  put(new SphereGeometry(0.17, 32, 32).scale(1, 1, 0.1), '#fff3c4', -1.5, 2.08, -1.7, false); box(0.05, 1.12, 0.08, '#fff4e2', -1.75, 1.85, -1.72); box(1.16, 0.05, 0.08, '#fff4e2', -1.75, 1.85, -1.72); box(1.42, 0.06, 0.16, '#fff4e2', -1.75, 1.2, -1.68);
  // shelf with books
  box(1.35, 0.05, 0.26, '#8a4b2d', 1.75, 1.5, -1.62); box(1.35, 0.05, 0.26, '#8a4b2d', 1.75, 2.02, -1.62);
  const books = ['#e63946', '#ffb703', '#2a9d8f', '#3a6ea5', '#f4845f', '#8e7dbe', '#e9d8a6'];
  for (let i = 0; i < 9; i++) box(0.06 + (i % 3) * 0.012, 0.26 + (i * 7 % 5) * 0.02, 0.17, books[i % 7], 1.2 + i * 0.079, 1.525 + (0.26 + (i * 7 % 5) * 0.02) / 2, -1.6);
  for (let i = 0; i < 6; i++) box(0.07, 0.24 + (i * 3 % 4) * 0.025, 0.17, books[(i * 3 + 2) % 7], 1.75 + i * 0.081, 2.045 + (0.24 + (i * 3 % 4) * 0.025) / 2, -1.6);
  put(new CylinderGeometry(0.07, 0.055, 0.12, 24), '#e07a5f', 1.35, 2.105, -1.6); put(new SphereGeometry(0.11, 24, 24), '#5a9e58', 1.35, 2.24, -1.6);
  // sofa
  const sofa = '#e9724c';
  box(2.1, 0.34, 0.75, sofa, 0, 0.3, -1.25); box(2.1, 0.62, 0.2, '#dc6540', 0, 0.68, -1.56); for (const s of [1, -1]) box(0.2, 0.55, 0.78, '#dc6540', s * 1.1, 0.38, -1.25);
  box(0.42, 0.4, 0.13, '#ffc857', -0.68, 0.67, -1.38).rotation.set(-0.2, 0.2, 0.12);
  // plant
  put(new CylinderGeometry(0.19, 0.14, 0.34, 28), '#fff0da', 2.75, 0.17, -1.2);
  for (let i = 0; i < 9; i++) { const a = i * 2.4, m = put(new SphereGeometry(1, 20, 20).scale(0.09, 0.42, 0.03).translate(0, 0.4, 0), i % 2 ? '#3f8f5b' : '#57ab6d', 2.75, 0.32, -1.2); m.rotation.set(Math.cos(a) * 0.55, a, Math.sin(a) * 0.5); }
  return g;
}

function park() {
  const { g, put, box } = kit();
  put(new PlaneGeometry(40, 16).rotateX(-Math.PI / 2), '#8cc56d', 0, 0, 0, false);
  put(new PlaneGeometry(40, 1.5).rotateX(-Math.PI / 2), '#f0d3a0', 0, 0.004, 0.1, false);
  // sky, sun, clouds and far hills
  put(new PlaneGeometry(40, 14), '#a9dcea', 0, 6, -7, false);
  put(new SphereGeometry(0.42, 32, 32).scale(1, 1, 0.1), '#fff3c4', -0.75, 2.7, -6.8, false);
  for (const [x, y, s] of [[-2.3, 2.75, 0.8], [1.5, 2.55, 0.9], [4.6, 2.9, 0.7]]) for (const [dx, r] of [[-0.42, 0.2], [0, 0.3], [0.42, 0.22]])
    put(new SphereGeometry(r * s, 24, 24).scale(1.35, 0.8, 0.2), '#fffaf0', x + dx * s, y, -6.7, false);
  for (const [x, w, h, c] of [[-4, 4.2, 1.7, '#79b764'], [0.8, 3.6, 1.25, '#6fae5e'], [5, 4, 1.8, '#79b764']] as const)
    put(new SphereGeometry(1, 40, 24).scale(w, h, 0.5), c, x, 0, -5.9, false);
  // trees
  for (const [x, z, s, c] of [[-2.35, -2.1, 1, '#4c9a5c'], [2.5, -2.4, 1.15, '#3f8f5b'], [-4.2, -3.4, 1.1, '#3f8f5b'], [4.5, -3.2, 0.95, '#57ab6d']] as const) {
    put(new CylinderGeometry(0.09 * s, 0.14 * s, 1.3 * s, 20), '#8a5a3c', x, 0.65 * s, z);
    for (const [dx, dy, r] of [[0, 1.75, 0.62], [-0.42, 1.45, 0.44], [0.42, 1.48, 0.46]]) put(new SphereGeometry(r * s, 32, 32), c, x + dx * s, dy * s, z);
  }
  // bench
  for (let i = 0; i < 3; i++) box(1.7, 0.035, 0.12, '#c9825a', 0, 0.46, -1.3 + i * 0.14);
  for (let i = 0; i < 2; i++) box(1.7, 0.12, 0.035, '#c9825a', 0, 0.66 + i * 0.16, -1.4);
  for (const s of [1, -1]) { box(0.05, 0.86, 0.05, '#44403c', s * 0.7, 0.43, -1.44); box(0.05, 0.45, 0.05, '#44403c', s * 0.7, 0.225, -1); }
  // flowers and bushes
  for (let i = 0; i < 16; i++) {
    const x = -4 + (i * 1.37) % 8, z = -0.95 - (i * 0.53) % 0.9;
    if (Math.abs(x) < 1) continue; // the bench
    put(new CylinderGeometry(0.006, 0.006, 0.12, 6), '#4c9a5c', x, 0.06, z); put(new SphereGeometry(0.032, 14, 14), ['#ff7a59', '#ffc857', '#fffaf0', '#8e7dbe'][i % 4], x, 0.135, z);
  }
  for (const [x, r] of [[-1.55, 0.26], [1.6, 0.3], [3.4, 0.34], [-3.3, 0.32]]) put(new SphereGeometry(r, 28, 28).scale(1.35, 0.9, 1), '#57ab6d', x, r * 0.55, -1.75);
  return g;
}

/** A room someone made: its floor, wall or sky, then every shape. */
export function madeRoom({ floor, wall, sky, light, shapes }: Room3D) {
  const { g, put } = kit();
  put(new PlaneGeometry(40, 16).rotateX(-Math.PI / 2), floor, 0, 0, 0, false);
  if (wall) { put(new BoxGeometry(40, 3.4, 0.1), wall, 0, 1.7, WALL_Z - 0.05, false); }
  else put(new PlaneGeometry(40, 14), sky!, 0, 6, -7, false);
  for (const { shape, color, size: [w, h, d], at: [x, y, z], turn, glow } of shapes) {
    const geo = shape === 'box' ? new BoxGeometry(w, h, d) : shape === 'softbox' ? new RoundedBoxGeometry(w, h, d, 4, Math.min(.08, Math.min(w, h, d) * .4)) : shape === 'ball' ? new SphereGeometry(0.5, 32, 24).scale(w, h, d)
      : (shape === 'cone' ? new CylinderGeometry(0, 0.5, 1, 32) : new CylinderGeometry(0.5, 0.5, 1, 32)).scale(w, h, d);
    const mesh: Mesh = put(geo, color, x, y + h / 2, z, !glow && y + h > 0.04);
    if (glow) mesh.material = new MeshBasicMaterial({ color });
    if (turn) mesh.rotation.set(...(turn.map(a => a * Math.PI / 180) as [number, number, number]));
  }
  g.userData.backdrop = wall ?? sky;
  g.userData.light = light;
  return g;
}

/** By room id (shared/people3d.ts ROOMS_3D). */
export const ROOMS: Record<string, () => Group> = { 'living-room': livingRoom, park };
