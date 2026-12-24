import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Espace client construit à part, sous dist/admin/ : la passerelle n'en sert rien sans session (routeur.js).
export default defineConfig({
  root: fileURLToPath(new URL('./admin', import.meta.url)),
  base: '/admin/',
  publicDir: false,
  plugins: [vue({ template: { transformAssetUrls: false, compilerOptions: { isCustomElement: (t) => t === 'yax-video' } } })],
  build: { outDir: '../dist/admin', emptyOutDir: true },
});
