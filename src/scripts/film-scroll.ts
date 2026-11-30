/**
 * The product film, played by the scroll: the section pins and each scroll position shows one
 * frame of the film (the technique of burn-bolt's evolution section, tuned the same way).
 *
 * Smoothness comes from never waiting and never doing two things at once:
 *  - frames arrive coarse-to-fine (every 8th, then every 4th, 2nd, all), so a fast first scroll
 *    already finds a frame near every position, and the gaps fill in behind it;
 *  - they are kept as compressed blobs and decoded one at a time, straight to the size they are
 *    drawn at, only in a small window around the frame on screen;
 *  - the frame shown eases toward the scroll position, and between two frames the next one is
 *    blended in by how far along it is, so motion stays continuous at any scroll speed even
 *    though the film only has 24 frames a second;
 *  - the canvas never holds more pixels than the frames do (no wasted 2× upscaling);
 *  - one animation loop runs while the section is on screen and draws only when the picture changes.
 */
import { isLite, onLite } from './lite';

type Manifest = { count: number; w: number; h: number; sets: { name: string; w: number }[] };

const WINDOW = 14; // decoded frames kept either side of the one on screen
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Scroll position → film position, through "scroll:film" knots (linear between them). */
function curve(spec: string | undefined) {
  const knots = (spec || '0:0,1:1').split(',').map((k) => k.split(':').map(Number) as [number, number]);
  return (p: number) => {
    for (let k = 1; k < knots.length; k++) {
      const [x0, y0] = knots[k - 1];
      const [x1, y1] = knots[k];
      if (p <= x1) return y0 + ((p - x0) / (x1 - x0 || 1)) * (y1 - y0);
    }
    return knots[knots.length - 1][1];
  };
}

