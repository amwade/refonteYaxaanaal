<!-- Bouton à deux temps pour les actions sans retour (retrait, suppression) : le second clic seul agit -->
<script setup>
import { onBeforeUnmount, ref } from 'vue';

defineProps({ confirm: String });
const emit = defineEmits(['ok']);
const arme = ref(false);
let delai = null;
const desarmer = () => { clearTimeout(delai); arme.value = false; };
function clic() {
  if (!arme.value) { arme.value = true; delai = setTimeout(desarmer, 5000); return; }
  desarmer(); emit('ok');
}
onBeforeUnmount(desarmer);
defineExpose({ desarmer });
</script>

<template>
  <button type="button" :class="{ armed: arme }" :data-armed="arme ? '1' : undefined" :data-confirm="confirm" @click="clic"><template v-if="arme">{{ confirm }}</template><slot v-else /></button>
</template>
