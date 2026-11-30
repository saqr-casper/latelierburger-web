# Template: the Excel Implant site

A complete, working 3D website (Astro 7, Three.js, Lenis). Copy this folder, then replace what is specific to Excel Implant:

| Replace | Where |
|---|---|
| Name in `package.json`, `site` in `astro.config.mjs` | root |
| Brand, contact, nav, brands, testimonials, news | `src/data/site.ts` |
| Products / services | `src/data/products.ts` (+ `src/pages/produits*.astro` if the offer is not "brands → products") |
| About, timeline, team, facts | `src/data/about.ts` |
| Blog, FAQ | `src/data/blog.json`, `src/data/faq.json` (drop the pages if there is no content) |
| Page copy (headlines, eyebrows, callouts, film labels) | `src/pages/*.astro`, mainly `index.astro` |
| The 3D object and its parts | `src/scripts/implant-geometry.ts`, the `parts` list and callout anchors in `implant-scene.ts` |
| Accent colour | tokens at the top of `src/styles/global.css` (+ the `143, 184, 34` rgba literals) |
| Logos, images, PDFs | `public/img/brand/{mark,wordmark,wordmark-light,wordmark-notag,wordmark-light-notag}.png`, `public/img/...`, `public/docs/` |
| Film | `public/media/film/` via `scripts/make_film.py` (optional) |

Keep: `src/layouts/Base.astro`, `src/components/*`, `src/scripts/site.ts`, `src/scripts/film-scroll.ts`, `src/scripts/lite.ts` (the light version for devices that stutter; `?lite=1` / `?lite=0` force it), the stage engine in `implant-scene.ts`, the CSS system (including its performance block at the end).

Commands: `npm install`, `npm run build`, `npm run preview` (port 4321), `python scripts/serve_lan.py` (phone preview on the Wi-Fi, port 4322).
