import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Console de l'éditeur (backend/saas), construite à part dans dist-console/ : la passerelle des clients ne la sert jamais.
const racine = fileURLToPath(new URL('./console', import.meta.url));
export default defineConfig({
  root: racine,
  plugins: [vue({ template: { transformAssetUrls: false } })],
  build: { outDir: '../dist-console', emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false }, rollupOptions: { input: [`${racine}/index.html`, `${racine}/connexion.html`] } },
});
