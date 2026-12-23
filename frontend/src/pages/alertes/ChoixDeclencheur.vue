<!-- Ce que le déclencheur choisi demande : centrale et partition, terminaux, capteur et seuil, durée, heure et jours.
     f : champs du formulaire (reactive de FenRegle) ; o : choix donnés par la passerelle. -->
<script setup>
import { computed, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import { CAL_ORDER, DAYS, cap1 } from '../../commun/outils.js';
import { ALARME, CAPTEUR, CONSEIL, DUREE, PORTES, SEUIL } from './regles.js';

const p = defineProps({ f: { type: Object, required: true }, o: { type: Object, required: true } });
const f = p.f;
const seuil = computed(() => SEUIL[f.kind]);
const capteurs = computed(() => p.o.sensors.filter((c) => c.kind === CAPTEUR[f.kind]));
// Partitions de la centrale choisie ; une seule centrale : la sienne
const partitions = computed(() => (f.alarm ? p.o.alarms.find((x) => x.id === f.alarm) : p.o.alarms.length === 1 ? p.o.alarms[0] : null)?.subsystems || []);
const partitionPermise = () => ['', 'all', ...partitions.value.map((s) => String(s.id))].includes(f.subsystem);
watch(() => f.alarm, () => { if (!partitionPermise()) f.subsystem = ''; }, { immediate: true });
watch(() => f.kind, (k) => {
  if (CAPTEUR[k] && !capteurs.value.some((c) => c.id === f.sensor)) f.sensor = '';
  if (SEUIL[k] && Number(f.minutes) > 30) f.minutes = 0;
  if ((k === 'still' || DUREE.has(k)) && Number(f.minutes) < 5) f.minutes = 15;
});
const manque = computed(() => (CAPTEUR[f.kind] && !capteurs.value.length ? `Aucun capteur ${seuil.value?.aucun || 'de mouvement'} ajouté`
  : ALARME.has(f.kind) && !p.o.alarms.length ? "Aucune centrale d'alarme enregistrée" : PORTES.has(f.kind) && !p.o.terminals.length ? "Aucun terminal de contrôle d'accès enregistré" : ''));
</script>

<template>
  <div v-if="ALARME.has(f.kind)" class="champs">
    <Champ v-slot="{ id }" libelle="Centrale"><select :id="id" v-model="f.alarm" name="alarm">
      <option value="">{{ o.alarms.length > 1 ? 'Toutes les centrales' : o.alarms[0]?.name || 'Aucune centrale enregistrée' }}</option>
      <template v-if="o.alarms.length > 1"><option v-for="a in o.alarms" :key="a.id" :value="a.id">{{ a.name }}</option></template></select></Champ>
    <Champ v-slot="{ id }" libelle="Partition"><select :id="id" v-model="f.subsystem" name="subsystem"><option value="">N'importe quelle partition</option><option value="all">Toutes les partitions</option><option v-for="s in partitions" :key="s.id" :value="String(s.id)">{{ s.name }}</option></select></Champ>
    <Champ v-if="f.kind === 'armed'" v-slot="{ id }" libelle="Armement"><select :id="id" v-model="f.mode" name="mode"><option value="any">Total ou partiel</option><option value="away">Total seulement</option><option value="stay">Partiel seulement</option></select></Champ>
  </div>
  <fieldset v-if="PORTES.has(f.kind) && o.terminals.length"><legend>Terminaux (aucun coché : tous)</legend>
    <label v-for="t in o.terminals" :key="t.id" class="coche"><input v-model="f.terminals" type="checkbox" name="terminal" :value="t.id">{{ t.name }}</label></fieldset>
  <div v-if="CAPTEUR[f.kind]" class="champs">
    <Champ v-slot="{ id }" libelle="Capteur"><select :id="id" v-model="f.sensor" name="sensor"><option value="">{{ seuil?.tous || 'Tous les capteurs de mouvement' }}</option><option v-for="c in capteurs" :key="c.id" :value="c.id">{{ [c.name, c.room].filter(Boolean).join(' · ') }}</option></select></Champ>
    <template v-if="seuil">
      <Champ v-slot="{ id }" :libelle="`${seuil.haut ? 'Au-dessus de' : 'En dessous de'} (${seuil.unite})`"><input :id="id" v-model="f.threshold" name="threshold" type="number" :min="seuil.min" :max="seuil.max" :step="seuil.pas" inputmode="decimal" :placeholder="`Ex. ${seuil.exemple}`"></Champ>
      <Champ v-slot="{ id }" libelle="Depuis (minutes, 0 à 30)"><input :id="id" v-model="f.minutes" name="minutes" type="number" min="0" max="30" step="1" inputmode="numeric" placeholder="0"></Champ>
    </template>
    <Champ v-else-if="f.kind === 'still'" v-slot="{ id }" libelle="Sans mouvement depuis (minutes)"><input :id="id" v-model="f.minutes" name="minutes" type="number" min="5" max="240" step="1" inputmode="numeric" placeholder="15"></Champ>
  </div>
  <Champ v-if="DUREE.has(f.kind)" v-slot="{ id }" :libelle="f.kind === 'offhours-on' ? 'En marche depuis (minutes)' : 'Sans passage depuis (minutes)'"><input :id="id" v-model="f.minutes" name="minutes" type="number" min="5" max="240" step="1" inputmode="numeric" placeholder="15"></Champ>
  <template v-if="f.kind === 'time'">
    <Champ v-slot="{ id }" libelle="Heure"><input :id="id" v-model="f.at" name="at" type="time" required></Champ>
    <fieldset><legend>Jours (aucun coché : tous)</legend><div class="rang"><label v-for="d in CAL_ORDER" :key="d" class="coche"><input v-model="f.days" type="checkbox" name="day" :value="d">{{ cap1(DAYS[d]) }}</label></div></fieldset>
  </template>
  <p class="aide">{{ CONSEIL[f.kind] }}</p>
  <p v-if="manque" class="aide warn">{{ manque }} : cette règle ne se déclenchera pas tant qu'il n'y en a pas.</p>
  <label v-if="!DUREE.has(f.kind)" class="coche"><input v-model="f.offHoursOnly" type="checkbox" name="offHoursOnly">Seulement hors horaires d'occupation</label>
</template>