export function mountFilm(section: HTMLElement) {
  const base = section.dataset.film!;
  const timeOf = curve(section.dataset.curve);
  const canvas = section.querySelector<HTMLCanvasElement>('[data-film-canvas]')!;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const beats = [...section.querySelectorAll<HTMLElement>('[data-beat]')];
  const rail = section.querySelector<HTMLElement>('[data-rail]');
  const loading = section.querySelector<HTMLElement>('[data-loading]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    near.disconnect();
    fetch(`${base}/manifest.json`)
      .then((r) => r.json())
      .then(play)
      .catch(() => section.classList.add('is-missing'));
  };
  // Begin fetching once the page has settled, or as soon as the visitor heads this way.
  const near = new IntersectionObserver(([e]) => e.isIntersecting && start(), { rootMargin: '200% 0px' });
  near.observe(section);
  const onLoad = () => setTimeout(start, 1500);
  if (document.readyState === 'complete') onLoad();
  else addEventListener('load', onLoad, { once: true });

  function play(m: Manifest) {
    const blobs: (Blob | undefined)[] = new Array(m.count);
    const bitmaps = new Map<number, ImageBitmap>();
    const decoding = new Set<number>();
    let set = m.sets[0];
    let want = 0; // frame the scroll asks for (the earlier of the two being blended)
    let shown = '';
    let eased = 0; // frame index, easing toward `want`
    let dir = 1;
    let running = false;
    let raf = 0;
    let last = performance.now();
    const fit = { x: 0, y: 0, w: 0, h: 0, bw: 0, bh: 0 };

    // Cover the screen, centred. The canvas resolution follows the frames, not the screen: a
    // 1920 px film drawn on a 2× display gains nothing from a 3000 px canvas, it only costs.
    const size = () => {
      const r = canvas.getBoundingClientRect();
      const cover = Math.max(r.width / m.w, r.height / m.h);
      const drawn = m.w * cover; // CSS px width of the frame on screen
      const ratio = devicePixelRatio || 1;
      // The light version (lite.ts) takes the small set at one pixel per CSS pixel.
      const light = isLite();
      const nextSet = !light && drawn * ratio > 1400 ? m.sets[0] : m.sets[m.sets.length - 1];
      const dpr = light ? 1 : clamp(nextSet.w / drawn, 1, Math.min(ratio, 2));
      const cw = Math.round(r.width * dpr);
      const ch = Math.round(r.height * dpr);
      const w = Math.round(drawn * dpr);
      const h = Math.round(m.h * cover * dpr);
      const changed = cw !== canvas.width || ch !== canvas.height || nextSet !== set;
      if (!changed && fit.w) return;
      canvas.width = cw;
      canvas.height = ch;
      ctx.imageSmoothingQuality = 'high';
      Object.assign(fit, { w, h, x: Math.round((cw - w) / 2), y: Math.round((ch - h) / 2) });
      fit.bw = Math.min(w, nextSet.w);
      fit.bh = Math.round((fit.bw * m.h) / m.w);
      if (nextSet !== set) {
        set = nextSet;
        if (gen) {
          blobs.fill(undefined);
          queue();
        }
      }
      shown = '';
      bitmaps.forEach((b) => b.close());
      bitmaps.clear();
      fill();
    };

    const url = (i: number) => `${base}/${set.name}/${String(i).padStart(3, '0')}.webp`;

    // Coarse to fine: every 8th frame, then every 4th, every 2nd, then the rest.
    let order: number[] = [];
    let next = 0;
    let got = 0;
    let gen = 0; // bumped when the frame size set changes, retiring the old download chains
    const queue = () => {
      gen++;
      const seen = new Set<number>();
      order = [];
      for (const step of [8, 4, 2, 1])
        for (let i = 0; i < m.count; i += step)
          if (!seen.has(i)) {
            seen.add(i);
            order.push(i);
          }
      if (!seen.has(m.count - 1)) order.splice(1, 0, m.count - 1);
      next = 0;
      got = 0;
      for (let k = 0; k < 6; k++) pump();
    };
    const pump = () => {
      if (next >= order.length) return;
      const i = order[next++];
      const forSet = set;
      const mine = gen;
      fetch(url(i), { priority: 'low' } as RequestInit)
        .then((r) => (r.ok ? r.blob() : Promise.reject()))
        .then((b) => {
          if (forSet !== set) return;
          blobs[i] = b;
          got++;
          if (loading) {
            loading.style.transform = `scaleX(${got / m.count})`;
            if (got === m.count) loading.style.opacity = '0';
          }
          if (Math.abs(i - want) <= WINDOW || !shown) fill();
        })
        .catch(() => {})
        .finally(() => mine === gen && pump());
    };

    const draw = (pos: number) => {
      const a = Math.floor(pos);
      const t = pos - a;
      const A = bitmaps.get(a);
      const B = bitmaps.get(Math.min(m.count - 1, a + 1));
      const blend = B && t > 0.02 ? Math.round(t * 32) / 32 : 0; // 32 steps: smooth, but not a redraw every frame
      if (A && (blend || !B || t <= 0.02)) {
        const key = `${a}:${blend}`;
        if (key === shown) return;
        shown = key;
        ctx.globalAlpha = 1;
        ctx.drawImage(A, fit.x, fit.y, fit.w, fit.h);
        if (blend) {
          ctx.globalAlpha = blend;
          ctx.drawImage(B!, fit.x, fit.y, fit.w, fit.h);
          ctx.globalAlpha = 1;
        }
      } else {
        // The pair isn't decoded yet: the nearest decoded frame, so a fast scroll never shows a blank.
        let i = -1;
        for (let d = 0; d < m.count; d++) {
          if (bitmaps.has(a - d)) {
            i = a - d;
            break;
          }
          if (bitmaps.has(a + d)) {
            i = a + d;
            break;
          }
        }
        if (i < 0 || shown === `n${i}`) return;
        shown = `n${i}`;
        ctx.globalAlpha = 1;
        ctx.drawImage(bitmaps.get(i)!, fit.x, fit.y, fit.w, fit.h);
      }
      section.classList.add('is-ready');
    };

    // The light version decodes every other frame (the nearest decoded one stands in).
    const needs = (i: number) =>
      i >= 0 && i < m.count && (!isLite() || i % 2 === 0) && !!blobs[i] && !bitmaps.has(i) && !decoding.has(i);
    const nextFrame = () => {
      // The pair on screen first, then outward, ahead of the scroll before behind it.
      if (needs(want)) return want;
      if (needs(want + 1)) return want + 1;
      for (let d = 0; d <= WINDOW; d++) {
        if (needs(want + d * dir)) return want + d * dir;
        if (needs(want - d * dir)) return want - d * dir;
      }
      // Nothing near is missing: keep one frame of every 8 decoded, for fast jumps.
      for (let i = 0; i < m.count; i += 8) if (needs(i) && bitmaps.size < WINDOW * 2 + m.count / 8) return i;
      return -1;
    };
    const fill = () => {
      if (!fit.w || decoding.size) return;
      const i = nextFrame();
      if (i < 0) return;
      const w = fit.bw;
      decoding.add(i);
      createImageBitmap(blobs[i]!, { resizeWidth: fit.bw, resizeHeight: fit.bh, resizeQuality: isLite() ? 'medium' : 'high' })
        .then((bm) => {
          if (w !== fit.bw || (Math.abs(i - want) > WINDOW + 2 && i % 8)) bm.close();
          else {
            bitmaps.set(i, bm);
            draw(eased);
          }
        })
        .catch(() => (blobs[i] = undefined))
        .finally(() => {
          decoding.delete(i);
          fill();
        });
    };
    const trim = () => {
      for (const [i, bm] of bitmaps)
        if (Math.abs(i - want) > WINDOW && i % 8) {
          bm.close();
          bitmaps.delete(i);
        }
    };

    const states = new Map<HTMLElement, string>();
    const tick = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const r = section.getBoundingClientRect();
      const total = r.height - innerHeight;
      const p = total > 0 ? clamp(-r.top / total) : 0;
      const target = timeOf(p) * (m.count - 1);
      eased = reduced ? target : eased + (target - eased) * (1 - Math.exp(-dt * 12));
      if (Math.abs(target - eased) < 0.002) eased = target;
      const f = Math.floor(eased);
      if (f !== want) {
        dir = f > want ? 1 : -1;
        want = f;
        trim();
        fill();
      }
      draw(eased);
      const q = eased / (m.count - 1);
      for (const el of beats) {
        const [a, b] = el.dataset.beat!.split(',').map(Number);
        const o = smooth(a, a + 0.05, q) * (1 - smooth(b - 0.05, b, q));
        const key = o.toFixed(3);
        if (states.get(el) === key) continue;
        states.set(el, key);
        el.style.opacity = key;
        el.style.transform = `translate3d(0, ${((1 - o) * 18).toFixed(1)}px, 0)`;
        el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
      }
      if (rail) rail.style.transform = `scaleY(${q.toFixed(4)})`;
      raf = requestAnimationFrame(tick);
    };

    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !running) {
        running = true;
        size();
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else if (!e.isIntersecting) {
        running = false;
        cancelAnimationFrame(raf);
      }
    }).observe(section);
    addEventListener('resize', () => {
      size();
      draw(eased);
    });
    size();
    onLite(size);
    queue();
  }
}
