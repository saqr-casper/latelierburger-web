import * as THREE from 'three';
import { isLite, onLite } from './lite';
import {
  PROFILES,
  baconGeometry,
  brieGeometry,
  crownGeometry,
  grainGeometries,
  grainMatrices,
  heelGeometry,
  mushroomSliceGeometry,
  onionGeometry,
  pattyGeometry,
  pestoGeometry,
  pickleGeometry,
  rng,
  rocketLeafGeometry,
  tomatoGeometry,
} from './burger-geometry';

/**
 * The home page's pinned 3D stage: the "L'Atelier" burger as a workshop drawing. One scroll
 * timeline (p = 0 → 1 across the tall section):
 *   hero     — it is sketched in chalk, then built (the solid rises through the sketch), with
 *              dimension lines; it turns slowly beside the headline
 *   anatomy  — it comes apart along a diagonal, like an exploded assembly drawing, and the
 *              "fiche de montage" on the left names each part with a chalk leader
 *   assembly — the parts slide back home
 *   outro    — beside the closing line
 * Copy beats are plain HTML with data-beat="in,out".
 */

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A workshop studio: cool overhead light, a mustard strip, a faint red one, a slate floor. */
function studio(renderer: THREE.WebGLRenderer) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x26292a);
  const panel = (w: number, h: number, color: THREE.ColorRepresentation, k: number, pos: [number, number, number]) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  panel(22, 8, 0xf4f1ea, 6.5, [-2, 16, 6]); // overhead softbox, a little cool
  panel(16, 10, 0xfff8ee, 2, [-6, 4, 16]); // front fill
  panel(3, 22, 0xf0b23a, 3.6, [15, 3, -2]); // mustard strip, right
  panel(3, 22, 0xc23b2c, 2.2, [-15, 2, -6]); // enamel red strip, left
  panel(18, 2.5, 0xfff2dc, 2.2, [0, -4, -15]); // back rim
  panel(30, 30, 0x2a2c2b, 0.7, [0, -16, 0]); // slate floor
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035, 0.1, 100, { size: 512 }).texture;
  pmrem.dispose();
  return tex;
}

function shadowSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(12,12,10,0.55)');
  grad.addColorStop(0.55, 'rgba(12,12,10,0.2)');
  grad.addColorStop(1, 'rgba(12,12,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Chalk construction lines for a part: rings along its profile and meridians down it, as
 * line segments (drawn progressively with drawRange).
 */
function sketch(profile: [number, number][], rings: number[], meridians = 12, seg = 72) {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getPoints(40);
  const out: number[] = [];
  const ring = (r: number, y: number) => {
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2;
      const a1 = ((s + 1) / seg) * Math.PI * 2;
      out.push(Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r);
    }
  };
  for (const t of rings) {
    const p = curve.getPoint(t);
    ring(p.x, p.y);
  }
  for (let m = 0; m < meridians; m++) {
    const a = (m / meridians) * Math.PI * 2;
    for (let i = 0; i < pts.length - 1; i++)
      out.push(Math.cos(a) * pts[i].x, pts[i].y, Math.sin(a) * pts[i].x, Math.cos(a) * pts[i + 1].x, pts[i + 1].y, Math.sin(a) * pts[i + 1].x);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}
/** A flat layer's sketch: an outline ring at its top, one at its bottom, a few verticals. */
const slab = (r: number, y0: number, y1: number) =>
  sketch(
    [
      [0, y0],
      [r, y0],
      [r, y1],
      [0, y1],
    ],
    [0.33, 0.66],
    8,
  );

type Part = {
  key: string;
  holder: THREE.Group; // position: seat + explode offsets
  spin: THREE.Group; // turns with the burger
  seat: number;
  name: string;
  note: string;
  mats: THREE.Material[];
  pick: [r: number, y0: number, y1: number];
  lines: THREE.LineSegments;
  glow: number;
};

type Callout = { el: HTMLElement; part: Part; at: number; dot: SVGCircleElement; line: SVGPathElement; lx: number; ly: number };

export function mountBurgerStage(stage: HTMLElement) {
  const canvas = stage.querySelector<HTMLCanvasElement>('[data-canvas]')!;
  const pin = stage.querySelector<HTMLElement>('[data-pin]')!;
  const svg = stage.querySelector<SVGSVGElement>('[data-lines]')!;
  const beats = [...stage.querySelectorAll<HTMLElement>('[data-beat]')];
  const bar = stage.querySelector<HTMLElement>('[data-progress]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer: THREE.WebGLRenderer;
  try {
    // Antialiasing costs more than shadows on integrated chips: skip it on dense screens.
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !isLite() && devicePixelRatio < 1.5, alpha: true, powerPreference: 'high-performance' });
  } catch {
    stage.classList.add('no-webgl');
    return;
  }
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = /swiftshader|llvmpipe|software/i.test(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '');
  const small = Math.min(innerWidth, innerHeight) < 700;
  const q = small ? 0.7 : 1;
  // Capped at 1.5: a burger at 2× costs nearly twice as much and looks the same on a moving object.
  const pixelRatio = () => (isLite() ? 1 : Math.min(devicePixelRatio || 1, 1.5));
  renderer.setPixelRatio(pixelRatio());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = !isLite() && !software;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 400);

  scene.add(new THREE.HemisphereLight(0xf2f0ea, 0x1d201f, 0.5));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.9); // workshop key, high and to the left
  key.position.set(-6, 12, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xffb43c, 2.6); // mustard rim behind, right
  rim.position.set(9, 4, -10);
  const fill = new THREE.DirectionalLight(0xeef2f4, 0.7);
  fill.position.set(10, 1, 7);
  scene.add(rim, fill);

  // While the solid "rises" through the chalk sketch, everything above this plane is cut away.
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4);
  const clipLocal = new THREE.Plane();
  const clipping = [clip];

  // Materials. Fine detail comes from baked maps (public/media/burger/) that load after the
  // burger appears; each starts as a blank 1-pixel texture so the shaders compile up front.
  const phys = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ clippingPlanes: clipping, ...o });
  const bun = phys({ vertexColors: true, bumpScale: 1.6, roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.5, envMapIntensity: 0.7 });
  const bunTop = bun.clone();
  const heelMat = bun.clone();
  const crumbMat = phys({ vertexColors: true, bumpScale: 3, roughness: 0.92, envMapIntensity: 0.5 });
  const heelCrumb = crumbMat.clone();
  const grain = phys({ color: 0xffffff, roughness: 0.6, clearcoat: 0.2, envMapIntensity: 0.7 });
  const meat = phys({ vertexColors: true, color: 0x4a2616, bumpScale: 5, roughness: 0.68, clearcoat: 0.4, clearcoatRoughness: 0.32, envMapIntensity: 0.55 });
  const meatTop = meat.clone();
  const brie = phys({ color: 0xf0dfb4, bumpScale: 1.2, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.25, envMapIntensity: 0.8, side: THREE.DoubleSide });
  const pesto = phys({ color: 0x8fb64e, bumpScale: 1, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.8, side: THREE.DoubleSide });
  const leaf = phys({ color: 0x3f7a22, bumpScale: 2, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  const bacon = phys({ color: 0xffffff, bumpScale: 2, roughness: 0.48, clearcoat: 0.5, clearcoatRoughness: 0.28, envMapIntensity: 0.7 });
  const mush = phys({ vertexColors: true, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.7 });
  const onion = phys({ color: 0xffffff, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, transmission: 0, envMapIntensity: 0.9 });
  const pickle = phys({ vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9 });
  const tomato = phys({ vertexColors: true, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1 });

  const blank = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d')!;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 1, 1);
    return c;
  };
  const slots: { t: THREE.Texture; file: string; set: string }[] = [];
  const slot = (set: string, kind: 'color' | 'bump' | 'rough', from = set) => {
    const t = new THREE.Texture(blank());
    t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    slots.push({ t, file: `${from}-${kind}`, set });
    return t;
  };
  const wear = (m: THREE.MeshPhysicalMaterial, set: string, rough = false, from = set) => {
    m.map = slot(set, 'color', from);
    m.bumpMap = slot(set, 'bump', from);
    if (rough) m.roughnessMap = slot(set, 'rough', from);
  };
  wear(bun, 'crown', true);
  wear(bunTop, 'top', true);
  wear(heelMat, 'heel', true);
  wear(crumbMat, 'crumb');
  wear(meat, 'meat');
  wear(meatTop, 'meatTop', false, 'meat');
  wear(brie, 'brie');
  wear(pesto, 'pesto');
  wear(leaf, 'rocket');
  wear(bacon, 'bacon');
  heelCrumb.map = crumbMat.map;
  heelCrumb.bumpMap = crumbMat.bumpMap;
  // Until the maps arrive, these keep a plain tone (a white map would wash them out).
  const tint = new Map<THREE.MeshPhysicalMaterial, number>([
    [meat, 0x4a2616],
    [meatTop, 0x4a2616],
    [bacon, 0x6a2a1c],
  ]);

  const base = '/media/burger/';
  const half = small || isLite();
  fetch(`${base}burger.json`)
    .then((r) => r.json())
    .then((layout: Record<string, { repeat: [number, number]; channel: number; wrapT: string }>) => {
      const loader = new THREE.ImageBitmapLoader();
      loader.setOptions({ imageOrientation: 'flipY' });
      const images = new Map<string, Promise<ImageBitmap>>();
      const load = (file: string) => {
        if (!images.has(file)) images.set(file, loader.loadAsync(`${base}${file}.webp`) as Promise<ImageBitmap>);
        return images.get(file)!;
      };
      return Promise.all(
        slots.map(async ({ t, file, set }) => {
          const img = await load(file);
          const l = layout[set];
          t.dispose(); // the GPU copy was sized for the placeholder
          t.image = img;
          t.flipY = false; // already flipped by the loader
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = l.wrapT === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
          t.repeat.set(...l.repeat);
          t.channel = l.channel;
          t.anisotropy = half ? 2 : 4;
          t.needsUpdate = true;
          renderer.initTexture(t);
        }),
      );
    })
    .then(() => tint.forEach((_, m) => m.color.set(0xffffff)))
    .catch(() => {
      /* The burger keeps its plain tones. */
    });
  // The flat projections read the second UV set from the start (no recompile when maps land).
  for (const { t, set } of slots) if (['top', 'crumb', 'meatTop'].includes(set)) t.channel = 1;
  for (const [m, c] of tint) m.color.set(c);

  // --- The parts --------------------------------------------------------------------------
  const rand = rng(11);
  const crownGeo = crownGeometry(q);
  const crownMesh = new THREE.Mesh(crownGeo, [bun, crumbMat, bunTop]);
  const grains = grainMatrices(small ? 80 : 120, crownGeo);
  const grainGeo = grainGeometries();
  const grainTone = [new THREE.Color(0xcdb487), new THREE.Color(0x6d6559), new THREE.Color(0x5a321b)];
  const grainMeshes = grainGeo.map((g, kind) => {
    const list = grains.filter((x) => x.kind === kind);
    const m = new THREE.InstancedMesh(g, grain, list.length);
    const c = new THREE.Color();
    list.forEach((x, k) => {
      m.setMatrixAt(k, x.m);
      m.setColorAt(k, c.copy(grainTone[kind]).offsetHSL(0, 0, (rand() - 0.5) * 0.08));
    });
    return m;
  });

  const heelMesh = new THREE.Mesh(heelGeometry(q), [heelMat, heelCrumb]);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshBasicMaterial({ map: shadowSprite(), transparent: true, depthWrite: false, toneMapped: false, clippingPlanes: clipping }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.05;

  // Rocket: lobed leaves fanned round the heel, their tips spilling over the edge.
  const leafGeo = rocketLeafGeometry(q);
  const leaves = new THREE.InstancedMesh(leafGeo, leaf, small ? 16 : 22);
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const leafTone = new THREE.Color();
  for (let i = 0; i < leaves.count; i++) {
    const a = (i / leaves.count) * Math.PI * 2 + rand() * 0.4;
    const r0 = 0.8 + rand() * 1.6;
    const s = 0.75 + rand() * 0.45;
    tmpQ.setFromEuler(new THREE.Euler(rand() * 0.25 - 0.12, -a + (rand() - 0.5) * 0.5, -0.06 - rand() * 0.12, 'YXZ'));
    tmpM.compose(new THREE.Vector3(Math.cos(a) * r0, (i % 3) * 0.03, Math.sin(a) * r0), tmpQ, new THREE.Vector3(s, 1, s));
    leaves.setMatrixAt(i, tmpM);
    leaves.setColorAt(i, leafTone.setHSL(0.27 + rand() * 0.04, 0.55, 0.62 + rand() * 0.18));
  }

  const pattyMesh = new THREE.Mesh(pattyGeometry(q), [meat, meatTop]);
  const brieMesh = new THREE.Mesh(brieGeometry(q), brie);
  brieMesh.rotation.y = 0.5;

  const baconGroup = new THREE.Group();
  [
    [0.35, 0.95, 1],
    [-0.4, -1.1, 2.6],
    [0.1, -0.1, 4.2],
  ].forEach(([rot, off, seed], i) => {
    const m = new THREE.Mesh(baconGeometry(q, seed), bacon);
    m.rotation.y = rot + i * 0.9;
    m.position.set(Math.sin(rot) * off, i * 0.07, Math.cos(rot) * off);
    baconGroup.add(m);
  });

  // The plancha: sautéed mushroom slices and caramelised onion strands, in a low mound.
  const plancha = new THREE.Group();
  const mushGeo = mushroomSliceGeometry();
  const mushes = new THREE.InstancedMesh(mushGeo, mush, 18);
  for (let i = 0; i < mushes.count; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 3.3;
    const y = (1 - r / 3.6) * 0.35 + rand() * 0.12;
    tmpQ.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5));
    const s = 0.85 + rand() * 0.4;
    tmpM.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), tmpQ, new THREE.Vector3(s, s, s));
    mushes.setMatrixAt(i, tmpM);
  }
  const onions = new THREE.InstancedMesh(onionGeometry(), onion, 18);
  const onionTone = new THREE.Color();
  for (let i = 0; i < onions.count; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 3.5;
    const y = (1 - r / 3.8) * 0.4 + rand() * 0.1;
    tmpQ.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.4, rand() * Math.PI * 2, (rand() - 0.5) * 0.4));
    const s = 0.7 + rand() * 0.6;
    tmpM.compose(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), tmpQ, new THREE.Vector3(s, s, s));
    onions.setMatrixAt(i, tmpM);
    onions.setColorAt(i, onionTone.setHSL(0.075 + rand() * 0.03, 0.62, 0.36 + rand() * 0.16));
  }
  plancha.add(mushes, onions);

  const garnish = new THREE.Group();
  garnish.add(new THREE.Mesh(tomatoGeometry(q), tomato));
  const pickles = new THREE.InstancedMesh(pickleGeometry(), pickle, 5);
  [
    [-1.6, 0.9],
    [0.1, 1.5],
    [1.7, 0.6],
    [-0.6, -1.3],
    [1.2, -1.4],
  ].forEach(([x, z], i) => {
    tmpQ.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.25, 0, (rand() - 0.5) * 0.25));
    tmpM.compose(new THREE.Vector3(x, 0.46 + i * 0.01, z), tmpQ, new THREE.Vector3(1, 1, 1));
    pickles.setMatrixAt(i, tmpM);
  });
  garnish.add(pickles);

  const pestoMesh = new THREE.Mesh(pestoGeometry(q), pesto);
  const crown = new THREE.Group();
  crown.add(crownMesh, ...grainMeshes);

  // Seated heights (bottom of each part), names for the labels, a picking cylinder each.
  const chalk = new THREE.LineBasicMaterial({ color: 0xece9e0, transparent: true, opacity: 0, depthWrite: false });
  const def: [key: string, obj: THREE.Object3D, seat: number, name: string, note: string, mats: THREE.Material[], pick: [number, number, number], lines: THREE.BufferGeometry][] = [
    ['heel', new THREE.Group().add(heelMesh, shadow), 0, 'Pain multi-céréales', 'La base', [heelMat, heelCrumb], [4.4, 0, 1.5], sketch(PROFILES.heel, [0.18, 0.45, 0.75])],
    ['rocket', leaves, 1.46, 'Roquette', 'Fraîche, sur le pain', [leaf], [4.9, -0.5, 0.25], slab(4.6, -0.3, 0.1)],
    ['patty', pattyMesh, 1.52, 'Steak de bœuf', 'Haché et assaisonné', [meat, meatTop], [4.6, 0, 1.3], sketch(PROFILES.patty, [0.2, 0.5, 0.8])],
    ['brie', brieMesh, 2.86, 'Fromage de brie', 'Fondu sur le steak', [brie], [5, -0.8, 0.1], slab(4.5, -0.6, 0.05)],
    ['bacon', baconGroup, 3.02, 'Bacon de bœuf', 'Grillé', [bacon], [4.5, -0.4, 0.35], slab(4.3, -0.3, 0.3)],
    ['plancha', plancha, 3.2, 'Champignons et oignons', 'À la plancha', [mush, onion], [3.9, 0, 0.6], slab(3.6, 0, 0.55)],
    ['garnish', garnish, 3.82, 'Tomate et cornichons', 'Tranchés minute', [tomato, pickle], [4.1, 0, 0.6], slab(3.9, 0, 0.5)],
    ['pesto', pestoMesh, 4.38, 'Crème pesto', 'La touche maison', [pesto], [4.3, -0.5, 0.1], slab(4, -0.35, 0.05)],
    ['crown', crown, 4.42, 'Pain multi-céréales', 'Fait maison, recette française', [bun, bunTop, crumbMat, grain], [4.5, 0, 3.2], sketch(PROFILES.crown, [0.12, 0.35, 0.6, 0.82])],
  ];
  const assembly = new THREE.Group();
  const pickables: THREE.Mesh[] = [];
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const parts: Part[] = def.map(([k, obj, seat, name, note, mats, pick, lineGeo]) => {
    const holder = new THREE.Group();
    const spin = new THREE.Group();
    holder.add(spin);
    spin.add(obj);
    const lines = new THREE.LineSegments(lineGeo, chalk);
    lines.renderOrder = 2;
    spin.add(lines);
    const [r, y0, y1] = pick;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(0.3, y1 - y0), 24), hidden);
    cyl.position.y = (y0 + y1) / 2;
    spin.add(cyl);
    holder.position.y = seat;
    assembly.add(holder);
    const part: Part = { key: k, holder, spin, seat, name, note, mats, pick, lines, glow: 0 };
    cyl.userData.part = part;
    pickables.push(cyl);
    for (const m of mats) (m as THREE.MeshPhysicalMaterial).emissive = new THREE.Color(0xf0b23a);
    return part;
  });
  assembly.traverse((o) => {
    if (o instanceof THREE.Mesh && o !== shadow && o.material !== hidden) o.castShadow = o.receiveShadow = true;
  });
  crown.traverse((o) => (o.receiveShadow = false));
  const byKey = (k: string) => parts.find((p) => p.key === k)!;
  const inner = new THREE.Group();
  inner.position.y = -3.8; // centre the closed burger (0 → 7.6) on the origin
  inner.add(assembly);
  const tilt = new THREE.Group();
  tilt.add(inner);
  const rig = new THREE.Group();
  rig.add(tilt);
  scene.add(rig);
  rig.add(key, key.target);

  // Exploded view: a staircase up and to the right, like an assembly drawing.
  const STEP = { x: 0.92, y: 1.32 };
  const N = parts.length - 1;
  const SPAN = { closed: 7.7, wide: 10, openH: 9.6 + N * STEP.y, openW: 10 + N * STEP.x };

  // --- Labels, leaders, dimension lines -----------------------------------------------------
  const NS = 'http://www.w3.org/2000/svg';
  const callouts: Callout[] = [...stage.querySelectorAll<HTMLElement>('[data-callout]')].map((el) => {
    const line = document.createElementNS(NS, 'path');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '4');
    svg.append(line, dot);
    return { el, part: byKey(el.dataset.callout!), at: Number(el.dataset.at), dot, line, lx: 0, ly: 0 };
  });
  const dimW = stage.querySelector<HTMLElement>('[data-dim="w"]');
  const dimH = stage.querySelector<HTMLElement>('[data-dim="h"]');
  const dimPath = document.createElementNS(NS, 'path');
  dimPath.setAttribute('class', 'dim');
  dimPath.setAttribute('pathLength', '1');
  svg.append(dimPath);

  let W = 0;
  let H = 0;
  let compact = false;
  let titleBottom = 0;
  let railRight = 0;
  const title = stage.querySelector<HTMLElement>('.beat--title');
  const rail = stage.querySelector<HTMLElement>('[data-rail]');
  const resize = () => {
    const r = pin.getBoundingClientRect();
    W = r.width;
    H = r.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    compact = W < 820;
    stage.classList.toggle('is-compact', compact);
    titleBottom = title ? title.offsetTop + title.offsetHeight : H * 0.2;
    railRight = rail ? rail.offsetLeft + rail.offsetWidth : W * 0.34;
    // Where each fiche row sits in the pin, read once here (never mid-frame: that forces layout).
    const pinBox = pin.getBoundingClientRect();
    for (const c of callouts) {
      const row = c.el.getBoundingClientRect();
      c.lx = row.right - pinBox.left + 10;
      c.ly = row.top - pinBox.top + row.height / 2;
    }
  };
  resize();
  new ResizeObserver(resize).observe(pin);
  document.fonts?.ready.then(resize);

  // Chalk follows the theme: chalk white on slate, graphite on paper.
  const readChalk = () => chalk.color.set(getComputedStyle(stage).getPropertyValue('--sketch').trim() || '#ece9e0');
  readChalk();
  addEventListener('themechange', () => setTimeout(readChalk, 30));

  // --- Interaction -----------------------------------------------------------------------
  const user = { yaw: 0, pitch: 0, vel: 0, open: 0, openTo: 0, idle: 0 };
  let selected: Part | null = null;
  let hovered: Part | null = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const partAt = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    return hit ? (hit.object.userData.part as Part) : null;
  };
  const drag = { on: false, id: 0, x: 0, y: 0, t: 0, moved: 0 };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    Object.assign(drag, { on: true, id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
    user.vel = 0;
    canvas.setPointerCapture(e.pointerId);
    stage.classList.add('is-grabbing');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.on) {
      if (e.pointerType === 'mouse') {
        hovered = partAt(e.clientX, e.clientY);
        canvas.style.cursor = hovered ? 'pointer' : '';
      }
      return;
    }
    const now = performance.now();
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    const dt = Math.max(1, now - drag.t) / 1000;
    user.yaw += dx * 0.011;
    user.pitch = clamp(user.pitch + dy * 0.005, -0.35, 0.45);
    user.vel = lerp(user.vel, (dx * 0.011) / dt, 0.5);
    drag.moved += Math.abs(dx) + Math.abs(dy);
    Object.assign(drag, { x: e.clientX, y: e.clientY, t: now });
    user.idle = 0;
  });
  const release = (e: PointerEvent, cancelled = false) => {
    if (!drag.on || e.pointerId !== drag.id) return;
    drag.on = false;
    stage.classList.remove('is-grabbing');
    if (performance.now() - drag.t > 80) user.vel = 0;
    if (cancelled || drag.moved > 6) return;
    const hit = partAt(e.clientX, e.clientY);
    if (hit && hit !== selected) {
      selected = hit;
      user.openTo = 1;
    } else {
      selected = null;
      user.openTo = 0;
    }
    stage.classList.toggle('has-selection', !!selected);
  };
  canvas.addEventListener('pointerup', (e) => release(e));
  canvas.addEventListener('pointercancel', (e) => release(e, true));
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
    canvas.style.cursor = '';
  });

  const tip = document.createElement('div');
  tip.className = 'part-tip';
  tip.innerHTML = '<small></small><strong></strong><span></span>';
  pin.append(tip);
  const hint = stage.querySelector<HTMLElement>('[data-hint]');
  let tipFor: Part | null = null;

  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener(
    'pointermove',
    (e) => {
      look.tx = (e.clientX / innerWidth - 0.5) * 2;
      look.ty = (e.clientY / innerHeight - 0.5) * 2;
    },
    { passive: true },
  );

  let visible = true;
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) loop();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => !document.hidden && loop());

  let last = performance.now();
  let t0 = -1; // the opening starts on the first drawn frame
  let spin = 0;
  let raf = 0;
  const tmp = new THREE.Vector3();
  const beatState = new Map<HTMLElement, string>();

  function progress() {
    const r = stage.getBoundingClientRect();
    const total = r.height - innerHeight;
    return total > 0 ? clamp(-r.top / total) : 0;
  }
  const toScreen = (v: THREE.Vector3) => {
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H };
  };

  function frame() {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (t0 < 0) t0 = now;
    const p = progress();
    const since = reduced ? 99 : (now - t0) / 1000;

    // Beats.
    const toCentre = smooth(0.1, 0.28, p);
    const opened = easeInOut(smooth(0.28, 0.48, p)) * (1 - easeInOut(smooth(0.76, 0.9, p)));
    const back = smooth(0.86, 0.97, p);
    if (p > 0.16 && p < 0.9) user.openTo = 0;
    user.open += (user.openTo - user.open) * (1 - Math.pow(0.0015, dt));
    const handOpen = easeInOut(clamp(user.open));
    const apart = Math.max(opened, handOpen);

    // The opening: chalk lines draw each part (bottom first), then the solid rises through them.
    const built = smooth(1.05, 2.7, since);
    parts.forEach((part, k) => {
      const kk = k - N / 2;
      // Opened on the scroll: the diagonal staircase. Opened by hand: a plain vertical stack.
      part.holder.position.set(kk * STEP.x * opened, part.seat + k * STEP.y * apart, 0);
      const drawn = smooth(0.15 + k * 0.09, 0.95 + k * 0.09, since);
      const count = part.lines.geometry.getAttribute('position').count;
      part.lines.geometry.setDrawRange(0, Math.floor((count * drawn) / 2) * 2);
      part.spin.rotation.y = 0;
    });
    // Sketch: full while drawing, gone once built; faint construction lines when apart.
    chalk.opacity = Math.max((1 - smooth(2.3, 3.2, since)) * 0.9, apart * 0.22);
    // Restacking: the crown gives a small turn as it lands.
    byKey('crown').spin.rotation.y = smooth(0.76, 0.9, p) * Math.PI * 0.5;

    // Framing.
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const reserve = compact ? 190 : 0;
    const room = Math.max(0.3, (H - titleBottom - 30 - reserve) / H);
    const fit = (h: number, w: number, hFrac: number, wFrac: number) => Math.max(h / hFrac, w / (wFrac * camera.aspect)) / (2 * tan);
    const distHero = fit(SPAN.closed, SPAN.wide, compact ? 0.32 : 0.47, compact ? 0.78 : 0.36);
    const distOutro = fit(SPAN.closed, SPAN.wide, 0.5, 0.42);
    const distOpen = fit(SPAN.openH, SPAN.openW, room * 0.86, compact ? 0.92 : 0.52);
    const distHand = fit(SPAN.closed + N * STEP.y, SPAN.wide, compact ? 0.6 : 0.8, 0.7);
    const outro = smooth(0.86, 0.97, p);
    const baseD = lerp(lerp(distHero, distHero * 1.06, toCentre), distOutro, outro);
    const dist = lerp(lerp(baseD, distHand, handOpen * (1 - opened)), distOpen, opened);
    const halfW = tan * dist * camera.aspect;
    const halfH = tan * dist;
    // Hero: right of centre, low enough to clear the header. Anatomy: right of the rail.
    const heroX = compact ? 0 : halfW * (W < 1280 ? 0.4 : 0.36);
    const heroY = compact ? halfH * 0.2 : -halfH * 0.06;
    const openX = compact ? 0 : ((railRight + W) / 2 / W - 0.5) * 2 * halfW;
    const below = ((titleBottom + 30 + H - reserve) / 2 / H - 0.5) * 2 * halfH;
    const outroX = compact ? 0 : halfW * 0.42;
    const restX = lerp(lerp(heroX, 0, toCentre), outroX, back);
    const restY = lerp(lerp(heroY, compact ? halfH * 0.1 : 0, toCentre), compact ? halfH * 0.32 : -halfH * 0.02, back);
    const handY = -(N * STEP.y) / 2;
    rig.position.x = lerp(restX, openX, opened);
    rig.position.y = lerp(lerp(restY, handY, handOpen * (1 - opened)), -below - (N * STEP.y) / 2, opened);
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);

    // Turning.
    user.idle += dt;
    const auto = drag.on ? 0 : smooth(1.2, 3, user.idle);
    if (!reduced) spin += dt * (0.28 - 0.16 * apart) * auto;
    if (!drag.on) {
      user.yaw += user.vel * dt;
      user.vel *= Math.pow(0.04, dt);
      user.pitch *= Math.pow(0.2, dt * auto);
    }
    look.x += (look.tx - look.x) * 0.05;
    look.y += (look.ty - look.y) * 0.05;
    const yaw = spin + p * Math.PI * 1.4 + look.x * 0.18 * auto + user.yaw - 0.5;
    for (const part of parts) part.spin.rotation.y += yaw;
    tilt.rotation.x = lerp(0.26, 0.2, apart) + look.y * 0.05 * auto + user.pitch;
    tilt.rotation.z = lerp(0, 0.03, opened);

    // The rising solid: a plane sweeping up the burger, in its own (tilted) frame.
    inner.updateWorldMatrix(true, false);
    if (built < 1) {
      clipLocal.set(new THREE.Vector3(0, -1, 0), lerp(-0.4, SPAN.closed + 0.6, built));
      clip.copy(clipLocal).applyMatrix4(inner.matrixWorld);
    } else clip.set(new THREE.Vector3(0, -1, 0), 1e4);

    // Glow on the chosen (or hovered) part.
    for (const part of parts) {
      const want = part === selected ? 1 : part === hovered ? 0.55 : 0;
      part.glow += (want - part.glow) * (1 - Math.pow(0.002, dt));
      for (const m of part.mats) (m as THREE.MeshPhysicalMaterial).emissiveIntensity = part.glow * 0.14;
    }

    renderer.render(scene, camera);

    for (const el of beats) {
      const [a, b] = el.dataset.beat!.split(',').map(Number);
      const o = smooth(a, a + 0.06, p) * (1 - smooth(b - 0.06, b, p));
      const k = o.toFixed(3);
      if (beatState.get(el) === k) continue;
      beatState.set(el, k);
      el.style.opacity = k;
      el.style.transform = `translate3d(0, ${(1 - o) * 22}px, 0)`;
      el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
    }

    // Dimension lines round the closed burger in the hero, drawn once it is built.
    const heroOn = (1 - smooth(0.08, 0.16, p)) * smooth(2.4, 3.4, since) * (1 - handOpen);
    if (dimW && dimH) {
      if (heroOn > 0.01 && !compact) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const y of [0, SPAN.closed * 0.5, SPAN.closed])
          for (let a = 0; a < 16; a++) {
            const r = y === SPAN.closed ? 2 : 4.6;
            tmp.set(Math.cos((a / 16) * Math.PI * 2) * r, y, Math.sin((a / 16) * Math.PI * 2) * r).applyMatrix4(inner.matrixWorld);
            const s = toScreen(tmp);
            minX = Math.min(minX, s.x);
            maxX = Math.max(maxX, s.x);
            minY = Math.min(minY, s.y);
            maxY = Math.max(maxY, s.y);
          }
        const by = maxY + 34;
        const rx = maxX + 40;
        const t = 7;
        dimPath.setAttribute(
          'd',
          `M${minX},${maxY + 10}V${by + t}M${maxX},${maxY + 10}V${by + t}M${minX},${by}H${maxX}M${minX - t},${by + t}L${minX + t},${by - t}M${maxX - t},${by + t}L${maxX + t},${by - t}` +
            `M${maxX - 30},${minY}H${rx + t}M${maxX - 10},${maxY}H${rx + t}M${rx},${minY}V${maxY}M${rx - t},${minY + t}L${rx + t},${minY - t}M${rx - t},${maxY + t}L${rx + t},${maxY - t}`,
        );
        dimPath.style.opacity = heroOn.toFixed(3);
        dimPath.style.strokeDashoffset = String((1 - smooth(2.4, 3.6, since)) * 1);
        dimW.style.opacity = dimH.style.opacity = heroOn.toFixed(3);
        dimW.style.transform = `translate3d(${(minX + maxX) / 2}px, ${by}px, 0) translate(-50%, -50%)`;
        dimH.style.transform = `translate3d(${rx}px, ${(minY + maxY) / 2}px, 0) translate(-50%, -50%) rotate(-90deg)`;
      } else {
        dimPath.style.opacity = dimW.style.opacity = dimH.style.opacity = '0';
      }
    }

    // The fiche de montage: each row joins its part with an elbowed chalk leader.
    let active = -1;
    callouts.forEach((c, i) => {
      if (p >= c.at) active = i;
    });
    for (const [i, c] of callouts.entries()) {
      c.el.classList.toggle('is-focus', !!selected && selected === c.part);
      const o = smooth(c.at, c.at + 0.04, p) * (1 - smooth(0.74, 0.79, p));
      const shown = compact ? (i === active ? o : 0) : o;
      c.el.classList.toggle('is-on', o > 0.5);
      if (compact) {
        c.el.style.opacity = shown.toFixed(3);
        c.el.style.visibility = shown < 0.01 ? 'hidden' : 'visible';
      }
      if (compact || o < 0.01) {
        c.line.style.opacity = c.dot.style.opacity = '0';
        continue;
      }
      // The part's left edge, on screen (not in the spinning frame).
      c.part.holder.getWorldPosition(tmp);
      const [r, y0, y1] = c.part.pick;
      tmp.y += ((y0 + y1) / 2) * 0.9;
      const centre = toScreen(tmp.clone());
      const edge = toScreen(tmp.clone().add(new THREE.Vector3(-r * 0.9, 0, 0)));
      const x = lerp(centre.x, edge.x, 0.75);
      const y = centre.y;
      const { lx, ly } = c;
      const drawn = smooth(c.at, c.at + 0.035, p);
      const ex = lerp(lx, x, 0.55);
      const end = { x: lerp(lx, x, drawn), y: lerp(ly, y, smooth(0.5, 1, drawn)) };
      c.line.setAttribute('d', `M${lx},${ly} L${lerp(lx, ex, Math.min(1, drawn / 0.5))},${ly} L${end.x},${end.y}`);
      c.dot.setAttribute('cx', String(x));
      c.dot.setAttribute('cy', String(y));
      c.line.style.opacity = o.toFixed(3);
      c.dot.style.opacity = (o * smooth(0.8, 1, drawn)).toFixed(3);
    }

    // Part label for a chosen (or hovered) part while the fiche is away.
    const guided = smooth(0.38, 0.42, p) * (1 - smooth(0.74, 0.79, p));
    const focus = guided < 0.5 ? (selected ?? hovered) : null;
    if (focus && focus !== tipFor) {
      const n = callouts.find((c) => c.part === focus)?.el.dataset.n ?? '';
      tip.querySelector('small')!.textContent = n;
      tip.querySelector('strong')!.textContent = focus.name;
      tip.querySelector('span')!.textContent = focus.note;
    }
    tipFor = focus ?? tipFor;
    tip.classList.toggle('is-on', !!focus);
    if (tipFor) {
      const [, y0, y1] = tipFor.pick;
      tipFor.holder.getWorldPosition(tmp);
      tmp.y += (y0 + y1) / 2;
      const s = toScreen(tmp);
      const tw = tip.offsetWidth;
      const left = s.x + W * 0.18 + tw > W - 16 ? s.x - W * 0.18 - tw : s.x + W * 0.18;
      tip.style.transform = `translate3d(${clamp(left, 16, W - tw - 16)}px, ${clamp(s.y - tip.offsetHeight / 2, 90, H - tip.offsetHeight - 16)}px, 0)`;
    }
    if (hint) {
      // Under the burger, below the dimension line.
      byKey('heel').holder.getWorldPosition(tmp);
      tmp.y -= 0.6;
      const s = toScreen(tmp);
      hint.style.left = `${clamp(s.x, 150, W - 150)}px`;
      hint.style.top = `${clamp(s.y + (compact ? 6 : 64), 0, H - 44)}px`;
      hint.classList.toggle('is-used', user.yaw !== 0 || !!selected);
    }
    if (bar) bar.style.transform = `scaleX(${p.toFixed(4)})`;
  }

  let drawnAt = 0;
  function loop() {
    cancelAnimationFrame(raf);
    const tick = (t: number) => {
      if (!visible || document.hidden) return;
      if (!isLite() || t - drawnAt >= 32) {
        drawnAt = t;
        frame();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  onLite(() => {
    renderer.shadowMap.enabled = false;
    scene.traverse((o) => o instanceof THREE.Mesh && ([] as THREE.Material[]).concat(o.material).forEach((m) => (m.needsUpdate = true)));
    renderer.setPixelRatio(pixelRatio());
    resize();
  });
  (window as unknown as { __stage?: unknown }).__stage = {
    parts: () =>
      parts.map((part) => {
        const [, y0, y1] = part.pick;
        part.holder.getWorldPosition(tmp);
        tmp.y += (y0 + y1) / 2;
        const s = toScreen(tmp);
        return { name: part.name, ...s };
      }),
  };
  // Compile every shader before the first frame, so the opening does not stutter.
  const start = () => {
    stage.classList.add('is-ready');
    loop();
  };
  renderer.compileAsync(scene, camera).then(start, start);
}
