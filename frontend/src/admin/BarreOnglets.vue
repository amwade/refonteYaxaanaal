<!-- Barre d'onglets d'une page du back-office : même motif que le contrôle d'accès, flèches du clavier -->
<script setup>
const p = defineProps({ onglets: { type: Array, required: true }, actif: { type: String, required: true }, prefixe: { type: String, required: true }, etiquette: { type: String, required: true } });
const emit = defineEmits(['choisir']);
function fleches(e, i) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = [...e.currentTarget.parentElement.querySelectorAll('[role=tab]')];
  const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
  emit('choisir', p.onglets[n][0]); tabs[n].focus();
}
</script>

<template>
  <div class="acc-tabs page-tabs" role="tablist" :aria-label="etiquette">
    <button v-for="([k, l], i) in onglets" :key="k" type="button" role="tab" :id="`${prefixe}-tab-${k}`" :aria-controls="`${prefixe}-p-${k}`" :aria-selected="actif === k" :tabindex="actif === k ? 0 : -1"
      @click="emit('choisir', k)" @keydown="fleches($event, i)">{{ l }}</button>
  </div>
</template>
