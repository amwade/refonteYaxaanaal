<!-- Sauvegarde : phrase, téléchargement, sauvegardes automatiques et restauration -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { API, download, post, sessionLost } from '../api.js';
import { S } from '../etat.js';
import { openModal, useEnvoi } from '../ui.js';
import { BK, bkSize, bkWhen, loadBk } from './sauvegarde.js';
import BarreOnglets from '../BarreOnglets.vue';
import BandeauEtat from '../BandeauEtat.vue';
import { useOnglets } from '../onglets.js';

const v = computed(() => BK.v);
const cle = computed(() => v.value?.key);
const auto = computed(() => v.value?.auto);
const reglage = ref(null), occupe = reactive({ telecharger: false, activer: false, lancer: false });
const eAuto = useEnvoi(), eRest = useEnvoi();
const HEURES = Array.from({ length: 24 }, (_, h) => h);

// Le formulaire n'est rempli que lorsque les réglages changent, pour ne pas effacer une saisie en cours
let cleReglage = '';
function remplir() {
  const a = auto.value, f = reglage.value; if (!a || !f) return;
  const k = JSON.stringify([a.frequency, a.hour, a.keep, a.dir]);
  if (k === cleReglage) return;
  cleReglage = k;
  f.frequency.value = a.frequency; f.hour.value = String(a.hour); f.keep.value = a.keep; f.dir.value = a.dir;
}
watch(v, remplir, { flush: 'post' });

const restauree = computed(() => {
  const r = v.value?.restored;
  if (!r) return '';
  return r.error ? `Dernière restauration refusée le ${bkWhen(r.at)} : ${r.error} (rien n'a été changé).`
    : `Sauvegarde du ${bkWhen(r.from)} restaurée le ${bkWhen(r.at)}. Les données d'avant sont gardées sur la passerelle dans data/${r.safety}.`;
});
const resume = computed(() => {
  const x = v.value; if (!x) return '';
  const a = x.auto, last = x.lastAuto;
  const parts = [!x.key ? "Choisissez d'abord la phrase de sauvegarde." : a.enabled ? `${a.describe[0].toUpperCase()}${a.describe.slice(1)}, ${a.keep} gardées. Prochaine : ${bkWhen(a.next)}.` : 'Désactivées.'];
  if (last) parts.push(last.ok ? `Dernière : ${bkWhen(last.at)} (${bkSize(last.size)}${last.sent?.recipients ? `, envoyée à ${last.sent.sent} destinataire${last.sent.sent > 1 ? 's' : ''} sur ${last.sent.recipients}${last.sent.tooBig ? `, ${last.sent.tooBig} trop volumineuse pour le canal` : ''}` : ''}).`
    : `Dernière tentative en échec le ${bkWhen(last.at)} : ${last.error}`);
  return parts.join(' ');
});
const echec = computed(() => Boolean(v.value?.lastAuto && !v.value.lastAuto.ok && v.value.auto.enabled));

