<!-- Vue 3D : souris, doigts et clavier, repères par-dessus l'image. Le moteur (three.js) n'est chargé qu'ici, chaque fichier seulement
     quand son rendu est montré, et tout est libéré au départ. Sans WebGL ou en cas d'échec, « secours » est émis : la page montre le plan 2D. -->
<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import Ico from '../../ui/Ico.vue';
import { enc, lireOctets } from '../../etat/api.js';
import { creerEtiquettes } from './etiquettes.js';
import Repere from './Repere.vue';

// lire(nom, signal) : octets du modèle ; par défaut ceux de la passerelle, ou ceux d'un paquet pas encore importé (aperçu)
const p = defineProps({ fiche: { type: Object, required: true }, reperes: { type: Array, default: () => [] }, etats: { type: Object, default: () => ({}) }, rendu: { type: String, default: 'amenage' }, murs: { type: String, default: 'auto' }, masquer: Boolean, vise: Boolean, lire: { type: Function, default: null } });
const emit = defineEmits(['choisir', 'viser', 'secours', 'pret', 'recadrer']);
const hote = ref(null), etat = ref('charge'), indice = ref(''), moteur = shallowRef(null), balises = new Map(), noms = creerEtiquettes(), caches = ref(new Set());
const arret = new AbortController();
let fini = false, finIndice = null, jeton = 0, boite = null;

const taille = () => { const r = hote.value?.getBoundingClientRect(); boite = r ? { l: r.width, h: r.height } : null; };
// Hors du cadre : retiré de la vue. Il reste dans la liste des équipements, où il se choisit et se recadre.
function placer() {
  const m = moteur.value;
  if (!m || !m.scene()) return;
  if (!boite) taille();
  const vus = [];
  for (const r of p.reperes) {
    const b = balises.get(r.id);
    if (!b) continue;
    const { x, y } = m.projeter(r.xyz), dedans = x > 6 && y > 6 && x < boite.l - 6 && y < boite.h - 6;
    b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; b.style.visibility = dedans ? '' : 'hidden';
    if (dedans && (r.choisi || !caches.value.has(r.id))) vus.push({ id: r.id, b, x, y, choisi: r.choisi });
  }
  noms.ranger(boite.l, vus);
}
// Derrière un mur ou un meuble : retiré aussi, sauf le repère choisi ou en déplacement, qui reste pâle
function masques() { const m = moteur.value; if (!m?.scene() || p.masquer) return; caches.value = new Set(p.reperes.filter((r) => !r.provisoire && m.cache(r.xyz)).map((r) => r.id)); placer(); }

const NOMS = { amenage: 'furnished', scan: 'model' };
const lire = (nom) => (p.lire ? p.lire(nom, arret.signal) : lireOctets(`/twins/${enc(p.fiche.id)}/${NOMS[nom]}?v=${p.fiche.model.v}`, arret.signal));
const fichier = (rendu) => (rendu === 'scan' || !p.fiche.model.furnished ? 'scan' : 'amenage');
const cle = () => [p.fiche.id, p.fiche.model.v, p.fiche.model.floor?.fixed, p.fiche.model.furnished].join('|');
async function charger(neuf) {
  const moi = ++jeton, nom = fichier(p.rendu);
  if (!neuf && moteur.value?.pret(nom)) { etat.value = 'pret'; moteur.value.rendu(p.rendu); return; }
  etat.value = 'charge';
  try {
    const [{ creerMoteur }, octets] = await Promise.all([import('./moteur.js'), lire(nom)]);
    if (fini || moi !== jeton) return;
    if (!moteur.value) { moteur.value = creerMoteur(hote.value, { surImage: placer, surRepos: masques, surPerte: () => emit('secours', "L'affichage 3D s'est arrêté sur ce poste.") }); preparer(moteur.value.toile); neuf = true; }
    const m = moteur.value;
    if (neuf) { m.decrire(p.fiche.scene, p.fiche.model); m.murs(p.murs); m.etats(p.etats); }
    await m.poser(nom, octets);
    if (fini || moi !== jeton) return;
    m.rendu(p.rendu);
    etat.value = 'pret'; await nextTick(); placer(); emit('pret', m);
  } catch (e) { if (!fini && moi === jeton && e.name !== 'AbortError') emit('secours', e.status === undefined ? "Ce poste n'arrive pas à afficher la pièce en 3D." : `${e.message}.`); }
}
const observateur = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { taille(); placer(); });
onMounted(() => { taille(); observateur?.observe(hote.value); charger(true); });
onBeforeUnmount(() => { fini = true; arret.abort(); clearTimeout(finIndice); observateur?.disconnect(); moteur.value?.detruire(); moteur.value = null; balises.clear(); noms.oublier(); });
watch(cle, () => charger(true));
watch(() => p.rendu, () => charger(false));
watch(() => p.murs, (m) => moteur.value?.murs(m));
watch(() => JSON.stringify(p.etats), () => moteur.value?.etats(p.etats));
watch(() => p.masquer, async () => { await nextTick(); masques(); });
watch(() => p.reperes, async () => { await nextTick(); placer(); masques(); }, { deep: true });

