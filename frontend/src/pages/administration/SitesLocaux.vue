<!-- Sites suivis par cette passerelle : réglages, ajout, retrait d'un site vide, rattachement des appareils -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Ico from '../../ui/Ico.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { nf, plural } from '../../commun/outils.js';
import { del, enc } from '../../etat/api.js';
import { majCfg, rafraichir } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { iconeSite, monnaie, plusieursSites, sites, sousTitreSite } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const locaux = useLecture('/local-sites', 60000);
const occupe = ref(''), erreur = ref('');
const appareils = (id) => locaux.v?.items.filter((x) => x.site === id).length ?? null;
function detail(s) {
  const n = appareils(s.id);
  return [sousTitreSite(s), n != null && `${n} ${plural(n, 'appareil')}`, s.calendar?.weekText, s.tariffPerKwh != null ? `${nf(s.tariffPerKwh, 2)} ${monnaie.value}/kWh` : 'tarif non renseigné'].filter(Boolean).join(' · ');
}
async function retirer(s) {
  occupe.value = s.id; erreur.value = '';
  try {
    const r = await del(`/local-sites/${enc(s.id)}`);
    locaux.poser(r); majCfg({ sites: r.sites });
    toast(`Site ${s.name} retiré`); rafraichir();
  } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
</script>

<template>
  <SectionTitre titre="Sites de cette passerelle"><div v-if="plusieursSites || droits.administrer" class="rang"><Bouton v-if="plusieursSites" ico="pin" @click="ouvrir('rattacher-appareils')">Rattacher des appareils</Bouton><Bouton v-if="droits.administrer" ico="plus" @click="ouvrir('nouveau-site')">Ajouter un site</Bouton></div></SectionTitre>
  <div id="sites-locaux" class="panel">
    <p class="small no-margin">Chaque site a son nom, ses horaires d'ouverture, son tarif du kWh et sa partie du bilan mensuel. Un appareil suit les horaires de son site.</p>
    <div v-for="s in sites" :key="s.id" class="site-row"><div class="cell-flex"><span class="device-logo"><Ico :n="iconeSite(s)" /></span><div><b>{{ s.name }}</b><span class="small">{{ detail(s) }}</span></div></div>
      <div class="rang"><Bouton ico="settings" @click="ouvrir('parametres-site', { id: s.id })">Régler</Bouton><BoutonConfirme v-if="!s.main && droits.administrer" question="Confirmer le retrait" :occupe="occupe === s.id" :disabled="appareils(s.id) !== 0" :title="appareils(s.id) ? 'Rattachez d\'abord ses appareils à un autre site' : undefined" @confirme="retirer(s)">Retirer</BoutonConfirme></div></div>
    <p v-if="erreur || locaux.erreur" class="error" role="alert">{{ erreur || locaux.erreur }}</p>
    <p v-if="!plusieursSites && droits.administrer" class="aide">Un seul site pour l'instant. Ajoutez-en un pour un autre lieu suivi par cette passerelle avec d'autres horaires (une maison et un établissement, par exemple). Pour plusieurs bâtiments d'un même établissement, gardez un seul site et renseignez le bâtiment de chaque appareil.</p>
  </div>
</template>
