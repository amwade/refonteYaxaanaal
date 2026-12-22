<!-- Boîtiers de site (administrateur) : pour les caméras d'un site que la passerelle ne peut pas joindre directement -->
<script setup>
import { onMounted, onUnmounted } from 'vue';
import Icone from '../../commun/Icone.vue';
import { can } from '../../commun/session.js';
import { hhmm, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc, post } from '../api.js';
import { S } from '../etat.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { boitiers, chargerBoitiers } from './boitiers.js';

let minuterie = null;
onMounted(() => { minuterie = setInterval(() => { if (S.page === 'settings' && !document.hidden && can('manage')) chargerBoitiers(); }, 5000); });
onUnmounted(() => clearInterval(minuterie));

const etat = (b) => (b.connected ? ['ok', 'En ligne'] : b.seen ? ['bad', 'Hors ligne'] : ['off', 'En attente de raccordement']);
const appareils = (b) => [[b.cameras, 'caméra'], [b.alarms, 'centrale'], [b.terminals, 'terminal', 'terminaux'], [b.meters, 'compteur'], [b.modules, 'module']]
  .filter(([n]) => n).map(([n, un, des]) => `${n} ${plural(n, un, des)}`).join(', ') || 'aucun appareil';
const detail = (b) => [appareils(b), b.connected ? `relié depuis ${hhmm(b.since)}` : b.lastSeen ? `vu pour la dernière fois le ${new Date(b.lastSeen).toLocaleDateString('fr-FR')} à ${hhmm(b.lastSeen)}` : ''].filter(Boolean).join(' · ');
async function nouveauCode(b) {
  try { const r = await post(`/boxes/${enc(b.id)}/code`); await chargerBoitiers(); openModal('boitier', r); } catch (e) { toast(e.message); }
}
async function retirer(b) {
  try { await del(`/boxes/${enc(b.id)}`); toast(`Boîtier « ${b.name} » retiré`); } catch (e) { toast(e.message); }
  chargerBoitiers();
}
</script>

<template>
  <div class="card" id="box-card" data-need="admin">
    <h2>Boîtiers de site</h2>
    <p class="muted small">Pour les caméras, les centrales d'alarme et les lecteurs d'un site que la passerelle ne peut pas joindre directement. Le boîtier est un petit appareil du site (Raspberry Pi, petit PC) qui reste allumé. Aucun port à ouvrir sur la box Internet.</p>
    <p v-if="!boitiers.length" class="hint">Aucun boîtier.</p>
    <div v-else class="ntf-list">
      <div v-for="b in boitiers" :key="b.id" class="ntf-it">
        <div class="grow"><div class="dev-n">{{ b.name }}</div><div class="dev-m num">{{ detail(b) }}</div></div>
        <span class="state" :class="etat(b)[0]">{{ etat(b)[1] }}</span>
        <button type="button" class="btn-ghost sm" @click="nouveauCode(b)">Nouveau code</button>
        <BoutonConfirme class="btn-ghost sm btn-danger" confirm="Confirmer le retrait" @ok="retirer(b)">Retirer</BoutonConfirme>
      </div>
    </div>
    <div class="form-actions"><button type="button" class="btn-ghost" id="box-add" @click="openModal('boitier')"><Icone n="plus" />Ajouter un boîtier</button></div>
  </div>
</template>
