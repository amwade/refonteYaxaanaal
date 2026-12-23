<!-- Véhicules autorisés : une plaque de cette liste n'est pas signalée comme inconnue -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Panneau from '../../ui/Panneau.vue';
import { del, enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';

const lecture = useLecture('/detection', 60000);
const liste = computed(() => [...(lecture.v?.vehicules || [])].sort((a, b) => a.plaque.localeCompare(b.plaque)));
const f = reactive({ plaque: '', libelle: '' }), erreur = ref(''), occupe = ref(false);
async function agir(faire) {
  occupe.value = true; erreur.value = '';
  try { lecture.poser({ ...lecture.v, vehicules: await faire() }); return true; } catch (e) { erreur.value = e.message; return false; } finally { occupe.value = false; }
}
async function ajouter() {
  if (!f.plaque.trim()) { erreur.value = 'Saisissez la plaque.'; return; }
  if (await agir(() => post('/detection/vehicles', { plaque: f.plaque.trim(), libelle: f.libelle.trim() }))) Object.assign(f, { plaque: '', libelle: '' });
}
const retirer = (v) => agir(() => del(`/detection/vehicles/${enc(v.id)}`));
</script>

<template>
  <Etat v-if="!lecture.v" :charge="lecture.charge" :erreur="lecture.erreur" attente="Lecture des véhicules…" @essayer="lecture.recharger()" />
  <Panneau v-else titre="Véhicules autorisés" sous="Une plaque lue qui n'est pas dans cette liste est notée « non enregistrée ». Hors horaires, elle donne une alerte si vous l'avez demandé dans Réglages.">
    <div v-if="!liste.length" class="empty">Aucun véhicule enregistré.</div>
    <div v-else class="defile"><div v-for="v in liste" :key="v.id" class="site-row"><div><b>{{ v.plaque }}</b><span v-if="v.libelle" class="small">{{ v.libelle }}</span></div><BoutonConfirme v-if="droits.gerer" ico="trash" question="Confirmer" :occupe="occupe" @confirme="retirer(v)">Retirer</BoutonConfirme></div></div>
    <form v-if="droits.gerer" class="vid-vehicule" novalidate @submit.prevent="ajouter"><Champ v-slot="{ id }" libelle="Plaque"><input :id="id" v-model="f.plaque" maxlength="14" placeholder="Ex. DK 1234 AB" autocomplete="off"></Champ><Champ v-slot="{ id }" libelle="Description"><input :id="id" v-model="f.libelle" maxlength="60" placeholder="Ex. véhicule de service" autocomplete="off"></Champ><Bouton type="submit" ico="plus" primaire :occupe="occupe">Ajouter le véhicule</Bouton></form>
    <p v-if="erreur" class="error form-erreur" role="alert">{{ erreur }}</p>
  </Panneau>
</template>
