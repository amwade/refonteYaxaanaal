<!-- Intensité d'un variateur ou ouverture d'un volet : curseur montré seulement si le module annonce ce réglage, jamais pour un simple relais.
     Le curseur suit le doigt, la commande part au relâchement, puis la mesure du module reprend la main. Supervision : lecture seule. -->
<script setup>
import { computed, ref, watch } from 'vue';
import { estVolet } from '../etat/equipements.js';
import { reglerNiveau } from '../etat/relais.js';
import { droits } from '../etat/session.js';

const p = defineProps({ d: { type: Object, required: true } });
const reglage = computed(() => (p.d.online && p.d.control ? (estVolet(p.d) ? 'Ouverture' : 'Luminosité') : ''));
const niveau = ref(p.d.level ?? 0);
watch(() => p.d.level, (v) => { niveau.value = v ?? 0; });
const regler = (e) => reglerNiveau(p.d, Number(e.target.value)).finally(() => { niveau.value = p.d.level ?? 0; });
</script>

<template>
  <div v-if="reglage" class="control"><div class="control-row"><span>{{ reglage }}</span><b>{{ d.level == null ? '–' : `${niveau} %` }}</b></div>
    <input type="range" min="0" max="100" :value="niveau" :disabled="!droits.commander || d.level == null" :aria-label="`${d.name}, ${reglage.toLowerCase()}`" @input="niveau = Number($event.target.value)" @change="regler"></div>
</template>
