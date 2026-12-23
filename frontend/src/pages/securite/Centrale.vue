<!-- Une centrale : état du système et sa commande (« Centrale d'alarme » de la maquette), puis une ligne par partition s'il y en a plusieurs -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { inPart, plural } from '../../commun/outils.js';
import { droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
import { armee, commandable, etatAlarme, etatPartie, ouverte, prete, remarques } from './alarme.js';

const p = defineProps({ a: { type: Object, required: true }, seule: Boolean });
const etat = computed(() => etatAlarme([p.a]));
const notes = computed(() => remarques(p.a));
const agir = computed(() => commandable(p.a, droits));
const parties = computed(() => p.a.subsystems.map((s) => {
  const zs = p.a.zones.filter((z) => inPart(z, s)), o = zs.filter(ouverte).length, c = zs.filter((z) => z.bypassed).length;
  return { s, texte: [p.a.online === false ? `Dernier état connu : ${etatPartie(s).toLowerCase()}` : etatPartie(s), !p.a.restricted && `${zs.length} ${plural(zs.length, 'zone')}`, o && `${o} ${plural(o, 'ouverte')} ou en détection`, c && `${c} ${plural(c, 'contournée')}`].filter(Boolean).join(' · ') };
}));
// Une seule partition : son état précis (armée partielle, armement en cours) suit la phrase générale
const phrase = computed(() => (parties.value.length === 1 && p.a.online !== false && !p.a.pausedUntil ? `${etat.value.phrase} · ${parties.value[0].texte.split(' · ').slice(etat.value.ton === 'bad' ? 1 : 0).join(' · ')}` : etat.value.phrase));
const demander = (sens, partition) => ouvrir('armer', { sens, centrale: p.a.id, ...(partition != null && { partition }) });
</script>

<template>
  <Panneau :titre="seule ? 'Centrale d’alarme' : a.name">
    <LigneReglage titre="État du système"><template #texte><span :class="{ bad: etat.ton === 'bad' }">{{ phrase }}</span></template>
      <span v-if="agir" class="rang"><Bouton v-if="etat.armees && etat.reste === 0 && etat.ton !== 'bad'" :disabled="!prete(a)" @click="demander('arm')">Changer de mode</Bouton><Bouton v-if="etat.reste && etat.armees && etat.ton !== 'bad'" :disabled="!prete(a)" @click="demander('disarm')">Désarmer</Bouton>
        <Bouton v-if="etat.ton === 'bad' && prete(a)" ico="shield" primaire @click="demander('disarm')">Arrêter l'alarme</Bouton><Bouton v-else ico="shield" primaire :disabled="!prete(a)" @click="demander(etat.armees && !etat.reste ? 'disarm' : 'arm')">{{ etat.armees && !etat.reste ? 'Désarmer' : 'Armer' }}</Bouton></span></LigneReglage>
    <p v-for="[ton, t] in notes" :key="t" class="small sec-note" :class="ton" role="status">{{ t }}</p>
    <template v-if="parties.length > 1"><LigneReglage v-for="x in parties" :key="x.s.id" :titre="x.s.name"><template #texte><span :class="{ bad: x.s.alarm }">{{ x.texte }}</span></template>
      <span v-if="agir" class="rang"><Bouton v-if="armee(x.s) && !x.s.alarm" :disabled="!prete(a)" @click="demander('arm', x.s.id)">Changer de mode</Bouton><Bouton :disabled="!prete(a)" @click="demander(armee(x.s) || x.s.alarm ? 'disarm' : 'arm', x.s.id)">{{ x.s.alarm ? "Arrêter l'alarme" : armee(x.s) ? 'Désarmer' : 'Armer' }}</Bouton></span></LigneReglage></template>
    <p v-if="a.online && !parties.length" class="small sec-note">Aucune partition active.</p>
  </Panneau>
</template>
