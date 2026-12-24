<!-- Action qui retire ou coupe quelque chose : un premier appui demande la confirmation sur place, le second agit (4 s) -->
<script setup>
import { onScopeDispose, ref } from 'vue';
import Bouton from './Bouton.vue';

const p = defineProps({ ico: { type: String, default: '' }, question: { type: String, default: 'Confirmer ?' }, occupe: Boolean, disabled: Boolean, danger: { type: Boolean, default: true } });
const emit = defineEmits(['confirme']);
const arme = ref(false);
let retour = null;
onScopeDispose(() => clearTimeout(retour));
function appui() {
  clearTimeout(retour);
  if (arme.value) { arme.value = false; emit('confirme'); return; }
  arme.value = true;
  retour = setTimeout(() => (arme.value = false), 4000);
}
</script>

<template>
  <Bouton :ico="ico" :danger="danger" :primaire="arme && !danger" :class="{ arme }" :occupe="p.occupe" :disabled="p.disabled" @click="appui"><template v-if="arme">{{ question }}</template><slot v-else /></Bouton>
</template>
