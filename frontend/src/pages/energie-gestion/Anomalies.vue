<!-- Anomalies de consommation (anomalies) : un panneau par anomalie ouverte ou ignorée, puis le graphique du site ; dessous, le suivi du calcul -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import Graphique from '../../blocs/Graphique.vue';
import { nf, plural } from '../../commun/outils.js';
import { post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { avecSite } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import Anomalie from './Anomalie.vue';
import { deCle, jour, jourAn } from './textes.js';

const l = useLecture(() => avecSite('/anomalies'));
const items = computed(() => l.v?.items || []), de = (s) => items.value.filter((x) => x.status === s);
const ouvertes = computed(() => de('open')), ignorees = computed(() => de('ignored')), terminees = computed(() => de('resolved'));
const active = computed(() => l.v?.settings?.enabled !== false);
const calcul = computed(() => { const k = l.v?.lastRun; if (!k) return ''; const d = deCle(k); return d.toDateString() === new Date().toDateString() ? 'aujourd\'hui' : `le ${jour(d)}`; });
const sous = computed(() => (!l.v ? 'Écarts constatés d\'après les mesures' : [calcul.value ? `Analyse faite ${calcul.value}` : 'Pas encore d\'analyse', ouvertes.value.length ? `${ouvertes.value.length} ${plural(ouvertes.value.length, 'anomalie')} à vérifier` : 'aucune anomalie ouverte'].join(' · ')));
const somme = (k) => ouvertes.value.filter((x) => x[k] != null).reduce((a, x) => a + x[k], 0);
const chiffres = computed(() => [['Ouvertes', nf(ouvertes.value.length), 'à vérifier sur place', ouvertes.value.length ? 'warn' : ''], ['Ignorées', nf(ignorees.value.length), 'rouvertes à l\'échéance si l\'écart persiste'],
  ['Coût estimé si cela continue', somme('monthlyCost') ? `${nf(somme('monthlyCost'))} ${l.v.currency}` : '–', somme('monthlyKwh') ? `${nf(somme('monthlyKwh'))} kWh par mois` : 'aucune estimation'], ['Dernier calcul', calcul.value || '–', active.value ? 'chaque jour dès 6 h' : 'détection coupée', active.value ? '' : 'warn']]);
const occupe = ref(false);
async function recalculer() {
  occupe.value = true;
  try { l.poser(await post(avecSite('/anomalies/run'))); toast('Calcul terminé'); } catch (e) { toast(e.message); } finally { occupe.value = false; }
}
</script>

<template>
  <Entete titre="Anomalies de consommation" :sous="sous" />
  <Etat v-if="!l.v" :charge="l.charge" :erreur="l.erreur && `Les anomalies ne sont pas disponibles : ${l.erreur}`" attente="Lecture des anomalies…" @essayer="l.recharger()" />
  <div v-else class="pile"><Anomalie v-for="a in [...ouvertes, ...ignorees]" :key="a.id" :a="a" :monnaie="l.v.currency" @change="l.recharger()" />
    <Panneau v-if="!ouvertes.length && !ignorees.length"><div class="empty">{{ active ? 'Aucune anomalie ouverte ni ignorée.' : 'La détection est coupée : aucun calcul ni message.' }}</div></Panneau></div>
  <Graphique class="espace-haut" />
  <template v-if="l.v">
    <Panneau class="espace-haut" titre="Suivi de l'analyse" :sous="active ? 'Mesures comparées à celles des semaines précédentes' : 'La détection est coupée : aucun calcul ni message.'"><template v-if="droits.gerer" #tete><div class="rang"><Bouton ico="refresh" :occupe="occupe" @click="recalculer">{{ occupe ? 'Calcul…' : 'Recalculer' }}</Bouton><Bouton ico="settings" @click="ouvrir('anomalies-reglages', { reglages: l.v.settings })">Réglages</Bouton></div></template>
      <div class="meter-totals bilan"><div v-for="[k, v, d, ton] in chiffres" :key="k"><span>{{ k }}</span><strong :class="ton">{{ v }}</strong><span>{{ d }}</span></div></div>
      <details v-if="l.v.waits?.length" class="espace-haut"><summary>Pas assez de mesures ({{ l.v.waits.length }})</summary><ul class="conseils small"><li v-for="w in l.v.waits" :key="w.rule + w.target"><b>{{ w.name }}</b> : {{ w.text }}</li></ul></details></Panneau>
    <template v-if="terminees.length"><SectionTitre titre="Anomalies terminées" /><Tableau :cols="['Anomalie', 'Équipement', 'Constat', 'Terminée']" :nombre="terminees.length"><tr v-for="a in terminees" :key="a.id"><td>{{ a.label }}</td><td>{{ a.name }}</td><td class="texte">{{ a.text }}</td><td>{{ jourAn(a.resolvedAt) }}</td></tr></Tableau></template>
  </template>
</template>
