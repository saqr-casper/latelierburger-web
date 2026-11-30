/**
 * A horizontal run driven by the vertical scroll: the section is as tall as the track is wide,
 * its inside stays pinned, and the track slides left as the visitor scrolls down. On narrow
 * screens (or with reduced motion) the track simply scrolls sideways under the finger.
 */
export function mountHScroll(section: HTMLElement) {
  const track = section.querySelector<HTMLElement>('[data-htrack]');
  const bar = section.querySelector<HTMLElement>('[data-hbar]');
  if (!track) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let span = 0;
  let on = false;
  const measure = () => {
    on = !reduced && innerWidth >= 820;
    section.classList.toggle('is-pinned', on);
    track.style.transform = '';
    span = Math.max(0, track.scrollWidth - track.clientWidth);
    section.style.height = on ? `${innerHeight + span}px` : '';
    update();
  };
  const update = () => {
    if (!on) return;
    const r = section.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
    track.style.transform = `translate3d(${-t * span}px, 0, 0)`;
    if (bar) bar.style.transform = `scaleX(${t.toFixed(4)})`;
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', measure);
  measure();
  // Images change the width once they load.
  track.querySelectorAll('img').forEach((img) => img.addEventListener('load', measure, { once: true }));
}
