<!-- Période particulière : nouvelle, modifiée ({ id }) ou proposée ({ modele }, ramadan de l'année) -->
<script setup>
import { reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { toast } from '../../ui/message.js';
import Semaine from '../../blocs/Semaine.vue';
import { pourEditer, pourEnvoyer } from '../../blocs/semaine.js';
import { enc, post } from '../../etat/api.js';
import { avecSite, calendrier } from '../../etat/site.js';
import { poser } from './calendrier.js';
import { exiger } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const x = p.ctx.id ? calendrier.value?.periods?.find((y) => y.id === p.ctx.id) : p.ctx.modele;
const f = reactive({ name: x?.name || '', from: x?.from || '', to: x?.to || '', week: pourEditer(x?.week || calendrier.value?.week) });
async function enregistrer() {
  const corps = { name: exiger(f.name, 'Donnez un nom à la période.'), from: exiger(f.from, 'Choisissez le premier jour.'), to: exiger(f.to, 'Choisissez le dernier jour.'), week: pourEnvoyer(f.week), estimated: Boolean(x?.estimated) && f.from === x.from && f.to === x.to };
  const v = p.ctx.id ? await post(avecSite(`/calendar/periods/${enc(p.ctx.id)}`), corps) : await post(avecSite('/calendar/periods'), corps);
  toast(`${corps.name} : période ${p.ctx.id ? 'modifiée' : 'ajoutée'}`);
  await poser(v);
}
</script>

<template>
  <FormFenetre large :titre="ctx.id ? 'Modifier la période' : 'Période particulière'" :texte="x?.estimated ? 'Dates estimées d\'après le calendrier hégirien : à ajuster à l\'annonce officielle. Réglez ci-dessous les horaires de la période (journée continue, fermeture avancée).' : 'La période remplace la semaine type du premier au dernier jour inclus. Les jours fériés restent fermés.'" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" placeholder="Ex. Ramadan 2027, vacances scolaires" autocomplete="off"></Champ>
    <div class="champs"><Champ v-slot="{ id }" libelle="Du"><input :id="id" v-model="f.from" type="date"></Champ><Champ v-slot="{ id }" libelle="Au (inclus)"><input :id="id" v-model="f.to" type="date"></Champ></div>
    <fieldset><legend>Horaires pendant la période</legend><Semaine v-model="f.week" /></fieldset>
  </FormFenetre>
</template>
