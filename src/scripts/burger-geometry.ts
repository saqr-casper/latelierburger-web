import * as THREE from 'three';

/**
 * "L'Atelier", the house burger, built from code: multigrain buns, rocket, the seared beef
 * patty, melted brie, beef bacon, mushrooms and onions from the plancha, tomato, pickles and
 * the pesto cream. Units: about 9 wide; the heel sits at y = 0. Every surface keeps UVs so the
 * maps baked by scripts/bake-burger.mjs (from burger-textures.ts) can dress it.
 */

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Cheap repeatable noise, continuous in space (so it matches across the lathe seam).
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
const noise3 = (x: number, y: number, z: number) =>
  Math.sin(x * 1.7 + Math.sin(z * 1.3)) * Math.cos(z * 1.9 + Math.sin(y * 2.1)) * 0.5 + Math.sin((x + z) * 3.1 + y) * 0.25;

/** A seeded random, so the burger is the same on every visit (and in every video frame). */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** computeVertexNormals splits normals where the lathe closes: average the shared positions. */
function smoothSeam(g: THREE.BufferGeometry) {
  g.computeVertexNormals();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const groups = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    const list = groups.get(k);
    if (list) list.push(i);
    else groups.set(k, [i]);
  }
  const v = new THREE.Vector3();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    v.set(0, 0, 0);
    for (const i of list) v.set(v.x + n.getX(i), v.y + n.getY(i), v.z + n.getZ(i));
    v.normalize();
    for (const i of list) n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/**
 * Flat faces (cut faces, the top of the dome, the patty's faces) get their own material group
 * and read their maps through a second UV set projected from above: lathe UVs pinch at the poles.
 */
function splitFlat(g: THREE.BufferGeometry, flat: (ny: number) => boolean | number) {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv1 = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv1[i * 2] = p.getX(i) / 9 + 0.5;
    uv1[i * 2 + 1] = p.getZ(i) / 9 + 0.5;
  }
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  const index = g.getIndex()!;
  const groups: number[][] = [[], [], []];
  for (let t = 0; t < index.count; t += 3) {
    const i0 = index.getX(t);
    const i1 = index.getX(t + 1);
    const i2 = index.getX(t + 2);
    groups[Number(flat((n.getY(i0) + n.getY(i1) + n.getY(i2)) / 3))].push(i0, i1, i2);
  }
  g.setIndex(groups.flat());
  g.clearGroups();
  let start = 0;
  groups.forEach((list, k) => {
    if (list.length) g.addGroup(start, list.length, k);
    start += list.length;
  });
  return g;
}

/** Lathe a profile of [radius, y] points (anticlockwise around the solid) through a spline. */
function lathe(points: [number, number][], seg: number, steps: number) {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getPoints(steps);
  pts[0].x = 0;
  pts[pts.length - 1].x = 0;
  return new THREE.LatheGeometry(pts, seg);
}

/** Vertex colours: the broad tones; the maps add the fine detail. */
function paint(g: THREE.BufferGeometry, color: (x: number, y: number, z: number, ny: number) => THREE.Color) {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const col = color(p.getX(i), p.getY(i), p.getZ(i), n.getY(i));
    c.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function displace(g: THREE.BufferGeometry, f: (x: number, y: number, z: number, r: number) => [dr: number, dy: number]) {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    const [dr, dy] = f(x, y, z, r);
    const k = r > 1e-4 ? (r + dr) / r : 1;
    p.setXYZ(i, x * k, y + dy, z * k);
  }
}

