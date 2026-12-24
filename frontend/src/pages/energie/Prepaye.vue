<!-- Compteur prépayé Woyofal du site (rien hors prépaiement) : crédit estimé, prochaine recharge et conseils ; achats du mois et prévision -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Panneau from '../../ui/Panneau.vue';
import AchatsWoyofal from '../../blocs/AchatsWoyofal.vue';
import { nf, plural } from '../../commun/outils.js';
import { useLecture } from '../../etat/lecture.js';
import { avecSite } from '../../etat/site.js';
import { aller, visible } from '../../coque/navigation.js';

const l = useLecture(() => avecSite('/recharges/summary'), 60000);
const r = computed(() => (l.v?.active ? l.v : null));
const f1 = (x) => `${nf(x, 1)} kWh`;
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const m = computed(() => r.value.month);
const mois = computed(() => new Date(`${m.value.ym}-15`).toLocaleDateString('fr-FR', { month: 'long' }));
const credit = computed(() => {
  const c = r.value.credit, lu = r.value.reading;
  if (c) return { v: f1(c.kwh), t: ['estimés', c.days != null && `environ ${nf(c.days, 1)} ${plural(c.days, 'jour')} de crédit`].filter(Boolean).join(', '), d: `Lecture du ${jour(c.readAt)} : ${f1(c.readKwh)}, moins la consommation moyenne depuis.` };
  if (lu) return { v: f1(lu.kwh), t: `lus le ${jour(lu.at)}`, d: 'Pas de consommation mesurée : le crédit restant ne peut pas être estimé.' };
  return { v: '–', t: 'Aucune lecture notée', d: 'Le crédit se lit sur le compteur avec le code 801.' };
});
const recharge = computed(() => {
  const n = r.value.next;
  if (!n) return null;
  if (n.inDays < 0.5) return { v: 'Maintenant', t: '', c: 'warn' };
  const j = Math.round(n.inDays);
  return { v: `Avant le ${jour(n.by)}`, t: `dans environ ${nf(j)} ${plural(j, 'jour')}`, c: n.urgent ? 'warn' : '' };
});
</script>

<template>
  <div v-if="r" class="dash-grid espace-haut">
    <Panneau titre="Compteur prépayé" sous="Woyofal"><template #tete><Bouton v-if="visible('energy-tariffs')" ico="plus" @click="aller('energy-tariffs')">Noter une recharge</Bouton></template>
      <div class="meter-totals bilan"><div><span>Crédit restant</span><strong>{{ credit.v }}</strong><span>{{ credit.t }}</span></div>
        <div v-if="recharge"><span>Prochaine recharge</span><strong :class="recharge.c">{{ recharge.v }}</strong><span>{{ recharge.t }}</span></div>
        <div><span>Achats de {{ mois }}</span><strong>{{ f1(m.cumKwh) }}</strong><span>tranche {{ m.tranche }} sur 3</span></div></div>
      <p class="small">{{ credit.d }}</p>
      <ul v-if="r.tips?.length" class="conseils small"><li v-for="t in r.tips" :key="t">{{ t }}</li></ul>
    </Panneau>
    <AchatsWoyofal :r="r" />
  </div>
</template>
