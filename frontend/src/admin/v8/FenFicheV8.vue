<!-- Fiches de la refonte V8 : la carte complète du back-office actuel (Programmer l'arrêt, Planning, Modifier, Retirer,
     notes et état de la copie des arrêts) dans une fenêtre, pour un équipement ou un capteur. -->
<script setup>
import { computed, watch } from 'vue';
import { S } from '../etat.js';
import { closeModal, fenetre, ouverture } from '../ui.js';
import { SEN } from '../energie/releves.js';
import FicheEquipement from '../energie/FicheEquipement.vue';
import CarteCapteur from '../energie/CarteCapteur.vue';

const equipement = computed(() => (fenetre.nom === 'v8dev' ? S.devices.find((d) => d.id === ouverture.ctx?.id) || null : null));
const capteur = computed(() => (fenetre.nom === 'v8sen' ? SEN.list.find((s) => s.id === ouverture.ctx?.id) || null : null));
// Retiré pendant que sa fiche est ouverte (bouton Retirer, autre poste) : la fenêtre se ferme
watch([equipement, capteur], ([d, s]) => { if ((fenetre.nom === 'v8dev' && !d) || (fenetre.nom === 'v8sen' && !s)) closeModal(); });
</script>

<template>
  <div class="modal x-fiche" id="m-v8dev" role="dialog" aria-labelledby="m-v8dev-t" :hidden="fenetre.nom !== 'v8dev'">
    <h3 id="m-v8dev-t">Fiche de l'équipement</h3>
    <FicheEquipement v-if="equipement" :d="equipement" />
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button></div>
  </div>
  <div class="modal x-fiche" id="m-v8sen" role="dialog" aria-labelledby="m-v8sen-t" :hidden="fenetre.nom !== 'v8sen'">
    <h3 id="m-v8sen-t">Fiche du capteur</h3>
    <CarteCapteur v-if="capteur" :s="capteur" />
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button></div>
  </div>
</template>