/** Merge geometries that share the same attributes (position, normal, uv, color). */
function merge(list: THREE.BufferGeometry[]) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(parts[0].attributes)) {
    const size = parts[0].getAttribute(name).itemSize;
    const total = parts.reduce((s, g) => s + g.getAttribute(name).array.length, 0);
    const arr = new Float32Array(total);
    let o = 0;
    for (const g of parts) {
      arr.set(g.getAttribute(name).array as Float32Array, o);
      o += g.getAttribute(name).array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

// Profiles, kept so the chalk sketch of the opening can follow the real outlines.
export const PROFILES = {
  crown: [
    [0, 0],
    [3.55, 0],
    [4.18, 0.22],
    [4.42, 0.85],
    [4.22, 1.75],
    [3.55, 2.55],
    [2.25, 3.05],
    [0, 3.22],
  ] as [number, number][],
  heel: [
    [0, 0],
    [3.4, 0],
    [4.08, 0.2],
    [4.32, 0.72],
    [4.2, 1.25],
    [3.8, 1.46],
    [0, 1.48],
  ] as [number, number][],
  patty: [
    [0, 0],
    [4.0, 0.04],
    [4.45, 0.32],
    [4.6, 0.65],
    [4.48, 1.0],
    [4.05, 1.26],
    [0, 1.3],
  ] as [number, number][],
};

// A multigrain crust: darker, browner, less glazed than a brioche.
const crust = new THREE.Color(0x5e3214);
const golden = new THREE.Color(0xa86a32);
const pale = new THREE.Color(0xd9a86c);
const crumb = new THREE.Color(0xe2c597);

/** The crown: a domed multigrain bun, a little lopsided, crumb flat underneath. y 0 → ~3.2. */
export function crownGeometry(q = 1) {
  const g = lathe(PROFILES.crown, Math.round(128 * q), Math.round(80 * q));
  displace(g, (x, y, z, r) => {
    const side = smooth(0.2, 1.2, y) * smooth(2.2, 3.8, r);
    const rim = (Math.sin(Math.atan2(z, x) * 3 + 0.7) * 0.08 + noise3(x * 0.5, 0, z * 0.5) * 0.09) * side;
    const dome = smooth(0.5, 1.6, y) * 0.1 * noise3(x * 0.55, y * 0.6, z * 0.55);
    return [rim + dome * 0.6 * smooth(0.4, 1.8, r), dome + (r < 3.5 ? noise3(x * 0.3, 1, z * 0.3) * 0.07 * smooth(1.5, 3, y) : 0)];
  });
  smoothSeam(g);
  splitFlat(g, (ny) => (ny < -0.75 ? 1 : ny > 0.6 ? 2 : 0));
  return paint(g, (x, y, z, ny) => {
    if (ny < -0.55) return crumb.clone().lerp(pale, smooth(3.4, 4.2, Math.hypot(x, z)));
    const t = smooth(0.35, 2.7, y);
    return pale.clone().lerp(golden, smooth(0.1, 0.8, y)).lerp(crust, t * 0.8);
  });
}

/** The heel: a shorter cushion, crumb on top. y 0 → ~1.5. */
export function heelGeometry(q = 1) {
  const g = lathe(PROFILES.heel, Math.round(128 * q), Math.round(44 * q));
  displace(g, (x, y, z, r) => [(Math.sin(Math.atan2(z, x) * 3 + 2.1) * 0.06 + noise3(x * 0.5, 2, z * 0.5) * 0.06) * smooth(2.2, 3.6, r), 0]);
  smoothSeam(g);
  splitFlat(g, (ny) => ny > 0.75);
  return paint(g, (x, y, z, ny) => {
    if (ny > 0.55) return crumb.clone().lerp(pale, smooth(3.3, 4.2, Math.hypot(x, z)) * 0.7);
    return pale.clone().lerp(golden, smooth(1.2, 0.2, y) * 0.85);
  });
}

/** The patty: a seared, hand-pressed, craggy disc. y 0 → ~1.3. */
export function pattyGeometry(q = 1) {
  const g = lathe(PROFILES.patty, Math.round(180 * q), Math.round(48 * q));
  displace(g, (x, y, z, r) => {
    const side = smooth(3.4, 4.3, r);
    const a = Math.atan2(z, x);
    const outline = (Math.sin(a * 2 + 1.3) * 0.12 + Math.sin(a * 5 + 0.2) * 0.06) * side;
    const crag = (noise3(x * 2.4, y * 3.2, z * 2.4) * 0.12 + (hash(x, y, z) - 0.5) * 0.08) * side;
    const top = (1 - side) * noise3(x * 1.3, y, z * 1.3) * 0.08;
    return [outline + crag, top];
  });
  smoothSeam(g);
  splitFlat(g, (ny) => Math.abs(ny) > 0.8);
  return paint(g, (x, y, z) => {
    const k = 1 - smooth(3.6, 4.6, Math.hypot(x, z)) * 0.35;
    return new THREE.Color(k, k, k);
  });
}

/**
 * A layer that melts over what is under it (brie, pesto cream): a disc whose edge sags in
 * rounded runs. `runs` sets how many drips, `reach` how far past `radius` they hang.
 */
function meltGeometry(q: number, radius: number, reach: number, runs: number, seed: number, square = 0) {
  const seg = Math.round(200 * q);
  const rings = Math.round(36 * q);
  const R = radius + reach;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const rand = rng(seed);
  const drips = Array.from({ length: runs }, () => ({ a: rand() * Math.PI * 2, w: 0.14 + rand() * 0.22, k: 0.3 + rand() * 0.45 }));
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      // A square slice (brie) or a round spread (pesto), its edge running in drips.
      let edge = radius * (1 + square * (1 / Math.max(Math.abs(Math.cos(a + 0.4)), Math.abs(Math.sin(a + 0.4))) - 1) * 0.55);
      let drip = 0;
      for (const d of drips) {
        const da = Math.atan2(Math.sin(a - d.a), Math.cos(a - d.a));
        drip += Math.exp(-(da * da) / (d.w * d.w)) * d.k;
      }
      edge += drip * reach + Math.sin(a * 7 + seed) * 0.08;
      const r = t * edge;
      const over = Math.max(0, r - radius * 0.86);
      // It hangs, but never straight down: the sag eases off as it lengthens.
      const sag = 1.1 * Math.tanh((over * over * 0.55 + over * 0.35 * (0.4 + drip)) / 1.1);
      pos.push(Math.cos(a) * r, -sag + noise3(Math.cos(a) * r, seed, Math.sin(a) * r) * 0.03, Math.sin(a) * r);
      uv.push(Math.cos(a) * r / (2 * R) + 0.5, Math.sin(a) * r / (2 * R) + 0.5);
    }
  }
  const row = seg + 1;
  for (let j = 0; j < rings; j++)
    for (let s = 0; s < seg; s++) {
      const a = j * row + s;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  smoothSeam(g);
  return g;
}

/** Brie melting over the patty: a square-ish slice, ivory, its corners running. */
export const brieGeometry = (q = 1) => meltGeometry(q, 3.9, 0.75, 5, 3, 0.35);
/** The pesto cream under the crown: a thinner spread, a few green drips. */
export const pestoGeometry = (q = 1) => meltGeometry(q, 3.25, 0.4, 7, 9);

/**
 * One rocket leaf: long, narrow, deeply lobed, a little curled. Lies along +x from the stem
 * (x = 0); uv.x runs stem → tip, uv.y across. Instanced round the heel.
 */
export function rocketLeafGeometry(q = 1) {
  const nx = Math.round(40 * q);
  const ny = 8;
  const g = new THREE.PlaneGeometry(1, 1, nx, ny);
  g.translate(0.5, 0, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i); // 0 stem → 1 tip
    const s = p.getY(i) * 2; // -1 → 1 across
    // Lobes: the rocket leaf's deep notches, wider toward the tip.
    const lobes = 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(t * Math.PI * 3.5 + 0.4)), 0.6);
    const w = 0.62 * Math.pow(Math.sin(Math.PI * Math.min(t * 1.05, 1)), 0.7) * lobes * (0.35 + t * 0.65) + 0.04;
    const x = t * 3.4;
    const z = s * w;
    // A midrib fold, a curl at the edges, the tip drooping.
    const y = Math.abs(s) * 0.12 * w - Math.pow(t, 2.2) * 0.55 + Math.sin(t * 9 + s) * 0.03;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/** A strip of beef bacon: a rippled ribbon with a little thickness. Along x, width along z. */