// Appui bref sur l'image : une surface est visée ; un glissement tourne la vue
let appui = null;
function preparer(toile) {
  toile.tabIndex = 0;
  toile.setAttribute('role', 'application');
  toile.setAttribute('aria-label', `Vue 3D : ${p.fiche.name}. Flèches : tourner. Majuscule et flèches : déplacer. Plus et moins : zoomer. Origine : recadrer.`);
}
function bas(e) { appui = e.target === moteur.value?.toile && e.isPrimary ? { x: e.clientX, y: e.clientY } : null; if (appui) moteur.value.toile.focus({ preventScroll: true }); }
function haut(e) {
  if (!appui || !e.isPrimary || Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 6) { appui = null; return; }
  appui = null;
  if (p.vise) viser(e.clientX, e.clientY);
}
function viser(x, y) { const t = moteur.value?.viser(x, y); if (t) emit('viser', t.xyz); else dire('Aucune surface à cet endroit : visez le sol, un mur ou un meuble.'); }
function dire(texte) { indice.value = texte; clearTimeout(finIndice); finIndice = setTimeout(() => (indice.value = ''), 2600); }
// La molette fait défiler la page tant que la vue n'a pas été choisie (ou avec Ctrl, et au pincement du pavé tactile)
function molette(e) { if (e.ctrlKey || e.metaKey || document.activeElement === moteur.value?.toile) return; e.stopPropagation(); dire('Cliquez dans la vue pour zoomer avec la molette.'); }
function touche(e) {
  const m = moteur.value, k = e.key;
  if (!m || e.target !== m.toile || e.altKey || e.metaKey || e.ctrlKey) return;
  const pas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (pas && e.shiftKey) m.deplacer(pas[0] * 0.06, pas[1] * 0.06);
  else if (pas) m.tourner(pas[0] * 0.16, pas[1] * 0.1);
  else if (k === '+' || k === '=') m.zoomer(1.18);
  else if (k === '-') m.zoomer(0.85);
  else if (k === 'Home' || k === '0') emit('recadrer');
  else return;
  e.preventDefault();
}
const relier = (id) => (c) => { if (c?.$el) balises.set(id, c.$el); else { balises.delete(id); noms.oublier(id); } };
defineExpose({ moteur });
</script>

<template>
  <div ref="hote" class="jumeau-scene" :class="{ vise }" @pointerdown="bas" @pointerup="haut" @pointercancel="appui = null" @wheel.capture="molette" @keydown="touche">
    <div v-show="!masquer && etat === 'pret'" class="jumeau-reperes"><Repere v-for="r in reperes" :key="r.id" :ref="relier(r.id)" :r="r" :cache="caches.has(r.id)" @choisir="emit('choisir', r.id)" @glisser="viser" /></div>
    <div v-if="etat === 'charge'" class="jumeau-voile" role="status"><Ico n="cube" :s="26" /><span>{{ rendu === 'scan' ? 'Chargement du scan…' : 'Chargement de la pièce…' }}</span></div>
    <p v-if="indice" class="jumeau-indice" role="status">{{ indice }}</p>
    <slot />
  </div>
</template>
