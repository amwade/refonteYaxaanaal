<!-- Capteur en ligne du tableau des équipements (fonction deviceTable) : rien à commander, donc un tiret dans Puissance et Action -->
<script setup>
import { computed } from 'vue';
import Ico from '../../ui/Ico.vue';
import Pastille from '../../ui/Pastille.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { etatCapteur, iconeCapteur, lieuCourt, mesureCapteur } from '../../etat/equipements.js';

const p = defineProps({ s: { type: Object, required: true } });
const etat = computed(() => etatCapteur(p.s));
</script>

<template>
  <tr><td><div class="cell-flex"><span class="device-logo"><Ico :n="iconeCapteur(s)" :s="17" /></span><b><button type="button" class="nom-lien" @click="ouvrir('capteur', { id: s.id })">{{ s.name }}</button><span v-if="lieuCourt(s)" class="small lieu-tel">{{ lieuCourt(s) }}</span></b></div></td>
    <td>{{ s.kindLabel || 'Capteur' }}<br><span class="small">Bluetooth</span></td><td>{{ lieuCourt(s) || '–' }}</td>
    <td><Pastille :ton="etat.ton" point>{{ s.state === 'ok' ? mesureCapteur(s) : etat.texte }}</Pastille></td><td>–</td><td>–</td></tr>
</template>
