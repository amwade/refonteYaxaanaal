<!-- Achats du mois d'un compteur prépayé : tranche atteinte, prix du prochain kWh, redevance, prévision jusqu'au 1er. r : /recharges/summary -->
<script setup>
import { computed } from 'vue';
import Jauge from '../ui/Jauge.vue';
import Panneau from '../ui/Panneau.vue';
import { nf, plural } from '../commun/outils.js';

const p = defineProps({ r: { type: Object, required: true } });
const f1 = (x) => `${nf(x, 1)} kWh`, fcfa = (x, d = 0) => `${nf(x, d)} ${p.r.currency}`;
const m = computed(() => p.r.month), lim = computed(() => p.r.category.limits), f = computed(() => p.r.forecast);
const mois = computed(() => new Date(`${m.value.ym}-15`).toLocaleDateString('fr-FR', { month: 'long' }));
const suivant = computed(() => { const [y, mo] = m.value.ym.split('-').map(Number); return `1er ${new Date(y, mo, 15).toLocaleDateString('fr-FR', { month: 'long' })}`; });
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
</template>