export function baconGeometry(q = 1, seed = 1) {
  const len = 7.6;
  const g = new THREE.BoxGeometry(len, 0.09, 1.25, Math.round(140 * q), 1, Math.round(10 * q));
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const ripple = Math.sin(x * 1.55 + seed) * 0.2 + Math.sin(x * 3.7 + z * 1.8 + seed * 2) * 0.05;
    // The ends curl down over the edge of the burger.
    const end = smooth(2.9, 3.8, Math.abs(x));
    const wid = 1 + Math.sin(x * 0.9 + seed) * 0.08;
    p.setXYZ(i, x, p.getY(i) + ripple * (1 - end * 0.4) - end * end * 0.9, z * wid);
  }
  g.computeVertexNormals();
  return g;
}

/** A slice of button mushroom, cut through the cap and stem; lies flat on its cut face. */
export function mushroomSliceGeometry() {
  const s = new THREE.Shape();
  const N = 28;
  // The cap's arch, then the stem underneath.
  for (let i = 0; i <= N; i++) {
    const a = Math.PI * (i / N);
    const x = Math.cos(a) * 0.62;
    const y = Math.sin(a) * 0.42 + 0.18;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.lineTo(-0.62, 0.12);
  s.lineTo(-0.5, 0.06);
  s.lineTo(-0.22, 0.06);
  s.lineTo(-0.2, -0.38);
  s.lineTo(0.2, -0.38);
  s.lineTo(0.22, 0.06);
  s.lineTo(0.5, 0.06);
  s.lineTo(0.62, 0.12);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -0.035);
  g.rotateX(-Math.PI / 2); // cut face down
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  // Sautéed: golden flesh, the cap's skin a darker brown.
  return paint(g, (x, y, z) => {
    const capSkin = smooth(0.48, 0.6, Math.hypot(x, (-z - 0.18) * 1.45));
    return new THREE.Color(0xd9b48a).lerp(new THREE.Color(0x7a4a26), capSkin * 0.9).lerp(new THREE.Color(0xa77442), hash(x, y, z) * 0.15);
  });
}

