<!-- Compteur prépayé Woyofal du site (rien hors prépaiement) : crédit estimé, prochaine recharge et conseils ; achats du mois et prévision -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Jauge from '../../ui/Jauge.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf, plural } from '../../commun/outils.js';
import { useLecture } from '../../etat/lecture.js';
import { avecSite } from '../../etat/site.js';
import { aller, visible } from '../../coque/navigation.js';

const l = useLecture(() => avecSite('/recharges/summary'), 60000);
const r = computed(() => (l.v?.active ? l.v : null));
const f1 = (x) => `${nf(x, 1)} kWh`, fcfa = (x, d = 0) => `${nf(x, d)} ${r.value.currency}`;
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const m = computed(() => r.value.month), lim = computed(() => r.value.category.limits), f = computed(() => r.value.forecast);
const mois = computed(() => new Date(`${m.value.ym}-15`).toLocaleDateString('fr-FR', { month: 'long' }));
const suivant = computed(() => { const [y, mo] = m.value.ym.split('-').map(Number); return `1er ${new Date(y, mo, 15).toLocaleDateString('fr-FR', { month: 'long' })}`; });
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
// Bout de la jauge : au-delà du second seuil, pour voir où l'on en est face aux deux
const bout = computed(() => Math.max(lim.value[1] * 1.15, m.value.cumKwh * 1.05, 1));
const part = (x) => `${Math.min(100, Math.max(0, (x / bout.value) * 100))}%`;
const avancement = computed(() => {
  const [y, mo] = m.value.ym.split('-').map(Number), n = new Date();
  if (n.getFullYear() !== y || n.getMonth() + 1 !== mo) return null;
  return { jour: n.getDate(), total: new Date(y, mo, 0).getDate() };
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
    <Panneau titre="Achats du mois" sous="Le prix du kWh dépend de ce qui a été acheté depuis le 1er, pas de ce qui est consommé.">
      <div class="usage-row"><div class="control-row"><b>{{ f1(m.cumKwh) }}</b><span>seuils {{ nf(lim[0]) }} et {{ nf(lim[1]) }} kWh</span></div>
        <div class="phase-gauge jauge-seuil" role="img" :aria-label="`${f1(m.cumKwh)} achetés ce mois, tranche ${m.tranche} sur 3`"><div :style="{ width: part(m.cumKwh), background: m.tranche > 1 ? '#f59e0b' : '#16a6a0' }"></div><i v-for="s in lim" :key="s" :style="{ left: part(s) }"></i></div></div>
      <Jauge v-if="avancement" libelle="Mois écoulé" :valeur="`jour ${avancement.jour} sur ${avancement.total}`" :pct="(avancement.jour / avancement.total) * 100" couleur="#94a3b8" />
      <div class="meter-balance"><span>Payé en {{ mois }}</span><b>{{ fcfa(m.spent) }}</b><span>Prochain kWh, taxe communale comprise</span><b>{{ fcfa(m.nextPerKwh, 2) }}</b>
        <template v-if="m.roomKwh != null"><span>Avant la tranche suivante</span><b>{{ f1(m.roomKwh) }}</b></template>
        <span>Redevance du mois</span><b>{{ m.first ? `${fcfa(m.redevance)} au prochain achat` : 'déjà payée' }}</b></div>
      <div class="meter-balance espace-haut"><template v-if="f"><span>Consommation prévue jusqu'au {{ suivant }}</span><b>{{ f1(f.useKwh) }}</b><span>Par jour, moyenne mesurée{{ f.source === 'equipements' ? ' sur les équipements suivis (sous-estime le compteur)' : '' }}</span><b>{{ f1(f.dailyKwh) }}</b>
        <template v-if="f.balanceKwh != null"><span>Crédit estimé</span><b>{{ f1(f.balanceKwh) }}</b></template>
        <span>À acheter, {{ nf(f.marginDays) }} {{ plural(f.marginDays, 'jour') }} de marge comprise</span><b>{{ f.needKwh > 0 ? `${f1(f.needKwh)}, environ ${fcfa(f.amount)}` : "rien pour l'instant" }}</b><span>Achats prévus ce mois-ci</span><b>{{ f1(f.cumAfter) }}, tranche {{ f.tranche }} sur 3</b></template>
        <span v-else>Prévision impossible : aucune consommation mesurée (compteur principal ou équipements suivis).</span></div>
    </Panneau>
  </div>
</template>
