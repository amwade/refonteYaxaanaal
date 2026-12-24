<!-- Nombre modifié sur place (numberField de la maquette) : Entrée l'enregistre ; dès qu'il change, un bouton fait la même chose.
     envoyer(nombre | null) : enregistrement ; un refus du serveur s'affiche dessous et la saisie reste. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import { useEnvoi } from '../../ui/fenetres.js';

const p = defineProps({ valeur: { type: Number, default: null }, unite: { type: String, required: true }, libelle: { type: String, required: true }, min: { type: Number, default: 1 }, max: { type: Number, default: 10000000 }, pas: { type: [Number, String], default: 'any' },
  requis: Boolean, disabled: Boolean, envoyer: { type: Function, required: true } });
const envoi = useEnvoi();
const texte = (v) => (v == null ? '' : String(v));
const saisie = ref(texte(p.valeur));
watch(() => p.valeur, (v, avant) => { if (texte(saisie.value) === texte(avant)) saisie.value = texte(v); });
const change = computed(() => texte(saisie.value) !== texte(p.valeur));
const valider = () => {
  if (!change.value || p.disabled) return;
  envoi.envoyer(async () => {
    const vide = texte(saisie.value).trim() === '', n = Number(saisie.value);
    if (vide ? p.requis : !Number.isFinite(n) || n < p.min || n > p.max) throw new Error(`Saisissez un nombre d'au moins ${p.min}`);
    await p.envoyer(vide ? null : n);
    saisie.value = texte(p.valeur);
  });
};
</script>

<template>
  <form class="gestion-nombre" novalidate @submit.prevent="valider">
    <div class="number-setting"><input v-model="saisie" type="number" :min="min" :max="max" :step="pas" inputmode="decimal" :aria-label="libelle" :placeholder="requis ? '' : '–'" :disabled="disabled || envoi.occupe"><span>{{ unite }}</span></div>
    <Bouton v-if="change && !disabled" type="submit" :occupe="envoi.occupe">Enregistrer</Bouton>
    <small v-if="envoi.erreur" class="bad" role="alert">{{ envoi.erreur }}</small>
  </form>
</template>
