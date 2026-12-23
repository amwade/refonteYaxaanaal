<!-- Modifier un capteur : nom, lieu, seuils de température -->
<script setup>
import { computed, reactive } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { toast } from '../../ui/message.js';
import ChampSite from '../../blocs/ChampSite.vue';
import ChampsLieu from '../../blocs/ChampsLieu.vue';
import { enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { plusieursSites, siteDe } from '../../etat/site.js';
import { exiger, mesureTemperature } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const s = computed(() => S.tous.sensors.find((x) => x.id === p.ctx.id));
const x = s.value || {}, temperature = mesureTemperature(x), virgule = (v) => (v == null ? '' : String(v).replace('.', ','));
const f = reactive({ name: x.name || '', building: x.building || '', room: x.room || '', site: siteDe(x), tempMin: virgule(x.tempMin), tempMax: virgule(x.tempMax) });
async function enregistrer() {
  const r = await post(`/sensors/${enc(p.ctx.id)}/settings`, { name: exiger(f.name, 'Donnez un nom au capteur.'), building: f.building.trim(), room: f.room.trim(), ...(plusieursSites.value ? { site: f.site } : {}),
    ...(temperature ? { tempMin: f.tempMin.trim() || null, tempMax: f.tempMax.trim() || null } : {}) });
  toast(`${r.name} enregistré`);
  await rafraichir();
}
</script>

<template>
  <FormFenetre v-if="s" titre="Modifier le capteur" :texte="[s.kindLabel, s.module && `relayé par ${s.module}`].filter(Boolean).join(' · ')" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Nom"><input :id="id" v-model="f.name" maxlength="60" autocomplete="off"></Champ>
    <ChampsLieu v-model:batiment="f.building" v-model:piece="f.room" />
    <ChampSite v-model="f.site" />
    <fieldset v-if="temperature"><legend>Alertes de température</legend>
      <div class="champs"><Champ v-slot="{ id }" libelle="En dessous de (°C)"><input :id="id" v-model="f.tempMin" inputmode="decimal" maxlength="6" placeholder="Ex. 16" autocomplete="off"></Champ><Champ v-slot="{ id }" libelle="Au-dessus de (°C)"><input :id="id" v-model="f.tempMax" inputmode="decimal" maxlength="6" placeholder="Ex. 30" autocomplete="off"></Champ></div>
      <p>Laissez vide pour ne pas recevoir d'alerte. L'alerte s'affiche dans les alertes et part par Telegram et e-mail aux destinataires de Domotique et énergie ; elle cesse quand la température revient à 0,5 °C du seuil.</p></fieldset>
  </FormFenetre>
</template>
