<!-- Ajouter un compteur général (réseau, boîtier de site ou Internet), ou modifier son nom et son adresse -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { HOSTED } from '../etat.js';
import { closeModal, fenetre, openModal, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import { boitiers, chargerBoitiers } from '../cameras/boitiers.js';
import { chargerCompteurs } from './compteurs.js';

const form = ref(null), m = ref(null), via = ref('');
const envoi = useEnvoi('compteur');
useFenetre('compteur', (ctx) => {
  m.value = ctx;
  form.value.reset();
  via.value = ctx ? ctx.via || '' : HOSTED ? 'internet' : '';
  const f = form.value.elements;
  f.namedItem('name').value = ctx?.name || 'Compteur général';
  if (ctx?.host) f.namedItem('host').value = ctx.host;
  chargerBoitiers();
});

const envoyer = () => envoi.envoyer(via.value === 'internet' ? 'Création…' : 'Connexion au compteur…', async () => {
  const fd = Object.fromEntries(new FormData(form.value)), net = via.value === 'internet';
  if (m.value) {
    await post(`/meters/${enc(m.value.id)}/settings`, { name: fd.name, ...(m.value.internet ? {} : { host: fd.host, password: fd.password, via: via.value }) });
    closeModal(); toast('Compteur enregistré');
  } else {
    const d = await post('/meters', net ? { name: fd.name, site: fd.site, internet: true } : { name: fd.name, site: fd.site, host: fd.host, password: fd.password, via: via.value });
    if (net) openModal('link', d); else { closeModal(); toast(`${d.name} ajouté`); }
  }
  await chargerCompteurs();
});
</script>

<template>
  <form class="modal" id="m-compteur" ref="form" :hidden="fenetre.nom !== 'compteur'" @submit.prevent="envoyer">
    <h3>{{ m ? 'Modifier le compteur' : 'Ajouter un compteur général' }}</h3>
    <p v-if="!m" class="muted small">Compteur triphasé avec pinces, posé par un électricien sur l'arrivée générale du tableau.</p>
    <label>Nom<input name="name" maxlength="80" required autocomplete="off"></label>
    <ChampSite v-if="!m" modale="compteur" />
    <label v-if="!m?.internet">Le compteur est
      <select name="mode" v-model="via">
        <option v-if="!HOSTED" value="">sur le réseau de la passerelle</option>
        <option v-for="b in boitiers" :key="b.id" :value="b.id">sur le site du boîtier « {{ b.name }} »{{ b.connected ? '' : ' (hors ligne)' }}</option>
        <option v-if="!m" value="internet">raccordé par Internet, sans boîtier</option>
      </select>
    </label>
    <p v-if="via === 'internet' && !m" class="hint">Le compteur est créé tout de suite, puis la fenêtre donne le code à coller dans l'outil de raccordement.</p>
    <template v-if="via !== 'internet' && !m?.internet">
      <label>Adresse IP<input name="host" placeholder="ex. 10.10.130.8" :required="fenetre.nom === 'compteur'" autocomplete="off"></label>
      <label>Mot de passe du module (si activé){{ m ? ', vide : inchangé' : '' }}<input name="password" type="password" autocomplete="off"></label>
    </template>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || (m ? 'Enregistrer' : 'Tester et ajouter') }}</button></div>
  </form>
</template>
