<!-- Alertes et événements (fonctions suivi et notifications) : « À traiter », puis le journal. Le nom d'une alerte ouvre son détail
     (report de 4 ou 24 h, commandes). Supervision : avec une session, sans auteur ni détail technique. -->
<script setup>
import { computed, ref } from 'vue';
import LigneEvenement from '../../blocs/LigneEvenement.vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { plural } from '../../commun/outils.js';
import { SUPERVISION, post } from '../../etat/api.js';
import { S, alertes, enSommeil, evenements } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { compteGere } from '../../etat/session.js';
import { aller, visible } from '../../coque/navigation.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { SORTES, actions, liberer, masquees, prendre, prise, reportable, reporter, sorteDe, suivi } from './alertes.js';

// Reportées à la fin ; sur la supervision elles sont masquées, comme sur la cloche
const aTraiter = computed(() => { const l = alertes.value.filter((a) => !masquees.has(a.key)); return SUPERVISION ? l.filter((a) => !enSommeil(a)) : [...l.filter((a) => !enSommeil(a)), ...l.filter(enSommeil)]; });
const lienAnomalies = computed(() => (visible('anomalies') ? {} : SUPERVISION && compteGere.value ? { href: '/admin/#anomalies' } : null));

const lu = useLecture('/events/read', 60000);
const nouveau = (e) => Boolean(lu.v && e.ts > (lu.v.at || 0));
const sorte = ref('');
const sortes = computed(() => Object.entries(SORTES).map(([k, [t]]) => [k, t, evenements.value.filter((e) => sorteDe(e) === k).length]).filter(([k, , n]) => n || k === sorte.value));
const liste = computed(() => (sorte.value ? evenements.value.filter((e) => sorteDe(e) === sorte.value) : evenements.value));
const marque = ref(false);
async function toutLu() {
  marque.value = true;
  try { lu.poser(await post('/events/read')); toast('Événements marqués comme lus'); } catch (e) { toast(e.message); } finally { marque.value = false; }
}
</script>

<template>
  <Panneau titre="À traiter" class="al-suivi">
    <Etat v-if="!S.lu" nu charge />
    <template v-else>
      <div class="defile">
        <div v-for="a in aTraiter" :key="a.key" class="setting-row"><div><b><button type="button" class="nom-lien" @click="ouvrir('alerte', { key: a.key })">{{ a.title }}</button></b><p class="small no-margin"><span :class="{ bad: a.level === 'critical' }">{{ a.level === 'critical' ? 'Critique · ' : '' }}</span>{{ suivi(a) }} · {{ a.text }} <template v-for="x in actions(a).slice(0, 1)" :key="x.t"><a v-if="x.href" :href="x.href">{{ x.t }}</a><button v-else type="button" class="text-btn" @click="x.faire()">{{ x.t }}</button></template></p></div>
          <div class="rang"><Bouton v-if="!prise(a)" ico="check" @click="prendre(a)">Prendre en charge</Bouton><Bouton v-else ico="check" @click="liberer(a)">Libérer</Bouton><Bouton v-if="reportable(a)" ico="clock" @click="reporter(a, 1)">Reporter 1 h</Bouton><Bouton v-else-if="enSommeil(a)" ico="clock" @click="liberer(a)">Remettre en attente</Bouton></div></div>
        <LigneReglage v-if="S.anomalies && lienAnomalies" :titre="`${S.anomalies} ${plural(S.anomalies, 'anomalie')} de consommation à vérifier`" texte="Écarts repérés par rapport à la consommation habituelle."><Bouton :href="lienAnomalies.href" @click="lienAnomalies.href || aller('anomalies')">Voir</Bouton></LigneReglage>
      </div>
      <p v-if="!aTraiter.length && !(S.anomalies && lienAnomalies)" class="small no-margin">Rien à traiter. Une alerte apparaît ici et sur la cloche dès qu'elle survient.</p>
    </template>
  </Panneau>
  <Entete titre="Alertes &amp; événements" sous="Journal des commandes et des événements du site."><div class="rang"><select v-if="sortes.length > 1" v-model="sorte" class="champ" aria-label="Sorte d'événements"><option value="">Tous les événements</option><option v-for="[k, t, n] in sortes" :key="k" :value="k">{{ t }} ({{ n }})</option></select><Bouton ico="check" :occupe="marque" :disabled="!evenements.some(nouveau)" @click="toutLu">Tout marquer comme lu</Bouton></div></Entete>
  <Etat v-if="!S.lu" charge />
  <div v-else class="panel"><div class="defile" tabindex="0" role="region" aria-label="Événements">
    <LigneEvenement v-for="(e, i) in liste" :key="`${e.ts}-${i}`" :e="e" :nouveau="nouveau(e)" :taille="20" /></div>
    <p v-if="!liste.length" class="small no-margin">Aucun événement pour l'instant.</p></div>
  <p v-if="evenements.length" class="notice">Les événements récents de ce site, les plus récents d'abord.</p>
</template>
