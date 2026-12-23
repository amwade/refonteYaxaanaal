// Lecture d'une adresse de l'API tant qu'un écran l'affiche : relue toutes les ms, partagée entre les écrans qui demandent la même
// adresse, arrêtée quand plus personne ne la montre. Une réponse tardive d'un autre site ou d'un autre compte n'est jamais affichée :
// chaque adresse a sa propre valeur, et tout est oublié au changement de compte.
import { computed, onScopeDispose, reactive, shallowReactive, shallowRef, watch } from 'vue';
import { api } from './api.js';
import { auChangementDeSession } from './session.js';

const lectures = new Map(); // adresse → { e : état affiché, n : écrans qui la montrent, ms, tic, demande, jeton }
const GARDE_MS = 5 * 60000; // une valeur plus ancienne n'est pas remontrée au retour sur un écran

function lire(chemin) {
  const l = lectures.get(chemin);
  if (!l) return Promise.resolve();
  if (l.demande) return l.demande; // jamais deux demandes identiques à la fois
  const jeton = l.jeton, encore = () => jeton === l.jeton; // compte changé entre-temps : réponse ignorée
  const d = api(chemin).then((v) => { if (encore()) Object.assign(l.e, { v, erreur: '', statut: 200, a: Date.now() }); },
    (err) => { if (encore()) Object.assign(l.e, { erreur: err.message, statut: err.status || 0 }); })
    .finally(() => { if (!encore()) return; l.e.lu = true; l.demande = null; });
  l.demande = d;
  return d;
}
function prendre(chemin, ms) {
  let l = lectures.get(chemin);
  if (!l) { l = { e: shallowReactive({ v: null, erreur: '', statut: 0, lu: false, a: 0 }), n: 0, ms: Infinity, tic: null, demande: null, jeton: 0 }; lectures.set(chemin, l); }
  if (!l.n && l.e.a && Date.now() - l.e.a > GARDE_MS) Object.assign(l.e, { v: null, lu: false, a: 0 });
  l.n++;
  if (ms < l.ms) { l.ms = ms; clearInterval(l.tic); l.tic = ms < Infinity ? setInterval(() => { if (!document.hidden) lire(chemin); }, ms) : null; }
  lire(chemin);
  return l;
}
function rendre(chemin) {
  const l = lectures.get(chemin);
  if (!l || --l.n > 0) return;
  clearInterval(l.tic); l.tic = null; l.ms = Infinity;
}
// Autre compte, ou session fermée : tout est oublié, ce qui est affiché est relu
auChangementDeSession(() => {
  for (const [chemin, l] of lectures) {
    l.jeton++; l.demande = null;
    if (!l.n) { clearInterval(l.tic); lectures.delete(chemin); continue; }
    Object.assign(l.e, { v: null, erreur: '', statut: 0, lu: false, a: 0 });
    lire(chemin);
  }
});

// chemin : texte, ou fonction (site, mois, filtre…) ; vide : rien n'est lu. ms : 0 = une seule lecture.
// Rend { v, erreur, statut, charge, recharger(), poser(v) } ; v garde la dernière valeur reçue pendant une panne.
export function useLecture(chemin, ms = 60000) {
  const adresse = typeof chemin === 'function' ? chemin : () => chemin;
  const l = shallowRef(null);
  let pris = '';
  watch(adresse, (c) => {
    if (pris) rendre(pris);
    pris = c || '';
    l.value = pris ? prendre(pris, ms || Infinity) : null;
  }, { immediate: true });
  onScopeDispose(() => { if (pris) rendre(pris); pris = ''; });
  return reactive({
    v: computed(() => l.value?.e.v ?? null),
    erreur: computed(() => l.value?.e.erreur || ''),
    statut: computed(() => l.value?.e.statut || 0),
    charge: computed(() => Boolean(l.value && !l.value.e.lu)),
    recharger: () => (pris ? lire(pris) : Promise.resolve()),
    poser: (v) => { if (l.value) Object.assign(l.value.e, { v, erreur: '', lu: true, a: Date.now() }); }
  });
}
// Relit une adresse affichée quelque part (après une écriture qui la change)
export const relire = (debut) => Promise.all([...lectures].filter(([c, l]) => l.n && c.startsWith(debut)).map(([c]) => lire(c)));

// Tâche répétée tant que l'écran est affiché : jamais deux à la fois, suspendue quand l'onglet est caché
export function useSondage(faire, ms, { immediat = true } = {}) {
  let occupe = false, fini = false;
  const tour = async () => { if (occupe || fini || document.hidden) return; occupe = true; try { await faire(); } catch { /* dit par l'écran, ou passerelle injoignable */ } finally { occupe = false; } };
  const t = setInterval(tour, ms);
  if (immediat) tour();
  onScopeDispose(() => { fini = true; clearInterval(t); });
}
