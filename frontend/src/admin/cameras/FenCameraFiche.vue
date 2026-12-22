<!-- Renommer une caméra, changer son emplacement -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { S, refresh } from '../etat.js';
import { closeModal, fenetre, ouverture, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import { lsBody } from '../parametres/sites-locaux.js';
import { camLabel } from './commun.js';

const form = ref(null), sous = ref('');
const envoi = useEnvoi('camedit');
const trouver = (ctx) => S.cameras.find((x) => x.id === ctx?.id);
useFenetre('camedit', (ctx) => {
  const c = trouver(ctx), f = form.value; if (!c) return;
  f.reset(); f.name.value = c.name; f.room.value = c.room || '';
  sous.value = [c.host, camLabel(c)].filter(Boolean).join(' · ');
});
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const f = form.value;
  const c = await post(`/cameras/${enc(ouverture.ctx.id)}/settings`, { name: f.name.value.trim(), room: f.room.value.trim(), ...lsBody(f) });
  closeModal(); toast(`${c.name} : fiche enregistrée`); await refresh(true);
});
</script>

<template>
  <form class="modal" id="m-camedit" ref="form" :hidden="fenetre.nom !== 'camedit'" @submit.prevent="enregistrer">
    <h3>Modifier la caméra</h3>
    <p class="muted small num" id="m-camedit-sub">{{ sous }}</p>
    <label>Nom<input name="name" maxlength="60" required></label>
    <label>Emplacement<input name="room" maxlength="60" placeholder="ex. Hall"></label>
    <ChampSite modale="camedit" :site="trouver" />
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
