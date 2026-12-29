// One shared cartoon body, built from code. `makePerson` changes its size, face, hair and clothes. No downloaded models.
import {
  AmbientLight, BackSide, Bone, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, DataTexture, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshToonMaterial, NearestFilter, Object3D, Quaternion, RedFormat, Skeleton, SkinnedMesh, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { REST_FACE, type FaceWeights } from './feelings';
import type { Person } from '../../shared/people3d';

type V3 = [number, number, number];
type Weights = [string, number][];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------- Look: two flat tones and a thin line in a darker version of the same colour ----------
const tones = new DataTexture(new Uint8Array([0, 0, 255, 255]), 4, 1, RedFormat);
tones.minFilter = tones.magFilter = NearestFilter; tones.needsUpdate = true;
export const paint = (color: string, side = 0 as any) => new MeshToonMaterial({ color, gradientMap: tones, side });
function line(color: string, width = 0.0032) {
  const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(0.22), side: BackSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(5)};`); };
  m.customProgramCacheKey = () => `line${width}`;
  return m;
}

// ---------- Skeleton: VRM bone names, T-pose, facing +z ----------
function skeleton(shoulder: number) {
  const at: Record<string, [string | null, V3]> = {
    hips: [null, [0, 0.95, 0]], spine: ['hips', [0, 1.05, 0]], chest: ['spine', [0, 1.17, 0]], upperChest: ['chest', [0, 1.29, 0]], neck: ['upperChest', [0, 1.45, 0]], head: ['neck', [0, 1.53, 0.01]],
  };
  for (const [side, s] of [['left', 1], ['right', -1]] as const) {
    const y = 1.35, hand = shoulder + 0.51;
    at[side + 'Shoulder'] = ['upperChest', [s * 0.04, y, 0]];
    at[side + 'UpperArm'] = [side + 'Shoulder', [s * shoulder, y, 0]];
    at[side + 'LowerArm'] = [side + 'UpperArm', [s * (shoulder + 0.265), y, 0]];
    at[side + 'Hand'] = [side + 'LowerArm', [s * hand, y, 0]];
    FINGERS.forEach(([f, z, , len]) => ['Proximal', 'Intermediate', 'Distal'].forEach((j, k) => {
      at[side + f + j] = [k ? side + f + ['Proximal', 'Intermediate'][k - 1] : side + 'Hand', [s * (hand + 0.088 + len * [0, 0.42, 0.74][k]), y, z]];
    }));
    at[side + 'ThumbProximal'] = [side + 'Hand', [s * (hand + 0.03), y - 0.004, 0.03]];
    at[side + 'ThumbDistal'] = [side + 'ThumbProximal', [s * (hand + 0.058), y - 0.004, 0.058]];
    at[side + 'UpperLeg'] = ['hips', [s * 0.088, 0.9, 0]];
    at[side + 'LowerLeg'] = [side + 'UpperLeg', [s * 0.092, 0.49, 0.005]];
    at[side + 'Foot'] = [side + 'LowerLeg', [s * 0.094, 0.085, -0.01]];
  }
  const bones: Record<string, Bone> = {};
  for (const [name, [parent, p]] of Object.entries(at)) {
    const b = bones[name] = new Bone(); b.name = name;
    const q = parent ? at[parent][1] : [0, 0, 0];
    b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (parent) bones[parent].add(b);
  }
  return { bones, at: (n: string) => at[n][1] };
}
/** name, z on the palm, radius, length */
const FINGERS: [string, number, number, number][] = [['Index', 0.03, 0.0125, 0.074], ['Middle', 0.0095, 0.013, 0.082], ['Ring', -0.011, 0.0125, 0.075], ['Little', -0.03, 0.011, 0.06]];

// ---------- Tubes: rings along an axis, rounded ends ----------
interface Ring { at: number; a: number; b: number; y?: number; z?: number; box?: number }
/** A smooth curve from q to r. */
const cr = (p: number, q: number, r: number, s: number, t: number) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
/** axis x: a = up/down, b = front/back. axis y: a = left/right, b = front/back. axis z: a = left/right, b = up/down. y/z shift the middle. */
function tube(axis: 'x' | 'y' | 'z', rings: Ring[], weights: (p: number) => Weights, names: string[], mid: V3 = [0, 0, 0], caps = [true, true], N = 28): BufferGeometry {
  const rs: Ring[] = [], K = 5;
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K; k++) {
    const [p, q, r, s] = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(rings.length - 1, i + 2)]], t = k / K;
    const f = (g: (r: Ring) => number) => cr(g(p), g(q), g(r), g(s), t);
    rs.push({ at: mix(q.at, r.at, t), a: Math.max(0.001, f((x) => x.a)), b: Math.max(0.001, f((x) => x.b)), y: f((x) => x.y ?? 0), z: f((x) => x.z ?? 0), box: mix(q.box ?? 2, r.box ?? 2, t) });
  }
  rs.push({ y: 0, z: 0, box: 2, ...rings[rings.length - 1] });
  const dome = (r: Ring, dir: number) => [0.35, 0.65, 0.87, 0.97].map((u) => ({ ...r, at: r.at + dir * u * Math.min(r.a, r.b), a: r.a * Math.sqrt(1 - u * u), b: r.b * Math.sqrt(1 - u * u) }));
  const sign = Math.sign(rs[rs.length - 1].at - rs[0].at);
  if (caps[0]) rs.unshift(...dome(rs[0], -sign).reverse());
  if (caps[1]) rs.push(...dome(rs[rs.length - 1], sign));
  const pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [];
  const put = (p: number, u: number, v: number, r: Ring) => {
    pos.push(...(axis === 'x' ? [p, mid[1] + (r.y ?? 0) + u, mid[2] + (r.z ?? 0) + v] : axis === 'y' ? [mid[0] + (r.y ?? 0) + u, p, mid[2] + (r.z ?? 0) + v] : [mid[0] + u, mid[1] + (r.y ?? 0) + v, p]));
    const w = weights(p).filter((x) => x[1] > 1e-4).slice(0, 4);
    for (let k = 0; k < 4; k++) { si.push(w[k] ? names.indexOf(w[k][0]) : 0); sw.push(w[k]?.[1] ?? 0); }
  };
  for (const r of rs) for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2, e = 2 / (r.box ?? 2), c = Math.cos(t), s = Math.sin(t);
    put(r.at, r.a * Math.sign(c) * Math.abs(c) ** e, r.b * Math.sign(s) * Math.abs(s) ** e, r);
  }
  for (let i = 0; i < rs.length - 1; i++) for (let k = 0; k < N; k++) { const a = i * N + k, b = i * N + (k + 1) % N; idx.push(a, b, a + N, b, b + N, a + N); }
  for (const [i, flip] of [[0, true], [rs.length - 1, false]] as const) { const c = pos.length / 3; put(rs[i].at, 0, 0, rs[i]); for (let k = 0; k < N; k++) idx.push(c, ...(flip ? [i * N + (k + 1) % N, i * N + k] : [i * N + k, i * N + (k + 1) % N])); }
  return finish(pos, idx, si, sw);
}
function finish(pos: number[], idx: number[], si?: number[], sw?: number[], closed = true) {
  if (closed) { // make every face look outwards
    let vol = 0; const v = (i: number) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    for (let i = 0; i < idx.length; i += 3) vol += v(idx[i]).dot(v(idx[i + 1]).cross(v(idx[i + 2])));
    if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  if (si && sw) { g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(si), 4)); g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(sw), 4)); }
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const ball = (rx: number, ry: number, rz: number, n = 28) => new SphereGeometry(1, n, n).scale(rx, ry, rz);

export interface Actor { root: Group; bones: Record<string, Bone>; hips: Vector3; face: (w: FaceWeights) => void; headY: number }

export function makePerson(p: Person): Actor {
  const root = new Group(), heavy = Math.max(0, p.build), thin = Math.max(0, -p.build), B = p.build;
  const skin = p.skin, topC = p.top.color, under = p.top.under ?? '#f8f3e6', legsC = p.legs ?? (p.cat ? skin : '#3d3b47');
  const loose = p.top.kind === 'hoodie' || p.top.kind === 'sweater' ? 0.014 : p.top.kind === 'jacket' ? 0.01 : 0.004;
  const shoulder = 0.176 + 0.034 * heavy - 0.016 * thin;
  const { bones, at } = skeleton(shoulder), names = Object.keys(bones);
  root.add(bones.hips); root.updateMatrixWorld(true);
  const rig = new Skeleton(Object.values(bones));
  const add = (g: BufferGeometry, color: string, outline = true, parent?: Object3D, side?: any) => {
    const mk = (m: any) => { const x = parent ? new Mesh(g, m) : new SkinnedMesh(g, m); if (!parent) { root.add(x); (x as SkinnedMesh).bind(rig); } else parent.add(x); x.frustumCulled = false; return x; };
    const x = mk(paint(color, side)); x.castShadow = x.receiveShadow = true;
    if (outline) mk(line(color));
    return x;
  };

  // ---------- Torso ----------
  const spine = (y: number): Weights => {
    const s: [string, number][] = [['hips', 0.95], ['spine', 1.06], ['chest', 1.18], ['upperChest', 1.3]];
    if (y <= s[0][1]) return [['hips', 1]];
    for (let i = 0; i < 3; i++) if (y < s[i + 1][1]) { const t = (y - s[i][1]) / (s[i + 1][1] - s[i][1]); return [[s[i][0], 1 - t], [s[i + 1][0], t]]; }
    return [['upperChest', 1]];
  };
  const wide = 0.062 * heavy - 0.024 * thin, belly = 0.15 * heavy, deep = 0.045 * heavy - 0.018 * thin;
  const T = (y: number, a: number, b: number, z = 0, w = 1): Ring => ({ at: y, a: a + wide * w + loose, b: b + deep * w + loose * 0.8 + belly * 0.5 * z, z: belly * 0.5 * z, box: 2.35 });
  const torso = [T(0.83, 0.168, 0.122, 0.5), T(0.93, 0.16, 0.12, 0.9, 1.2), T(1.04, 0.144, 0.111, 1, 1.45), T(1.15, 0.152, 0.114, 0.7, 1.25), T(1.26, 0.172, 0.12, 0.25, 0.85), T(1.335, 0.186, 0.11, 0, 0.6), T(1.385, 0.176, 0.092, 0, 0.45), T(1.418, 0.132, 0.078, 0, 0.3), T(1.452, 0.07, 0.064, 0, 0.18)];
  add(tube('y', torso, spine, names, [0, 0, 0], [false, false], 40), p.top.kind === 'overalls' ? under : topC);
  if (p.top.kind === 'overalls') add(tube('y', [0.826, 0.9, 0.985].map((y, i) => { const g = [torso[0], torso[1], T(0.985, 0.152, 0.116, 0.95)][i]; return { ...g, at: y, a: g.a + 0.005, b: g.b + 0.005 }; }), spine, names, [0, 0, 0], [false, false], 40), topC);
  const ringAt = (y: number) => { let i = 0; while (i < torso.length - 2 && torso[i + 1].at < y) i++; const t = clamp((y - torso[i].at) / (torso[i + 1].at - torso[i].at)), f = (g: (r: Ring) => number) => cr(g(torso[Math.max(0, i - 1)]), g(torso[i]), g(torso[i + 1]), g(torso[Math.min(torso.length - 1, i + 2)]), t); return { a: f((r) => r.a), b: f((r) => r.b), z: f((r) => r.z!) }; };
  /** A flat piece of cloth lying on the front of the torso. `edge(v)` gives its left and right edge at height v. */
  const patch = (y0: number, y1: number, edge: (v: number) => [number, number], color: string, lift = 0.006, outline = false) => {
    const pos: number[] = [], idx: number[] = [], si: number[] = [], sw: number[] = [], M = 14, H = 16;
    for (let i = 0; i <= H; i++) for (let k = 0; k <= M; k++) {
      const v = i / H, y = mix(y0, y1, v), [l, r] = edge(v), x = mix(l, r, k / M), g = ringAt(y);
      pos.push(x, y, g.z + g.b * Math.max(0, 1 - Math.abs(x / g.a) ** 2.35) ** (1 / 2.35) + lift);
      const w = spine(y); for (let j = 0; j < 4; j++) { si.push(w[j] ? names.indexOf(w[j][0]) : 0); sw.push(w[j]?.[1] ?? 0); }
    }
    for (let i = 0; i < H; i++) for (let k = 0; k < M; k++) { const a = i * (M + 1) + k; idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
    add(finish(pos, idx, si, sw, false), color, outline, undefined, DoubleSide);
  };
  const lapel = () => dark(topC, new Color(topC).getHSL({ h: 0, s: 0, l: 0 }).l > 0.25 ? 0.75 : 1.6);
  const dark = (c: string, k = 0.72) => '#' + new Color(c).multiplyScalar(k).getHexString();

  // ---------- Hips, legs and shoes: the same for everyone, only thicker or thinner ----------
  const pants = p.top.kind === 'overalls' ? topC : legsC;
  add(tube('y', [T(0.82, 0.135, 0.095, 0.2), T(0.88, 0.145, 0.105, 0.4), T(0.96, 0.13, 0.095, 0.4)], () => [['hips', 1]], names), pants);
  const legR = 1 + 0.38 * heavy - 0.17 * thin;
  for (const [side, s] of [['left', 1], ['right', -1]] as const) {
    const knee = 0.49;
    add(tube('y', [{ at: 0.84, a: 0.074 * legR, b: 0.09 * legR }, { at: 0.7, a: 0.075 * legR, b: 0.083 * legR }, { at: 0.49, a: 0.062 * legR, b: 0.066 * legR }, { at: 0.3, a: 0.058 * legR, b: 0.061 * legR }, { at: 0.085, a: 0.056 * legR, b: 0.058 * legR }],
      (y) => { const t = smooth(knee + 0.07, knee - 0.07, y); return [[side + 'UpperLeg', 1 - t], [side + 'LowerLeg', t]]; }, names, [s * 0.091, 0, 0], [true, false]), pants);
    const [fx] = at(side + 'Foot'), shoe = p.cat ? skin : '#33272a';
    add(tube('z', [{ at: -0.045, a: 0.044, b: 0.05, y: 0.012 }, { at: 0.02, a: 0.047, b: 0.05, y: 0.012 }, { at: 0.09, a: 0.052, b: 0.034, y: -0.002 }, { at: 0.13, a: 0.047, b: 0.029, y: -0.007 }], () => [[side + 'Foot', 1]], names, [fx, 0.05, 0]), shoe);
    if (!p.cat) add(tube('z', [{ at: -0.055, a: 0.046, b: 0.012 }, { at: 0.03, a: 0.05, b: 0.012 }, { at: 0.135, a: 0.05, b: 0.012 }], () => [[side + 'Foot', 1]], names, [fx, 0.012, 0]), '#f3ead9');

    // ---------- Arms and hands: the same for everyone ----------
    const armR = 1 + 0.42 * heavy - 0.2 * thin, el = shoulder + 0.265, wr = shoulder + 0.51, Y = at(side + 'UpperArm')[1];
    const armW = (x: number): Weights => { const q = Math.abs(x), t = smooth(el - 0.055, el + 0.055, q); return [[side + 'UpperArm', 1 - t], [side + 'LowerArm', t]]; };
    const long = p.top.kind !== 'tshirt', sleeve = p.top.kind === 'overalls' ? under : topC, L = loose * 0.9;
    add(tube('x', [[shoulder + 0.02, 0.043], [el - 0.06, 0.038], [el, 0.035], [el + 0.09, 0.034], [wr - 0.03, 0.026], [wr + 0.01, 0.025]].map(([x, r]) => ({ at: s * x, a: r * mix(1, armR, 0.8), b: r * mix(1, armR, 0.8) })), armW, names, [0, Y, 0]), skin);
    add(tube('x', (long ? [[shoulder, 0.05], [shoulder + 0.12, 0.048], [el, 0.045], [el + 0.1, 0.043], [wr - 0.045, 0.038], [wr - 0.02, 0.034]] : [[shoulder, 0.05], [shoulder + 0.09, 0.052], [shoulder + 0.17, 0.055]]).map(([x, r]) => ({ at: s * x, a: r * armR + L, b: r * armR + L })), armW, names, [0, Y, 0], [true, false]), sleeve);
    const H = () => [[side + 'Hand', 1]] as Weights;
    add(tube('x', [{ at: s * (wr + 0.005), a: 0.022, b: 0.026 }, { at: s * (wr + 0.045), a: 0.0215, b: 0.039 }, { at: s * (wr + 0.085), a: 0.018, b: 0.042 }], H, names, [0, Y, 0]), skin);
    for (const [f, z, r, len] of FINGERS) {
      const a = wr + 0.088, j1 = a + len * 0.42, j2 = a + len * 0.74;
      add(tube('x', [a - 0.01, a + len * 0.2, j1, j2, a + len].map((x, i) => ({ at: s * x, a: r * (i > 3 ? 0.88 : 1), b: r * (i > 3 ? 0.88 : 1) })), (x) => {
        const q = Math.abs(x), t1 = smooth(j1 - 0.008, j1 + 0.008, q), t2 = smooth(j2 - 0.007, j2 + 0.007, q);
        return [[side + f + 'Proximal', 1 - t1], [side + f + 'Intermediate', t1 * (1 - t2)], [side + f + 'Distal', t2]];
      }, names, [0, Y, z], [true, true], 14), skin);
    }
    const th = bones[side + 'ThumbProximal'], tg = new CapsuleGeometry(0.0145, 0.052, 6, 14).rotateX(Math.PI / 2).translate(0, 0, 0.022).rotateY(s * 0.75);
    add(tg, skin, true, th);
  }

  // ---------- Neck and clothes ----------
  const nr = 0.05 + 0.014 * heavy - 0.006 * thin;
  add(tube('y', [{ at: 1.4, a: nr * 1.12, b: nr * 1.1 }, { at: 1.47, a: nr, b: nr }, { at: 1.58, a: nr, b: nr, z: 0.008 }], (y) => { const t = smooth(1.45, 1.54, y); return [['neck', 1 - t], ['head', t]]; }, names), skin);
  const uc = bones.upperChest, ucY = at('upperChest')[1];
  const onChest = (g: BufferGeometry) => g.translate(0, -ucY, 0);
  const collar = (r: number, thick: number, y: number, color: string, tilt = 0.28) => add(onChest(new TorusGeometry(r, thick, 14, 40).rotateX(Math.PI / 2 + tilt).scale(1.08, 1, 1).translate(0, y, 0.004)), color, true, uc);
  if (p.top.kind === 'tshirt' || p.top.kind === 'overalls') collar(nr * 1.45, 0.0085, 1.437, dark(p.top.kind === 'overalls' ? under : topC, 0.8));
  if (p.top.kind === 'sweater') collar(nr * 1.32, 0.016, 1.452, topC, 0.12);
  if (p.top.kind === 'hoodie') {
    add(onChest(ball(0.115 + wide * 0.5, 0.062, 0.075).rotateX(-0.35).translate(0, 1.43, -0.085 - deep)), topC, true, uc);
    collar(nr * 1.6, 0.021, 1.437, topC, 0.36);
    for (const s of [1, -1]) patch(1.27, 1.375, (v) => [s * mix(0.036, 0.034, v) - 0.0035, s * mix(0.036, 0.034, v) + 0.0035], '#fbf1df', 0.011);
    patch(0.93, 1.07, (v) => [-mix(0.105, 0.07, v), mix(0.105, 0.07, v)], dark(topC, 0.82), 0.004);
  }
  if (p.top.kind === 'jacket') {
    patch(0.85, 1.43, (v) => [-mix(0.03, 0.055, v), mix(0.03, 0.055, v)], under, 0.004);
    for (const s of [1, -1]) patch(1.2, 1.425, (v) => { const o = s * mix(0.04, 0.056, v), w = s * 0.055 * Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.05)); return s > 0 ? [o, o + w] : [o + w, o]; }, lapel(), 0.012, true);
    collar(nr * 1.5, 0.013, 1.445, lapel(), 0.3);
  }
  if (p.top.kind === 'overalls') {
    patch(0.95, 1.24, (v) => { const w = 0.088; return [-w, w]; }, topC, 0.007);
    for (const s of [1, -1]) patch(1.22, 1.405, (v) => { const x = s * mix(0.072, 0.088, v); return [x - 0.015, x + 0.015]; }, topC, 0.008);
    for (const s of [1, -1]) { const g = ringAt(1.21); add(onChest(ball(0.01, 0.01, 0.005).translate(s * 0.072, 1.21, g.z + g.b + 0.004)), '#f2c14e', true, uc); }
  }
  if (p.extras?.includes('headphones')) {
    add(onChest(new TorusGeometry(0.098, 0.011, 12, 40).rotateX(Math.PI / 2 + 0.3).translate(0, 1.458, 0.005)), '#2c2b30', true, uc);
    for (const s of [1, -1]) add(onChest(ball(0.036, 0.042, 0.02).rotateX(-0.3).translate(s * 0.078, 1.412, 0.118 + deep)), '#9aa0a8', true, uc);
  }

  // ---------- Head ----------
  const head = new Group(); head.position.y = 0.122; head.scale.setScalar(1.09); bones.head.add(head);
  const cat = !!p.cat, w = (cat ? 0.142 : 0.118) + 0.021 * heavy - 0.008 * thin, h = cat ? 0.135 : 0.152 + 0.006 * thin, d = 0.128 + 0.008 * heavy, jaw = cat ? 0.12 : 0.3 - 0.2 * heavy + 0.08 * thin;
  const shape = (x: number, y: number, z: number, grow = 0): V3 => { const t = Math.max(0, -y), n = 1 - jaw * t * t; return [(w + grow) * x * n, (h + grow) * y, (d + grow) * z * (1 - 0.12 * t * t)]; };
  const front = (x: number, y: number) => { const v = clamp(y / h, -0.98, 0.98), t = Math.max(0, -v), u = x / (w * (1 - jaw * t * t)); return d * Math.sqrt(Math.max(0, 1 - u * u - v * v)) * (1 - 0.12 * t * t); };
  /** The head's own shape, pushed out where `grow` is positive and hidden inside where it is negative. */
  const shell = (grow: (x: number, y: number, z: number) => number, n = 56) => {
    const g = new SphereGeometry(1, n, n), q = g.attributes.position as BufferAttribute;
    for (let i = 0; i < q.count; i++) { const v = new Vector3().fromBufferAttribute(q, i); q.setXYZ(i, ...shape(v.x, v.y, v.z, grow(v.x, v.y, v.z))); }
    const flat = g.clone(); flat.computeVertexNormals();
    return flat;
  };
  add(shell(() => 0), skin, true, head);
  const hairC = p.hair.color, ink = '#2a2024';

  if (!cat) for (const s of [1, -1]) add(ball(0.016, 0.031, 0.021).rotateY(s * 0.3).translate(s * (w + 0.004), -0.012, -0.006), skin, true, head);

  // ---------- Hair ----------
  const place = (g: BufferGeometry, az: number, el: number, out: number, color = hairC) => { // az 0 = front, el up
    const dir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const m = add(g, color, true, head); return { m, dir, base: new Vector3(...shape(dir.x, dir.y, dir.z, out)) };
  };
  const st = p.hair.style;
  if (st !== 'bald' && !cat) {
    const side = st === 'short' || st === 'spiky' || st === 'curly' ? -0.08 : st === 'bun' ? 0.02 : -0.2;
    const cut = (x: number, y: number, z: number) => { // positive above the hairline
      const f = smooth(-0.15, 0.75, z), part = st === 'short' || st === 'bob' || st === 'long' ? 0.12 * x : 0;
      return y - mix(z < -0.2 ? -0.62 : side, 0.56 + part, f);
    };
    const thick = st === 'curly' ? 0.012 : st === 'spiky' ? 0.016 : 0.019;
    add(shell((x, y, z) => mix(-0.012, thick, smooth(-0.05, 0.07, cut(x, y, z)))), hairC, true, head);
    const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    if (st === 'curly' || st === 'bun') {
      const count = st === 'curly' ? 78 : 46, r0 = st === 'curly' ? 0.031 : 0.024;
      for (let i = 0; i < count; i++) {
        const y = 1 - (i + 0.5) / count * 1.5, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), x = r * Math.sin(a), z = r * Math.cos(a);
        if (cut(x, y, z) < 0.03) continue;
        const o = shape(x, y, z, st === 'curly' ? 0.016 : 0.008), q = r0 * (0.85 + 0.35 * rnd(i));
        add(ball(q, q, q, 14).translate(...o), hairC, true, head);
      }
      if (st === 'bun') for (let i = 0; i < 9; i++) { const a = i * 2.4, k = i ? 0.03 : 0; add(ball(0.036, 0.036, 0.036, 16).translate(Math.sin(a) * k, 0.158 + Math.cos(a) * k * 0.8 + 0.01, -0.075 + Math.sin(a * 1.7) * 0.02), hairC, true, head); }
    }
    if (st === 'spiky') {
      const rows: [number, number, number, number][] = [[1.3, 5, 0.06, 1], [0.95, 9, 0.068, 1], [0.58, 10, 0.06, 1]];
      for (const [el, n, len, lean] of rows) for (let k = 0; k < n; k++) {
        const az = (k + 0.5 * (n % 2)) / n * Math.PI * 2; if (cut(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)) < 0.02) continue;
        const { m, dir, base } = place(new ConeGeometry(0.041, len * (1.3 + 0.5 * rnd(k + el * 9)), 16).scale(1, 1, 0.7).translate(0, len * 0.36, 0), az, el, 0.0, hairC);
        const aim = dir.clone().multiplyScalar(0.75).add(new Vector3(-0.85 * lean, 0.42 + 0.3 * rnd(k * 3 + el), 0.3 * lean)).normalize();
        head.children.slice(-2).forEach((o) => { o.position.copy(base); o.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), aim)); });
      }
    }
    if (st === 'short' || st === 'bob' || st === 'long' || st === 'ponytail') { // a swept fringe
      const n = 5;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), x = mix(0.05, -0.088, u) * (w / 0.118), y = mix(0.105, 0.072, u * u), z = front(x, Math.min(y, h * 0.9)) + 0.006;
        add(ball(0.036, 0.023, 0.017).rotateZ(mix(-0.1, 0.75, u)).rotateY(x * 5).translate(x, y, z), hairC, true, head);
      }
    }
    if (st === 'bob' || st === 'long') {
      const end = st === 'bob' ? -0.165 : -0.33;
      const g = tube('y', [{ at: 0.06, a: w + 0.018, b: d + 0.006, z: -0.022 }, { at: -0.04, a: w + 0.026, b: d - 0.02, z: -0.052 }, { at: (end - 0.04) / 2, a: w + 0.028, b: d - 0.05, z: -0.074 }, { at: end, a: w + (st === 'bob' ? 0.014 : 0), b: 0.045, z: -0.085 }], () => [], names);
      add(g, hairC, true, head);
      for (const s of [1, -1]) add(tube('y', [{ at: 0.075, a: 0.02, b: 0.032 }, { at: -0.03, a: 0.021, b: 0.036 }, { at: st === 'bob' ? -0.12 : -0.23, a: 0.017, b: 0.026 }], () => [], names, [s * (w + 0.004), 0, 0.03]), hairC, true, head);
    }
    if (st === 'ponytail') {
      add(new TorusGeometry(0.024, 0.009, 10, 24).rotateX(0.7).translate(0.0, 0.115, -0.125), '#2c2b30', true, head);
      for (const [x, tilt, len] of [[0, 0, 0.2], [0.035, 0.35, 0.16], [-0.035, -0.35, 0.16], [0.012, 0.7, 0.11]] as const)
        add(ball(0.034, len / 2, 0.03, 20).translate(0, -len / 2, 0).rotateX(0.55).rotateZ(tilt).translate(x * 0.4, 0.135, -0.135), hairC, true, head);
      for (const s of [1, -1]) add(ball(0.012, 0.055, 0.014).rotateZ(s * 0.1).translate(s * (w - 0.002), -0.01, 0.052), hairC, true, head);
    }
  }
  if (cat) {
    for (const s of [1, -1]) {
      const ear = (r: number, len: number, z: number, c: string) => add(new ConeGeometry(r, len, 24).scale(1, 1, 0.45).rotateZ(-s * 0.32).translate(s * 0.085, 0.142, z), c, c === skin, head);
      ear(0.052, 0.105, 0, skin); ear(0.033, 0.07, 0.014, '#f28f8f');
    }
    add(shell((x, y, z) => mix(-0.01, 0.006, smooth(0, 0.05, 1 - Math.hypot(x / 0.72, (y + 0.52) / 0.4) - (z < 0 ? 2 : 0))), 180), p.cat!.light, false, head);
    if (st === 'spiky') for (const [x, len] of [[-0.03, 0.05], [0, 0.066], [0.03, 0.05]]) add(new ConeGeometry(0.02, len, 14).translate(x, 0.142, 0.03), hairC, true, head);
    else for (const x of [-0.035, 0, 0.035]) add(ball(0.0085, 0.028, 0.008).rotateX(-0.75).translate(x, 0.108, front(x, 0.108) + 0.001), hairC, false, head);
    const tail = tube('y', [{ at: 0, a: 0.026, b: 0.026 }, { at: 0.12, a: 0.03, b: 0.03, z: -0.09 }, { at: 0.26, a: 0.03, b: 0.03, z: -0.12 }, { at: 0.36, a: 0.024, b: 0.024, z: -0.08 }], () => [], names);
    const g = new Group(); g.position.set(0.02, -0.03, -0.12); g.rotation.set(-0.2, 0, -0.75); bones.hips.add(g); add(tail, skin, true, g);
  }

  // ---------- Beard, glasses and extras ----------
  const beardLift = p.beard === 'full' ? 0.019 : p.beard === 'short' ? 0.007 : cat ? 0.009 : 0;
  if (p.beard === 'full') add(shell((x, y, z) => {
    const cheek = -0.2 - 0.12 * smooth(0.55, 0.95, z) + 0.3 * smooth(0.5, 0.1, z);
    return z < -0.12 ? -0.01 : mix(-0.01, 0.017 + 0.012 * smooth(-0.6, -0.95, y), smooth(-0.03, 0.05, cheek - y));
  }), hairC, true, head);
  // Trimmed close along the jaw, with skin showing on the cheeks and around the mouth.
  if (p.beard === 'short') add(shell((x, y, z) => {
    const cheek = mix(0.02, -0.46, smooth(0.12, 0.6, z)), mouth = (Math.hypot(x / 0.36, (y + 0.52) / 0.17) - 1) * 0.17;
    return z < -0.05 ? -0.01 : mix(-0.008, 0.006, smooth(-0.02, 0.03, z > 0 ? Math.min(cheek - y, mouth) : cheek - y));
  }, 140), hairC, true, head);
  if (p.beard === 'short') for (const s of [1, -1]) add(ball(0.027, 0.0065, 0.006).rotateZ(-s * 0.3).rotateY(s * 0.25).translate(s * 0.022, -0.056, front(0.022, -0.056) + 0.003), hairC, true, head);
  else if (p.beard) for (const s of [1, -1]) add(ball(0.031, 0.0115, 0.012).rotateZ(-s * 0.22).rotateY(s * 0.25).translate(s * 0.024, -0.052, front(0.024, -0.052) + 0.007), hairC, true, head);
  const eyeX = cat ? 0.054 : 0.045 + 0.004 * heavy, eyeY = cat ? 0.012 : 0.008;
  if (p.glasses) {
    const z = front(eyeX, eyeY) + 0.021;
    for (const s of [1, -1]) {
      add(new TorusGeometry(0.034, 0.0038, 10, 40).rotateY(s * 0.2).translate(s * (eyeX + 0.002), eyeY - 0.002, z), ink, false, head);
      add(new CapsuleGeometry(0.0032, 0.1, 4, 8).rotateX(Math.PI / 2).rotateY(s * -0.12).translate(s * (w + 0.001), eyeY + 0.002, z - 0.075), ink, false, head);
    }
    add(new CapsuleGeometry(0.0034, 0.018, 4, 8).rotateZ(Math.PI / 2).translate(0, eyeY + 0.004, z + 0.007), ink, false, head);
  }
  if (p.extras?.includes('goggles')) {
    add(new TorusGeometry(1, 0.07, 10, 48).scale(w * 0.8 + 0.017, d * 0.86 + 0.02, 0.12).rotateX(Math.PI / 2 - 0.38).translate(0, 0.082, -0.004), '#2c2b30', true, head);
    for (const s of [1, -1]) { const g = new Group(); g.position.set(s * 0.037, 0.113, front(0.037, 0.113) + 0.034); g.rotation.set(-0.5, s * 0.25, 0); head.add(g); add(ball(0.031, 0.023, 0.014), '#2c2b30', true, g); add(ball(0.024, 0.017, 0.007).translate(0, 0, 0.0105), '#8fd3e8', false, g); }
  }
  if (p.extras?.includes('plaster')) { const g = new Group(); g.position.set(0.066, -0.048, front(0.066, -0.048) + 0.002); g.rotation.set(0.15, 0.62, 0.6); head.add(g); add(new CapsuleGeometry(0.0085, 0.022, 4, 10).scale(1, 1, 0.3), '#fbead0', true, g); }

  // ---------- Face: grown-up, so smaller eyes, a real nose and room below the mouth ----------
  if (cat) add(ball(0.013, 0.0095, 0.009).translate(0, -0.03, front(0, -0.03) + 0.008), ink, false, head);
  else add(ball(0.0135 + 0.003 * heavy, 0.0175, 0.0175).rotateX(-0.25).translate(0, -0.029, front(0, -0.029) + 0.006), skin, true, head);
  const flat = (c: string) => new MeshBasicMaterial({ color: c, side: DoubleSide });
  const eyes = [1, -1].map((s) => {
    const g = new Group(); g.position.set(s * eyeX, eyeY, front(eyeX, eyeY) - 0.001); g.rotation.set(-0.04, s * 0.36, 0); head.add(g);
    const open = new Group(); g.add(open);
    open.add(new Mesh(ball(0.022, 0.0235, 0.0078), flat('#fffdf8')));
    const pupil = new Mesh(ball(0.0118, 0.0144, 0.004), flat(ink)); pupil.position.set(-s * 0.003, -0.001, 0.0062); open.add(pupil);
    const glint = new Mesh(ball(0.0034, 0.0038, 0.002, 12), flat('#ffffff')); glint.position.set(0.0025, 0.005, 0.0098); open.add(glint);
    const lash = new Mesh(new TorusGeometry(0.0234, 0.003, 8, 24, Math.PI * 0.84).rotateZ(Math.PI * 0.08).scale(1.03, 1.0, 1), flat(ink)); lash.position.z = 0.0045; g.add(lash);
    const brow = new Mesh(new CapsuleGeometry(0.0048, 0.03, 5, 12).rotateZ(Math.PI / 2), flat(cat ? '#5a3626' : p.hair.color === '#fff0d0' ? '#a98a55' : dark(hairC, 0.8)));
    const by = eyeY + 0.041; brow.position.set(s * (eyeX + 0.002), by, front(eyeX, by) + 0.003); brow.rotation.y = s * 0.36; head.add(brow);
    const cheek = (x: number, y: number, color: string, radius: V3) => {
      const m = new Mesh(ball(...radius), flat(color));
      m.position.set(s * x, y, front(x, y) + .002 + beardLift * .7);
      m.rotation.set(.26, s * .55, 0);
      head.add(m);
      return m;
    };
    const flush = cheek(eyeX + .02, -.034, '#e58476', [.021, .009, .004]);
    const tear = cheek(eyeX, -.034, '#8ddaff', [.0075, .020, .006]);
    return { s, open, lash, brow, by, pupil, glint, flush, tear };
  });
  const mouthY = cat ? -0.056 : -0.079, U = 22;
  const strip = (c: string) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array((U + 1) * 6), 3)); const idx: number[] = []; for (let i = 0; i < U; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); const m = new Mesh(g, flat(c)); m.frustumCulled = false; head.add(m); return m; };
  const lips = strip(ink), inside = strip('#7d2b31'), tongue = strip('#e27d76'), teeth = strip('#fffaf0');
  const face = (f: FaceWeights) => {
    const smile = clamp(f.smile) - f.sad * 0.9 - f.angry * 0.5, blink = clamp(f.blink), wink = clamp(f.blinkRight);
    const o = clamp(f.jaw + f.aa + f.oh * 0.85 + f.ou * 0.4 + f.ih * 0.4 + f.ee * 0.45), W = 0.031 * clamp(1 + 0.2 * Math.max(0, smile) + 0.12 * f.ee - 0.42 * f.ou - 0.26 * f.oh - .49 * f.purse, 0.45, 1.3), H = 0.033 * o;
    const draw = (m: Mesh, lo: (k: number) => number, hi: (k: number) => number, lift: number, wide = 1) => {
      const q = m.geometry.attributes.position as BufferAttribute;
      for (let i = 0; i <= U; i++) { const u = (i / U) * 2 - 1, k = Math.sqrt(Math.max(0, 1 - u * u)), x = u * W * wide, mid = mouthY + .011 * f.slant * u + (smile * 0.011) * (u * u - 0.45) * 1.6; for (const [j, y] of [[0, mid + hi(k)], [1, mid + lo(k)]] as const) q.setXYZ(i * 2 + j, x, y, front(x, y) + beardLift + lift); }
      q.needsUpdate = true;
    };
    draw(lips, (k) => -H * k - 0.0022 * (0.35 + 0.65 * k), (k) => H * 0.22 * k + 0.0022 * (0.35 + 0.65 * k), 0.0035, 1.05);
    draw(inside, (k) => -H * k, (k) => H * 0.22 * k, 0.0042, 0.97);
    draw(tongue, (k) => -H * k * 0.97, (k) => Math.max(-H * k, -H * (0.98 - 0.42 * k)), 0.0048, 0.8);
    draw(teeth, (k) => H * 0.2 * k - Math.min(0.0065, H * 0.3) * k, (k) => H * 0.2 * k, 0.0049, 0.86);
    inside.visible = tongue.visible = teeth.visible = H > 0.003;
    for (const e of eyes) {
      const shut = clamp(blink + (e.s < 0 ? wink : 0) + f.relaxed * 0.5), openness = Math.max(0.02, (1 - shut) * (1 + 0.16 * f.surprised - 0.1 * Math.max(0, smile)));
      e.open.scale.y = openness; e.open.visible = openness > 0.06; e.lash.scale.y = mix(openness, -0.32, smooth(0.55, 1, shut)); e.lash.position.y = mix(0, -0.003, shut);
      e.pupil.position.x = -e.s * .003 + clamp(f.gazeX, -1, 1) * .007;
      e.pupil.position.y = -.001 + clamp(f.gazeY, -1, 1) * .008;
      e.glint.position.set(e.pupil.position.x + .004, e.pupil.position.y + .006, .0098);
      e.flush.visible = f.flush > .01;
      e.flush.scale.setScalar(f.flush);
      e.tear.visible = f.tears > .01;
      e.tear.scale.setScalar(f.tears);
      e.brow.position.y = e.by + .011 * (f.brow + e.s * f.arch) + 0.011 * f.surprised + 0.004 * Math.max(0, smile) - 0.006 * f.angry - 0.003 * shut;
      e.brow.rotation.z = -e.s * (-0.07 + 0.42 * f.sad - 0.34 * f.angry) + .19 * f.arch;
      e.brow.position.z = front(eyeX, e.brow.position.y) + .003;
    }
  };
  face(REST_FACE);
  root.scale.setScalar(p.height);
  return { root, bones, hips: bones.hips.position.clone(), face, headY: 1.68 * (p.height) };
}
export const softLight = () => new AmbientLight(new Color(0.6, 0.47, 0.47), Math.PI);
