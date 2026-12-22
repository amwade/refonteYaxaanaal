<script setup>
import { computed, ref } from 'vue';
import { plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { S, refresh } from '../etat.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { LS, lsApply, lsName, lsPick, lsSite } from './sites-locaux.js';

const form = ref(null);
const envoi = useEnvoi('lsite');
const blds = computed(() => {
  const m = new Map();
  for (const x of LS.items || []) {
    if (!x.building) continue;
    const k = x.building.toLocaleLowerCase('fr');
    if (!m.has(k)) m.set(k, { name: x.building, n: 0, sites: new Set() });
    const b = m.get(k); b.n += 1; b.sites.add(lsName(x.site));
  }
  return [...m.values()].sort((a, z) => a.name.localeCompare(z.name, 'fr', { numeric: true }));
});
useFenetre('lsite', () => { form.value.reset(); form.value.tariffPerKwh.value = (S.cfg.manualTariff !== undefined ? S.cfg.manualTariff : S.cfg.tariffPerKwh) ?? ''; });
const ajouter = () => envoi.envoyer('Ajout…', async () => {
  const f = form.value, t = f.tariffPerKwh.value.trim();
  const r = await post('/local-sites', { name: f.name.value.trim(), hours: f.hours.value, tariffPerKwh: t === '' ? null : Number(t),
    buildings: [...f.querySelectorAll('input[name=bld]:checked')].map((x) => x.value) });
  lsApply(r);
  closeModal();
  toast(`Site ${lsName(r.added)} ajouté${r.moved ? `, ${r.moved} ${plural(r.moved, 'appareil rattaché', 'appareils rattachés')}` : ''}`);
  lsPick(r.added); refresh(true);
});
</script>

<template>
  <form class="modal" id="m-lsite" ref="form" :hidden="fenetre.nom !== 'lsite'" @submit.prevent="ajouter">
    <h3>Ajouter un site</h3>
    <p class="muted small">Un autre lieu suivi par cette passerelle, avec ses horaires, son tarif du kWh et sa partie du bilan mensuel. Les coupures de courant et les modules injoignables y sont jugés à part.</p>
    <label>Nom du site<input name="name" maxlength="60" required placeholder="ex. Ma maison"></label>
    <fieldset class="radios plan-modes"><legend>Horaires d'ouverture</legend>
      <label><input type="radio" name="hours" value="same" checked><span><b id="m-lsite-same">Mêmes horaires que {{ lsSite('principal').name }}</b><small>Semaine type, jours fériés et périodes copiés, à modifier ensuite dans Paramètres du site.</small></span></label>
      <label><input type="radio" name="hours" value="always"><span><b>Toujours occupé</b><small>Rien n'est compté hors horaires : logement habité, local ouvert jour et nuit.</small></span></label>
    </fieldset>
    <label>Tarif du kWh<input name="tariffPerKwh" type="number" min="0" max="100000" step="0.01" inputmode="decimal" placeholder="non renseigné"></label>
    <fieldset class="ntf-mods ls-group" id="m-lsite-blds" :hidden="!blds.length">
      <legend>Bâtiments à rattacher à ce site (facultatif)</legend>
      <label v-for="b in blds" :key="b.name" class="check"><input type="checkbox" name="bld" :value="b.name"><span><b>{{ b.name }}</b><small>{{ b.n }} {{ plural(b.n, 'appareil') }} · aujourd'hui : {{ [...b.sites].join(', ') }}</small></span></label>
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Ajouter le site' }}</button></div>
  </form>
</template>
