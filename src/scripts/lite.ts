/**
 * The light version of the site, for devices that can't keep up with the full one: the same
 * page, holding still. Looping decorations stop (any one of them keeps the screen redrawing at
 * its full refresh rate, which on a weak graphics chip stutters the page and everything else
 * on the machine, other tabs included), blurs go, the 3D stage renders at one pixel per CSS
 * pixel and at most 30 times a second, and the film decodes every other frame from its small
 * set. See references/performance.md in the 3dwebsite skill.
 *
 * Decided up front from what the device says about itself (very little memory or few cores,
 * Data Saver, a 2G connection), and otherwise by watching the page: if scrolling keeps visibly
 * stuttering, the page switches to light for the rest of the visit. `?lite=1` or `?lite=0`
 * forces either version, for testing.
 */
type DeviceNavigator = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
};

const KEY = 'site-lite';
let forced: boolean | null = null;
try {
  const q = new URLSearchParams(location.search).get('lite');
  if (q === '1' || q === '0') forced = q === '1';
} catch {
  // No query string to read.
}

function initial(): boolean {
  if (forced !== null) return forced;
  try {
    if (sessionStorage.getItem(KEY) === '1') return true;
  } catch {
    // Storage blocked: decide afresh.
  }
  const n = navigator as DeviceNavigator;
  return (
    (n.deviceMemory ?? 8) <= 2 ||
    (n.hardwareConcurrency || 8) <= 2 ||
    n.connection?.saveData === true ||
    /2g/.test(n.connection?.effectiveType ?? '')
  );
}

let lite = initial();
const listeners = new Set<() => void>();
document.documentElement.classList.toggle('lite', lite);

function goLite() {
  if (lite) return;
  lite = true;
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    // Light for this page view only.
  }
  document.documentElement.classList.add('lite');
  listeners.forEach((l) => l());
}

/**
 * Watches frame pacing only while the visitor scrolls (no loop runs otherwise), judged by what
 * the eye sees rather than against the screen's refresh rate: a 165 Hz screen scrolling at 110
 * frames a second looks smooth. Each second of scrolling is bad when over a third of it is
 * spent in stalls (frames longer than 34 ms, two missed frames even at 60 Hz) or it runs under
 * 30 frames a second; three bad seconds in a row switch the page to light (a page still loading
 * its next section can stall for a second or two on any machine). The first few seconds,
 * while the page is still loading, don't count.
 */
function watch() {
  const born = performance.now();
  let sampling = false;
  let last = 0;
  let until = 0;
  let bad = 0;
  let frames = 0;
  let total = 0;
  let stalled = 0;
  const judge = () => {
    const fps = (frames * 1000) / total;
    bad = stalled / total > 0.35 || fps < 30 ? bad + 1 : 0;
    frames = total = stalled = 0;
    if (bad >= 3) {
      goLite();
      removeEventListener('scroll', onScroll);
    }
  };
  const frame = (t: number) => {
    // A hidden tab stops drawing; that pause isn't the device struggling.
    if (document.hidden) frames = total = stalled = 0;
    else if (last) {
      const gap = t - last;
      frames++;
      total += gap;
      if (gap > 34) stalled += gap;
    }
    last = t;
    if (total >= 1000) judge();
    if (t < until && !lite) requestAnimationFrame(frame);
    else {
      sampling = false;
      last = 0;
      frames = total = stalled = 0;
    }
  };
  const onScroll = () => {
    if (document.hidden || performance.now() - born < 4000) return;
    until = performance.now() + 800;
    if (!sampling) {
      sampling = true;
      requestAnimationFrame(frame);
    }
  };
  addEventListener('scroll', onScroll, { passive: true });
}
if (!lite && forced === null) watch();

/** Whether the light version is on right now. */
export const isLite = () => lite;

/** Runs `fn` when the page switches to the light version mid-visit. */
export function onLite(fn: () => void) {
  listeners.add(fn);
}
