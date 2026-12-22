<!-- Planning de la semaine d'un équipement, avec l'aperçu des prochaines actions et la copie des arrêts dans le module -->
<script setup>
import { nextTick, ref } from 'vue';
import { calWhen } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { S, refresh } from '../etat.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import Semaine from '../parametres/Semaine.vue';
import { lsCal, lsOf } from '../parametres/sites-locaux.js';
import { copyState } from './commun.js';

const form = ref(null), semaine = ref(null), pauses = ref(null);
const envoi = useEnvoi('plan');
const d = ref(null), mode = ref(''), surSite = ref(false), apercu = ref(null);
let delai = null, seq = 0;

const champs = () => form.value.elements;
function lire() {
  const f = champs();
  if (mode.value === 'site' || mode.value === 'pauses') {
    const site = { mode: 'site', offAfter: Number(f.offAfter.value || 0), on: f.onSite.checked, onBefore: Number(f.onBefore.value || 0) };
    return mode.value === 'pauses' ? { ...site, pauses: pauses.value.value(), pausesOn: f.pausesOn.checked } : site;
  }
  if (mode.value === 'custom') return { mode: mode.value, week: semaine.value.value(), on: f.onCustom.checked, holidays: f.holidaysNormal.checked ? 'normal' : 'closed' };
  return null;
}
async function previsualiser() {
  const x = d.value; if (!x || fenetre.nom !== 'plan') return;
  const n = ++seq;
  let body;
  try { body = lire(); } catch (err) { apercu.value = { erreur: err.message }; return; }
  try {
    const r = await post('/plannings/preview', { planning: body, autoOffAt: x.autoOffAt || null, site: lsOf(x) });
    if (n === seq) apercu.value = { next: r.next, planifie: Boolean(body) };
  } catch (err) { if (n === seq) apercu.value = { erreur: err.message }; }
}
function peindre() {
  mode.value = form.value.querySelector('input[name=mode]:checked')?.value || '';
  surSite.value = champs().onSite.checked;
  clearTimeout(delai); delai = setTimeout(previsualiser, 250);
}
useFenetre('plan', async (ctx) => {
  const x = S.devices.find((y) => y.id === ctx?.id); if (!x || !x.relay) return;
  d.value = x; apercu.value = null;
  const f = champs(), p = x.planning || null;
  form.value.reset();
  const radio = p?.mode === 'site' && p.pauses ? 'pauses' : p?.mode || '';
  form.value.querySelectorAll('input[name=mode]').forEach((r) => (r.checked = r.value === radio));
  f.offAfter.value = p?.mode === 'site' ? p.offAfter : 0;
  f.onSite.checked = p?.mode === 'site' && p.on;
  f.onBefore.value = p?.mode === 'site' && p.on ? p.onBefore : 15;
  pauses.value.set(p?.pauses || []);
  f.pausesOn.checked = p?.pauses ? p.pausesOn : true;
  semaine.value.set(p?.mode === 'custom' ? p.week : lsCal(lsOf(x))?.week || []);
  f.onCustom.checked = p?.mode === 'custom' ? p.on : true;
  f.holidaysNormal.checked = p?.mode === 'custom' && p.holidays === 'normal';
  // Copie des arrêts dans le module : cochée d'office pour un module raccordé par Internet, choix gardé ensuite
  f.copyOffs.checked = x.copyOffs ?? Boolean(x.internet);
  await nextTick();
  peindre();
  setTimeout(() => form.value.querySelector('input[name=mode]:checked')?.focus(), 40);
});
const changer = () => nextTick(peindre);
const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const x = d.value, planning = lire();
  await post(`/devices/${enc(x.id)}/planning`, { planning, copyOffs: champs().copyOffs.checked });
  closeModal(); toast(planning ? `${x.name} : planning enregistré` : `${x.name} : planning retiré`);
  await refresh();
});
</script>

