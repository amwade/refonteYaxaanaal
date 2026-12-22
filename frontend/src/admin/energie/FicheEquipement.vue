<script setup>
import { computed, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import Interrupteur from '../../commun/Interrupteur.vue';
import { dur, hhmm, nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { refresh } from '../etat.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { anomalieDe } from './anomalies.js';
import { copyState, devMatches, linkState, linkWaiting, planText, retirerEquipement } from './commun.js';

const p = defineProps({ d: Object });
const s = computed(() => p.d.status || {});
const etat = computed(() => {
  const d = p.d;
  return linkWaiting(d) ? ['off', 'En attente de raccordement'] : !d.online ? ['bad', 'Hors ligne'] : s.value.output ? ['on', d.type === 'light' ? 'Allumé' : 'En marche'] : ['off', d.type === 'light' ? 'Éteint' : 'Arrêté'];
});
const faits = computed(() => {
  const d = p.d;
  return [d.modelLabel || d.app || d.model, d.firmware && `firmware ${d.firmware}`, d.internet ? `par Internet, ${linkState(d)}` : d.protected ? 'protégé par mot de passe' : 'sans mot de passe',
    !d.relay ? 'mesure seule, sans relais' : d.autoOffAt ? `arrêt chaque jour à ${d.autoOffAt}` : 'pas d’arrêt quotidien', d.onThresholdW != null ? `seuil de marche ${nf(d.onThresholdW, 1)} W` : null].filter(Boolean);
});
const note = computed(() => {
  const d = p.d;
  if (linkWaiting(d)) return ['', 'info', "Raccordez le module avec l'outil de raccordement et le code donné à la création : l'équipement passera en ligne dès sa connexion."];
  if (!d.online) return ['bad', 'warn', d.lastError || 'Injoignable'];
  if (s.value.overtemp) return ['bad', 'warn', 'Surchauffe du module : relais coupé'];
  if (s.value.timerEndsAt && s.value.timerEndsAt > Date.now()) return ['', 'clock', `Arrêt dans ${dur((s.value.timerEndsAt - Date.now()) / 60000)} (à ${hhmm(s.value.timerEndsAt)})`];
  if (d.offHoursNow && s.value.output && s.value.apower >= 3) return ['warn', 'warn', 'En marche hors horaires'];
  if (d.offHours24hWh >= 50) return ['warn', 'warn', `${dur(d.offHours24hMin)} de marche hors horaires sur 24 h`];
  return null;
});
const copie = computed(() => copyState(p.d));
const anomalie = computed(() => anomalieDe(p.d.id));
const manquants = computed(() => p.d.missingChannels || []);
const ajout = ref(false);
async function ajouterRelais() {
  ajout.value = true;
  try {
    const r = await post(`/devices/${enc(p.d.id)}/channels`);
    toast(`${r.added.length > 1 ? `${r.added.length} relais ajoutés` : `${r.added[0].name} ajouté`} : renommez-les avec « Modifier »`);
    await refresh(true);
  } catch (err) { toast(err.message); }
  finally { ajout.value = false; }
}
</script>

<template>
  <article class="card dev" :id="`card-${d.id}`" :hidden="!devMatches(d)">
    <div class="dev-h">
      <span class="dev-ic"><Icone :n="d.type" /></span>
      <div class="grow"><div class="dev-n">{{ d.name }}</div><div class="dev-m num">{{ [d.typeLabel, d.internet ? 'Par Internet' : d.host, d.boxName && `boîtier « ${d.boxName} »`, d.channelCount > 1 && `relais ${d.channel + 1} sur ${d.channelCount}`].filter(Boolean).join(' · ') }}</div></div>
      <Interrupteur v-if="d.relay" kind="dev" :id="d.id" :on="Boolean(s.output)" :label="d.name" :disabled="!d.online" />
      <span v-else class="tag">mesure seule</span>
    </div>
    <div class="dev-p"><div class="big num" data-f="p">{{ d.online ? nf(s.apower, s.apower < 100 ? 1 : 0) : '–' }}<small>W</small></div><span class="state" :class="etat[0]" data-f="st">{{ etat[1] }}</span></div>
    <div class="cam-info num" data-f="info"><span v-for="x in faits" :key="x">{{ x }}</span></div>
    <div data-f="note"><div v-if="note" class="dev-note" :class="note[0]"><Icone :n="note[1]" />{{ note[2] }}</div></div>
    <div data-f="plan"><div v-if="d.relay" class="dev-plan" :title="d.planningText || undefined"><Icone n="cal" /><span>{{ planText(d) }}<template v-if="copie.short"> · <span :class="copie.bad ? 'bad' : ''" :title="copie.text || undefined">{{ copie.short }}</span></template></span></div></div>
    <div v-if="anomalie" class="dev-note warn dev-anom"><Icone n="warn" /><span>Anomalie en cours : {{ anomalie.label.toLowerCase() }}, depuis le {{ new Date(anomalie.since || anomalie.openedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) }}.</span></div>
    <div v-if="manquants.length" class="dev-note"><Icone n="info" /><span>Ce module a {{ d.channelCount }} relais : {{ manquants.length > 1 ? `les relais ${manquants.map((n) => n + 1).join(', ')} ne sont` : `le relais ${manquants[0] + 1} n'est` }} pas encore sur la plateforme.</span></div>
    <div class="tools">
      <button v-if="manquants.length" type="button" class="btn-ghost sm" :data-dev-chan="d.id" :disabled="ajout" @click="ajouterRelais"><Icone n="plus" />Ajouter {{ manquants.length > 1 ? 'les autres relais' : `le relais ${manquants[0] + 1}` }}</button>
      <template v-if="d.relay"><button type="button" class="btn-ghost sm" :data-timer="d.id" @click="openModal('timer', { id: d.id })"><Icone n="clock" />Programmer l'arrêt</button><button type="button" class="btn-ghost sm" :data-plan="d.id" @click="openModal('plan', { id: d.id })"><Icone n="cal" />Planning</button></template>
      <button type="button" class="btn-ghost sm" :data-dev-edit="d.id" @click="openModal('dev', { id: d.id })"><Icone n="edit" />Modifier</button>
      <a v-if="!d.internet && !d.boxName" class="btn-ghost sm dev-web" data-need="admin" :href="`http://${d.host}`" target="_blank" rel="noopener noreferrer"><Icone n="ext" />Interface du module</a>
      <span class="grow"></span>
      <BoutonConfirme class="btn-ghost sm btn-danger" :data-dev-del="d.id" confirm="Confirmer le retrait" @ok="retirerEquipement(d)">Retirer</BoutonConfirme>
    </div>
  </article>
</template>
