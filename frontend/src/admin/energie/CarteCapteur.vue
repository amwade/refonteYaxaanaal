<!-- Carte d'un capteur : valeurs, état, pile, signal, notes, Modifier et Retirer (section Capteurs et fiche de la refonte V8) -->
<script setup>
import Icone from '../../commun/Icone.vue';
import { nf, senIcon, senMotion, senPill, senWhen } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc } from '../api.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { senRefresh } from './releves.js';
import { senHelp, senLimits, senMatches, senPlace, senSignal } from './capteurs.js';

defineProps({ s: Object });
const faits = (s) => [s.values?.battery != null && `pile ${nf(s.values.battery)} %`, senSignal(s.rssi), s.heardAt && `dernière mesure ${senWhen(s.heardAt)}`, senLimits(s)].filter(Boolean);
function notes(s) {
  const out = [];
  if (s.kind === 'motion' && s.motionAt) out.push(['', 'motion', senMotion(s)]); // l'heure du mouvement ; l'état est déjà dans la pastille
  const h = senHelp(s);
  if (h) out.push([h[0], 'warn', h[1]]);
  return out;
}
async function retirer(s) {
  try {
    await del(`/sensors/${enc(s.id)}`);
    toast(`${s.name} retiré. Il reste associé au module ; son historique reste sur le disque de la passerelle.`);
    await senRefresh();
  } catch (err) { toast(err.message); }
}
</script>

<template>
  <article class="card dev sen" :id="`sen-${s.id}`" :hidden="!senMatches(s)">
    <div class="dev-h">
      <span class="dev-ic"><Icone :n="senIcon(s)" /></span>
      <div class="grow"><div class="dev-n">{{ s.name }}</div><div class="dev-m">{{ [s.kindLabel, senPlace(s), s.module && `relayé par ${s.module}`].filter(Boolean).join(' · ') }}</div></div>
    </div>
    <div class="dev-p">
      <div class="big num" :class="{ stale: s.state !== 'ok' }" data-f="v">
        <template v-if="s.kind === 'motion' && s.values?.illuminance != null">{{ nf(s.values.illuminance) }}<small>lx</small></template>
        <template v-else-if="s.kind !== 'motion' && s.values?.temperature != null">{{ nf(s.values.temperature, 1) }}<small>°C</small><span v-if="s.values.humidity != null" class="sen-2">{{ nf(s.values.humidity) }}<small>%</small></span></template>
        <template v-else>–</template>
      </div>
      <span class="state" :class="senPill(s)[0]" data-f="st">{{ senPill(s)[1] }}</span>
    </div>
    <div class="cam-info num" data-f="info"><span v-for="x in faits(s)" :key="x">{{ x }}</span></div>
    <div class="sen-notes" data-f="note"><div v-for="[c, i, t] in notes(s)" :key="t" class="dev-note" :class="c"><Icone :n="i" /><span>{{ t }}</span></div></div>
    <div class="tools">
      <button type="button" class="btn-ghost sm" :data-sen-edit="s.id" data-need="manage" @click="openModal('senedit', { id: s.id })"><Icone n="edit" />Modifier<span class="sr"> {{ s.name }}</span></button>
      <span class="grow"></span>
      <BoutonConfirme class="btn-ghost sm btn-danger" :data-sen-del="s.id" data-need="admin" confirm="Confirmer le retrait" @ok="retirer(s)">Retirer<span class="sr"> {{ s.name }}</span></BoutonConfirme>
    </div>
  </article>
</template>
