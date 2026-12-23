<!-- Périodes particulières du site : leur semaine remplace la semaine type (ramadan, vacances) -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { calDate, calDescribe, calKey } from '../../commun/outils.js';
import { del, enc } from '../../etat/api.js';
import { avecSite, calendrier } from '../../etat/site.js';
import { annee, poser, useProposes } from './calendrier.js';

const { proposes } = useProposes();
const aujourdhui = calKey(Date.now());
const periodes = computed(() => [...(calendrier.value?.periods || [])].sort((a, b) => a.from.localeCompare(b.from)));
const ramadan = computed(() => { const r = proposes.value?.ramadan?.[0]; return r && !periodes.value.some((x) => x.from <= r.to && r.from <= x.to) ? r : null; });
const dates = (x) => (x.from === x.to ? calDate(x.from) : `du ${calDate(x.from, x.from.slice(0, 4) !== x.to.slice(0, 4))} au ${calDate(x.to)}`);
const occupe = ref('');
async function retirer(x) {
  occupe.value = x.id;
  try { const v = await del(avecSite(`/calendar/periods/${enc(x.id)}`)); toast(`Période retirée : ${x.name || ''}`); await poser(v); } catch (e) { toast(e.message); } finally { occupe.value = ''; }
}
const ajouterRamadan = () => ouvrir('periode', { modele: { name: `Ramadan ${annee.value}`, from: ramadan.value.from, to: ramadan.value.to, week: calendrier.value.week, estimated: true } });
</script>

<template>
  <Panneau titre="Périodes particulières" sous="Ramadan, vacances, horaires d'été : leurs horaires remplacent la semaine type.">
    <Etat v-if="!calendrier" nu charge attente="Lecture du calendrier…" />
    <template v-else>
      <div v-if="periodes.length" class="defile"><div v-for="x in periodes" :key="x.id" class="setting-row" :class="{ 'dom-passe': x.to < aujourdhui }"><div><b>{{ x.name }}</b> <Pastille v-if="x.from <= aujourdhui && aujourdhui <= x.to" ton="good">En cours</Pastille><p class="small no-margin">{{ dates(x) }}<template v-if="x.estimated"> · dates estimées</template></p><p class="small no-margin">{{ calDescribe(x.week) }}</p></div>
        <div class="rang"><Bouton ico="edit" :aria-label="`Modifier ${x.name}`" @click="ouvrir('periode', { id: x.id })">Modifier</Bouton><BoutonConfirme question="Confirmer" :occupe="occupe === x.id" :aria-label="`Retirer ${x.name}`" @confirme="retirer(x)">Retirer</BoutonConfirme></div></div></div>
      <p v-else class="empty">Aucune période particulière.</p>
      <p v-if="ramadan" class="small">Ramadan {{ annee }} : du {{ calDate(ramadan.from, false) }} au {{ calDate(ramadan.to, false) }}, dates estimées.</p>
      <div class="rang"><Bouton v-if="ramadan" ico="calendar" @click="ajouterRamadan">Ajouter Ramadan {{ annee }}</Bouton><Bouton ico="plus" @click="ouvrir('periode')">Ajouter une période</Bouton></div>
    </template>
  </Panneau>
</template>
