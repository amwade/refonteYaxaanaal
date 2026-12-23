<!-- Fiche d'un capteur : mesures, pile, signal, seuils, courbes. Le module relais et le signal ne sont dits que dans l'espace client. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Ico from '../../ui/Ico.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import Segments from '../../ui/Segments.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { nf, senWhen } from '../../commun/outils.js';
import { SUPERVISION, del, enc } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { etatCapteur, lieu, mesureCapteur } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { aideCapteur, mesureTemperature, seuils, signal } from './textes.js';
import { pasReleve, tranches } from './series.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const s = computed(() => S.tous.sensors.find((x) => x.id === p.ctx.id) || null);
const client = !SUPERVISION, mouvement = computed(() => s.value.kind === 'motion');
const u = (v, dec, unite) => (v == null ? '–' : `${nf(v, dec)} ${unite}`);
const mesures = computed(() => {
  const x = s.value, v = x.values || {}, t = mesureTemperature(x);
  return [
    ...(mouvement.value ? [['Mouvement', x.motion == null ? '–' : x.motion ? 'En cours' : 'Aucun'], ['Dernier mouvement', x.motionAt ? senWhen(x.motionAt) : '–'], ['Luminosité', u(v.illuminance, 0, 'lx')]] : []),
    ...(t ? [['Température', u(v.temperature, 1, '°C')], ['Humidité', u(v.humidity, 0, '%')]] : []),
    ['Pile', u(v.battery, 0, '%')], ...(client ? [['Signal', signal(x.rssi) || '–']] : []), ['Dernière mesure', x.heardAt ? senWhen(x.heardAt) : '–'], ...(t ? [['Seuils d’alerte', seuils(x)]] : [])
  ];
});
const aide = computed(() => aideCapteur(s.value));

// Au-delà de 24 h : moyennes par heure (minutes de mouvement : additionnées)
const heures = ref(24);
const historique = useLecture(() => (s.value ? `/sensors/${enc(p.ctx.id)}/history?hours=${heures.value}` : ''), 60000);
const serie = computed(() => tranches(historique.v, heures.value, heures.value > 24 ? 3600000 : pasReleve(), { t: 'moyenne', h: 'moyenne', lx: 'moyenne', mv: 'somme' }));
const COURBES = { t: ['Température', '°C', 1], h: ['Humidité', '%', 0], mv: ['Mouvement', 'min', 1], lx: ['Luminosité', 'lx', 0] };
const lignes = computed(() => [s.value.tempMin != null && { v: s.value.tempMin, nom: 'Seuil bas' }, s.value.tempMax != null && { v: s.value.tempMax, nom: 'Seuil haut' }].filter(Boolean));
const courbes = computed(() => (mouvement.value ? ['mv', 'lx', 't', 'h'] : ['t', 'h']).filter((k, i) => i === 0 || serie.value.points[k].some(([, v]) => v != null)));

const occupe = ref(false);
async function retirer() {
  occupe.value = true;
  const nom = s.value.name;
  try { await del(`/sensors/${enc(p.ctx.id)}`); fermer(); toast(`${nom} retiré. Il reste associé au module ; son historique reste sur le disque de la passerelle.`); await rafraichir(); }
  catch (e) { toast(e.message); } finally { occupe.value = false; }
}
</script>

<template>
  <Fenetre v-if="!s" titre="Capteur introuvable" texte="Il n'est plus sur la plateforme, ou votre compte n'y a pas accès."><template #actions><Bouton @click="fermer">Fermer</Bouton></template></Fenetre>
  <Fenetre v-else large :titre="s.name" :texte="[s.kindLabel, lieu(s), client && s.module && `relayé par ${s.module}`].filter(Boolean).join(' · ')">
    <LigneReglage titre="État" :texte="s.state === 'ok' ? mesureCapteur(s) : 'Dernières mesures connues ci-dessous.'"><Pastille :ton="etatCapteur(s).ton">{{ etatCapteur(s).texte }}</Pastille></LigneReglage>
    <p v-if="aide" class="dom-note" :class="aide[0]"><Ico n="warning" :s="16" /><span>{{ aide[1] }}</span></p>
    <h3>Mesures</h3>
    <div class="meter-totals bilan"><div v-for="[l, v] in mesures" :key="l"><span>{{ l }}</span><strong>{{ v }}</strong></div></div>
    <h3>Historique</h3>
    <div class="rang dom-choix"><Segments v-model="heures" libelle="Période" :options="[[24, '24 h'], [168, '7 jours'], [720, '30 jours']]" /></div>
    <Etat v-if="!historique.v" nu :charge="historique.charge" :erreur="historique.erreur" attente="Lecture de l'historique…" @essayer="historique.recharger()" />
    <div v-else class="pile"><div v-for="k in courbes" :key="k"><p class="small">{{ COURBES[k][0] }} ({{ COURBES[k][1] }}) par tranche de {{ serie.pas === 3600000 ? '1 h' : `${serie.pas / 60000} min` }}</p>
      <Courbe :series="[{ nom: COURBES[k][0], points: serie.points[k], aire: k === 'mv' }]" :unite="COURBES[k][1]" :dec="COURBES[k][2]" :min="k === 't' ? null : 0" :max="k === 'h' ? 100 : null" :de="serie.de" :a="serie.a" :lignes="k === 't' ? lignes : []" :hauteur="170" :resume="`${COURBES[k][0]} de ${s.name}`">Pas encore de mesure sur cette période : l'historique se remplit à chaque relevé du capteur.</Courbe></div></div>
    <template #actions><BoutonConfirme v-if="client && droits.administrer" class="dom-gauche" ico="trash" :occupe="occupe" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme><Bouton v-if="client && droits.gerer" ico="edit" @click="ouvrir('modifier-capteur', { id: s.id })">Modifier</Bouton><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
