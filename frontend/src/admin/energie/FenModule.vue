<!-- Ajouter un module : sur le réseau de la passerelle ou d'un boîtier de site (recherche, adresse IP), ou par Internet -->
<script setup>
import { ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { boitiers, useVia } from '../cameras/boitiers.js';
import ChoixBoitier from '../cameras/ChoixBoitier.vue';
import { HOSTED, refresh } from '../etat.js';
import { closeModal, fenetre, openModal, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import Recherche from '../Recherche.vue';
import TypesEquipement from './TypesEquipement.vue';

const form = ref(null);
const via = ref('lan');
const envoi = useEnvoi('add');
useFenetre('add', () => { form.value.reset(); via.value = HOSTED ? 'internet' : 'lan'; });
// Boîtier qui joint le module ('' : réseau de la passerelle). Sur un serveur en ligne avec un boîtier, c'est le cas courant
const box = useVia('add');
watch(box, (b) => { if (HOSTED && b) via.value = 'lan'; });

const ajouter = () => envoi.envoyer(via.value === 'internet' ? 'Création…' : 'Connexion au module…', async () => {
  const f = form.value, net = via.value === 'internet';
  const fd = Object.fromEntries(new FormData(f));
  const body = net ? { name: fd.name, type: fd.type, building: fd.building, room: fd.room, site: fd.site, internet: true } : fd;
  if (!body.via) delete body.via;
  const d = await post('/devices', body);
  if (net) { f.reset(); openModal('link', d); await refresh(true); return; }
  const n = d.added?.length || 1;
  closeModal(); f.reset();
  toast(n > 1 ? `${d.modelLabel || 'Module'} : ${n} relais ajoutés, un équipement par relais. Renommez-les avec « Modifier ».`
    : `${d.name} ajouté (${d.modelLabel || 'module'}${d.relay === false ? ', mesure seule' : ''})`);
  await refresh(true);
});
</script>

<template>
  <form class="modal" id="m-add" ref="form" :data-via="via" :hidden="fenetre.nom !== 'add'" @submit.prevent="ajouter">
    <h3>Ajouter un module</h3>
    <div class="seg add-via" role="group" aria-label="Raccordement du module">
      <button type="button" data-add-via="lan" :aria-pressed="via === 'lan'" @click="via = 'lan'">{{ HOSTED ? 'Par un boîtier du site' : boitiers.length ? "Sur le réseau d'un site" : 'Sur le réseau de la passerelle' }}</button>
      <button type="button" data-add-via="internet" :aria-pressed="via === 'internet'" @click="via = 'internet'">Par Internet</button>
    </div>
    <p class="muted small" data-via="lan" :hidden="via !== 'lan'">Module Wi-Fi de mesure ou de relais (Gen2, Gen3 ou Gen4), sur le même réseau que {{ box ? 'le boîtier' : 'la passerelle' }}. La connexion est testée avant l'ajout.</p>
    <ChoixBoitier v-if="via === 'lan'" v-model="box" quoi="Le module" />
    <Recherche k="add" :boitier="box" :actif="via === 'lan' && (!HOSTED || Boolean(box))" />
    <p class="muted small" data-via="internet" :hidden="via !== 'internet'">Module Wi-Fi de mesure ou de relais (Gen2, Gen3 ou Gen4) installé sur un site sans passerelle : il se connecte lui-même à celle-ci par Internet. L'équipement est créé tout de suite, puis la fenêtre donne le code à coller dans l'outil de raccordement (ou l'adresse à écrire à la main dans le module).</p>
    <label>Nom<input name="name" placeholder="ex. Climatiseur salle 12" required></label>
    <label>Type d'équipement<select name="type"><TypesEquipement /></select></label>
    <div class="form-grid">
      <label>Bâtiment (facultatif)<input name="building" maxlength="60" placeholder="ex. Bâtiment A" list="dl-buildings" autocomplete="off"></label>
      <label>Pièce<input name="room" maxlength="60" placeholder="ex. Bureau" list="dl-rooms" autocomplete="off"></label>
    </div>
    <ChampSite modale="add" />
    <label data-via="lan" :hidden="via !== 'lan'">Adresse IP<input name="host" placeholder="ex. 10.10.130.5" :required="via === 'lan' && fenetre.nom === 'add'"></label>
    <label data-via="lan" :hidden="via !== 'lan'">Mot de passe du module (si activé)<input name="password" type="password" autocomplete="off"></label>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" id="add-go" :disabled="Boolean(envoi.attente) || (HOSTED && via === 'lan' && !box)">{{ envoi.attente || 'Tester et ajouter' }}</button></div>
  </form>
</template>
