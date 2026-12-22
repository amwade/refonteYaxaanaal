<!-- Bande orange en tête du tableau de bord quand le crédit du compteur prépayé est bas (seuils de la grille tarifaire) -->
<script setup>
import { computed } from 'vue';
import { nf } from './outils.js';

const props = defineProps({ r: { type: Object, required: true }, site: { type: String, default: '' }, lien: { type: Boolean, default: false } });
const date = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const etat = computed(() => {
  const c = props.r.credit;
  if (c?.days != null) return `environ ${nf(c.days, 1)} jour${c.days >= 2 ? 's' : ''} de crédit (${nf(c.kwh, 1)} kWh estimés)`;
  return `${nf(props.r.reading.kwh, 1)} kWh restants à la lecture du ${date(props.r.reading.at)}`;
});
const recharge = computed(() => {
  const n = props.r.next;
  if (!n) return '';
  return n.inDays < 0.5 ? 'À recharger maintenant.' : `À recharger avant le ${jour(n.by)}.`;
});
</script>

<template>
  <section class="credit-band" role="status" :aria-label="`Crédit bas du compteur prépayé${site ? `, ${site}` : ''}`">
    <p class="credit-band-t"><b>Compteur prépayé{{ site ? `, ${site}` : '' }} : {{ etat }}{{ /\.$/.test(etat) ? '' : '.' }}</b> {{ recharge }} <span v-if="r.tips[0]">{{ r.tips[0] }}</span></p>
    <a v-if="lien" class="btn-warn credit-band-a" href="#settings" data-page-link="settings">Noter une recharge</a>
  </section>
</template>
