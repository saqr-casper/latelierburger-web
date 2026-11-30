/**
 * Ordering without a back office: the salad composer and the menu's "bon de commande" both end
 * in a WhatsApp message to the number the current site already uses for its WhatsApp button.
 */
const WA = '212661643830';
const wa = (text: string) => `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
const price = (s: string) => Number((s.match(/\d+/) ?? ['0'])[0]);

/** "Composez votre salade": a base, up to five ingredients, a sauce. */
export function mountComposer(root: HTMLElement) {
  const count = root.querySelector<HTMLElement>('[data-count]')!;
  const list = root.querySelector<HTMLElement>('[data-lines-list]')!;
  const empty = root.querySelector<HTMLElement>('[data-empty]')!;
  const send = root.querySelector<HTMLAnchorElement>('[data-send]')!;
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input[name="ingredient"]')];
  const pick = (name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '';
  const render = () => {
    const chosen = boxes.filter((b) => b.checked).map((b) => b.value);
    count.textContent = String(chosen.length);
    // Five is the recipe: the other boxes rest until one is taken off.
    boxes.forEach((b) => (b.disabled = !b.checked && chosen.length >= 5));
    root.classList.toggle('is-full', chosen.length >= 5);
    const lines = [['Base', pick('base')], ...chosen.map((c, i) => [`Ingrédient ${i + 1}`, c]), ['Sauce', pick('sauce')]];
    list.innerHTML = '';
    for (const [k, v] of lines) {
      const li = document.createElement('li');
      li.innerHTML = '<span></span><b></b>';
      li.children[0].textContent = k;
      li.children[1].textContent = v;
      list.append(li);
    }
    empty.hidden = chosen.length > 0;
    send.classList.toggle('is-off', chosen.length === 0);
    send.href = wa(
      `Bonjour L’Atelier Burger, je souhaite commander une salade composée (69 DH) :\n• Base : ${pick('base')}\n${chosen
        .map((c) => `• ${c}`)
        .join('\n')}\n• Sauce : ${pick('sauce')}\nMerci !`,
    );
  };
  root.addEventListener('change', render);
  send.addEventListener('click', (e) => {
    if (send.classList.contains('is-off')) e.preventDefault();
  });
  render();
}

type Line = { name: string; price: string; qty: number };
const KEY = 'atelier-bon';

/** The menu's order slip: + on any dish, then send it to the chosen atelier on WhatsApp. */
export function mountOrder(root: HTMLElement) {
  const fab = root.querySelector<HTMLButtonElement>('[data-bon-open]')!;
  const panel = root.querySelector<HTMLElement>('[data-bon-panel]')!;
  const list = root.querySelector<HTMLElement>('[data-bon-lines]')!;
  const totalEl = root.querySelector<HTMLElement>('[data-bon-total]')!;
  const countEl = root.querySelector<HTMLElement>('[data-bon-count]')!;
  const form = root.querySelector<HTMLFormElement>('[data-bon-form]')!;
  let lines: Line[] = [];
  try {
    lines = JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    lines = [];
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(lines));
    } catch {
      /* Kept for this page only. */
    }
  };
  const render = () => {
    const n = lines.reduce((s, l) => s + l.qty, 0);
    const total = lines.reduce((s, l) => s + price(l.price) * l.qty, 0);
    countEl.textContent = String(n);
    root.classList.toggle('has-lines', n > 0);
    totalEl.textContent = `${total} DH`;
    list.innerHTML = '';
    lines.forEach((l, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="bon-line__name"></span><span class="bon-line__qty"><button type="button" data-d="-1" aria-label="Retirer un">−</button><b></b><button type="button" data-d="1" aria-label="Ajouter un">+</button></span><span class="bon-line__price"></span>`;
      li.querySelector('.bon-line__name')!.textContent = l.name;
      li.querySelector('b')!.textContent = String(l.qty);
      li.querySelector('.bon-line__price')!.textContent = `${price(l.price) * l.qty} DH`;
      li.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
        b.addEventListener('click', () => {
          l.qty += Number(b.dataset.d);
          if (l.qty <= 0) lines.splice(i, 1);
          save();
          render();
        }),
      );
      list.append(li);
    });
    document.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => {
      const q = lines.find((l) => l.name === b.dataset.add)?.qty ?? 0;
      b.classList.toggle('is-in', q > 0);
      b.querySelector('b')!.textContent = q ? String(q) : '';
    });
  };
  document.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((b) =>
    b.addEventListener('click', () => {
      const name = b.dataset.add!;
      const l = lines.find((x) => x.name === name);
      if (l) l.qty++;
      else lines.push({ name, price: b.dataset.price!, qty: 1 });
      save();
      render();
      fab.classList.remove('bump');
      void fab.offsetWidth;
      fab.classList.add('bump');
    }),
  );
  const toggle = (open: boolean) => {
    root.classList.toggle('is-open', open);
    fab.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  };
  fab.addEventListener('click', () => toggle(panel.hidden));
  root.querySelector('[data-bon-close]')?.addEventListener('click', () => toggle(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && toggle(false));
  const mode = form.querySelector<HTMLSelectElement>('[name="mode"]')!;
  const address = form.querySelector<HTMLElement>('[data-address]')!;
  const syncMode = () => (address.hidden = mode.value !== 'Livraison');
  mode.addEventListener('change', syncMode);
  syncMode();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!lines.length || !form.reportValidity()) return;
    const d = new FormData(form);
    const total = lines.reduce((s, l) => s + price(l.price) * l.qty, 0);
    const text = [
      `Bonjour L’Atelier Burger ${d.get('atelier')}, voici ma commande :`,
      ...lines.map((l) => `• ${l.qty} × ${l.name} (${l.price})`),
      `Total indicatif : ${total} DH`,
      `${d.get('mode')}${d.get('mode') === 'Livraison' ? ` : ${d.get('adresse') || ''}` : ''}`,
      `Nom : ${d.get('nom') || ''}`,
      d.get('note') ? `Remarque : ${d.get('note')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    window.open(wa(text), '_blank', 'noopener');
  });
  form.querySelector('[data-bon-clear]')?.addEventListener('click', () => {
    lines = [];
    save();
    render();
  });
  render();
}

/** The menu's search: hides dishes (and empty sections) that do not match. */
export function mountSearch(input: HTMLInputElement) {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const items = [...document.querySelectorAll<HTMLElement>('[data-dish]')].map((el) => ({ el, text: fold(el.textContent ?? '') }));
  const sections = [...document.querySelectorAll<HTMLElement>('[data-cat]')];
  const none = document.querySelector<HTMLElement>('[data-none]');
  input.addEventListener('input', () => {
    const q = fold(input.value.trim());
    let shown = 0;
    for (const { el, text } of items) {
      const ok = !q || text.includes(q);
      el.hidden = !ok;
      if (ok) shown++;
    }
    for (const s of sections) s.hidden = !!q && !s.querySelector('[data-dish]:not([hidden])');
    if (none) none.hidden = shown > 0;
  });
}
