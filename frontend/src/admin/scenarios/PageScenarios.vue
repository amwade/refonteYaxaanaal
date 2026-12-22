<!-- Scénarios : modèles, liste avec dernière exécution, exécution, suspension et retrait -->
<script setup>
import { computed, reactive } from 'vue';
import Icone from '../../commun/Icone.vue';
import { toast } from '../../commun/session.js';
import { del, enc, post } from '../api.js';
import { S } from '../etat.js';
import { openModal } from '../ui.js';
import { quand } from '../quand.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import BandeauEtat from '../BandeauEtat.vue';
import { SCN, SCN_ICON, loadScn } from './scenarios.js';

const BASE = [['armed', 'Alarme armée : tout éteindre'], ['last', 'Dernier départ : tout éteindre'], ['ac', 'Climatiseur oublié'],
  ['intrusion', 'Intrusion : lumière et images'], ['forced', 'Porte forcée : images']];
// Les modèles à capteur n'apparaissent que si un capteur de la bonne sorte est ajouté
const PRESETS = computed(() => {
  const s = SCN.v?.options.sensors || [];
  return [...BASE, ...(s.some((c) => c.kind === 'motion') ? [['still', 'Pièce vide : éteindre']] : []), ...(s.some((c) => c.kind === 'climate') ? [['hot', 'Température haute : images'], ['humid', 'Humidité haute : ventilation']] : [])];
});
const cellules = computed(() => {
  const l = SCN.v?.scenarios;
  if (!l) return [['Scénarios', '…', 'lecture en cours'], ['Actifs', '…', ''], ['Suspendus', '…', ''], ['Dernière exécution', '…', '']];
  const actifs = l.filter((x) => x.enabled).length;
  const dern = l.filter((x) => x.last).sort((a, b) => b.last.at - a.last.at)[0];
  return [['Scénarios', String(l.length), l.length ? '' : 'aucun scénario'], ['Actifs', String(actifs), ''],
    ['Suspendus', String(l.length - actifs), '', l.length - actifs ? 'warn' : ''],
    ['Dernière exécution', dern ? quand(dern.last.at) : 'Aucune', dern ? dern.name : 'pas encore exécuté', dern && !dern.last.ok ? 'warn' : '']];
});
const occupes = reactive(new Map()); // id → action en cours
const etat = (sc) => (sc.last ? [sc.last.ok ? 'ok' : 'warn', `${sc.last.ok ? 'Exécuté' : 'En partie en échec'} ${quand(sc.last.at)} · ${sc.last.reason} · ${sc.last.result}`]
  : ['info', 'Pas encore exécuté.']);

async function executer(sc) {
  occupes.set(sc.id, 'run');
  try { const r = await post(`/scenarios/${enc(sc.id)}/run`); SCN.v = r; toast(`${sc.name} : ${r.result.result}`); }
  catch (err) { toast(err.message); await loadScn(); }
  finally { occupes.delete(sc.id); }
}
async function suspendre(sc) {
  occupes.set(sc.id, 'toggle');
  try { SCN.v = await post(`/scenarios/${enc(sc.id)}`, { enabled: !sc.enabled }); toast(sc.enabled ? `${sc.name} : suspendu` : `${sc.name} : repris`); }
  catch (err) { toast(err.message); }
  finally { occupes.delete(sc.id); }
}
async function retirer(sc) {
  try { SCN.v = await del(`/scenarios/${enc(sc.id)}`); toast(`Scénario retiré : ${sc.name}`); } catch (err) { toast(err.message); }
}
</script>

<template>
  <section class="page" id="page-scenarios" :hidden="S.page !== 'scenarios'">
    <BandeauEtat :cellules="cellules" etiquette="État des scénarios" />
    <div class="card narrow">
      <h2>Scénarios entre modules</h2>
      <p class="muted small">La passerelle agit d'elle-même quand un événement survient, même quand personne ne regarde l'écran : couper les climatiseurs et l'éclairage à l'armement de l'alarme ou après le dernier départ, éteindre un appareil oublié hors horaires, envoyer l'image des caméras en cas d'intrusion. Chaque exécution est inscrite au journal.</p>
      <div class="scn-presets">
        <span class="small muted">Partir d'un modèle</span>
        <button v-for="[k, l] in PRESETS" :key="k" type="button" class="btn-ghost sm" :data-scn-preset="k" @click="openModal('scen', { preset: k })">{{ l }}</button>
      </div>
    </div>
    <div class="card narrow">
      <h2>Scénarios</h2>
      <div class="ntf-list" id="scn-list">
        <template v-if="SCN.v">
          <div v-for="sc in SCN.v.scenarios" :key="sc.id" class="ntf-it" :class="{ off: !sc.enabled }">
            <span class="dev-ic"><Icone :n="SCN_ICON[sc.when.kind] || 'flow'" /></span>
            <div class="grow">
              <div class="dev-n">{{ sc.name }}<span v-if="!sc.enabled" class="tag">suspendu</span></div>
              <div class="dev-m">{{ sc.summary }}</div>
              <div class="dev-note" :class="etat(sc)[0] === 'info' ? '' : etat(sc)[0]"><Icone :n="etat(sc)[0]" /><span>{{ etat(sc)[1] }}</span></div>
            </div>
            <div class="ntf-a">
              <BoutonConfirme class="btn-ghost sm" :data-scn-run="sc.id" confirm="Confirmer l'exécution" :disabled="occupes.get(sc.id) === 'run'" @ok="executer(sc)"><template v-if="occupes.get(sc.id) === 'run'">Exécution…</template><template v-else><Icone n="play" />Exécuter</template></BoutonConfirme>
              <button type="button" class="btn-ghost sm" :data-scn-edit="sc.id" @click="openModal('scen', { id: sc.id })"><Icone n="edit" />Modifier</button>
              <button type="button" class="btn-ghost sm" :data-scn-toggle="sc.id" :disabled="occupes.get(sc.id) === 'toggle'" @click="suspendre(sc)">{{ sc.enabled ? 'Suspendre' : 'Reprendre' }}</button>
              <BoutonConfirme class="btn-ghost sm btn-danger" :data-scn-del="sc.id" confirm="Confirmer le retrait" @ok="retirer(sc)">Retirer</BoutonConfirme>
            </div>
          </div>
          <p v-if="!SCN.v.scenarios.length" class="muted small">Aucun scénario. Partez d'un modèle ci-dessus, ou « Ajouter un scénario ».</p>
        </template>
      </div>
    </div>
  </section>
</template>
