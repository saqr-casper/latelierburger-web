import Lenis from 'lenis';
// First, so the light version's class is set before anything animates.
import './lite';
import { mountComposer, mountOrder, mountSearch } from './order';

/** Interactions shared by every page: smooth scroll, header, menu, reveals, tilt, sliders. */

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
document.documentElement.classList.remove('no-js');

// Looping decorations rest while their block is off screen: nobody sees them there, and any
// animation on screen keeps the page redrawing at the display's full refresh rate.
const offscreen = new IntersectionObserver(
  (entries) => entries.forEach((e) => e.target.classList.toggle('offscreen', !e.isIntersecting)),
  { rootMargin: '120px 0px' },
);
document.querySelectorAll('main > *').forEach((el) => offscreen.observe(el));

// Smooth, weighted scrolling (native scrolling when motion is reduced).
let lenis: Lenis | null = null;
if (!reduced) {
  lenis = new Lenis({ autoRaf: true, lerp: 0.11, wheelMultiplier: 0.95, anchors: { offset: -96 } });
}

// Header: glass once the page moves, tucked away while reading down, back on the way up.
const header = document.querySelector<HTMLElement>('[data-header]');
const darkBands = [...document.querySelectorAll<HTMLElement>('.reel, .flood')];
let lastY = 0;
const onScroll = () => {
  const y = scrollY;
  // Over the black film the header takes its dark look, whatever the theme.
  const h = header?.offsetHeight ?? 0;
  header?.classList.toggle(
    'on-dark',
    darkBands.some((b) => {
      const r = b.getBoundingClientRect();
      return r.top <= h / 2 && r.bottom >= h / 2;
    }),
  );
  header?.classList.toggle('is-scrolled', y > 24);
  header?.classList.toggle('is-hidden', y > 600 && y > lastY + 4 && !document.body.classList.contains('menu-open'));
  if (y < lastY - 4 || y < 600) header?.classList.remove('is-hidden');
  lastY = y;
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Light / dark switch: remembered per visitor, follows the system until they choose.
const setTheme = (t: 'light' | 'dark', remember: boolean) => {
  const root = document.documentElement;
  root.classList.add('theme-anim');
  root.dataset.theme = t;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#efede6' : '#191d1c');
  if (remember)
    try {
      localStorage.setItem('theme', t);
    } catch {}
  window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
  setTimeout(() => root.classList.remove('theme-anim'), 600);
};
document.querySelectorAll('[data-theme-toggle]').forEach((b) =>
  b.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true)),
);
matchMedia('(prefers-color-scheme: light)').addEventListener('change', (e) => {
  let chosen = null;
  try {
    chosen = localStorage.getItem('theme');
  } catch {}
  if (!chosen) setTheme(e.matches ? 'light' : 'dark', false);
});

// Mobile menu.
const burger = document.querySelector<HTMLButtonElement>('[data-burger]');
burger?.addEventListener('click', () => {
  const open = document.body.classList.toggle('menu-open');
  burger.setAttribute('aria-expanded', String(open));
  if (open) lenis?.stop();
  else lenis?.start();
});
document.querySelectorAll('.mobile-menu a').forEach((a) =>
  a.addEventListener('click', () => {
    document.body.classList.remove('menu-open');
    lenis?.start();
  }),
);

// Headlines rise word by word.
document.querySelectorAll<HTMLElement>('[data-split]').forEach((el) => {
  let i = 0;
  const wrap = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        for (const part of child.textContent!.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) {
            frag.append(' ');
            continue;
          }
          const w = document.createElement('span');
          w.className = 'w';
          const s = document.createElement('span');
          s.style.setProperty('--i', String(i++));
          s.textContent = part;
          w.append(s);
          frag.append(w);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName !== 'BR') {
        // Keep styled spans (serif accents) intact, rising as one word.
        const w = document.createElement('span');
        w.className = 'w';
        const inner = document.createElement('span');
        inner.style.setProperty('--i', String(i++));
        child.replaceWith(w);
        inner.append(child);
        w.append(inner);
      }
    }
  };
  wrap(el);
  el.classList.add('split-words');
  el.setAttribute('data-reveal-split', '');
});

// Reveal on entry.
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    }
  },
  { rootMargin: '0px 0px -10% 0px', threshold: 0.05 },
);
document.querySelectorAll('[data-reveal], [data-reveal-split], .tl').forEach((el) => io.observe(el));

