<!-- Champ des pages de connexion : libellé, icône, saisie et, pour un mot de passe, le bouton qui l'affiche. Les attributs vont sur la saisie.
     Avec v-model la valeur est suivie ; sans lui, le formulaire la garde (lecture par FormData). -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import Trait from './Trait.vue';

defineOptions({ inheritAttrs: false });
const p = defineProps({ libelle: { type: String, required: true }, icone: { type: String, default: 'user' }, type: { type: String, default: 'text' }, id: { type: String, default: '' }, secret: { type: String, default: 'le mot de passe' }, cache: Boolean });
const valeur = defineModel({ type: String, default: undefined });
const suivi = computed(() => (valeur.value === undefined ? {} : { value: valeur.value }));
const auto = useId(), cle = computed(() => p.id || `saisie-${auto}`);
const saisie = ref(null), voir = ref(false);
const masquer = () => { voir.value = false; };
let formulaire = null;
onMounted(() => { formulaire = saisie.value.form; formulaire?.addEventListener('reset', masquer); });
onBeforeUnmount(() => formulaire?.removeEventListener('reset', masquer));
</script>

<template>
  <div class="field" :hidden="cache">
    <div class="line"><label :for="cle">{{ libelle }}</label><slot name="lien" /></div>
    <div class="control">
      <Trait :n="icone" />
      <input :id="cle" ref="saisie" :type="voir ? 'text' : type" v-bind="{ ...$attrs, ...suivi }" @input="valeur !== undefined && (valeur = $event.target.value)">
      <button v-if="type === 'password'" type="button" class="eye" :aria-label="`${voir ? 'Masquer' : 'Afficher'} ${secret}`" @click="voir = !voir"><Trait :n="voir ? 'hidden' : 'eye'" /></button>
    </div>
  </div>
</template>
