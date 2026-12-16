import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://HerbigD.github.io',
  output: 'static',
  // Keep the separate editor's local database and credentials out of Astro dev.
  vite: {
    server: {
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/studio/**'] },
      watch: { ignored: ['**/studio/**'] },
    },
  },
});
