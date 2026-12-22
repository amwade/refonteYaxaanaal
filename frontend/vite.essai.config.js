import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Une seule pièce de code classique par écran (ECRAN), pour l'exécuter dans les essais de comparaison.
const ecran = process.env.ECRAN || 'mural';

export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls: false, compilerOptions: { isCustomElement: (t) => t === 'yax-video' } } })], // les images viennent de la passerelle
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { outDir: 'dist-essai', emptyOutDir: false, minify: false, lib: { entry: `src/${ecran}/main.js`, formats: ['iife'], name: ecran, fileName: () => `${ecran}.js` } },
});
