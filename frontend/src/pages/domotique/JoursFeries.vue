<!-- Jours fériés du site, par année, avec ceux du Sénégal proposés par la passerelle -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import Panneau from '../../ui/Panneau.vue';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { calDate, calKey, plural } from '../../commun/outils.js';
import { del, enc, post } from '../../etat/api.js';
import { avecSite, calendrier } from '../../etat/site.js';
import { annee, poser, useProposes } from './calendrier.js';

const { lecture, proposes } = useProposes();
const aujourdhui = calKey(Date.now());
const annees = computed(() => { const n = new Date().getFullYear(); return [...new Set([n, n + 1, n + 2, annee.value, ...(calendrier.value?.holidays || []).map((h) => Number(h.date.slice(0, 4)))])].filter((y) => y >= n - 1).sort(); });
const feries = computed(() => (calendrier.value?.holidays || []).filter((h) => h.date.startsWith(`${annee.value}-`)));
const manquants = computed(() => proposes.value?.missing || []);
const conseil = computed(() => (lecture.erreur ? `Jours fériés du Sénégal non lus : ${lecture.erreur}` : !proposes.value ? '' : manquants.value.length
  ? `${manquants.value.length} ${plural(manquants.value.length, 'jour férié', 'jours fériés')} de ${annee.value} à ajouter : ${manquants.value.map((h) => `${h.name} (${calDate(h.date, false)}${h.estimated ? ', estimée' : ''})`).join(', ')}.`
  : `Tous les jours fériés du Sénégal ${annee.value} sont saisis.`));
const occupe = ref('');
async function faire(cle, f) { occupe.value = cle; try { await f(); } catch (e) { toast(e.message); } finally { occupe.value = ''; } }
const senegal = () => faire('sn', async () => {
  const v = await post(avecSite('/calendar/holidays/senegal'), { year: annee.value }), n = v.added.length;
  toast(n ? `${n} ${plural(n, 'jour férié ajouté', 'jours fériés ajoutés')} pour ${annee.value}${v.added.some((h) => h.estimated) ? ' : vérifiez les dates estimées à leur annonce' : ''}` : 'Rien à ajouter');
  await poser(v);
});
const retirer = (h) => faire(h.date, async () => { const v = await del(avecSite(`/calendar/holidays/${enc(h.date)}`)); toast(`Jour férié retiré : ${h.name || ''}`); await poser(v); });
</script>

<template>
  <Panneau titre="Jours fériés" sous="Site fermé toute la journée : rien n'est allumé par les plannings.">
    <template #tete><select v-model.number="annee" class="champ" aria-label="Année"><option v-for="y in annees" :key="y" :value="y">{{ y }}</option></select></template>
    <Etat v-if="!calendrier" nu charge attente="Lecture du calendrier…" />
    <template v-else>
      <div v-if="feries.length" class="defile"><div v-for="h in feries" :key="h.date" class="setting-row" :class="{ 'dom-passe': h.date < aujourdhui }"><div><b>{{ h.name }}</b><p class="small no-margin">{{ calDate(h.date) }}<template v-if="h.estimated"> · date estimée</template></p></div>
        <div class="rang"><Bouton v-if="h.estimated" @click="ouvrir('jour-ferie', { ferie: h })">Corriger la date</Bouton><BoutonConfirme question="Confirmer" :occupe="occupe === h.date" :aria-label="`Retirer ${h.name}`" @confirme="retirer(h)">Retirer</BoutonConfirme></div></div></div>
      <p v-else class="empty">Aucun jour férié saisi pour {{ annee }}.</p>
      <p class="small">{{ conseil }}</p>
      <div class="rang dom-rang"><Bouton v-if="manquants.length" ico="calendar" primaire :occupe="occupe === 'sn'" @click="senegal">Ajouter les jours fériés du Sénégal {{ annee }}</Bouton><Bouton ico="plus" @click="ouvrir('jour-ferie')">Ajouter un jour férié</Bouton></div>
      <p class="small">Fêtes musulmanes (Korité, Tabaski, Tamkharit, Grand Magal, Maouloud) : dates calculées d'avance, à un jour près ; corrigez-les à l'annonce officielle.</p>
    </template>
  </Panneau>
</template>