// Porcelain panels and cards lean toward the pointer.
if (fine && !reduced) {
  document.querySelectorAll<HTMLElement>('[data-tilt]').forEach((el) => {
    const target = el.querySelector<HTMLElement>('[data-tilt-target]') ?? el;
    const max = Number(el.dataset.tilt) || 8;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      target.style.transform = `rotateX(${(0.5 - y) * max}deg) rotateY(${(x - 0.5) * max}deg)`;
      target.style.setProperty('--mx', `${x * 100}%`);
      target.style.setProperty('--my', `${y * 100}%`);
    });
    el.addEventListener('pointerleave', () => (target.style.transform = ''));
  });
  // A soft light follows the pointer across cards.
  document.querySelectorAll<HTMLElement>('.card').forEach((el) =>
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    }),
  );
  // Buttons pull gently toward the cursor.
  document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`;
    });
    el.addEventListener('pointerleave', () => (el.style.transform = ''));
  });
}

// Images inside [data-parallax] drift against the scroll.
const parallax = [...document.querySelectorAll<HTMLElement>('[data-parallax]')];
if (parallax.length && !reduced) {
  const tick = () => {
    for (const el of parallax) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const k = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      const img = el.querySelector<HTMLElement>('img, video');
      if (img) img.style.transform = `translate3d(0, ${k * -8}%, 0) scale(1.12)`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Timeline line fills as you read down it.
const timeline = document.querySelector<HTMLElement>('[data-timeline]');
if (timeline) {
  const fill = () => {
    const r = timeline.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (innerHeight * 0.6 - r.top) / r.height));
    timeline.style.setProperty('--tl', t.toFixed(3));
  };
  addEventListener('scroll', fill, { passive: true });
  fill();
}

// Testimonials.
document.querySelectorAll<HTMLElement>('[data-quotes]').forEach((root) => {
  const items = [...root.querySelectorAll<HTMLElement>('.quote')];
  const dots = [...root.querySelectorAll<HTMLElement>('.quotes__dots i')];
  let i = 0;
  let timer = 0;
  const show = (n: number) => {
    i = (n + items.length) % items.length;
    items.forEach((q, k) => {
      q.hidden = k !== i;
      q.classList.toggle('is-in', k === i);
    });
    dots.forEach((d, k) => d.classList.toggle('is-on', k === i));
  };
  const auto = () => {
    clearInterval(timer);
    if (!reduced) timer = window.setInterval(() => show(i + 1), 9000);
  };
  root.querySelector('[data-prev]')?.addEventListener('click', () => (show(i - 1), auto()));
  root.querySelector('[data-next]')?.addEventListener('click', () => (show(i + 1), auto()));
  show(0);
  auto();
});

// Menu index: highlight the section in view.
const faqLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-spy] a')];
if (faqLinks.length) {
  const groups = faqLinks.map((a) => document.querySelector<HTMLElement>(a.hash)!);
  const spy = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        faqLinks.forEach((a) => a.classList.toggle('is-active', a.hash === `#${e.target.id}`));
      }
    },
    { rootMargin: '-40% 0px -55% 0px' },
  );
  groups.forEach((g) => g && spy.observe(g));
}

// Forms (contact, franchise): the message leaves on WhatsApp, the site has no back office.
document.querySelectorAll<HTMLFormElement>('[data-wa]').forEach((form) => {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const d = new FormData(form);
    const lines = [form.dataset.wa!, ''];
    for (const [k, v] of d.entries()) if (String(v).trim()) lines.push(`${k} : ${v}`);
    window.open(`https://wa.me/212661643830?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
    form.querySelector('[data-sent]')?.removeAttribute('hidden');
  });
});

// The video loads YouTube only when the visitor asks for it.
document.querySelectorAll<HTMLButtonElement>('[data-yt]').forEach((b) =>
  b.addEventListener('click', () => {
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&rel=0`;
    f.title = b.getAttribute('aria-label') ?? 'Vidéo';
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    f.allowFullscreen = true;
    b.replaceWith(f);
  }),
);

document.querySelectorAll<HTMLElement>('[data-composer]').forEach(mountComposer);
document.querySelectorAll<HTMLElement>('[data-bon]').forEach(mountOrder);
document.querySelectorAll<HTMLInputElement>('[data-search]').forEach(mountSearch);
