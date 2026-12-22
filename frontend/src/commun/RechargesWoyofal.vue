<!-- Recharges Woyofal (supervision) : achats du mois face aux seuils, prix du prochain kWh, redevance. Reprend la carte des réglages, en lecture seule. -->
<script setup>
import { computed } from 'vue';
import { nf } from './outils.js';

const props = defineProps({ r: { type: Object, required: true }, site: { type: String, default: '' }, plat: { type: Boolean, default: false } });
const f1 = (x) => nf(x, 1);
const m = computed(() => props.r.month);
const lim = computed(() => props.r.category.limits);
const mois = computed(() => new Date(`${m.value.ym}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
// Jauge : achats du mois face aux deux seuils (le texte dit la même chose que la barre)
const echelle = computed(() => Math.max(lim.value[1] * 1.15, m.value.cumKwh * 1.05, 1));
const prochain = computed(() => { const [y, mo] = m.value.ym.split('-').map(Number); return new Date(y, mo, 1).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); });
const f = computed(() => props.r.forecast);
// Avancement du mois : jour du mois sur le nombre de jours (le crédit est reporté, les achats repartent le 1er)
const avancement = computed(() => {
  const [y, mo] = m.value.ym.split('-').map(Number), n = new Date();
  if (n.getFullYear() !== y || n.getMonth() + 1 !== mo) return null;
  const total = new Date(y, mo, 0).getDate();
  return { jour: n.getDate(), total, reste: total - n.getDate() };
});
const pct = (x) => `${Math.min(100, Math.max(0, (x / echelle.value) * 100))}%`;
</script>

<template>
  <component :is="plat ? 'div' : 'section'" :class="plat ? 'stack woy-part' : 'card stack recharges-card'" :aria-label="plat ? undefined : `Recharges Woyofal${site ? `, ${site}` : ''}`">
    <div v-if="!plat" class="card-h"><h2>Recharges Woyofal</h2><span v-if="site" class="muted small">{{ site }}</span></div>
    <h3 v-else class="woy-h">Recharges Woyofal</h3>
    <p class="muted small">Le prix du kWh dépend de ce qui a été acheté depuis le 1er du mois, pas de ce qui est consommé. Les achats repartent de la tranche 1 chaque mois ; le crédit non consommé est reporté.</p>
    <div class="rch-jauge" role="img" :aria-label="`${f1(m.cumKwh)} kWh achetés ce mois, tranche ${m.tranche} sur 3`">
      <div class="rch-fill" :style="{ width: pct(m.cumKwh) }" :data-t="m.tranche"></div>
      <i class="rch-seuil" :style="{ left: pct(lim[0]) }"></i><i class="rch-seuil" :style="{ left: pct(lim[1]) }"></i>
    </div>
    <div v-if="avancement" class="rch-mois num">
      <div class="rch-jauge" role="img" :aria-label="`Jour ${avancement.jour} sur ${avancement.total}`"><div class="rch-fill rch-temps" :style="{ width: `${(avancement.jour / avancement.total) * 100}%` }"></div></div>
      <p class="muted small">Mois écoulé : jour {{ avancement.jour }} sur {{ avancement.total }}, {{ avancement.reste }} jour{{ avancement.reste > 1 ? 's' : '' }} avant le 1<sup>er</sup> {{ prochain.replace(/^1 /, '') }}</p>
    </div>
    <dl class="kv num">
      <dt>{{ mois }}</dt><dd>{{ f1(m.cumKwh) }} kWh achetés, {{ nf(m.spent) }} {{ r.currency }} payés</dd>
      <dt>Tranche atteinte</dt><dd>{{ m.tranche }} sur 3 (seuils : {{ nf(lim[0]) }} et {{ nf(lim[1]) }} kWh)</dd>
      <dt>Prochain kWh</dt><dd>{{ nf(m.nextPerKwh, 2) }} {{ r.currency }}, taxe communale comprise<template v-if="m.roomKwh != null"> ; {{ f1(m.roomKwh) }} kWh avant la tranche suivante</template></dd>
      <dt>Redevance</dt><dd>{{ m.first ? `${nf(m.redevance)} ${r.currency} au prochain achat (premier du mois)` : 'déjà payée ce mois-ci' }}</dd>
    </dl>
    <h3 class="rch-prev-h">Prévision jusqu'au 1<sup>er</sup> {{ prochain.replace(/^1 /, '') }}</h3>
    <dl class="kv num rch-prev">
      <template v-if="f">
        <dt>Durée</dt><dd>{{ nf(f.daysLeft, 1) }} jours</dd>
        <dt>Consommation prévue</dt><dd>{{ f1(f.useKwh) }} kWh<small class="muted"> {{ f1(f.dailyKwh) }} kWh par jour, moyenne mesurée{{ f.source === 'equipements' ? ' sur les équipements suivis (sous-estime le compteur)' : '' }}</small></dd>
        <dt v-if="f.balanceKwh != null">Crédit estimé</dt><dd v-if="f.balanceKwh != null">{{ f1(f.balanceKwh) }} kWh</dd>
        <dt>À acheter</dt><dd v-if="f.needKwh > 0">au moins {{ f1(f.needKwh) }} kWh, environ {{ nf(f.amount) }} {{ r.currency }}<small class="muted"> avec {{ nf(f.marginDays, 0) }} jour(s) de marge</small></dd>
        <dd v-else>rien pour l'instant : le crédit suffit jusqu'au 1<sup>er</sup>, marge comprise</dd>
        <dt>Achats prévus</dt><dd>{{ f1(f.cumAfter) }} kWh en tout ce mois-ci, tranche {{ f.tranche }} sur 3</dd>
      </template>
      <template v-else><dt>Prévision</dt><dd class="muted">impossible : aucune consommation mesurée (compteur général ou équipements suivis).</dd></template>
    </dl>
  </component>
</template>
