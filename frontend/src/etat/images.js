// Images fixes des caméras. Elles passent par la passerelle : le navigateur ne parle jamais à la caméra, le mot de passe reste chez elle.
// Chaque vignette affichée dit à quel rythme elle veut son image ; une caméra en pause après un mot de passe refusé n'est pas demandée.
import { onScopeDispose, reactive } from 'vue';
import { enc } from './api.js';
import { S } from './magasin.js';
import { hhmm } from '../commun/outils.js';

export const IMAGES = { url: reactive(new Map()), a: reactive(new Map()), erreur: reactive(new Map()) };
const dernier = new Map(), occupe = new Set(), voulues = new Map(); // voulues : id → Map(jeton → ms)
export const enPause = (c) => (c?.snapshotPausedUntil || 0) > Date.now();

export async function chargerImage(id) {
  occupe.add(id); dernier.set(id, Date.now());
  try {
    const res = await fetch(`/api/cameras/${enc(id)}/snapshot`, { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const url = URL.createObjectURL(await res.blob()), avant = IMAGES.url.get(id);
    IMAGES.url.set(id, url); IMAGES.a.set(id, Date.now()); IMAGES.erreur.delete(id);
    if (avant) setTimeout(() => URL.revokeObjectURL(avant), 2000);
  } catch (e) { IMAGES.erreur.set(id, e.message); } finally { occupe.delete(id); dernier.set(id, Date.now()); }
}
let tic = null;
function tour() {
  if (document.hidden) return;
  for (const [id, demandes] of voulues) {
    const c = S.tous.cameras.find((x) => x.id === id), ms = Math.min(...demandes.values());
    if (!c || !c.hasSnapshot || c.restricted || c.online === false || !(ms < Infinity)) continue;
    if (enPause(c)) { IMAGES.erreur.set(id, `Mot de passe refusé : aperçu suspendu jusqu'à ${hhmm(c.snapshotPausedUntil)} pour ne pas bloquer le compte`); continue; }
    if (!occupe.has(id) && Date.now() - (dernier.get(id) || 0) >= ms) chargerImage(id);
  }
}
// rythme(ms) à appeler quand il change (0 : plus d'image, la vidéo est affichée)
export function useImage(id) {
  const jeton = {};
  if (!tic) tic = setInterval(tour, 500);
  onScopeDispose(() => { const m = voulues.get(id); m?.delete(jeton); if (m && !m.size) voulues.delete(id); });
  return (ms) => { if (!voulues.has(id)) voulues.set(id, new Map()); voulues.get(id).set(jeton, ms || Infinity); tour(); };
}
export const lireEnDirect = (c) => Boolean(S.video.running && S.lecteur && c.live && !enPause(c) && !c.restricted && c.online !== false);
