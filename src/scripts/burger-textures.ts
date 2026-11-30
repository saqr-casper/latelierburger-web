/**
 * Surface detail for the burger, painted from tileable value noise into colour, bump and
 * roughness maps. Painting pixel by pixel takes seconds, so it never runs for visitors:
 * scripts/bake-burger.mjs runs it once in Node and saves the maps to public/media/burger/,
 * with a manifest saying how each one is laid on (repeat, which UV set). Plain TypeScript with
 * no imports, so Node can run it as it is.
 */

const hash2 = (x: number, y: number, seed: number) => {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Value noise that wraps every `px` cells across and `py` cells down. */
function noise(u: number, v: number, px: number, py: number, seed: number) {
  const x = u * px;
  const y = v * py;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (i: number, j: number) => hash2(((i % px) + px) % px, ((j % py) + py) % py, seed);
  const a = w(x0, y0);
  const b = w(x0 + 1, y0);
  const c = w(x0, y0 + 1);
  const d = w(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(u: number, v: number, px: number, py: number, octaves: number, seed: number) {
  let s = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    s += noise(u, v, px << o, py << o, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return s / norm;
}

/** Round specks scattered on a jittered grid (tileable): 0 outside, up to 1 at a speck's centre. */
function specks(u: number, v: number, cells: number, size: number, chance: number, seed: number, stretch = 1) {
  const x = u * cells;
  const y = v * cells;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let best = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const gx = (((cx + i) % cells) + cells) % cells;
      const gy = (((cy + j) % cells) + cells) % cells;
      if (hash2(gx, gy, seed) > chance) continue;
      const ox = cx + i + hash2(gx, gy, seed + 1);
      const oy = cy + j + hash2(gx, gy, seed + 2);
      const a = hash2(gx, gy, seed + 3) * Math.PI;
      const dx = x - ox;
      const dy = y - oy;
      const rx = (dx * Math.cos(a) + dy * Math.sin(a)) / stretch;
      const ry = -dx * Math.sin(a) + dy * Math.cos(a);
      const d = Math.hypot(rx, ry) / size;
      if (d < 1) best = Math.max(best, 1 - d * d);
    }
  return best;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export type Baked = { name: string; width: number; height: number; data: Uint8Array };
type Painter = (u: number, v: number) => [number, number, number];

function paint(name: string, w: number, h: number, fn: Painter): Baked {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x / w, y / h);
      const i = (y * w + x) * 4;
      data[i] = clamp(r) * 255;
      data[i + 1] = clamp(g) * 255;
      data[i + 2] = clamp(b) * 255;
      data[i + 3] = 255;
    }
  return { name, width: w, height: h, data };
}
const grey = (k: number): [number, number, number] => [k, k, k];

/**
 * Multigrain crust: brown with mottling, flecks of bran and seeds, fine pores; open crumb only
 * on the band of v where the cut face lies. Detail fades at the poles of the lathe.
 */
function bun(name: string, size: number, crumb: [number, number], poles = true): Baked[] {
  const pole = (v: number) => (poles ? smoothstep(0, 0.05, v) * (1 - smoothstep(0.7, 0.9, v)) : 1);
  const isCrumb = (v: number) => v > crumb[0] && v < crumb[1];
  const bran = (u: number, v: number) => specks(u, v, 46, 0.32, 0.55, 5, 1.8);
  const light = (u: number, v: number) => specks(u, v, 38, 0.3, 0.35, 9, 1.4);
  return [
    paint(`${name}-color`, size, size, (u, v) => {
      const d = pole(v);
      if (isCrumb(v)) return [1, 0.98, 0.94];
      const m = 1 - d * (0.12 * fbm(u, v, 6, 6, 4, 1) + 0.28 * bran(u, v));
      const l = light(u, v) * d * 0.35;
      return [m + l, m * 0.98 + l * 0.95, m * 0.95 + l * 0.8];
    }),
    paint(`${name}-bump`, size, size, (u, v) => {
      const d = pole(v);
      if (isCrumb(v)) {
        const pores = fbm(u, v, 56, 56, 2, 4);
        return grey(0.5 + d * ((pores < 0.38 ? -0.35 : 0.1) + (fbm(u, v, 20, 20, 2, 6) - 0.5) * 0.3));
      }
      return grey(0.5 + d * ((fbm(u, v, 8, 8, 3, 3) - 0.5) * 0.45 + (fbm(u, v, 80, 80, 1, 4) - 0.5) * 0.2 + bran(u, v) * 0.25 + light(u, v) * 0.3));
    }),
    paint(`${name}-rough`, size / 2, size / 2, (u, v) => grey(isCrumb(v) ? 0.9 : 0.62 + 0.25 * (fbm(u, v, 8, 8, 3, 5) - 0.4) * pole(v))),
  ];
}

/** The cut face of a multigrain bun, seen flat: open crumb with grains in it. Tiles both ways. */
function crumbMaps(size: number): Baked[] {
  const grain = (u: number, v: number) => specks(u, v, 22, 0.35, 0.5, 44, 1.7);
  return [
    paint('crumb-color', size, size, (u, v) => {
      const n = 0.86 + 0.14 * fbm(u, v, 8, 8, 3, 41);
      const hole = fbm(u, v, 36, 36, 2, 42) < 0.33 ? 0.84 : 1;
      const g = grain(u, v);
      const k = n * hole;
      return [k * (1 - g * 0.45), k * 0.97 * (1 - g * 0.55), k * 0.92 * (1 - g * 0.65)];
    }),
    paint('crumb-bump', size, size, (u, v) => {
      const cells = fbm(u, v, 36, 36, 2, 42);
      return grey(cells < 0.33 ? 0.15 : 0.55 + fbm(u, v, 90, 90, 1, 43) * 0.3 + grain(u, v) * 0.2);
    }),
  ];
}

/** Seared beef: deep browns, black char, fat flecks; craggy relief. */
function meatMaps(size: number): Baked[] {
  return [
    paint('meat-color', size, size, (u, v) => {
      const n = fbm(u, v, 12, 12, 4, 11);
      const fine = fbm(u, v, 64, 64, 2, 12);
      let r = 0.2 + n * 0.22;
      let g = 0.1 + n * 0.12;
      let b = 0.06 + n * 0.07;
      if (fine < 0.3) {
        r *= 0.45;
        g *= 0.4;
        b *= 0.4;
      } else if (fine > 0.8) {
        r = 0.5;
        g = 0.33;
        b = 0.22;
      }
      return [r, g, b];
    }),
    paint('meat-bump', size, size, (u, v) => {
      const ridged = 1 - Math.abs(fbm(u, v, 14, 14, 4, 13) * 2 - 1);
      return grey(ridged * 0.7 + fbm(u, v, 70, 70, 2, 14) * 0.3);
    }),
  ];
}

/** Melted brie: ivory paste, a few patches of bloomy white rind left on top, soft relief. */
function brieMaps(size: number): Baked[] {
  return [
    paint('brie-color', size, size, (u, v) => {
      const n = 0.92 + 0.08 * fbm(u, v, 5, 5, 3, 31);
      const rind = smoothstep(0.58, 0.68, fbm(u, v, 7, 7, 3, 35));
      return [n + rind * 0.1, n * 0.95 + rind * 0.12, n * 0.82 + rind * 0.2];
    }),
    paint('brie-bump', size / 2, size / 2, (u, v) => grey(fbm(u, v, 9, 9, 3, 32) * 0.6 + smoothstep(0.58, 0.68, fbm(u, v, 7, 7, 3, 35)) * 0.3)),
  ];
}

/** Pesto cream: pale green cream with flecks of basil and pine nut, small bubbles. */
function pestoMaps(size: number): Baked[] {
  const flecks = (u: number, v: number) => specks(u, v, 60, 0.32, 0.3, 61, 1.6);
  return [
    paint('pesto-color', size, size, (u, v) => {
      const n = 0.9 + 0.1 * fbm(u, v, 6, 6, 3, 60);
      const f = flecks(u, v);
      return [n * (1 - f * 0.55), n * (1 - f * 0.3), n * (1 - f * 0.6)];
    }),
    paint('pesto-bump', size / 2, size / 2, (u, v) => grey(fbm(u, v, 10, 10, 3, 62) * 0.6 + flecks(u, v) * 0.3)),
  ];
}

/** Rocket leaf: dark green, a pale midrib down the middle, side veins to each lobe. */
function rocketMaps(size: number): Baked[] {
  const vein = (u: number, v: number) => {
    const mid = Math.exp(-Math.pow((v - 0.5) / 0.035, 2)) * (1 - u * 0.6);
    const side = Math.pow(Math.abs(((u * 7 - Math.abs(v - 0.5) * 2.2) % 1 + 1) % 1 - 0.5) * 2, 18) * smoothstep(0.04, 0.12, Math.abs(v - 0.5));
    return Math.max(mid, side * 0.55);
  };
  return [
    paint('rocket-color', size, size / 2, (u, v) => {
      const n = 0.82 + 0.18 * fbm(u, v, 10, 5, 3, 70);
      const ve = vein(u, v);
      return [n + ve * 0.5, n + ve * 0.42, n * 0.9 + ve * 0.3];
    }),
    paint('rocket-bump', size / 2, size / 4, (u, v) => grey(0.4 + fbm(u, v, 16, 8, 3, 71) * 0.3 + vein(u, v) * 0.35)),
  ];
}

/** Beef bacon: lean and fat bands along the strip, seared edges, a little char. u along, v across. */
function baconMaps(size: number): Baked[] {
  const band = (u: number, v: number) => {
    const wob = (fbm(u, v, 8, 2, 3, 80) - 0.5) * 0.18;
    const x = v + wob;
    return smoothstep(0.08, 0.02, Math.abs(x - 0.3)) * 0.9 + smoothstep(0.05, 0.015, Math.abs(x - 0.68)) * 0.7;
  };
  return [
    paint('bacon-color', size, size / 4, (u, v) => {
      const n = fbm(u, v, 24, 6, 4, 81);
      const fat = band(u, v);
      const sear = smoothstep(0.62, 0.8, fbm(u, v, 18, 4, 3, 82)) * 0.6 + smoothstep(0.12, 0, Math.min(v, 1 - v)) * 0.4;
      let r = 0.46 + n * 0.14;
      let g = 0.14 + n * 0.06;
      let b = 0.1 + n * 0.04;
      r = r + (0.86 - r) * fat;
      g = g + (0.62 - g) * fat;
      b = b + (0.48 - b) * fat;
      const k = 1 - sear * 0.55;
      return [r * k, g * k, b * k];
    }),
    paint('bacon-bump', size / 2, size / 8, (u, v) => grey(0.5 + (fbm(u, v, 30, 6, 3, 83) - 0.5) * 0.5 - band(u, v) * 0.15)),
  ];
}

/** Every map, and how the page lays it on: repeat, and which UV set (1 = flat projection). */
export function bakeAll(size: number) {
  const maps = [
    ...bun('crown', size, [0, 0.14]),
    ...bun('heel', size, [0.84, 1.01]),
    ...bun('top', size, [-1, -1], false),
    ...crumbMaps(size),
    ...meatMaps(size),
    ...brieMaps(size),
    ...pestoMaps(size / 2),
    ...rocketMaps(size / 2),
    ...baconMaps(size),
  ];
  const layout = {
    crown: { repeat: [3, 1], channel: 0, wrapT: 'clamp' },
    heel: { repeat: [3, 1], channel: 0, wrapT: 'clamp' },
    top: { repeat: [1.4, 1.4], channel: 1, wrapT: 'repeat' },
    crumb: { repeat: [2.2, 2.2], channel: 1, wrapT: 'repeat' },
    meat: { repeat: [4, 1], channel: 0, wrapT: 'clamp' },
    meatTop: { repeat: [1.6, 1.6], channel: 1, wrapT: 'repeat', from: 'meat' },
    brie: { repeat: [1, 1], channel: 0, wrapT: 'repeat' },
    pesto: { repeat: [1.5, 1.5], channel: 0, wrapT: 'repeat' },
    rocket: { repeat: [1, 1], channel: 0, wrapT: 'clamp' },
    bacon: { repeat: [1, 1], channel: 0, wrapT: 'clamp' },
  };
  return { maps, layout };
}
