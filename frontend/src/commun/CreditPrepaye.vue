<!-- Compteur prépayé Woyofal (tableau de bord) : crédit estimé, date de la prochaine recharge, conseils courts. Chiffres seuls. -->
<script setup>
import { computed } from 'vue';
import { nf } from './outils.js';

const props = defineProps({ r: { type: Object, required: true }, site: { type: String, default: '' }, lien: { type: Boolean, default: false }, plat: { type: Boolean, default: false } });
// Quand la bande d'alerte du tableau de bord a déjà donné le premier conseil, la carte ne le répète pas
const conseils = computed(() => (props.r.low ? props.r.tips.slice(1) : props.r.tips));
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const date = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const moisNom = computed(() => new Date(`${props.r.month.ym}-15`).toLocaleDateString('fr-FR', { month: 'long' }));
const prochaine = computed(() => {
  const n = props.r.next;
  if (!n) return null;
  if (n.inDays < 0.5) return { texte: 'À recharger maintenant', detail: '', alerte: true };
  const j = Math.round(n.inDays);
  return { texte: `Avant le ${jour(n.by)}`, detail: `dans environ ${nf(j)} jour${j > 1 ? 's' : ''}`, alerte: n.urgent };
});
const jours = computed(() => (props.r.credit?.days == null ? '' : `environ ${nf(props.r.credit.days, 1)} jour${props.r.credit.days >= 2 ? 's' : ''} de crédit`));
</script>

<template>
  <component :is="plat ? 'div' : 'section'" :class="plat ? 'stack woy-part' : 'card stack credit-card'" :aria-label="plat ? undefined : `Compteur prépayé${site ? `, ${site}` : ''}`">
    <div v-if="!plat" class="card-h"><h2>Compteur prépayé</h2><span v-if="site" class="muted small">{{ site }}</span></div>
    <h3 v-else class="woy-h">Crédit et conseils d'achat</h3>
    <dl class="kv num">
      <dt>Crédit</dt>
      <dd v-if="r.credit">{{ nf(r.credit.kwh, 1) }} kWh estimés<small class="muted"> {{ jours }}</small>
        <small class="muted credit-src">Lecture du {{ date(r.credit.readAt) }} : {{ nf(r.credit.readKwh, 1) }} kWh, moins la consommation moyenne depuis.</small></dd>
      <dd v-else-if="r.reading">{{ nf(r.reading.kwh, 1) }} kWh<small class="muted"> lus le {{ date(r.reading.at) }}</small>
        <small class="muted credit-src">Pas de consommation mesurée : le crédit restant ne peut pas être estimé.</small></dd>
      <dd v-else class="muted">Non renseigné<small class="muted credit-src">{{ lien ? 'Notez le crédit lu avec le code 801 dans Paramètres du site, onglet Énergie.' : 'Aucune lecture du compteur notée.' }}</small></dd>
      <dt v-if="prochaine">Prochaine recharge</dt>
      <dd v-if="prochaine" :class="{ 'warn-t': prochaine.alerte }">{{ prochaine.texte }}<small v-if="prochaine.detail" class="muted"> {{ prochaine.detail }}</small></dd>
      <dt v-if="!plat">Achats de {{ moisNom }}</dt>
      <dd v-if="!plat">{{ nf(r.month.cumKwh, 1) }} kWh<small class="muted"> tranche {{ r.month.tranche }} sur 3, seuils {{ nf(r.category.limits[0]) }} et {{ nf(r.category.limits[1]) }} kWh</small></dd>
    </dl>
    <ul v-if="conseils.length" class="credit-tips">
      <li v-for="t in conseils" :key="t">{{ t }}</li>
    </ul>
    <p v-if="lien" class="credit-link"><a href="#settings" data-page-link="settings">Noter une recharge</a></p>
  </component>
</template>
