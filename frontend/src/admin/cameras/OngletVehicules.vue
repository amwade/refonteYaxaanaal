<!-- Véhicules autorisés : une plaque de cette liste n'est pas signalée comme inconnue -->
<script setup>
import { computed, reactive, ref } from 'vue';
import BoutonConfirme from '../BoutonConfirme.vue';
import { del, enc, post } from '../api.js';
import { can } from '../etat.js';
import { RECO, chargerEtat } from './reco.js';

const saisie = reactive({ plaque: '', libelle: '' }), erreur = ref(''), attente = ref(false);
const liste = computed(() => [...(RECO.etat?.vehicules || [])].sort((a, b) => a.plaque.localeCompare(b.plaque)));
async function ajouter() {
  attente.value = true; erreur.value = '';
  try { await post('/detection/vehicles', saisie); saisie.plaque = ''; saisie.libelle = ''; await chargerEtat(); }
  catch (e) { erreur.value = e.message; }
  attente.value = false;
}
async function retirer(v) {
  erreur.value = '';
  try { await del(`/detection/vehicles/${enc(v.id)}`); await chargerEtat(); } catch (e) { erreur.value = e.message; }
}
</script>

<template>
  <div class="card">
    <h2>Véhicules autorisés</h2>
    <p class="muted small">Une plaque lue qui n'est pas dans cette liste est notée « non enregistrée ». Hors horaires, elle donne une alerte si vous l'avez demandé.</p>
    <p v-if="!liste.length" class="hint">Aucun véhicule enregistré.</p>
    <ul v-else class="reco-liste">
      <li v-for="v in liste" :key="v.id">
        <b class="num">{{ v.plaque }}</b><span class="grow muted">{{ v.libelle }}</span>
        <BoutonConfirme v-if="can('manage')" class="btn-ghost sm btn-danger" confirm="Confirmer" @ok="retirer(v)">Retirer</BoutonConfirme>
      </li>
    </ul>
    <form v-if="can('manage')" class="reco-filtres" @submit.prevent="ajouter">
      <label>Plaque<input v-model="saisie.plaque" maxlength="14" placeholder="DK 1234 AB" required></label>
      <label class="grow">Description<input v-model="saisie.libelle" maxlength="60" placeholder="Véhicule de service"></label>
      <button class="btn-primary" :disabled="attente">Ajouter le véhicule</button>
    </form>
    <p class="form-err" :hidden="!erreur" role="alert">{{ erreur }}</p>
  </div>
</template>
