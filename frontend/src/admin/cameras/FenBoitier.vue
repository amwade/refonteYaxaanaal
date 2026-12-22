<!-- Ajouter un boîtier de site, puis son code de raccordement, affiché une seule fois -->
<script setup>
import { ref } from 'vue';
import { copyText, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { chargerBoitiers } from './boitiers.js';

const form = ref(null), raccord = ref(null), copie = ref('Copier la commande');
const envoi = useEnvoi('boitier');
useFenetre('boitier', (r) => { form.value.reset(); raccord.value = r?.code ? r : null; copie.value = 'Copier la commande'; });
const commande = () => `node backend/tools/boitier.js ${raccord.value?.code || ''}`;
function ajouter() {
  if (raccord.value) return;
  envoi.envoyer('Ajout…', async () => {
    raccord.value = await post('/boxes', { name: form.value.elements.namedItem('name').value });
    chargerBoitiers();
  });
}
</script>

<template>
  <form class="modal" id="m-boitier" ref="form" :hidden="fenetre.nom !== 'boitier'" @submit.prevent="ajouter">
    <h3>{{ raccord ? 'Code du boîtier' : 'Ajouter un boîtier' }}</h3>
    <label v-show="!raccord">Nom du boîtier<input name="name" maxlength="60" placeholder="ex. École, bâtiment A" autocomplete="off" :required="!raccord && fenetre.nom === 'boitier'"></label>
    <template v-if="raccord">
      <p class="muted small">{{ raccord.box.name }}</p>
      <p v-if="raccord.local" class="link-local small"><b>Adresse du réseau local.</b> Le boîtier ne joindra la passerelle que sur ce réseau. Pour un autre site, ouvrez le back-office par l'adresse publique de la plateforme, puis créez un nouveau code.</p>
      <p class="small">Sur le boîtier, dans le dossier de Yaxaanaal, lancez cette commande :</p>
      <textarea readonly rows="5" class="mono" aria-label="Commande à lancer sur le boîtier" :value="commande()"></textarea>
      <p class="hint">Affiché une seule fois. Il permet de prendre la place de ce boîtier : transmettez-le par un canal sûr. Le code reste sur le boîtier : ensuite, <code>node backend/tools/boitier.js</code> suffit.</p>
    </template>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a">
      <span class="grow"></span>
      <template v-if="raccord">
        <button type="button" class="btn-ghost" @click="copyText(commande(), 'Commande copiée').then((t) => (copie = t))">{{ copie }}</button>
        <button type="button" class="btn-primary" data-close @click="closeModal">Terminé</button>
      </template>
      <template v-else>
        <button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button>
        <button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Ajouter' }}</button>
      </template>
    </div>
  </form>
</template>
