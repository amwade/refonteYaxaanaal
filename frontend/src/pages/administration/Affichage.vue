<!-- Réglages qui valent pour toute la passerelle : interface d'un poste neuf, monnaie, et les valeurs de relevé en lecture -->
<script setup>
import { computed, ref, watch } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { nf } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { S, majCfg } from '../../etat/donnees.js';
import { toast } from '../../ui/message.js';
import { INTERFACES } from '../../coque/interface.js';

const parDefaut = ref(''), monnaie = ref(''), occupe = ref(''), erreur = ref('');
watch(() => S.cfg.ui, (u) => (parDefaut.value = u || 'home'), { immediate: true });
watch(() => S.cfg.currency, (c) => (monnaie.value = c || 'FCFA'), { immediate: true });
async function regler(quoi, corps, dit) {
  occupe.value = quoi; erreur.value = '';
  try { majCfg(await post('/settings', corps)); toast(dit); return true; } catch (e) { erreur.value = e.message; return false; } finally { occupe.value = ''; }
}
async function choisir() { if (!await regler('ui', { ui: parDefaut.value }, 'Interface par défaut enregistrée')) parDefaut.value = S.cfg.ui || 'home'; }
function changer() {
  if (!monnaie.value.trim()) { erreur.value = 'Indiquez la monnaie'; return; }
  regler('monnaie', { currency: monnaie.value.trim() }, 'Monnaie enregistrée');
}
const releve = computed(() => [['Lecture des modules', `Toutes les ${nf(S.cfg.pollIntervalSeconds)} s`], ['Agrégation des mesures', `Tranches de ${nf(S.cfg.bucketMinutes)} min`], ['Conservation des mesures', `${nf(S.cfg.retentionDays)} jours`]]);
</script>

<template>
  <SectionTitre titre="Affichage et relevés" />
  <div id="affichage" class="panel">
    <LigneReglage titre="Interface par défaut" texte="Celle d'un poste qui n'a encore rien choisi. Chaque poste peut en prendre une autre depuis son profil."><select v-model="parDefaut" class="module-select" name="ui" aria-label="Interface par défaut" :disabled="occupe === 'ui'" @change="choisir"><option v-for="i in INTERFACES" :key="i.id" :value="i.id">{{ i.label }}</option></select></LigneReglage>
    <LigneReglage titre="Monnaie" texte="Pour tous les sites de cette passerelle : coûts, économies, rapports."><form class="rang" novalidate @submit.prevent="changer"><input v-model="monnaie" class="champ adm-court" name="currency" maxlength="8" aria-label="Monnaie" autocomplete="off"><Bouton type="submit" :occupe="occupe === 'monnaie'" :disabled="monnaie.trim() === S.cfg.currency">Enregistrer</Bouton></form></LigneReglage>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
    <LigneReglage v-for="[t, x] in releve" :key="t" :titre="t" :texte="x" />
    <p class="aide">Ces trois valeurs se modifient dans le fichier <code>config.json</code> de la passerelle, suivi d'un redémarrage.</p>
  </div>
</template>