const corps = (enabled) => { const f = reglage.value; return { enabled, frequency: f.frequency.value, hour: Number(f.hour.value), keep: Number(f.keep.value), dir: f.dir.value.trim() }; };
const enregistrer = () => eAuto.envoyer('Enregistrement…', async () => {
  cleReglage = '';
  BK.v = await post('/backup/auto', corps(BK.v?.auto.enabled === true));
  toast('Sauvegardes automatiques enregistrées');
});
async function activer() {
  const on = !auto.value?.enabled;
  occupe.activer = true; eAuto.erreur = '';
  try { cleReglage = ''; BK.v = await post('/backup/auto', corps(on)); toast(on ? `Sauvegardes automatiques activées : ${BK.v.auto.describe}` : 'Sauvegardes automatiques désactivées'); }
  catch (err) { eAuto.erreur = err.message; }
  finally { occupe.activer = false; }
}
async function lancer() {
  occupe.lancer = true; eAuto.erreur = '';
  try {
    BK.v = await post('/backup/run');
    const r = BK.v.result;
    toast(`Sauvegarde faite : ${r.file}${r.sent?.recipients ? ` · envoyée à ${r.sent.sent} destinataire${r.sent.sent > 1 ? 's' : ''}` : ''}`);
  } catch (err) { eAuto.erreur = err.message; loadBk(); }
  finally { occupe.lancer = false; }
}
const fichiers = reactive(new Set());
async function recuperer(nom) {
  fichiers.add(nom);
  try { await download(`${API}/backup/files/${encodeURIComponent(nom)}`); } catch (err) { toast(err.message); }
  finally { fichiers.delete(nom); }
}
// Téléchargement d'une sauvegarde faite à la demande (POST : action inscrite au journal)
async function telecharger() {
  occupe.telecharger = true;
  try {
    const res = await fetch(`${API}/backup/download`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (res.status === 401) { sessionLost(); return; }
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'yaxaanaal.yaxsave';
    const href = URL.createObjectURL(await res.blob()), a = document.createElement('a');
    a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    toast(`Sauvegarde téléchargée : ${name}. Rangez-la hors de ce PC (clé USB, autre ordinateur).`);
    loadBk();
  } catch (err) { BK.err = err.message; }
  finally { occupe.telecharger = false; }
}
// Restauration : 1. vérifier le fichier avec la phrase ; 2. confirmer ; 3. attendre le redémarrage
const verifier = (e) => {
  const f = e.target;
  eRest.envoyer('Vérification…', async () => {
    const file = f.file.files[0];
    if (!file) throw new Error('Choisissez le fichier de sauvegarde (.yaxsave)');
    const res = await fetch(`${API}/backup/inspect`, { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': encodeURIComponent(f.phrase.value) }, body: file });
    if (res.status === 401) { sessionLost(); return; }
    const b = await res.json().catch(() => ({}));
    if (!res.ok) { if (res.status === 403) f.phrase.select(); throw new Error(b.error || `Erreur ${res.status}`); }
    BK.staged = b;
    f.phrase.value = '';
    openModal('bkrestore');
  });
};

const ONGLETS = [['cle', 'Sauvegarde chiffrée'], ['auto', 'Sauvegardes automatiques'], ['restaurer', 'Restaurer une sauvegarde']];
const { onglet, choisir } = useOnglets('yax.sauvegarde.onglet', ONGLETS);
const jour = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const heure = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const cellules = computed(() => {
  const x = v.value;
  if (!x) return [['Dernière sauvegarde', '–', ''], ['Automatiques', '–', ''], ['Dans le dossier', '–', ''], ['Phrase', '–', '']];
  const dernier = Math.max(x.lastOk || 0, x.lastManual?.at || 0);
  const taille = x.lastManual?.at === dernier ? x.lastManual.size : x.lastAuto?.ok && x.lastAuto.at === dernier ? x.lastAuto.size : null;
  const n = x.files.length;
  return [
    ['Dernière sauvegarde', dernier ? jour(dernier) : 'Aucune', dernier ? `à ${heure(dernier)}${taille ? ` · ${bkSize(taille)}` : ''}` : 'rien de sauvegardé pour l\'instant', dernier ? '' : 'warn'],
    ['Automatiques', x.auto.enabled ? 'En service' : 'Désactivées', x.auto.enabled ? (x.auto.next ? `prochaine le ${jour(x.auto.next)}` : x.auto.describe) : 'aucune sauvegarde ne part seule', x.auto.enabled ? '' : 'warn'],
    ['Dans le dossier', `${n} ${n > 1 ? 'fichiers' : 'fichier'}`, `${x.auto.keep} gardées au plus`, ''],
    ['Phrase', x.key ? 'Choisie' : 'À choisir', x.key?.createdAt ? `le ${jour(x.key.createdAt)}` : x.key ? 'phrase en place' : 'sans phrase, aucune sauvegarde', x.key ? '' : 'warn']
  ];
});
</script>

<template>
  <section class="page" id="page-backup" :hidden="S.page !== 'backup'">
    <BandeauEtat :cellules="cellules" etiquette="État des sauvegardes" />
    <BarreOnglets :onglets="ONGLETS" :actif="onglet" prefixe="bk" etiquette="Sauvegarde" @choisir="choisir" />
    <div v-show="onglet === 'cle'" id="bk-p-cle" role="tabpanel" aria-labelledby="bk-tab-cle">
    <div class="card narrow stack">
      <div><h2>Sauvegarde chiffrée</h2>
        <p class="muted small">Une sauvegarde contient tout ce qu'il faut pour remplacer le PC de la passerelle sans rien ressaisir : réglages et horaires du site, modules, caméras, centrales et terminaux (avec leurs mots de passe), envoi des alertes, scénarios, plannings, comptes du back-office, base des personnes du contrôle d'accès (photos et empreintes comprises), historique des mesures et du journal, autorité du certificat HTTPS.</p></div>
      <p class="small" id="bk-key-state"><template v-if="!v">Chargement…</template><template v-else-if="cle">Phrase de sauvegarde choisie le {{ bkWhen(cle.createdAt) }} · clé n° <b class="num">{{ cle.keyId }}</b>{{ v.lastManual ? ` · dernier téléchargement le ${bkWhen(v.lastManual.at)}` : '' }}</template><template v-else><b>Aucune phrase de sauvegarde pour l'instant.</b> Choisissez-la d'abord : elle protège toutes les sauvegardes.</template></p>
      <ul class="ntf-rules small muted">
        <li>Le fichier est chiffré : sans la <b>phrase de sauvegarde</b>, personne ne peut le lire, ni le modifier sans que la passerelle le remarque.</li>
        <li>La passerelle ne garde pas la phrase : elle chiffre seule les sauvegardes, mais il faut la phrase pour en restaurer une. <b>Phrase perdue, sauvegardes illisibles</b> : notez-la sur papier, hors de ce PC.</li>
      </ul>
      <p class="small" id="bk-restored" :hidden="!restauree">{{ restauree }}</p>
      <p class="form-err" id="bk-err" :hidden="!BK.err">{{ BK.err }}</p>
      <div class="form-actions">
        <button type="button" class="btn-primary" id="bk-download" :disabled="!cle || occupe.telecharger" @click="telecharger"><template v-if="occupe.telecharger">Préparation…</template><template v-else><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Télécharger une sauvegarde</template></button>
        <button type="button" class="btn-ghost" id="bk-key-btn" @click="openModal('bkkey')">{{ cle ? 'Changer la phrase' : 'Choisir la phrase' }}</button>
        <button type="button" class="btn-ghost" id="bk-check-btn" :hidden="!cle" @click="openModal('bkcheck')">Vérifier la phrase</button>
      </div>
    </div>
    </div>
    <div v-show="onglet === 'auto'" id="bk-p-auto" role="tabpanel" aria-labelledby="bk-tab-auto">
    <form class="card narrow stack" id="bk-auto" ref="reglage" @submit.prevent="enregistrer">
      <div class="ntf-head">
        <div class="grow"><h2>Sauvegardes automatiques</h2><p class="muted small" :class="{ 'warn-text': echec }" id="bk-auto-sub">{{ resume }}</p></div>
        <div class="ntf-on"><span id="bk-on-l">En service</span><button type="button" class="switch" role="switch" id="bk-enabled" aria-labelledby="bk-on-l" :aria-checked="String(Boolean(auto?.enabled))" :disabled="!cle || occupe.activer" @click="activer"></button></div>
      </div>
      <div class="form-grid">
        <label>Fréquence<select name="frequency"><option value="weekly">Chaque semaine (le lundi)</option><option value="daily">Chaque jour</option></select></label>
        <label>Heure<select name="hour"><option v-for="h in HEURES" :key="h" :value="h">{{ String(h).padStart(2, '0') }} h</option></select></label>
      </div>
      <div class="form-grid">
        <label>Sauvegardes gardées dans le dossier<input name="keep" type="number" min="1" max="60" inputmode="numeric" required></label>
        <label>Dossier (chemin complet)<input name="dir" spellcheck="false" autocomplete="off" :placeholder="auto?.defaultDir"></label>
      </div>
      <p class="hint">Choisissez de préférence un dossier sur un autre disque : clé USB, disque externe ou dossier partagé du réseau. Une sauvegarde gardée sur le même disque ne survit pas à une panne du PC. Les destinataires qui ont coché « Sauvegardes chiffrées » dans Envoi des alertes reçoivent aussi chaque fichier (<span id="bk-recip">{{ !v ? '' : v.recipients ? `${v.recipients} destinataire${v.recipients > 1 ? 's' : ''} actuellement` : 'aucun actuellement' }}</span>).</p>
      <p class="form-err" :hidden="!eAuto.erreur">{{ eAuto.erreur }}</p>
      <div class="form-actions"><button class="btn-primary" :disabled="Boolean(eAuto.attente)">{{ eAuto.attente || 'Enregistrer' }}</button><button type="button" class="btn-ghost" id="bk-run" :disabled="!cle || v?.running || occupe.lancer" @click="lancer">{{ occupe.lancer ? 'Sauvegarde…' : 'Sauvegarder maintenant' }}</button></div>
      <div id="bk-files">
        <template v-if="v?.files.length">
          <h3 class="small muted">Dans le dossier {{ auto.effectiveDir }}</h3>
          <ul class="bk-files">
            <li v-for="x in v.files" :key="x.name"><span class="grow"><span class="num">{{ x.name }}</span><small>{{ bkWhen(x.at) }} · {{ bkSize(x.size) }}{{ x.auto ? '' : ' · manuelle' }}</small></span>
              <button type="button" class="btn-ghost sm" :data-bk-file="x.name" :disabled="fichiers.has(x.name)" @click="recuperer(x.name)">Télécharger</button></li>
          </ul>
        </template>
      </div>
    </form>
    </div>
    <div v-show="onglet === 'restaurer'" id="bk-p-restaurer" role="tabpanel" aria-labelledby="bk-tab-restaurer">
    <form class="card narrow stack" id="bk-restore" @submit.prevent="verifier">
      <div><h2>Restaurer une sauvegarde</h2>
        <p class="muted small">Remplace tout le contenu de cette passerelle par celui de la sauvegarde, puis la redémarre. Sur un PC neuf, la restauration se fait aussi depuis la page de connexion, avant de créer un compte.</p></div>
      <label>Fichier de sauvegarde (.yaxsave)<input name="file" type="file" accept=".yaxsave"></label>
      <label>Phrase de sauvegarde<input name="phrase" type="password" autocomplete="off" spellcheck="false" maxlength="200" required></label>
      <p class="form-err" :hidden="!eRest.erreur">{{ eRest.erreur }}</p>
      <div class="form-actions"><button class="btn-primary" :disabled="Boolean(eRest.attente)">{{ eRest.attente || 'Vérifier la sauvegarde' }}</button></div>
    </form>
    </div>
  </section>
</template>
