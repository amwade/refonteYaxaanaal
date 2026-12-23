<!-- Système et sauvegardes (cas « system » de la maquette). La ligne « Réinitialisation » de la démonstration laisse sa place à la restauration. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import { dur } from '../../commun/outils.js';
import { S } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { ouvrir } from '../../ui/fenetres.js';
import EtatPasserelle from './EtatPasserelle.vue';
import Sauvegardes from './Sauvegardes.vue';
import { cloud } from './passerelles.js';
import { quandLe } from './sauvegarde.js';

const sante = useLecture('/health', 30000), sites = useLecture('/sites', 15000), copie = useLecture('/backup', 30000);
const passerelle = computed(() => {
  const n = sante.v?.alerts || 0;
  if (S.gw === 'down') return { ton: 'bad', etat: 'Injoignable', texte: 'Dernières valeurs reçues' };
  return { ton: n ? 'warn' : 'good', etat: n ? 'À surveiller' : 'En ligne', texte: sante.v ? `En marche depuis ${dur(sante.v.uptimeMin)}` : sante.erreur || 'Lecture en cours…' };
});
const liaison = computed(() => (sites.erreur && !sites.v ? { ton: 'warn', etat: 'Inconnu', texte: sites.erreur } : cloud(sites.v)));
const sauvegarde = computed(() => {
  const x = copie.v;
  if (!x) return { ton: '', etat: '–', texte: copie.erreur || 'Lecture en cours…' };
  const dernier = Math.max(x.lastOk || 0, x.lastManual?.at || 0), texte = dernier ? `Dernière sauvegarde le ${quandLe(dernier)}` : 'Aucune sauvegarde faite';
  if (!x.key) return { ton: 'warn', etat: 'À configurer', texte: 'Aucune phrase de sauvegarde choisie' };
  if (x.auto.enabled && x.lastAuto && !x.lastAuto.ok) return { ton: 'bad', etat: 'En échec', texte };
  return x.auto.enabled ? { ton: 'good', etat: 'Automatique', texte } : { ton: 'warn', etat: 'À la demande', texte };
});
</script>

<template>
  <Entete titre="Système et sauvegardes" sous="État de l’infrastructure, sauvegarde chiffrée et restauration." />
  <Panneau titre="Infrastructure">
    <LigneReglage v-for="[t, x] in [['Passerelle', passerelle], ['Cloud', liaison], ['Sauvegarde', sauvegarde]]" :key="t" :titre="t" :texte="x.texte"><Pastille :ton="x.ton">{{ x.etat }}</Pastille></LigneReglage>
    <LigneReglage titre="Restauration" texte="Remplacer le contenu de cette passerelle par celui d'une sauvegarde."><Bouton ico="refresh" @click="ouvrir('restaurer')">Restaurer</Bouton></LigneReglage>
  </Panneau>
  <Sauvegardes />
  <EtatPasserelle />
</template>
