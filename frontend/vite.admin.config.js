import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Back-office construit à part, sous dist/admin/ : la passerelle n'en sert rien sans session (routeur.js).
export default defineConfig({
  root: fileURLToPath(new URL('./admin', import.meta.url)),
  base: '/admin/',
  plugins: [vue({ template: { transformAssetUrls: false } })],
  build: { outDir: '../dist/admin', emptyOutDir: true },
});
