<script setup>
import { computed, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, ouverture, useEnvoi, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import { lsBody } from '../parametres/sites-locaux.js';
import { SEN, senRefresh } from './releves.js';

const form = ref(null), capteur = ref(null);
const envoi = useEnvoi('senedit');
const trouver = (ctx) => SEN.list.find((x) => x.id === ctx?.id);
const temperature = computed(() => Boolean(capteur.value) && !(capteur.value.kind === 'motion' && capteur.value.values?.temperature == null));
const virgule = (x) => (x == null ? '' : String(x).replace('.', ','));
useFenetre('senedit', (ctx) => {
  const s = trouver(ctx), f = form.value; if (!s) return;
  capteur.value = s; f.reset();
  f.name.value = s.name; f.building.value = s.building; f.room.value = s.room;
  f.tempMin.value = virgule(s.tempMin); f.tempMax.value = virgule(s.tempMax);
});
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const f = form.value;
  const body = { name: f.name.value, building: f.building.value, room: f.room.value, ...lsBody(f) };
  if (temperature.value) { body.tempMin = f.tempMin.value.trim() || null; body.tempMax = f.tempMax.value.trim() || null; }
  const s = await post(`/sensors/${enc(ouverture.ctx.id)}/settings`, body);
  closeModal();
  toast(`${s.name} enregistré`);
  await senRefresh();
});
</script>

<template>
  <form class="modal" id="m-senedit" ref="form" :hidden="fenetre.nom !== 'senedit'" @submit.prevent="enregistrer">
    <h3>Modifier le capteur</h3>
    <p class="muted small" id="m-senedit-sub">{{ capteur ? [capteur.kindLabel, capteur.module && `relayé par ${capteur.module}`].filter(Boolean).join(' · ') : '' }}</p>
    <label>Nom<input name="name" maxlength="60" required></label>
    <div class="form-grid">
      <label>Bâtiment (facultatif)<input name="building" maxlength="60" placeholder="ex. Bâtiment A" list="dl-buildings" autocomplete="off"></label>
      <label>Pièce<input name="room" maxlength="60" placeholder="ex. Bureau" list="dl-rooms" autocomplete="off"></label>
    </div>
    <ChampSite modale="senedit" :site="trouver" />
    <fieldset class="scn-box" id="m-senedit-temp" :hidden="!temperature">
      <legend>Alertes de température</legend>
      <div class="form-grid">
        <label>En dessous de (°C)<input name="tempMin" inputmode="decimal" maxlength="6" placeholder="ex. 16" autocomplete="off"></label>
        <label>Au-dessus de (°C)<input name="tempMax" inputmode="decimal" maxlength="6" placeholder="ex. 30" autocomplete="off"></label>
      </div>
      <p class="hint">Laissez vide pour ne pas recevoir d'alerte. L'alerte s'affiche dans À traiter et part par Telegram et e-mail aux destinataires de Domotique et énergie ; elle cesse quand la température revient à 0,5 °C du seuil.</p>
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