/** A strand of onion cooked on the plancha: a curved, flattened ring segment. */
export function onionGeometry() {
  const g = new THREE.TorusGeometry(0.62, 0.085, 6, 24, Math.PI * 1.05);
  g.scale(1, 1, 0.6);
  g.rotateX(Math.PI / 2);
  g.deleteAttribute('uv');
  return g;
}

/** A pickle slice: a thin disc with a ridged skin and a pale seed ring. */
export function pickleGeometry() {
  const g = new THREE.CylinderGeometry(0.62, 0.62, 0.1, 40, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.6) continue;
    const a = Math.atan2(z, x);
    const k = 1 + Math.sin(a * 10) * 0.04;
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return paint(g, (x, y, z, ny) => {
    const r = Math.hypot(x, z);
    if (Math.abs(ny) < 0.5) return new THREE.Color(0x4d5a1e);
    const seeds = smooth(0.18, 0.26, r) * (1 - smooth(0.36, 0.44, r));
    return new THREE.Color(0xa7a64a).lerp(new THREE.Color(0xd6cf8c), seeds * 0.8).lerp(new THREE.Color(0x56631f), smooth(0.48, 0.6, r));
  });
}

/** One wide tomato slice and a smaller one, side by side. y 0 → 0.4. */
export function tomatoGeometry(q = 1) {
  const one = (cx: number, cz: number, r: number) => {
    const g = new THREE.CylinderGeometry(r, r * 1.02, 0.4, Math.round(72 * q), 1);
    g.translate(cx, 0.2, cz);
    g.deleteAttribute('uv');
    return g;
  };
  const centres: [number, number, number][] = [
    [-1.45, 0.35, 2.3],
    [1.75, -0.3, 2.1],
  ];
  const merged = merge(centres.map(([x, z, r]) => one(x, z, r)));
  merged.computeVertexNormals();
  return paint(merged, (x, y, z, ny) => {
    if (Math.abs(ny) < 0.5) return new THREE.Color(0xb21d10);
    const [cx, cz, R] = x < 0.15 ? centres[0] : centres[1];
    const r = Math.hypot(x - cx, z - cz) / R;
    const a = Math.atan2(z - cz, x - cx);
    // Firm outer wall, seed pockets of paler gel, a pale core.
    const pocket = smooth(0.24, 0.42, r) * (1 - smooth(0.68, 0.82, r)) * smooth(0.2, 0.75, Math.cos(a * 4));
    return new THREE.Color(0xd2301c).lerp(new THREE.Color(0xf2804f), pocket * 0.85).lerp(new THREE.Color(0xf4a07c), 1 - smooth(0.1, 0.26, r));
  });
}

/**
 * Grains on the crown, as instance matrices on the dome: oat flakes, sunflower seeds and flax.
 * Each comes back with its kind, so the caller can colour it.
 */
export function grainMatrices(count: number, crown: THREE.BufferGeometry) {
  const ray = new THREE.Raycaster();
  const mesh = new THREE.Mesh(crown);
  const rand = rng(7);
  const out: { m: THREE.Matrix4; kind: 0 | 1 | 2 }[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const placed: THREE.Vector3[] = [];
  let tries = 0;
  while (out.length < count && tries++ < count * 40) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 3.9;
    ray.set(new THREE.Vector3(Math.cos(a) * r, 8, Math.sin(a) * r), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit || hit.point.y < 1.2) continue;
    if (placed.some((v) => v.distanceTo(hit.point) < 0.34)) continue;
    placed.push(hit.point.clone());
    const roll = rand();
    const kind: 0 | 1 | 2 = roll < 0.45 ? 0 : roll < 0.75 ? 1 : 2;
    const n = hit.face!.normal.clone();
    const qn = new THREE.Quaternion().setFromUnitVectors(up, n);
    qn.multiply(new THREE.Quaternion().setFromAxisAngle(up, rand() * Math.PI * 2));
    qn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (rand() - 0.5) * 0.6));
    const s = 0.8 + rand() * 0.4;
    out.push({ m: new THREE.Matrix4().compose(hit.point.clone().addScaledVector(n, 0.015), qn, new THREE.Vector3(s, s, s)), kind });
  }
  return out;
}

/** The grain shapes, scaled from a unit sphere: [oat flake, sunflower seed, flax seed]. */
export function grainGeometries() {
  const oat = new THREE.SphereGeometry(0.2, 12, 8);
  oat.scale(1.25, 0.16, 0.85);
  const sun = new THREE.SphereGeometry(0.2, 10, 8);
  sun.scale(1.3, 0.3, 0.5);
  const flax = new THREE.SphereGeometry(0.1, 8, 6);
  flax.scale(1.4, 0.4, 0.8);
  return [oat, sun, flax];
}
