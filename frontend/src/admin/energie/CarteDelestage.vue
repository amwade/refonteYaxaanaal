<!-- Délestage d'un compteur général : mode, seuils, équipements délestables par priorité, dernières décisions -->
<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue';
import { can, toast } from '../../commun/session.js';
import { hhmm, nf } from '../../commun/outils.js';
import { api, enc, post } from '../api.js';
import { S, refresh } from '../etat.js';
import { chargerCompteurs } from './compteurs.js';

const props = defineProps({ m: { type: Object, required: true } });
const vue = ref(null), erreur = ref(''), envoi = ref(false);
const f = ref({ mode: 'sim', startPct: 95, backPct: 80, holdMin: 2, pauseSec: 60 });
const MODES = [['off', 'Désactivé'], ['sim', 'Simulation'], ['on', 'Actif']];
const AIDE = { off: 'Aucune décision.', sim: 'La plateforme note ce qu\'elle couperait, sans rien couper.', on: 'La plateforme coupe et rallume les équipements.' };

async function charger(garder = false) {
  if (!can('manage')) return;
  try {
    const v = await api(`/meters/${enc(props.m.id)}/shed`);
    vue.value = v; erreur.value = '';
    if (!garder) f.value = { mode: v.mode, startPct: v.startPct, backPct: v.backPct, holdMin: v.holdMin, pauseSec: v.pauseSec };
  } catch (e) { erreur.value = e.message; }
}
let minuterie = null;
onMounted(() => { minuterie = setInterval(() => { if (S.page === 'devices' && !document.hidden) charger(true); }, 10000); });
onUnmounted(() => clearInterval(minuterie));
watch(() => [props.m.id, can('manage')], () => charger(), { immediate: true });

const ligne = (d) => `${d.sim ? 'Simulation : aurait ' : ''}${d.kind === 'cut' ? (d.sim ? 'coupé' : 'A coupé') : (d.sim ? 'rallumé' : 'A rallumé')} « ${d.name} »`
  + (d.kind === 'cut' ? ` (${nf(d.kw, 1)} kW appelés, ${d.pct} %)` : d.reason ? ` (${d.reason})` : '');
const quand = (ts) => { const j = new Date(ts), a = new Date(); return j.toDateString() === a.toDateString() ? hhmm(ts) : `${j.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hhmm(ts)}`; };

async function enregistrer() {
  envoi.value = true;
  try {
    vue.value = await post(`/meters/${enc(props.m.id)}/shed`, { ...f.value });
    toast(`${props.m.name} : délestage en mode ${MODES.find((x) => x[0] === vue.value.mode)[1].toLowerCase()}`);
    chargerCompteurs();
  } catch (e) { toast(e.message); } finally { envoi.value = false; }
}
async function priorite(it, p) {
  try { await post(`/devices/${enc(it.id)}/settings`, { shed: p ? { priority: Number(p) } : null }); await refresh(true); await charger(true); } catch (e) { toast(e.message); }
}
</script>

<template>
  <section v-if="can('manage') && vue" class="shed-card stack" id="shed-card" aria-label="Délestage">
    <div class="card-h"><h3 class="cm-t">Délestage</h3><span class="state" :class="vue.mode === 'on' ? 'warn' : vue.mode === 'sim' ? 'ok' : 'off'">{{ MODES.find((x) => x[0] === vue.mode)[1] }}{{ vue.mode === 'on' && vue.shedCount ? ` · ${vue.shedCount} coupé${vue.shedCount > 1 ? 's' : ''}` : '' }}</span></div>
    <p class="muted small">Coupe des équipements quand la puissance appelée approche la puissance souscrite, puis les rallume quand elle redescend.</p>
    <p v-if="erreur" class="err-line">{{ erreur }}</p>
    <form class="stack" @submit.prevent="enregistrer">
      <fieldset class="shed-mode" role="radiogroup" aria-label="Mode du délestage">
        <label v-for="[k, nom] in MODES" :key="k" class="check"><input type="radio" name="shed-mode" :value="k" v-model="f.mode">{{ nom }}</label>
      </fieldset>
      <p class="hint">{{ AIDE[f.mode] }}</p>
      <p v-if="!vue.subscribedKw" class="hint">Renseignez la puissance souscrite (bouton Abonnement) : sans elle, le délestage ne décide jamais.</p>
      <div class="form-grid shed-grid">
        <label>Seuil de coupure (%)<input type="number" min="60" max="100" step="1" v-model.number="f.startPct" required><small v-if="vue.subscribedKw" class="muted">soit {{ nf(vue.subscribedKw * f.startPct / 100, 1) }} kW</small></label>
        <label>Seuil de retour (%)<input type="number" min="30" max="99" step="1" v-model.number="f.backPct" required><small v-if="vue.subscribedKw" class="muted">soit {{ nf(vue.subscribedKw * f.backPct / 100, 1) }} kW</small></label>
        <label>Maintien avant coupure (min)<input type="number" min="1" max="30" step="1" v-model.number="f.holdMin" required></label>
        <label>Pause entre deux coupures (s)<input type="number" min="15" max="600" step="5" v-model.number="f.pauseSec" required></label>
      </div>
      <p class="hint">Garde-fous fixes : {{ vue.limits.cutsPerHour }} coupures par heure au plus, {{ vue.limits.maxShedMin }} min au plus par équipement, un rallumage à la main respecté {{ vue.limits.manualMin }} min, jamais de décision sur une mesure absente ou ancienne.</p>
      <div class="form-actions"><button class="btn-primary sm" :disabled="envoi">{{ envoi ? 'Enregistrement…' : 'Enregistrer le délestage' }}</button></div>
    </form>
    <h4 class="cm-t">Équipements délestables ({{ vue.items.length }})</h4>
    <p v-if="!vue.items.length" class="muted small">Aucun équipement délestable. Choisissez la priorité d'un équipement dans sa fenêtre <b>Modifier</b>, rubrique Délestage.</p>
    <div v-else class="zone-wrap"><table class="zones shed-table">
      <thead><tr><th>Équipement</th><th>Priorité</th><th class="num">Puissance</th><th>Dernière coupure</th><th>État</th></tr></thead>
      <tbody><tr v-for="it in vue.items" :key="it.id">
        <td>{{ it.name }}<small v-if="it.building || it.room" class="muted"> · {{ [it.building, it.room].filter(Boolean).join(' · ') }}</small></td>
        <td><select :aria-label="`Priorité de ${it.name}`" :value="it.priority" @change="priorite(it, $event.target.value)">
          <option value="1">1 (d'abord)</option><option value="2">2</option><option value="3">3 (en dernier)</option><option value="">Retirer</option></select></td>
        <td class="num">{{ nf(it.powerW, 0) }} W</td>
        <td>{{ it.lastCut ? quand(it.lastCut) : '–' }}</td>
        <td>{{ !it.online ? 'Hors ligne' : it.shed ? (vue.mode === 'on' ? 'Coupé' : 'Coupé (simulation)') : it.manualUntil ? `Rallumé à la main, respecté jusqu'à ${hhmm(it.manualUntil)}` : 'Prêt' }}</td>
      </tr></tbody></table></div>
    <template v-if="vue.decisions.length">
      <h4 class="cm-t">Dernières décisions</h4>
      <ul class="shed-log"><li v-for="d in vue.decisions" :key="d.ts + d.deviceId + d.kind"><span class="num muted">{{ quand(d.ts) }}</span> {{ ligne(d) }}</li></ul>
    </template>
  </section>
</template>
