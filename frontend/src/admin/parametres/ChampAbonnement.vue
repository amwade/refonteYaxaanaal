<!-- Abonnement Senelec du site : le prix du kWh vient de lui (tranche atteinte, ou pointe et hors pointe) -->
<script setup>
import { computed, reactive } from 'vue';
import { nf } from '../../commun/outils.js';
import { S } from '../etat.js';

defineProps({ visible: { type: Boolean, default: true } }); // onglet de la page des paramètres
const v = reactive({ code: '', meter: 'facture', prices: ['', '', ''], tranche: 1, vat: 0, off: '', peak: '' });
const info = reactive({ saved: null, result: null });
const catalog = computed(() => S.cfg.tariffCatalog || []);
const entry = computed(() => catalog.value.find((c) => c.code === v.code) || null);
const tranches = computed(() => entry.value?.kind === 'tranches');
const woyofal = computed(() => v.meter === 'woyofal');
const bornes = computed(() => {
  const [a, b] = entry.value?.limits || [];
  return [`0 à ${a} kWh`, `${a + 1} à ${b} kWh`, `plus de ${b} kWh`];
});

function prefill() {
  const c = entry.value;
  if (!c) return;
  if (c.kind === 'pointe') Object.assign(v, { off: c.off, peak: c.peak });
  else Object.assign(v, { meter: 'facture', prices: [...c.prices], tranche: 1, vat: c.vat });
}
function set(plan, result) {
  info.saved = plan ? JSON.stringify(plan) : null;
  info.result = result || null;
  // Un abonnement qui suit la grille montre les prix actuels de la grille, pas ceux d'il y a un mois
  const g = plan && plan.custom === false ? catalog.value.find((c) => c.code === plan.code) : null;
  const suit = g && g.kind === 'tranches' ? [g.prices[0], g.prices[1], plan.meter === 'woyofal' ? g.prices[1] : g.prices[2]] : null;
  Object.assign(v, { code: plan?.code || '', meter: plan?.meter || 'facture', prices: suit || (plan?.prices ? [...plan.prices] : ['', '', '']),
    tranche: plan?.tranche || 1, vat: plan?.vat ?? 0, off: plan?.off ?? '', peak: plan?.peak ?? '' });
}
// Ce qui est envoyé avec les paramètres ; undefined : rien à changer (aucun abonnement, avant comme après)
function value() {
  if (!v.code) return info.saved ? null : undefined;
  return tranches.value ? { code: v.code, meter: v.meter, prices: v.prices, tranche: Number(v.tranche), vat: v.vat } : { code: v.code, off: v.off, peak: v.peak };
}
defineExpose({ set, value, code: computed(() => v.code) });
</script>

<template>
  <div class="tarif-senelec" v-if="catalog.length" v-show="visible">
    <label>Abonnement Senelec<select name="tariffCode" v-model="v.code" @change="prefill">
      <option value="">Prix unique, saisi à la main</option>
      <option v-for="c in catalog" :key="c.code" :value="c.code">{{ c.name }} ({{ c.code }})</option>
    </select></label>
    <template v-if="entry && tranches">
      <div class="form-grid">
        <label>Compteur<select name="meterKind" v-model="v.meter"><option value="facture">Facturé après consommation</option><option value="woyofal">Woyofal (prépayé)</option></select></label>
        <label>Tranche atteinte d'habitude<select name="tranche" v-model="v.tranche"><option v-for="n in 3" :key="n" :value="n">Tranche {{ n }} : {{ bornes[n - 1] }}</option></select></label>
        <label>Tranche 1 (FCFA par kWh)<input v-model="v.prices[0]" type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label>Tranche 2 (FCFA par kWh)<input v-model="v.prices[1]" type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label v-if="!woyofal">Tranche 3 (FCFA par kWh)<input v-model="v.prices[2]" type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label v-if="!woyofal">TVA sur la tranche 3 (%)<input v-model="v.vat" type="number" min="0" max="100" step="0.1" inputmode="decimal"></label>
      </div>
      <p class="hint">Avec un compteur général installé, la tranche est calculée d'après sa consommation.<template v-if="woyofal"> Woyofal n'a pas de tranche 3 : le prix de la tranche 2 continue. À vérifier sur un reçu de recharge.</template></p>
    </template>
    <template v-else-if="entry">
      <div class="form-grid">
        <label>Hors pointe (FCFA par kWh)<input v-model="v.off" type="number" min="0" step="0.01" inputmode="decimal"></label>
        <label>Pointe, 19 h à 23 h (FCFA par kWh)<input v-model="v.peak" type="number" min="0" step="0.01" inputmode="decimal"></label>
      </div>
      <p class="hint">Le prix utilisé est la moyenne des deux, d'après la part de la consommation mesurée en heures de pointe. La prime fixe ({{ nf(entry.fixedPerKw, 2) }} FCFA par kW) est comptée avec le compteur général.</p>
    </template>
    <p class="hint" v-if="entry">Prix de la grille tarifaire de la plateforme (CRSE, 1er janvier 2026). Un administrateur peut la mettre à jour dans Grille tarifaire : elle vaut alors pour tous les sites dont les prix ne sont pas saisis ici.</p>
    <p class="tarif-prix num" v-if="entry && info.result && info.saved">Prix utilisé : <b>{{ nf(info.result.price, 2) }} {{ S.cfg.currency }} par kWh</b> ({{ info.result.text }})</p>
  </div>
</template>
