<!-- État de la passerelle : disque, base de données, envoi des alertes, certificat, vidéo, démarrages (surveillance.js du serveur) -->
<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { nf, dur, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { api, post } from '../api.js';

const props = defineProps({ visible: { type: Boolean, default: true } });
const v = ref(null), erreur = ref(''), envoi = ref(false);
const seuils = reactive({ warn: 15, crit: 5 });
let timer = null;

async function charger() {
  try {
    v.value = await api('/health');
    erreur.value = '';
    if (!envoi.value) { seuils.warn = v.value.settings.diskWarnPct; seuils.crit = v.value.settings.diskCritPct; }
  } catch (e) { if (e.status !== 401) erreur.value = e.message; }
}
watch(() => props.visible, (on) => {
  clearInterval(timer);
  if (on) { charger(); timer = setInterval(charger, 30000); }
}, { immediate: true });
onBeforeUnmount(() => clearInterval(timer));

const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const heure = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const ETAT = { critical: ['Critique', 'bad-t'], warning: ['À surveiller', 'warn-t'] };
const etat = (l) => (l ? ETAT[l] : ['Normal', '']);
const canal = (c) => (c === 'telegram' ? 'Telegram' : 'e-mail');

const lignes = computed(() => {
  const x = v.value;
  if (!x) return [];
  const out = [];
  out.push(['Disque', x.disk ? `${nf(x.disk.freePct, 1)} % libre (${nf(x.disk.freeGb, 1)} Go sur ${nf(x.disk.totalGb, 1)} Go)` : 'Mesure indisponible', x.disk ? etat(x.disk.level) : ['', '']]);
  out.push(['Base de données', x.base ? (x.base.pending ? `${x.base.pending} ${plural(x.base.pending, 'écriture')} en attente` : 'À jour') : 'Fichiers sur le disque (pas de base)', x.base ? etat(x.base.level) : ['', '']]);
  for (const d of x.delivery) out.push([`Envoi des alertes (${canal(d.channel)})`, d.failing ? `${d.failing} sur ${d.recipients} ${plural(d.recipients, 'destinataire')} sans réception` : `${d.recipients} ${plural(d.recipients, 'destinataire')}, aucun échec`, d.failing ? ETAT.warning : etat(null)]);
  if (!x.delivery.length) out.push(['Envoi des alertes', 'Aucun destinataire', ['', '']]);
  out.push(['Certificat HTTPS', x.cert ? `valable jusqu'au ${jour(x.cert.validTo)} (${x.cert.days < 0 ? 'expiré' : `${x.cert.days} ${plural(x.cert.days, 'jour')}`})` : 'HTTPS non actif', x.cert ? etat(x.cert.level) : ['', '']]);
  if (x.video) out.push(['Service vidéo', x.video.running ? 'En marche' : x.video.error || 'Arrêté', x.video.running ? etat(null) : ETAT.warning]);
  out.push(['Dernier démarrage', `${heure(x.startedAt)} (en marche depuis ${dur(x.uptimeMin)})`, ['', '']]);
  out.push(['Démarrages en 24 h', `${x.starts.count24h}, hors relances demandées`, x.starts.count24h > 3 ? ETAT.warning : etat(null)]);
  return out;
});

async function enregistrer() {
  envoi.value = true; erreur.value = '';
  try {
    v.value = await post('/health/settings', { diskWarnPct: Number(seuils.warn), diskCritPct: Number(seuils.crit) });
    toast('Seuils de disque enregistrés');
  } catch (e) { erreur.value = e.message; } finally { envoi.value = false; }
}
</script>

<template>
  <div class="card narrow stack" id="health-card" data-need="admin">
    <div><h2>État de la passerelle</h2>
      <p class="muted small">Contrôles faits toutes les 15 secondes. Une anomalie qui dure apparaît dans À traiter et part dans les alertes. Si la passerelle est éteinte, elle ne peut pas prévenir : la console centrale signale un site muet.</p></div>
    <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
    <p class="muted small" v-if="!v && !erreur">Chargement…</p>
    <dl class="kv" id="health-kv" v-if="v"><template v-for="[k, val, [mot, cl]] in lignes" :key="k"><dt>{{ k }}</dt><dd>{{ val }}<span v-if="mot && mot !== 'Normal'" :class="cl"> · {{ mot }}</span></dd></template></dl>
    <form class="form-grid" id="health-form" @submit.prevent="enregistrer">
      <label>Disque : avertir sous (% libre)<input type="number" min="1" max="50" step="1" inputmode="numeric" v-model="seuils.warn" required></label>
      <label>Disque : critique sous (% libre)<input type="number" min="1" max="49" step="1" inputmode="numeric" v-model="seuils.crit" required></label>
      <div class="form-actions"><button class="btn-primary" type="submit" :disabled="envoi">Enregistrer les seuils</button></div>
    </form>
  </div>
</template>
