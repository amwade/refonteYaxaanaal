<script setup>
import { ref, shallowRef } from 'vue';
import { appel, etat, montrer, parCode } from './etat.js';
import { useEnvoi } from './useEnvoi.js';
import { resume } from './resume.js';
import Saisie from '../horizon/Saisie.vue';

const emit = defineEmits(['nouveau']);
const form = ref(null);
const depot = shallowRef(null); // sauvegarde vérifiée, en attente de confirmation
const lignes = ref([]);
const posee = ref(false);
const attente = ref('');
const { erreur, erreurCode, occupe, effacer, echec } = useEnvoi();

const oublier = () => { depot.value = null; lignes.value = []; };
async function verifier(f) {
  const fichier = f.file.files[0];
  if (!fichier) throw new Error('Choisissez le fichier de sauvegarde (.yaxsave)');
  const code = parCode() ? { 'X-Yax-Code': encodeURIComponent(f.code.value) } : {};
  const res = await fetch('/api/backup/inspect', { method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': encodeURIComponent(f.phrase.value), ...code }, body: fichier });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 403 && !/mise en service/.test(b.error || '')) f.phrase.select(); throw new Error(b.error || `Erreur ${res.status}`); }
  depot.value = b;
  lignes.value = resume(b.summary);
}
async function restaurer(f) {
  const res = await fetch('/api/backup/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: depot.value.token, ...(parCode() ? { code: f.code.value } : {}) }) });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) { oublier(); throw new Error(b.error || `Erreur ${res.status}`); }
  posee.value = true;
  attente.value = 'Sauvegarde déposée. La passerelle redémarre pour la poser : quelques secondes.';
  attendreRetour(b.supervised);
}
function attendreRetour(supervisee) {
  const debut = Date.now();
  const essai = async () => {
    try { const me = await appel('me'); if (me.configured) { location.replace('/connexion?restauree=1'); return; } } catch { /* redémarrage en cours */ }
    if (Date.now() - debut > 60000) attente.value = supervisee ? 'La passerelle tarde à redémarrer : vérifiez son service (systemd ou pm2).' : 'La passerelle tarde à redémarrer : relancez-la sur ce PC (node server.js).';
    setTimeout(essai, 1500);
  };
  setTimeout(essai, 1500);
}
async function valider() {
  if (occupe.value) return;
  const f = form.value;
  effacer(); occupe.value = true;
  try { await (depot.value ? restaurer(f) : verifier(f)); } catch (err) { echec(f, err); } finally { occupe.value = false; }
}
defineExpose({
  code: () => form.value.code.value,
  preparer(code) { oublier(); form.value.reset(); form.value.code.value = code; montrer('restore'); }
});
</script>

<template>
  <!-- Premier démarrage : restauration d'une sauvegarde, sur le PC de la passerelle uniquement -->
  <form id="f-restore" ref="form" :hidden="etat.vue !== 'restore'" @submit.prevent="valider">
    <h2>Restaurer une sauvegarde</h2><p>La passerelle reprend la configuration, les comptes, les personnes et l'historique de l'ancienne. Il faut le fichier <code>.yaxsave</code> et la phrase de sauvegarde choisie sur l'ancienne passerelle.</p>
    <div class="champs">
      <Saisie id="restore-code" class="setup-code" libelle="Code de mise en service" icone="shield" :cache="!parCode()" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCD-EFGH-JKMN" :required="parCode()" />
      <p class="refus code-err" role="alert" :hidden="!erreurCode">{{ erreurCode }}</p>
      <Saisie id="restore-file" libelle="Fichier de sauvegarde (.yaxsave)" icone="file" type="file" name="file" accept=".yaxsave" required @change="oublier" />
      <Saisie id="restore-phrase" libelle="Phrase de sauvegarde" icone="lock" type="password" secret="la phrase" name="phrase" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="200" required />
      <dl id="restore-sum" class="resume" :hidden="!lignes.length"><template v-for="[k, v] in lignes" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
      <p id="restore-wait" class="note" role="status" :hidden="!posee">{{ attente }}</p>
    </div>
    <p class="refus" role="alert" :hidden="!erreur">{{ erreur }}</p>
    <button id="restore-btn" class="primary" :disabled="occupe" :hidden="posee">{{ occupe ? (depot ? 'Restauration…' : 'Vérification…') : depot ? 'Restaurer et redémarrer' : 'Vérifier la sauvegarde' }}</button>
    <div class="liens"><button id="to-setup" type="button" class="link" :hidden="posee" @click="emit('nouveau', form.code.value)">Créer plutôt un nouveau compte administrateur</button></div>
  </form>
</template>
