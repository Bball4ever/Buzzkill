import { defineConfig } from 'vite';

export default defineConfig({
  base: '/Buzzkill/', // GitHub Pages serves the site under the repo name
  build: { target: 'es2022' },
  worker: { format: 'es' },
});
