<!-- Vue d'ensemble de la sécurité (fonction security de la maquette) : alarme, porte, caméras, événements. Sans session : caméras seules. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Cameras from '../../blocs/Cameras.vue';
import Evenements from '../../blocs/Evenements.vue';
import { nf, plural } from '../../commun/outils.js';
import { SUPERVISION } from '../../etat/api.js';
import { S, cameras, centrales, rafraichirCentrales } from '../../etat/donnees.js';
import { useSondage } from '../../etat/lecture.js';
import { droits, niveau } from '../../etat/session.js';
import { site } from '../../etat/site.js';
import { aller } from '../../coque/navigation.js';
import { ouvrir } from '../../ui/fenetres.js';
import { commandable, etatAlarme, prete } from './alarme.js';
import { ouvrable, portes, useTerminaux } from './acces.js';

useSondage(rafraichirCentrales, 2000, { immediat: false });
const t = useTerminaux();
const alarme = computed(() => etatAlarme(centrales.value));
const commandables = computed(() => centrales.value.filter((a) => commandable(a, droits)));
const sens = computed(() => (alarme.value.armees && !alarme.value.reste) || alarme.value.court === 'Alarme' ? 'disarm' : 'arm');
const zones = computed(() => { const n = centrales.value.reduce((x, a) => x + a.zones.length, 0), l = centrales.value; return !S.lu ? 'Lecture de la centrale…' : !l.length ? "Aucune centrale d'alarme sur ce site." : [n && `${nf(n)} ${plural(n, 'zone')} de surveillance`, l.length > 1 ? `${nf(l.length)} centrales` : l[0].name].filter(Boolean).join(' · '); });
const p = computed(() => t.liste.flatMap((x) => portes(x).map((d) => ({ x, d })))), une = computed(() => (p.value.length === 1 ? p.value[0] : null));
const acces = computed(() => {
  if (!p.value.length) return { ton: '', court: t.l.erreur ? 'Inconnu' : 'Absent', nom: t.l.erreur ? 'État inconnu' : 'Aucune porte', texte: t.l.erreur || (t.l.v ? "Aucun terminal d'accès sur ce site." : 'Lecture des terminaux…') };
  const ouvertes = p.value.filter((y) => y.d.tenue).length, ko = t.liste.filter((x) => x.online === false || x.pausedUntil || x.problem).length;
  return { ton: ouvertes ? 'warn' : ko ? 'bad' : 'good', court: ouvertes ? 'Ouvert' : ko ? 'Hors ligne' : 'Verrouillé', nom: une.value ? une.value.x.name : `${nf(p.value.length)} portes`,
    texte: [ouvertes ? (une.value ? une.value.d.texte : `${nf(ouvertes)} ${plural(ouvertes, 'porte')} ${plural(ouvertes, 'maintenue')} ${plural(ouvertes, 'ouverte')}`) : '', ko ? `${nf(ko)} ${plural(ko, 'terminal', 'terminaux')} sur ${nf(t.liste.length)} hors ligne` : ouvertes ? '' : une.value ? 'Serrure connectée' : `${nf(t.liste.length)} ${plural(t.liste.length, 'terminal', 'terminaux')} en ligne`, une.value?.x.location].filter(Boolean).join(' · ') };
});
const ouvrables = computed(() => t.liste.filter(ouvrable)), horsLigne = computed(() => cameras.value.filter((c) => c.online === false).length);
const video = computed(() => (!cameras.value.length ? '' : horsLigne.value ? `${nf(cameras.value.length - horsLigne.value)} sur ${nf(cameras.value.length)} en ligne` : `${nf(cameras.value.length)} ${plural(cameras.value.length, 'caméra')} en ligne`));
</script>

<template>
  <template v-if="!niveau"><Entete titre="Sécurité" sous="Supervision en lecture seule" /><Cameras /></template>
  <template v-else>
    <Entete titre="Sécurité & contrôle d’accès" :sous="`État des alarmes, des portes et des caméras · ${site.name}`" />
    <div class="security-grid">
      <Panneau balise="div" titre="Alarme intrusion"><template #tete><Pastille :ton="alarme.ton">{{ alarme.court }}</Pastille></template><div class="kpi-icon"><Ico n="shield" :s="24" /></div><div class="value">{{ alarme.phrase }}</div><p class="small">{{ zones }}</p>
        <Bouton v-if="commandables.length" ico="shield" primaire :disabled="!commandables.some(prete)" @click="ouvrir('armer', { sens })">{{ alarme.court === 'Alarme' ? "Arrêter l'alarme" : sens === 'disarm' ? 'Désarmer' : 'Armer le système' }}</Bouton><Bouton v-else-if="S.lu && !centrales.length && droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-centrale')">Ajouter une centrale</Bouton><Bouton v-else ico="shield" @click="aller('intrusion')">Voir les zones</Bouton></Panneau>
      <Panneau balise="div" titre="Contrôle d’accès"><template #tete><Pastille :ton="acces.ton">{{ acces.court }}</Pastille></template><div class="kpi-icon"><Ico n="lock" :s="24" /></div><div class="value">{{ acces.nom }}</div><p class="small">{{ acces.texte }}</p>
        <Bouton v-if="ouvrables.length" ico="lock" primaire :disabled="!ouvrables.some((x) => x.online !== false)" @click="ouvrir('ouvrir-porte', {})">Ouvrir la porte</Bouton><Bouton v-else-if="t.l.v && !t.liste.length && droits.administrer" ico="plus" primaire @click="ouvrir('ajouter-terminal', {})">Ajouter un terminal</Bouton><Bouton v-else ico="lock" @click="aller('access')">Voir les portes</Bouton></Panneau>
    </div>
    <SectionTitre titre="Vidéosurveillance"><span class="small">{{ video }}</span></SectionTitre>
    <Cameras />
    <div class="espace-haut"><Evenements /></div>
    <p v-if="SUPERVISION" class="small">Armer l'alarme et ouvrir une porte se font dans <a href="/admin/#security">l'espace client</a>.</p>
  </template>
</template>
