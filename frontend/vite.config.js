import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// En développement, l'API vient de la passerelle (le banc d'essai par défaut).
const passerelle = process.env.YAX_PASSERELLE || 'http://127.0.0.1:3001';

// Pages ouvertes sans session (supervision, connexion, mural…) ; public/ (icônes, manifeste, page hors ligne) est recopié tel quel.
export default defineConfig({
  plugins: [vue({ template: { transformAssetUrls: false, compilerOptions: { isCustomElement: (t) => t === 'yax-video' } } })], // les images viennent de la passerelle
  server: { proxy: Object.fromEntries(['/api', '/go2rtc', '/connexion'].map((p) => [p, passerelle])) },
  build: { outDir: 'dist', rollupOptions: { input: { supervision: 'index.html', mural: 'mural.html', murcameras: 'mur-cameras.html', connexion: 'connexion.html', certificat: 'certificat.html', photo: 'photo.html' } } },
});
