<!-- Onglet Groupe électrogène de Domotique et énergie : contact de l'inverseur lu sur une entrée d'un module, marches, entretien, carburant estimé -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { can, toast } from '../../commun/session.js';
import { nf, dur } from '../../commun/outils.js';
import { post } from '../api.js';
import { S } from '../etat.js';
import BandeauEtat from '../BandeauEtat.vue';
import { GRP, chargerGroupe } from './groupe.js';

const f = reactive({ enabled: false, deviceId: '', inputId: 0, closedIsRunning: true, offGridMin: 30, everyH: '', initialH: 0, tankL: '', lph: '', warnH: '' });
const niveau = ref(''), envoi = ref(false), erreur = ref('');
const d = computed(() => GRP.data);
const modules = computed(() => S.devices);

function hydrater(s) {
  if (!s) return;
  Object.assign(f, { enabled: s.enabled, deviceId: s.deviceId || '', inputId: s.inputId, closedIsRunning: s.closedIsRunning, offGridMin: s.offGridMin,
    everyH: s.everyH ?? '', initialH: s.initialH ?? 0, tankL: s.tankL ?? '', lph: s.lph ?? '', warnH: s.warnH ?? '' });
}
watch(() => GRP.data?.settings, (s) => { if (!envoi.value) hydrater(s); }, { immediate: true });

const heure = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const ETATS = { run: ['En marche', 'warn'], stop: ['À l\'arrêt', ''], unknown: ['Inconnu', 'warn'], off: ['Non configuré', ''] };
const cellules = computed(() => {
  const x = d.value;
  if (!x) return [['État', '–', '', ''], ['Heures du mois', '–', '', ''], ['Heures de marche', '–', '', ''], ['Entretien', '–', '', '']];
  const [lib, cls] = ETATS[x.state] || ETATS.off, m = x.maintenance;
  return [
    ['État', lib, x.state === 'run' && x.since ? `depuis ${hm(x.since)}` : x.state === 'unknown' ? 'module injoignable ou entrée absente' : '', cls],
    ['Heures du mois', x.hours ? nf(x.hours.month, 1) : '–', 'heures de marche', ''],
    ['Heures de marche', x.hours ? nf(x.hours.total, 1) : '–', 'depuis l\'installation', ''],
    ['Entretien', m ? (m.remainingH <= 0 ? 'À faire' : `${nf(m.remainingH, 1)} h`) : '–', m ? (m.remainingH <= 0 ? `dépassé de ${nf(-m.remainingH, 1)} h` : 'avant le prochain entretien') : 'intervalle non réglé', m && m.remainingH <= 20 ? 'warn' : '']
  ];
});
const cause = (r) => (r.open && r.cut !== true ? 'À déterminer à l\'arrêt' : r.cut === true ? 'Coupure du réseau détectée' : r.cut === false ? 'Aucune coupure détectée' : 'Non déterminée');
const duree = (r) => dur(Math.max(0, Math.round(((r.end ?? Date.now()) - r.start) / 60000)));

async function appeler(chemin, corps, ok) {
  envoi.value = true; erreur.value = '';
  try { GRP.data = await post(chemin, corps); hydrater(GRP.data.settings); toast(ok); } catch (e) { erreur.value = e.message; } finally { envoi.value = false; }
}
const enregistrer = () => appeler('/generator/settings', { ...f, deviceId: f.deviceId || null, inputId: Number(f.inputId), offGridMin: Number(f.offGridMin), initialH: Number(f.initialH) }, 'Réglages du groupe enregistrés');
const entretienFait = () => appeler('/generator/serviced', {}, 'Entretien noté');
const saisirNiveau = () => appeler('/generator/refill', { levelL: Number(niveau.value) }, 'Niveau de carburant noté').then(() => { niveau.value = ''; });
</script>

