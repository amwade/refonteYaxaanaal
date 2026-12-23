<!-- Ajouter un jour férié, ou corriger la date d'une fête ({ ferie }) -->
<script setup>
import { reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { toast } from '../../ui/message.js';
import { calDate } from '../../commun/outils.js';
import { del, enc, post } from '../../etat/api.js';
import { avecSite, calendrier } from '../../etat/site.js';
import { annee, poser } from './calendrier.js';
import { exiger } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
// Fêtes musulmanes : seules à date estimée, seules déplacées quand deux fêtes partagent un jour (« A et B »)
const ISLAMIQUES = ['Korité', 'Tabaski', 'Tamkharit', 'Grand Magal de Touba', 'Maouloud'];
const h = p.ctx.ferie, noms = h ? h.name.split(' et ') : [], mobiles = noms.filter((n) => ISLAMIQUES.includes(n)), deplaces = mobiles.length ? mobiles : noms;
const reste = noms.filter((n) => !deplaces.includes(n)).join(' et ');
const f = reactive({ date: h?.date || '', name: deplaces.join(' et ') });
async function enregistrer() {
  const date = exiger(f.date, 'Choisissez la date.'), name = exiger(f.name, 'Donnez un nom à ce jour férié.');
  // Date déjà fériée par une autre fête : une seule entrée « A et B »
  const autre = (calendrier.value?.holidays || []).find((x) => x.date === date && x.date !== h?.date);
  let v = await post(avecSite('/calendar/holidays'), { date, name: autre && !autre.name.split(' et ').includes(name) ? `${autre.name} et ${name}` : name });
  // Correction : l'ancienne date garde les fêtes non déplacées, sinon elle est retirée
  if (h && h.date !== date) v = reste ? await post(avecSite('/calendar/holidays'), { date: h.date, name: reste }) : await del(avecSite(`/calendar/holidays/${enc(h.date)}`));
  annee.value = Number(date.slice(0, 4));
  toast(h ? `${name} : date corrigée (${calDate(date)})` : `Jour férié ajouté : ${name} (${calDate(date)})`);
  await poser(v);
}
</script>

<template>
  <FormFenetre :titre="h ? 'Corriger la date' : 'Ajouter un jour férié'" :texte="h ? `Date estimée : ${calDate(h.date)}. Saisissez celle de l'annonce officielle.` : 'Le site est fermé toute la journée : sa consommation compte « hors horaires ».'" :ok="h ? 'Enregistrer la date' : 'Ajouter'" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Date"><input :id="id" v-model="f.date" type="date"></Champ>
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" placeholder="Ex. Journée de l'établissement" autocomplete="off"></Champ>
  </FormFenetre>
</template>
