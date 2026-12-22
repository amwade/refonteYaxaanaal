<!-- Rapports programmés : un rapport existant part seul chaque semaine ou chaque mois, aux destinataires de l'envoi des alertes -->
<script setup>
import { computed, onMounted, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { api, del, enc, post } from '../api.js';

const donnees = ref(null), erreur = ref(''), ouvert = ref(false), edition = ref(''), envoi = ref(false), enCours = ref('');
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const vide = () => ({ kind: 'bilan', freq: 'monthly', weekday: 1, day: 1, hour: 8, site: '', meterId: '', formats: ['pdf'], recipients: [] });
const f = ref(vide());
const cle = ref(0);
const genre = computed(() => donnees.value?.kinds.find((k) => k.id === f.value.kind));
const multi = computed(() => (donnees.value?.sites.length || 0) > 1);
const nf = (n) => String(n).padStart(2, '0');
const quand = (ts) => (ts ? new Date(ts).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
const canal = (c) => (c === 'telegram' ? 'Telegram' : 'e-mail');
const nomDest = (id) => { const r = donnees.value?.recipients.find((x) => x.id === id); return r ? r.name || canal(r.channel) : 'destinataire retiré'; };

async function charger() {
  erreur.value = '';
  try { donnees.value = await api('/scheduled-reports'); } catch (e) { erreur.value = e.message; }
}
onMounted(charger);

function nouveau() { f.value = vide(); edition.value = ''; cle.value += 1; ouvert.value = true; }
function modifier(p) {
  f.value = { kind: p.kind, freq: p.freq, weekday: p.weekday ?? 1, day: p.day ?? 1, hour: p.hour, site: p.site || '', meterId: p.meterId || '', formats: [...p.formats], recipients: [...p.recipients] };
  edition.value = p.id; cle.value += 1; ouvert.value = true;
}
function choixRapport() { if (!genre.value.weekly) f.value.freq = 'monthly'; if (genre.value.meter && !f.value.meterId) f.value.meterId = donnees.value.meters[0]?.id || ''; }
function bascule(liste, v) { const i = liste.indexOf(v); if (i < 0) liste.push(v); else liste.splice(i, 1); }
async function enregistrer() {
  envoi.value = true;
  try {
    const b = { ...f.value, site: f.value.site || null, hour: Number(f.value.hour), day: Number(f.value.day), weekday: Number(f.value.weekday) };
    donnees.value = await post(edition.value ? `/scheduled-reports/${enc(edition.value)}` : '/scheduled-reports', b);
    toast(edition.value ? 'Programme modifié' : 'Programme ajouté');
    ouvert.value = false;
  } catch (e) { toast(e.message); } finally { envoi.value = false; }
}
async function suspendre(p) { try { donnees.value = await post(`/scheduled-reports/${enc(p.id)}`, { enabled: !p.enabled }); } catch (e) { toast(e.message); } }
async function retirer(p) {
  if (!confirm(`Retirer le programme « ${p.label} » ?`)) return;
  try { donnees.value = await del(`/scheduled-reports/${enc(p.id)}`); } catch (e) { toast(e.message); }
}
async function maintenant(p) {
  enCours.value = p.id;
  try { const r = await post(`/scheduled-reports/${enc(p.id)}/run`); donnees.value = r; toast(r.last.ok ? `Envoyé à ${r.last.sent} destinataire${r.last.sent > 1 ? 's' : ''}` : `Non envoyé : ${r.last.error}`); }
  catch (e) { toast(e.message); } finally { enCours.value = ''; }
}
</script>

<template>
  <div class="card narrow stack" id="sched-card">
    <div class="card-h">
      <div><h2>Rapports programmés</h2><p class="muted small">Un rapport part seul, par Telegram ou par e-mail, aux destinataires déjà créés dans <em>Envoi des alertes</em>. Les rapports de mois couvrent le mois écoulé ; le journal du contrôle d'accès peut aussi partir chaque semaine (7 derniers jours). Une échéance manquée de plus de 24 h n'est pas rattrapée. 20 programmes au plus.</p></div>
    </div>
    <p v-if="erreur" class="hint" role="alert">{{ erreur }}</p>
    <p v-else-if="!donnees" class="muted">Chargement…</p>
    <template v-else>
      <p v-if="!donnees.notifications" class="hint">L'envoi des alertes est désactivé : aucun rapport ne part tant qu'il ne l'est pas (Envoi des alertes).</p>
      <p v-if="!donnees.recipients.length" class="muted">Aucun destinataire. Créez-en un dans <em>Envoi des alertes</em> pour programmer un rapport.</p>
      <div class="form-actions"><button type="button" class="btn-primary" :disabled="!donnees.recipients.length" :aria-expanded="ouvert" aria-controls="sched-form" @click="ouvert && !edition ? (ouvert = false) : nouveau()">{{ ouvert && !edition ? 'Fermer' : 'Programmer un rapport' }}</button></div>
      <form v-if="ouvert" id="sched-form" :key="cle" class="stack" @submit.prevent="enregistrer">
        <div class="form-grid">
          <label>Rapport<select v-model="f.kind" @change="choixRapport"><option v-for="k in donnees.kinds" :key="k.id" :value="k.id">{{ k.label }}</option></select></label>
          <label>Fréquence<select v-model="f.freq"><option value="monthly">Chaque mois (mois écoulé)</option><option v-if="genre.weekly" value="weekly">Chaque semaine (7 derniers jours)</option></select></label>
          <label v-if="f.freq === 'weekly'">Jour<select v-model="f.weekday"><option v-for="(j, i) in JOURS" :key="i" :value="i">{{ j }}</option></select></label>
          <label v-else>Jour du mois<select v-model="f.day"><option v-for="d in 28" :key="d" :value="d">{{ d }}</option></select></label>
          <label>Heure<select v-model="f.hour"><option v-for="h in 24" :key="h" :value="h - 1">{{ nf(h - 1) }} h</option></select></label>
          <label v-if="genre.meter">Compteur<select v-model="f.meterId" required><option v-for="m in donnees.meters" :key="m.id" :value="m.id">{{ m.name }}</option></select></label>
          <label v-if="genre.site && multi">Site<select v-model="f.site"><option value="">Tous les sites</option><option v-for="s in donnees.sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
        </div>
        <fieldset class="stack"><legend>Format</legend>
          <label class="check"><input type="checkbox" :checked="f.formats.includes('pdf')" @change="bascule(f.formats, 'pdf')"> PDF</label>
          <label class="check"><input type="checkbox" :checked="f.formats.includes('xlsx')" @change="bascule(f.formats, 'xlsx')"> Excel</label>
        </fieldset>
        <fieldset class="stack"><legend>Destinataires</legend>
          <label v-for="r in donnees.recipients" :key="r.id" class="check"><input type="checkbox" :checked="f.recipients.includes(r.id)" @change="bascule(f.recipients, r.id)"> {{ r.name || 'Sans nom' }} ({{ canal(r.channel) }}){{ r.enabled ? '' : ', suspendu' }}{{ r.sites.length ? ', limité à certains sites' : '' }}</label>
        </fieldset>
        <p class="hint">Un destinataire limité à certains sites ne reçoit que les rapports de ses sites, jamais un rapport de tous les sites.</p>
        <div class="form-actions"><button type="submit" class="btn-primary" :disabled="envoi">{{ envoi ? 'Enregistrement…' : edition ? 'Enregistrer les changements' : 'Ajouter le programme' }}</button><button type="button" class="btn-ghost" @click="ouvert = false">Annuler</button></div>
      </form>
      <p v-if="!donnees.programs.length" class="muted">Aucun rapport programmé.</p>
      <div v-else class="zone-wrap">
        <table class="zones">
          <thead><tr><th>Programme</th><th>Destinataires</th><th>Dernier envoi</th><th>Prochain envoi</th><th></th></tr></thead>
          <tbody>
            <tr v-for="p in donnees.programs" :key="p.id">
              <td>{{ p.label }}<br><span class="muted small">{{ p.period }} · {{ p.formats.map((x) => (x === 'pdf' ? 'PDF' : 'Excel')).join(' + ') }}{{ p.enabled ? '' : ' · suspendu' }}</span></td>
              <td>{{ p.recipients.map(nomDest).join(', ') }}</td>
              <td>{{ p.last ? quand(p.last.at) : '–' }}<br v-if="p.last"><span v-if="p.last" class="small" :class="p.last.ok ? 'muted' : ''">{{ p.last.ok ? `${p.last.sent} envoyé${p.last.sent > 1 ? 's' : ''}` : `Échec : ${p.last.error}` }}</span></td>
              <td>{{ p.enabled ? quand(p.next) : '–' }}</td>
              <td class="num">
                <button type="button" class="btn-ghost" :disabled="enCours === p.id" @click="maintenant(p)">{{ enCours === p.id ? 'Envoi…' : 'Envoyer maintenant' }}</button>
                <button type="button" class="btn-ghost" @click="modifier(p)">Modifier</button>
                <button type="button" class="btn-ghost" @click="suspendre(p)">{{ p.enabled ? 'Suspendre' : 'Reprendre' }}</button>
                <button type="button" class="btn-ghost" @click="retirer(p)">Retirer</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
