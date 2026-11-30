export const SITE = {
  name: 'L’Atelier Burger',
  tagline: 'Burger de caractère',
  title: 'L’Atelier Burger · Vos burgers de caractère à Rabat',
  description:
    'L’Atelier Burger est un concept de cuisine maison qui fusionne plusieurs cuisines : les burgers, hot dogs, pâtes, tartines et plus encore. Nous sommes à Rabat, Hay Riad. Vous pouvez venir sur place ou demander une livraison.',
  since: '2016',
  hours: '7j/7 de midi à 23h',
};

export const CONTACT = {
  tel: '0537 56 43 79',
  telHref: 'tel:+212537564379',
  gsm: '0666 62 82 66',
  gsmHref: 'tel:+212666628266',
  // The WhatsApp button of the current site points to this number.
  whatsapp: '212661643830',
  whatsappLabel: '0661 64 38 30',
};

export const wa = (text: string) => `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(text)}`;

export const RESTAURANTS = [
  {
    city: 'Rabat',
    area: 'Hay Riad',
    tel: '0537 564 379',
    address: 'Résidence Riad, 6 Angle Avenues Al Araar et Azzaitoune, Hay Riad, Rabat',
  },
  { city: 'Témara', area: 'Wifak', tel: '0537 617 049', address: 'Résidence Machaallah 3 Al Wifaq, Témara' },
  { city: 'Casablanca', area: 'Anfa', tel: '0522 491 002', address: '7, Angle Rue Clos De Provence et Franklin Gauthier, Casablanca' },
  { city: 'Casablanca', area: 'Sidi Maarouf', tel: '0522 787 311', address: 'Lotissement La Colline, Immeuble « ABB », Sidi Maarouf, Casablanca' },
  {
    city: 'Kénitra',
    area: 'Centre',
    tel: '0537 396 900',
    address: 'Angle Avenue Mohamed Diouri et rue Qortoba, Résidence Harouach, Magasins 3 et 4, Kénitra',
  },
].map((r) => ({
  ...r,
  telHref: `tel:+212${r.tel.replace(/\s/g, '').slice(1)}`,
  maps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`L'Atelier Burger ${r.address}`)}`,
}));

export const SOCIAL = [
  { name: 'Facebook', href: 'https://www.facebook.com/AtelierBurger' },
  { name: 'Instagram', href: 'https://www.instagram.com/latelierburgerofficiel/' },
];

export const VIDEO = 'https://www.youtube.com/watch?v=OuGTaMGrw5U';

export const NAV = [
  { label: 'Accueil', href: '/' },
  { label: 'Menu', href: '/menu/' },
  { label: 'Franchise', href: '/la-franchise/' },
  { label: 'Contact', href: '/contact/' },
];

export const STORY = [
  'L’Atelier Burger a été créé pour faire la révolution du burger gourmet à base de produits sains et de qualité ! Créé par les fondateurs de Yoka Sushi, aimant la restauration et à cheval sur la satisfaction de tous leurs clients, ils ont importé un style de restauration rapide et gourmet pour enchanter les goûts des consommateurs de Rabat.',
];

export const CREATIONS_INTRO = [
  'Nous savons vraiment comment transformer les aliments en créations saines et délicieuses.',
  'Que vous dégustiez nos salades, burgers, pâtes ou bien hot dogs, nous nous sommes assurés que le goût et la qualité sont toujours au rendez-vous !',
];

/** Figures that all come from the current site. */
export const FACTS = [
  { value: '2016', label: 'Maison de qualité depuis' },
  { value: '5', label: 'Ateliers : Rabat, Témara, Casablanca ×2, Kénitra' },
  { value: '25', label: 'Burgers à la carte' },
  { value: '12h–23h', label: 'Ouvert 7j/7, sur place, à emporter, en livraison' },
];

export const TESTIMONIALS = [
  {
    quote:
      'J’ai commandé des hamburgers comme première livraison depuis qu’ils ont rouvert ici pendant le confinement. Et ce fut un succès. J’ai commandé le burger L’Atelier et l’Italiano avec des potatoes et des frites. Les portions sont généreuses, la viande est vraiment épaisse et juteuse et chaque bouchée vous donne un nouveau goût. Je recommande à 100 %. La livraison a également été rapide, environ 30 minutes, je crois.',
    name: 'Nono The foodie',
    role: 'Cliente L’Atelier Burger Rabat',
  },
  {
    quote: 'Lieu chaleureux, convient pour les groupes, portions généreuses et prix attractifs.',
    name: 'Aness B',
    role: 'Client L’Atelier Burger Rabat',
  },
];

export const FRANCHISE = {
  lead: 'L’Atelier Burger est un modèle d’investissement, idéal dans un secteur en croissance constante, modulable en fonction du marché et de votre localisation. Rejoignez un réseau sans contraintes et avec un fort potentiel de rentabilité.',
  support: 'Avec l’Atelier Burger, vous bénéficiez d’un accompagnement personnalisé pour la mise en place de votre point de vente.',
  title: 'La Franchise L’Atelier Burger',
  intro: 'Rejoindre l’Atelier Burger, c’est bénéficier de plusieurs avantages',
  network: 'Rejoindre un réseau sans contraintes, sans droit d’entrée et sans royalties sur le chiffre d’affaires.',
  concept:
    'L’Atelier Burger, c’est des burgers gourmets cuisinés à base de produits frais sélectionnés par nos soins, sur demande et à la commande, à déguster sur place ou à emporter. Notre pain fait maison, fabriqué spécialement pour nous suivant une recette typiquement française, agrémenté d’ingrédients transformés avec passion, fait tout pour offrir l’expérience d’un repas savoureux cuisiné devant vous.',
  motto: 'Un investissement minimum, pour une rentabilité maximum.',
  points: [
    'Une solution clef en main. Vous signez, vous vous lancez !',
    'Formation et accompagnement assurés.',
    'Conseil sur le choix du lieu d’implantation, installation de l’Atelier Burger, réseau d’approvisionnement mutualisé…',
    'Une carte restaurant partagée, mais aussi une liberté de création de recettes suivant vos envies.',
  ],
  steps: [
    { title: 'Ouvrir votre propre restaurant', text: '' },
    { title: 'Adoptez le concept', text: '' },
    { title: 'Ayez le goût d’apprendre et entreprendre', text: '' },
  ],
  cta: 'Vous souhaitez devenir franchisé ? Vous avez la volonté de lancer votre propre restaurant l’Atelier Burger ? Faites-le-nous savoir !',
};
