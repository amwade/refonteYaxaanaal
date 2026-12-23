<!-- Photo d'une personne, sinon ses initiales. L'image est servie par la passerelle sans être gardée par le navigateur. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Ico from '../../ui/Ico.vue';
import { enc } from '../../etat/api.js';
import { initiales } from './acces.js';

const p = defineProps({ u: { type: Object, default: null }, nom: { type: String, default: '' }, grand: Boolean });
const url = computed(() => (p.u?.face ? `/api/access/users/${enc(p.u.id)}/face?v=${p.u.face.at}` : '')), perdue = ref(false);
watch(url, () => { perdue.value = false; });
const lettres = computed(() => initiales(p.u ? p.u.name : p.nom));
</script>

<template>
  <span class="sec-visage" :class="{ grand }" aria-hidden="true"><img v-if="url && !perdue" :src="url" alt="" loading="lazy" @error="perdue = true"><template v-else-if="lettres">{{ lettres }}</template><Ico v-else n="user" :s="grand ? 40 : 18" /></span>
</template>
