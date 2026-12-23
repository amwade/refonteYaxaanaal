<!-- Code ou clé montré une seule fois : texte à sélectionner, copie dans le presse-papiers. Rien n'est gardé par le navigateur. -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import { copier } from '../../etat/api.js';

const p = defineProps({ code: { type: String, required: true }, libelle: { type: String, required: true }, bouton: { type: String, default: 'Copier' } });
const dit = ref('');
async function copie() { dit.value = await copier(p.code); setTimeout(() => (dit.value = ''), 3000); }
</script>

<template>
  <div class="field"><b class="adm-libelle">{{ libelle }}</b><code class="code-clair" tabindex="0" :aria-label="libelle">{{ code }}</code><div class="rang"><Bouton ico="copy" @click="copie">{{ dit || bouton }}</Bouton></div></div>
</template>
