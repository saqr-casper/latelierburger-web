import { defineConfig } from 'astro/config';

// Pages build to /menu/, /la-franchise/, /contact/, /portfolio/<slug>/: the same addresses as the
// current WordPress site, so existing links and search results keep working.
export default defineConfig({
  site: 'https://latelierburger.ma',
  build: { format: 'directory' },
  trailingSlash: 'ignore',
});
