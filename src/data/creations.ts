import menu from './menu.json';

/**
 * "Nos créations": the ten dishes photographed on the current site, each with its old address
 * (/portfolio/project-title-N/) and its category page (/portfolio_entries/<slug>/). When the
 * dish is on the menu, its description and price come from there.
 */
type Item = { name: string; desc: string; price: string };
const find = (cat: string, name: string): Item | undefined =>
  menu.find((c) => c.id === cat)?.items.find((i) => i.name === name);

export const CATEGORIES = [
  { slug: 'burgers', label: 'Burgers', menu: 'burgers' },
  { slug: 'tartines', label: 'Tartines', menu: 'tartines' },
  { slug: 'salades', label: 'Salades', menu: 'salad-bar' },
  { slug: 'pates', label: 'Pâtes', menu: 'pasta-risotto' },
  { slug: 'risottos', label: 'Risottos', menu: 'pasta-risotto' },
  { slug: 'hot-dogs', label: 'Hot dogs', menu: 'hot-dogs' },
  { slug: 'frites', label: 'Frites', menu: 'accompagnements' },
  { slug: 'desserts', label: 'Desserts', menu: 'desserts' },
] as const;

export type Creation = {
  path: string;
  name: string;
  cat: (typeof CATEGORIES)[number]['slug'];
  img: string;
  item?: Item;
};

export const CREATIONS: Creation[] = [
  { path: 'project-title-5', name: 'Le Savoyard', cat: 'burgers', img: 'le-savoyard', item: find('burgers', 'Savoyard') },
  { path: 'project-title-9', name: 'Le Burger à Cheval', cat: 'burgers', img: 'burger-a-cheval', item: find('burgers', 'Le Burger à Cheval') },
  { path: 'project-title-10', name: 'Hot dog Mexicain', cat: 'hot-dogs', img: 'hot-dog-mexicain', item: find('hot-dogs', 'Le Mexicain') },
  { path: 'project-title-6', name: 'Frites Gourmandes', cat: 'frites', img: 'frites-gourmandes' },
  { path: 'project-title-3', name: 'Tartine Libanaise', cat: 'tartines', img: 'tartine-libanaise' },
  { path: 'project-title-7', name: 'Salade Cancún', cat: 'salades', img: 'salade-cancun', item: find('salad-bar', 'Salade la Cancùn') },
  { path: 'project-title-4', name: 'Spaghetti Bolognaise', cat: 'pates', img: 'spaghetti-bolognaise', item: find('pasta-risotto', 'Spaghetti à la sauce Bolognaise') },
  { path: 'project-title-8', name: 'Risotto aux Gambas', cat: 'risottos', img: 'risotto-gambas', item: find('pasta-risotto', 'Le Gambas artichauts') },
  { path: 'project-title-2', name: 'Panna Cotta Framboise', cat: 'desserts', img: 'panna-cotta' },
  { path: 'project-title', name: 'Banoffee Pie', cat: 'desserts', img: 'banoffee-pie', item: find('desserts', 'Banoffee Pie') },
];

export const catLabel = (slug: string) => CATEGORIES.find((c) => c.slug === slug)?.label ?? slug;

/** The home page's "Notre menu" selection, in the current site's order. */
export const MENU_PICKS: [string, string][] = [
  ['salad-bar', 'Salade Atelier'],
  ['salad-bar', 'Salade César (Poulet / Gambas)'],
  ['salad-bar', 'Salade la Cancùn'],
  ['burgers', 'Suprême Chicken'],
  ['burgers', 'L’Atelier'],
  ['starters', 'Chicken fingers'],
  ['hot-dogs', 'Le Basic'],
  ['hot-dogs', 'Le Mexicain'],
  ['desserts', 'Cheese Cake'],
  ['desserts', 'Caramookee'],
  ['tartines', 'La Campagnarde'],
  ['menu-enfants', 'Mini Chicken Burger Nuggets, Frites'],
];
export const picks = () =>
  MENU_PICKS.map(([cat, name]) => {
    const c = menu.find((m) => m.id === cat)!;
    return { cat: c.name, ...c.items.find((i) => i.name === name)! };
  });
