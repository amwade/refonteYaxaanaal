<!-- Vue globale : quatre chiffres, abonnements par offre, points à traiter, factures à encaisser -->
<script setup>
import { computed } from 'vue';
import Ico from '../../ui/Ico.vue';
import { SECTIONS, aller, etat } from '../etat.js';
import { montant } from '../format.js';
import Panneau from '../briques/Panneau.vue';
import TableauFactures from './TableauFactures.vue';

const COULEURS = ['#16a6a0', '#28577e', '#a3d65c'];
const s = computed(() => etat.donnees.summary);
const chiffres = computed(() => [
  ['Clients', s.value.clients, `${s.value.active} abonnements actifs`, 1],
  ['Revenu mensuel', montant(s.value.mrr), 'Récurrent · hors essais', 3],
  ['À encaisser', montant(s.value.due), `${s.value.late} en retard`, 4],
  ['Passerelles', `${s.value.online} / ${s.value.online + s.value.offline}`, 'En ligne · tous clients', 6]
]);
const anneau = computed(() => {
  let fin = 0;
  const parts = s.value.byPlan.map((p, i) => { const debut = fin; fin += (100 * p.active) / (s.value.active || 1); return `${COULEURS[i]} ${debut}% ${fin}%`; });
  return `conic-gradient(${s.value.active ? parts.join(',') : '#e5edf3 0% 100%'})`;
});
const taches = computed(() => [[4, 'Factures en retard', s.value.late], [6, 'Passerelles hors ligne', s.value.offline], [7, 'Tickets non résolus', s.value.tickets]]);
</script>

<template>
  <div class="stats">
    <button v-for="[titre, valeur, detail, i] in chiffres" :key="titre" type="button" class="panel metric" @click="aller(i)"><span><Ico :n="SECTIONS[i][1]" :s="18" />{{ titre }}</span><b>{{ valeur }}</b><small>{{ detail }}</small></button>
  </div>
  <div class="split">
    <Panneau titre="Abonnements par offre">
      <template #action><button type="button" class="link" @click="aller(3)">Gérer</button></template>
      <div class="mix">
        <div class="ring" :style="{ background: anneau }"><div><b>{{ s.active }}</b><span class="small">actifs</span></div></div>
        <section><div v-for="(p, i) in s.byPlan" :key="p.id" class="line"><span><i class="dot" :style="{ background: COULEURS[i] }"></i>{{ p.name }}</span><b>{{ p.active }}</b></div></section>
      </div>
    </Panneau>
    <Panneau titre="À traiter">
      <button v-for="[i, titre, n] in taches" :key="i" type="button" class="job" @click="aller(i)"><span class="device-logo"><Ico :n="SECTIONS[i][1]" /></span>{{ titre }}<strong>{{ n }}</strong></button>
    </Panneau>
  </div>
  <Panneau titre="Factures à encaisser">
    <template #action><button type="button" class="link" @click="aller(4)">Toutes les factures</button></template>
    <TableauFactures a-encaisser />
  </Panneau>
</template>
