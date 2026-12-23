<!-- Boîtiers de site : pour les appareils d'un lieu que la passerelle ne joint pas directement -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Etat from '../../ui/Etat.vue';
import Ico from '../../ui/Ico.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { hhmm, plural } from '../../commun/outils.js';
import { del, enc } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const boitiers = useLecture('/boxes', 5000);
const occupe = ref(''), erreur = ref('');
const etat = (b) => (b.connected ? ['good', 'En ligne'] : b.seen ? ['bad', 'Hors ligne'] : ['', 'En attente de raccordement']);
const appareils = (b) => [[b.cameras, 'caméra'], [b.alarms, 'centrale'], [b.terminals, 'terminal', 'terminaux'], [b.meters, 'compteur'], [b.modules, 'module']].filter(([n]) => n).map(([n, un, des]) => `${n} ${plural(n, un, des)}`).join(', ') || 'aucun appareil';
const detail = (b) => [appareils(b), b.connected ? `relié depuis ${hhmm(b.since)}` : b.lastSeen ? `vu pour la dernière fois le ${new Date(b.lastSeen).toLocaleDateString('fr-FR')} à ${hhmm(b.lastSeen)}` : ''].filter(Boolean).join(' · ');
async function retirer(b) {
  occupe.value = b.id; erreur.value = '';
  try { await del(`/boxes/${enc(b.id)}`); toast(`Boîtier « ${b.name} » retiré`); await boitiers.recharger(); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
</script>

<template>
  <SectionTitre titre="Boîtiers de site"><Bouton ico="plus" @click="ouvrir('boitier')">Ajouter un boîtier</Bouton></SectionTitre>
  <div id="boitiers" class="panel">
    <p class="small no-margin">Pour les caméras, les centrales d'alarme, les terminaux et les modules d'un site que la passerelle ne peut pas joindre directement. Le boîtier est un petit appareil du site (Raspberry Pi, petit PC) qui reste allumé. Aucun port à ouvrir sur la box Internet.</p>
    <Etat v-if="!boitiers.v?.length" nu :charge="boitiers.charge" :erreur="boitiers.v ? '' : boitiers.erreur" @essayer="boitiers.recharger()">Aucun boîtier.</Etat>
    <div v-for="b in boitiers.v || []" :key="b.id" class="site-row"><div class="cell-flex"><span class="device-logo"><Ico n="server" /></span><div><b>{{ b.name }}</b><span class="small">{{ detail(b) }}</span></div></div>
      <div class="rang"><Pastille :ton="etat(b)[0]" point>{{ etat(b)[1] }}</Pastille><Bouton ico="key" @click="ouvrir('boitier', { id: b.id, nom: b.name })">Nouveau code</Bouton><BoutonConfirme question="Confirmer le retrait" :occupe="occupe === b.id" @confirme="retirer(b)">Retirer</BoutonConfirme></div></div>
    <p v-if="erreur" class="error" role="alert">{{ erreur }}</p>
  </div>
</template>
