<!-- Fiche d'une caméra : nom, espace, site ; pour l'administrateur, retrait de la plateforme -->
<script setup>
import { computed, reactive, ref } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import ChampSite from '../../blocs/ChampSite.vue';
import { del, enc, post } from '../../etat/api.js';
import { rafraichir } from '../../etat/donnees.js';
import { droits } from '../../etat/session.js';
import { plusieursSites, siteDe } from '../../etat/site.js';
import ChampEspace from './ChampEspace.vue';
import { camera, modele } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const c = computed(() => camera(p.ctx.id)), x = c.value || {};
const f = reactive({ name: x.name || '', room: x.room || '', site: siteDe(x) });
async function enregistrer() {
  const name = f.name.trim();
  if (!name) throw new Error('Donnez un nom à la caméra.');
  const r = await post(`/cameras/${enc(p.ctx.id)}/settings`, { name, room: f.room.trim(), ...(plusieursSites.value ? { site: f.site } : {}) });
  toast(`${r.name} : fiche enregistrée`);
  await rafraichir();
}
const occupe = ref(false);
async function retirer() {
  occupe.value = true;
  const nom = c.value?.name || x.name;
  try { await del(`/cameras/${enc(p.ctx.id)}`); fermer(); toast(`Caméra ${nom} retirée. Rien n'est modifié dans la caméra elle-même.`); await rafraichir(); }
  catch (e) { toast(e.message); } finally { occupe.value = false; }
}
</script>

<template>
  <FormFenetre v-if="c" titre="Modifier la caméra" :texte="[c.host, c.boxName && `boîtier « ${c.boxName} »`, modele(c)].filter(Boolean).join(' · ')" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" autocomplete="off"></Champ>
    <ChampEspace v-model="f.room" />
    <ChampSite v-model="f.site" />
    <LigneReglage v-if="droits.administrer" titre="Retirer de la plateforme" texte="La caméra n'est plus affichée ni analysée. Rien n'est modifié dans la caméra elle-même."><BoutonConfirme ico="trash" :occupe="occupe" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme></LigneReglage>
  </FormFenetre>
</template>
