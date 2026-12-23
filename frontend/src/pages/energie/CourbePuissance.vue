<!-- Puissance des équipements suivis dans le temps : leur total, ou un seul. Les plages hors des horaires d'occupation sont teintées. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import Segments from '../../ui/Segments.vue';
import { calDescribe } from '../../commun/outils.js';
import { SUPERVISION, api, enc } from '../../etat/api.js';
import { equipements } from '../../etat/donnees.js';
import { parLieu } from '../../etat/equipements.js';
import { useSondage } from '../../etat/lecture.js';
import { calendrier, horsHoraires, siteId } from '../../etat/site.js';
import { compteGere } from '../../etat/session.js';
import { aller, visible } from '../../coque/navigation.js';

const PERIODES = [[6, '6 h'], [24, '24 h'], [168, '7 jours'], [720, '30 jours']], PAS = { 6: 5, 24: 5, 168: 30, 720: 120 }; // minutes par point : assez de détail, sans tracer 8 640 points
const heures = ref(24), choix = ref('total'), h = ref(null), erreur = ref(''), charge = ref(true);
const liste = computed(() => [...equipements.value].sort(parLieu));
const vus = computed(() => (choix.value === 'total' ? liste.value : liste.value.filter((d) => d.id === choix.value)));
watch(siteId, () => { choix.value = 'total'; });
watch(liste, (l) => { if (choix.value !== 'total' && !l.some((d) => d.id === choix.value)) choix.value = 'total'; });

// Les horaires écrits en clair sous le titre : ce que les plages teintées veulent dire
const occupation = computed(() => {
  const c = calendrier.value;
  if (c?.week?.length !== 7) return '';
  if (c.week.every((d) => d.length === 1 && d[0][0] === '00:00' && d[0][1] === '24:00') && !c.periods?.length) return c.holidays?.length ? 'hors horaires : les jours fériés seulement' : 'site occupé jour et nuit';
  return `hors horaires : en dehors de ${calDescribe(c.week)}${c.holidays?.length ? ', les jours fériés' : ''}${c.periods?.length ? ' et selon les périodes particulières' : ''}`;
});

// Un historique par équipement, quatre demandes à la fois au plus ; réponse d'un choix dépassé ignorée
let tour = 0;
const cle = computed(() => `${heures.value}|${vus.value.map((d) => d.id).join(',')}`);
async function charger() {
  const n = ++tour, ids = vus.value.map((d) => d.id), out = new Map(), pas = PAS[heures.value] * 60000, file = [...ids], fautes = [];
  if (!ids.length) { h.value = null; charge.value = false; return; }
  const ouvrier = async () => {
    for (let id = file.shift(); id; id = file.shift()) {
      try {
        const sommes = new Map();
        for (const r of await api(`/devices/${enc(id)}/history?hours=${heures.value}`)) { const k = Math.floor(r.ts / pas) * pas, s = sommes.get(k) || [0, 0]; s[0] += r.avgPower || 0; s[1]++; sommes.set(k, s); }
        out.set(id, new Map([...sommes].map(([k, [a, c]]) => [k, a / c])));
      } catch (e) { fautes.push(e); }
      if (n !== tour) return;
    }
  };
  await Promise.all([1, 2, 3, 4].map(ouvrier));
  if (n !== tour) return;
  charge.value = false; erreur.value = out.size ? '' : fautes[0]?.message || '';
  h.value = !out.size ? (h.value?.cle === cle.value ? h.value : null) : { cle: cle.value, pas, fin: Date.now(), heures: heures.value, par: out };
}
watch(cle, () => { charge.value = true; charger(); });
useSondage(charger, 300000);

const g = computed(() => {
  const x = h.value;
  if (!x || x.cle !== cle.value) return null; // jamais la courbe d'un choix précédent sous un autre nom
  const debut = Math.ceil((x.fin - x.heures * 3600000) / x.pas) * x.pas, ts = [];
  for (let t = debut; t <= x.fin; t += x.pas) ts.push(t);
  const noms = new Map(liste.value.map((d) => [d.id, d.name]));
  const de = (m) => ts.map((t) => [t, m.get(t) ?? null]);
  const somme = ts.map((t) => { let s = null; for (const m of x.par.values()) if (m.has(t)) s = (s ?? 0) + m.get(t); return [t, s]; });
  // Le détail de chaque équipement n'est tracé que s'ils sont peu nombreux : au-delà, on en choisit un
  const detail = x.par.size > 1 && x.par.size <= 4 ? [...x.par].map(([id, m], i) => ({ nom: noms.get(id) || id, points: de(m), couleur: ['#528fe8', '#a3bd56', '#94a3b8', '#d97757'][i] })) : [];
  const bandes = []; let b = null;
  for (let t = Math.floor(debut / 900000) * 900000; t < x.fin; t += 900000) { if (horsHoraires(t + 450000)) { b ||= { de: t, titre: "Hors des horaires d'occupation" }; b.a = t + 900000; } else if (b) { bandes.push(b); b = null; } }
  if (b) bandes.push(b);
  // Au-delà de quatre, la bulle du survol donne chaque équipement
  const parInstant = x.par.size > 4 ? (t) => [...x.par].filter(([, m]) => m.has(t)).map(([id, m]) => ({ nom: noms.get(id) || id, v: m.get(t) })).sort((a, b) => b.v - a.v) : null;
  return { de: debut, a: x.fin, bandes, precisions: parInstant, series: [{ nom: x.par.size > 1 ? 'Total' : noms.get([...x.par.keys()][0]) || 'Puissance', points: somme, aire: true, couleur: 'var(--accent)' }, ...detail] };
});
</script>

<template>
  <section class="panel espace-haut">
    <div class="panel-head"><div><h2>Puissance dans le temps</h2><span class="small">Puissance moyenne par tranche de {{ PAS[heures] >= 60 ? `${PAS[heures] / 60} h` : `${PAS[heures]} min` }}{{ occupation ? ` · ${occupation}` : '' }}</span></div><Segments v-model="heures" :options="PERIODES" libelle="Période de la courbe" /></div>
    <div v-if="liste.length" class="filterbar"><select v-model="choix" aria-label="Équipement"><option value="total">Tous les équipements suivis</option><option v-for="d in liste" :key="d.id" :value="d.id">{{ d.name }}</option></select>
      <Bouton v-if="SUPERVISION && compteGere" ico="download" href="/admin/#reports">Télécharger les mesures</Bouton><Bouton v-else-if="visible('reports')" ico="download" @click="aller('reports')">Télécharger les mesures</Bouton></div>
    <div v-if="!liste.length" class="empty graphique-vide">Aucun équipement suivi sur ce site.</div>
    <Etat v-else-if="!g" nu :charge="charge" :erreur="erreur" class="graphique-vide" @essayer="charger" />
    <Courbe v-else v-bind="g" unite="W" resume="Puissance des équipements suivis">Aucune mesure sur cette période.</Courbe>
  </section>
</template>