<template>
  <form class="modal wide wk-modal" id="m-plan" ref="form" :hidden="fenetre.nom !== 'plan'" @submit.prevent="enregistrer" @input="peindre" @change="peindre">
    <h3>Planning de la semaine</h3>
    <p class="muted small" id="m-plan-sub">{{ d ? [d.name, d.typeLabel, d.room].filter(Boolean).join(' · ') : '' }}</p>
    <fieldset class="radios plan-modes">
      <legend class="sr">Planning</legend>
      <label><input type="radio" name="mode" value=""><span><b>Aucun planning</b><small>La passerelle ne commande pas cet équipement selon les horaires.</small></span></label>
      <label><input type="radio" name="mode" value="site"><span><b>Suivre les horaires du site</b><small>Semaine type, jours fériés et périodes particulières (ramadan) des Paramètres du site.</small></span></label>
      <label><input type="radio" name="mode" value="pauses"><span><b>Horaires du site et arrêts propres</b><small>Suit le site, plus des plages d'arrêt de cet équipement (pause du midi, délestage…), avec rallumage à la fin si vous le souhaitez.</small></span></label>
      <label><input type="radio" name="mode" value="custom"><span><b>Horaires propres à cet équipement</b><small>Éclairage extérieur, chambre froide, pompe… Une plage peut finir le lendemain matin.</small></span></label>
    </fieldset>
    <div id="plan-site" class="plan-sec" :hidden="mode !== 'site' && mode !== 'pauses'">
      <div class="form-grid">
        <label>Éteindre après chaque fermeture (min)<input type="number" name="offAfter" min="0" max="120" step="1" inputmode="numeric"></label>
        <label :class="{ dim: !surSite }">Allumer avant l'ouverture (min)<input type="number" name="onBefore" min="0" max="120" step="1" inputmode="numeric" :disabled="!surSite"></label>
      </div>
      <label class="check"><input type="checkbox" name="onSite">Allumer aussi à chaque ouverture (climatiseur prêt à l'arrivée)</label>
    </div>
    <div id="plan-pauses" class="plan-sec" :hidden="mode !== 'pauses'">
      <Semaine id="plan-pauses-week" ref="pauses" @change="changer" />
      <p class="hint">Plages pendant lesquelles l'équipement est éteint. Une plage qui commence en dehors des ouvertures du site est sans effet ; elle ne peut pas passer minuit.</p>
      <label class="check"><input type="checkbox" name="pausesOn">Rallumer à la fin de chaque plage, si le site est encore ouvert</label>
    </div>
    <div id="plan-custom" class="plan-sec" :hidden="mode !== 'custom'">
      <Semaine id="plan-week" ref="semaine" nuit @change="changer" />
      <p class="hint">Une plage qui finit avant de commencer (ex. 19:00 – 06:00) court jusqu'au lendemain matin ; elle doit être la dernière de la journée.</p>
      <label class="check"><input type="checkbox" name="onCustom">Allumer au début de chaque plage (sinon, seulement éteindre à la fin)</label>
      <label class="check"><input type="checkbox" name="holidaysNormal">Appliquer aussi les jours fériés (sinon, rien ces jours-là)</label>
    </div>
    <div class="plan-copy" id="plan-copy" :hidden="!mode && !d?.autoOffAt && !d?.offsCopy?.count">
      <label class="check"><input type="checkbox" name="copyOffs" aria-describedby="plan-copy-h">Copier aussi les arrêts dans le module</label>
      <p class="hint" id="plan-copy-h">Le module éteint alors seul, 1 min après l'heure prévue, même sans Internet ou avec la passerelle arrêtée. Jamais d'allumage. 20 plannings au plus par module, avec ceux de l'application du fabricant.</p>
      <p class="plan-copy-st" id="plan-copy-st" :class="{ bad: copyState(d).bad }" aria-live="polite">{{ copyState(d).text }}</p>
    </div>
    <div class="plan-prev" id="plan-prev" aria-live="polite">
      <template v-if="apercu">
        <p v-if="apercu.erreur" class="pv-err">{{ apercu.erreur }}</p>
        <template v-else>
          <div class="pv-h">Prochaines actions (7 jours)</div>
          <ol v-if="apercu.next.length" class="pv-list"><li v-for="(a, i) in apercu.next" :key="i"><span class="num">{{ calWhen(a.ts) }}</span><b :class="a.on ? 'pv-on' : 'pv-off'">{{ a.on ? 'Allumer' : 'Éteindre' }}</b><small>{{ a.label }}</small></li></ol>
          <p v-else class="muted small">{{ apercu.planifie ? 'Aucune action dans les 7 prochains jours (jours fermés ou fériés).' : 'Aucune action programmée : la passerelle ne commande pas cet équipement selon les horaires.' }}</p>
        </template>
      </template>
    </div>
    <p class="hint">Chaque action part une seule fois, à son heure ; un équipement rallumé à la main reste allumé jusqu'à l'action suivante. Passerelle arrêtée ou module injoignable à ce moment : rattrapage pendant 10 min pour un allumage, 1 h pour un arrêt. <span id="m-plan-daily">{{ d?.autoOffAt ? `L'arrêt quotidien de ${d.autoOffAt} (Programmer l'arrêt) reste en place en plus du planning.` : '' }}</span></p>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
