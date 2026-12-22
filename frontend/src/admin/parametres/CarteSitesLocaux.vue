<!-- Carte « Sites de cette passerelle » : choix du site réglé, ajout, retrait d'un site vide, rattachement des appareils -->
<script setup>
import Icone from '../../commun/Icone.vue';
import { nf, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc } from '../api.js';
import { S, can, refresh } from '../etat.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { LS, lsApply, lsMulti, lsName, lsPick, lsSites } from './sites-locaux.js';

const count = (id) => (LS.items || []).filter((x) => x.site === id).length;
const meta = (x) => [LS.items && `${count(x.id)} ${plural(count(x.id), 'appareil')}`, x.calendar?.weekText,
  x.tariffPerKwh != null ? `${nf(x.tariffPerKwh, 2)} ${S.cfg.currency || 'FCFA'}/kWh` : 'tarif non renseigné'].filter(Boolean).join(' · ');
async function retirer(x) {
  const name = lsName(x.id);
  try {
    lsApply(await del(`/local-sites/${enc(x.id)}`));
    toast(`Site ${name} retiré`); lsPick('principal');
    refresh(true);
  } catch (err) { toast(err.message); }
}
</script>

<template>
  <div class="card narrow" id="ls-card">
    <div class="card-h"><h2 class="grow">Sites de cette passerelle</h2>
      <div class="tools"><button type="button" class="btn-ghost sm" data-ls="attach" :hidden="!lsMulti()" @click="openModal('lsattach')"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg><span>Rattacher des appareils</span></button><button type="button" class="btn-ghost sm" data-ls="add" data-need="admin" @click="openModal('lsite')"><Icone n="plus" /><span>Ajouter un site</span></button></div></div>
    <p class="muted small">Chaque site a son nom, ses horaires d'ouverture, son tarif du kWh et sa partie du bilan mensuel. Un appareil suit les horaires de son site. Choisissez le site à régler ci-dessous.</p>
    <ul class="ls-list" id="ls-list">
      <li v-for="x in lsSites()" :key="x.id" class="ls-it">
        <button type="button" class="ls-pick" :data-ls-pick="x.id" :aria-pressed="x.id === LS.site" @click="lsPick(x.id)">
          <span class="ls-dot" aria-hidden="true"></span><span class="grow"><b>{{ x.name }}</b><small>{{ meta(x) }}</small></span></button>
        <BoutonConfirme v-if="!x.main && can('admin')" class="btn-ghost sm btn-danger" :data-ls-del="x.id" confirm="Confirmer le retrait" :disabled="count(x.id) > 0" :title="count(x.id) ? 'Rattachez d\'abord ses appareils à un autre site' : undefined" @ok="retirer(x)">Retirer</BoutonConfirme>
      </li>
    </ul>
    <p class="hint" id="ls-hint" :hidden="lsMulti()">Un seul site pour l'instant. Ajoutez-en un pour un autre lieu suivi par cette passerelle avec d'autres horaires (une maison et un établissement, par exemple). Pour plusieurs bâtiments d'un même établissement, gardez un seul site et renseignez le bâtiment de chaque appareil.</p>
  </div>
</template>