<template>
  <div id="gen-panel" class="stack">
    <BandeauEtat :cellules="cellules" etiquette="Chiffres du groupe électrogène" />
    <p v-if="GRP.erreur && !GRP.data" class="empty" role="alert">Le groupe électrogène n'est pas disponible : {{ GRP.erreur }} <button type="button" class="btn-link" @click="chargerGroupe">Réessayer</button></p>
    <p v-else-if="!GRP.charge" class="muted">Chargement…</p>
    <template v-else-if="d?.settings">
      <p v-if="d.state === 'unknown'" class="dev-note warn" role="status">L'état est inconnu : le module ne répond pas, ou l'entrée {{ d.settings.inputId }} n'existe pas sur ce module. Aucune marche n'est comptée tant que la lecture manque.</p>
      <form class="card narrow stack" id="gen-form" aria-label="Réglages du groupe électrogène" @submit.prevent="enregistrer">
        <h2>Détection</h2>
        <p class="muted small">Câblez le contact auxiliaire de l'inverseur réseau/groupe (contact sec) sur une entrée d'un module. La passerelle lit seulement l'entrée : elle ne commande jamais le groupe ni ce module.</p>
        <label class="check"><input v-model="f.enabled" type="checkbox" :disabled="!can('manage')"> Suivre le groupe électrogène</label>
        <div class="form-grid">
          <label>Module qui reçoit le contact
            <select v-model="f.deviceId" :disabled="!can('manage')"><option value="">Choisir un module</option><option v-for="m in modules" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
          <label>Numéro d'entrée<input v-model.number="f.inputId" type="number" min="0" max="7" step="1" inputmode="numeric" :disabled="!can('manage')"></label>
          <label>Sens du contact
            <select v-model="f.closedIsRunning" :disabled="!can('manage')"><option :value="true">Contact fermé : groupe en marche</option><option :value="false">Contact ouvert : groupe en marche</option></select></label>
          <label>Alerte sans coupure du réseau, après (minutes)<input v-model.number="f.offGridMin" type="number" min="5" max="720" step="1" inputmode="numeric" :disabled="!can('manage')"></label>
        </div>
        <h2>Entretien et carburant</h2>
        <p class="muted small">Aucune valeur par défaut : saisissez celles du constructeur de votre groupe. Le niveau de carburant est une estimation d'après les heures de marche, pas une mesure.</p>
        <div class="form-grid">
          <label>Entretien tous les (heures de marche)<input v-model="f.everyH" type="number" min="10" max="5000" step="any" inputmode="decimal" :disabled="!can('manage')"></label>
          <label>Heures déjà faites avant le suivi<input v-model="f.initialH" type="number" min="0" step="any" inputmode="decimal" :disabled="!can('manage')"></label>
          <label>Capacité du réservoir (litres)<input v-model="f.tankL" type="number" min="1" step="any" inputmode="decimal" :disabled="!can('manage')"></label>
          <label>Consommation (litres par heure)<input v-model="f.lph" type="number" min="0.1" step="any" inputmode="decimal" :disabled="!can('manage')"></label>
          <label>Alerte carburant sous (heures de marche)<input v-model="f.warnH" type="number" min="0.5" step="any" inputmode="decimal" :disabled="!can('manage')"></label>
        </div>
        <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
        <div v-if="can('manage')" class="form-actions"><button class="btn-primary" type="submit" :disabled="envoi">Enregistrer</button></div>
      </form>

      <section class="card narrow stack" id="gen-suivi" aria-label="Entretien et carburant">
        <h2>Entretien</h2>
        <p v-if="d.maintenance" class="num">{{ d.maintenance.remainingH <= 0 ? `Dépassé de ${nf(-d.maintenance.remainingH, 1)} h de marche` : `${nf(d.maintenance.remainingH, 1)} h de marche avant l'entretien` }} · intervalle de {{ nf(d.maintenance.everyH, 0) }} h<template v-if="d.maintenance.doneAt"> · dernier entretien le {{ new Date(d.maintenance.doneAt).toLocaleDateString('fr-FR') }}</template></p>
        <p v-else class="muted">Intervalle non réglé : aucun rappel.</p>
        <div v-if="can('manage') && d.maintenance" class="tools"><button type="button" class="btn-ghost sm" :disabled="envoi" @click="entretienFait">Entretien fait</button></div>
        <h2>Carburant (estimation)</h2>
        <p v-if="d.fuel" class="num">Environ {{ nf(d.fuel.leftL, 0) }} L restants sur {{ nf(d.fuel.tankL, 0) }} L, soit {{ nf(d.fuel.leftH, 1) }} h de marche. Estimé d'après {{ nf(d.fuel.usedL, 0) }} L consommés depuis le niveau saisi le {{ heure(d.fuel.levelAt) }} ({{ nf(d.fuel.levelL, 0) }} L).</p>
        <p v-else class="muted">Renseignez la capacité, la consommation, puis saisissez le niveau du réservoir pour obtenir une estimation.</p>
        <form v-if="can('manage') && d.settings.tankL && d.settings.lph" class="inline-form" @submit.prevent="saisirNiveau">
          <label>Niveau relevé dans le réservoir (litres)<input v-model="niveau" type="number" min="0" :max="d.settings.tankL" step="any" inputmode="decimal" required></label>
          <button type="submit" class="btn-ghost sm" :disabled="envoi">Noter le niveau</button>
        </form>
      </section>

      <section class="card stack" id="gen-marches" aria-label="Dernières marches">
        <h2>Dernières marches</h2>
        <div v-if="d.runs.length" class="zone-wrap"><table class="zones">
          <thead><tr><th>Début</th><th>Fin</th><th>Durée</th><th>Réseau</th></tr></thead>
          <tbody><tr v-for="r in d.runs" :key="r.start">
            <td class="num">{{ heure(r.start) }}</td><td class="num">{{ r.end ? heure(r.end) : 'en cours' }}<template v-if="r.lost"> (estimée)</template></td>
            <td class="num">{{ duree(r) }}</td><td>{{ cause(r) }}</td></tr></tbody>
        </table></div>
        <p v-else class="empty">Aucune marche enregistrée.</p>
        <p class="muted small">« Coupure détectée » vient du redémarrage des modules du site : la passerelle ne mesure pas le réseau elle-même.</p>
      </section>
    </template>
  </div>
</template>
