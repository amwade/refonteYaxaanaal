import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Un écran en une seule pièce de code classique, pour l'ouvrir dans jsdom (tests/outils/ecran.mjs). ECRAN : nom du fichier de sortie,
// ENTREE : fichier d'entrée.
export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls: false, compilerOptions: { isCustomElement: (t) => t === 'yax-video' } } })], // les images viennent de la passerelle
  define: { 'process.env.NODE_ENV': '"production"' },
  publicDir: false,
  build: { outDir: process.env.SORTIE || 'dist-essai', emptyOutDir: false, minify: false, cssCodeSplit: false, lib: { entry: process.env.ENTREE, formats: ['iife'], name: 'ecran', fileName: () => `${process.env.ECRAN}.js` } },
});
