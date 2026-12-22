<!-- Phrase de sauvegarde (choix, vérification) et confirmation d'une restauration -->
<script setup>
import { computed, ref } from 'vue';
import { toast } from '../../commun/session.js';
import { API, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { BK, bkSuggest, bkSummary } from './sauvegarde.js';

const fCle = ref(null), fVerif = ref(null), phrase = ref(null), confirmation = ref(null);
const eCle = useEnvoi('bkkey'), eVerif = useEnvoi('bkcheck'), eRest = useEnvoi('bkrestore');
const visible = ref(false), attente = ref('');
const dejaCle = computed(() => Boolean(BK.v?.key));
const mini = computed(() => BK.v?.minPhrase || 12);
const resume = computed(() => (BK.staged ? bkSummary(BK.staged.summary) : []));
const gardeResume = ref([]);

useFenetre('bkkey', () => { fCle.value.reset(); visible.value = false; });
useFenetre('bkcheck', () => fVerif.value.reset());
useFenetre('bkrestore', () => { attente.value = ''; gardeResume.value = resume.value; });

function proposer() {
  phrase.value.value = bkSuggest(); confirmation.value.value = ''; visible.value = true;
  confirmation.value.focus();
  toast('Phrase proposée : recopiez-la sur papier, puis tapez-la dans « Confirmer la phrase ».');
}
const choisir = () => eCle.envoyer('Chiffrement…', async () => {
  const f = fCle.value;
  if (f.phrase.value !== f.phrase2.value) throw new Error('Les deux phrases ne sont pas identiques');
  const replace = Boolean(BK.v?.key);
  BK.v = await post('/backup/key', { passphrase: f.phrase.value, replace });
  f.reset(); closeModal();
  toast(replace ? `Nouvelle phrase enregistrée (clé n° ${BK.v.key.keyId})` : `Phrase enregistrée (clé n° ${BK.v.key.keyId}) : téléchargez une première sauvegarde.`);
});
const verifier = () => eVerif.envoyer('Vérification…', async () => {
  const f = fVerif.value;
  try { await post('/backup/key/check', { passphrase: f.phrase.value }); }
  catch (err) { f.phrase.select(); throw err; }
  f.reset(); closeModal(); toast('Phrase correcte : elle ouvre les sauvegardes de cette clé.');
});
const restaurer = () => eRest.envoyer('Restauration…', async () => {
  if (!BK.staged) throw new Error('Choisissez de nouveau le fichier');
  const r = await post('/backup/restore', { token: BK.staged.token });
  BK.staged = null;
  attente.value = 'Sauvegarde déposée. La passerelle redémarre pour la poser : cette page se rouvrira sur la connexion dans quelques secondes.';
  attendreRedemarrage(r.supervised);
});
// Attente du redémarrage : la session (en mémoire) disparaît avec l'ancien processus
function attendreRedemarrage(supervised) {
  const debut = Date.now();
  const tick = async () => {
    try {
      const res = await fetch(`${API}/auth/me`, { credentials: 'same-origin', cache: 'no-store' });
      const me = await res.json();
      if (res.ok && !me.user) { location.href = '/connexion?restauree=1'; return; }
    } catch { /* passerelle en cours de redémarrage */ }
    if (Date.now() - debut > 60000) {
      attente.value = supervised ? 'La passerelle tarde à redémarrer. Vérifiez son service (systemd ou pm2) sur le PC de la passerelle.'
        : 'La passerelle tarde à redémarrer. Sur le PC de la passerelle, relancez-la : node server.js';
    }
    setTimeout(tick, 1500);
  };
  setTimeout(tick, 1500);
}
</script>

<template>
  <form class="modal" id="m-bkkey" ref="fCle" :hidden="fenetre.nom !== 'bkkey'" @submit.prevent="choisir">
    <h3 id="m-bkkey-t">{{ dejaCle ? 'Changer la phrase de sauvegarde' : 'Choisir la phrase de sauvegarde' }}</h3>
    <p class="muted small">Quelques mots faciles à retenir, 12 caractères au moins. Notez-la sur papier et rangez-la hors de ce PC (coffre, direction) : sans elle, aucune sauvegarde ne peut être restaurée, même par le support.</p>
    <label>Phrase<input name="phrase" ref="phrase" :type="visible ? 'text' : 'password'" autocomplete="new-password" spellcheck="false" autocapitalize="none" :minlength="mini" maxlength="200" required></label>
    <label>Confirmer la phrase<input name="phrase2" ref="confirmation" :type="visible ? 'text' : 'password'" autocomplete="new-password" spellcheck="false" autocapitalize="none" :minlength="mini" maxlength="200" required></label>
    <div class="form-actions"><button type="button" class="btn-ghost sm" id="bk-suggest" @click="proposer">Proposer une phrase</button><label class="check"><input type="checkbox" id="bk-show" v-model="visible"> Afficher</label></div>
    <label class="check"><input type="checkbox" name="noted" required> J'ai noté la phrase en lieu sûr, hors de ce PC</label>
    <p class="hint" id="m-bkkey-warn" :hidden="!dejaCle">Les sauvegardes déjà faites gardent l'ancienne phrase : conservez-la aussi tant que vous gardez ces fichiers.</p>
    <p class="form-err" :hidden="!eCle.erreur">{{ eCle.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(eCle.attente)">{{ eCle.attente || (dejaCle ? 'Remplacer la phrase' : 'Enregistrer la phrase') }}</button></div>
  </form>
  <form class="modal" id="m-bkcheck" ref="fVerif" :hidden="fenetre.nom !== 'bkcheck'" @submit.prevent="verifier">
    <h3>Vérifier la phrase de sauvegarde</h3>
    <p class="muted small">Pour vous assurer que la phrase notée est la bonne, sans rien restaurer.</p>
    <label>Phrase de sauvegarde<input name="phrase" type="password" autocomplete="off" spellcheck="false" autocapitalize="none" maxlength="200" required></label>
    <p class="form-err" :hidden="!eVerif.erreur">{{ eVerif.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button><button class="btn-primary" :disabled="Boolean(eVerif.attente)">{{ eVerif.attente || 'Vérifier' }}</button></div>
  </form>
  <form class="modal" id="m-bkrestore" :hidden="fenetre.nom !== 'bkrestore'" @submit.prevent="restaurer">
    <h3>Restaurer cette sauvegarde ?</h3>
    <dl class="kv bk-sum" id="bk-sum"><template v-for="[k, x] in gardeResume" :key="k"><dt>{{ k }}</dt><dd>{{ x }}</dd></template></dl>
    <ul class="ntf-rules small" id="m-bkrestore-info" :hidden="Boolean(attente)">
      <li><b>Tout le contenu de cette passerelle est remplacé</b> : réglages, modules, comptes, personnes, historique. Rien n'est effacé : les données actuelles sont gardées sur la passerelle, dans le dossier <code>data/avant-restauration-…</code>.</li>
      <li>La passerelle redémarre (quelques secondes) et tous les postes sont déconnectés. On se reconnecte ensuite avec un compte de la sauvegarde.</li>
    </ul>
    <p class="small" id="m-bkrestore-wait" role="status" :hidden="!attente">{{ attente }}</p>
    <p class="form-err" :hidden="!eRest.erreur">{{ eRest.erreur }}</p>
    <div class="modal-a" :hidden="Boolean(attente)"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(eRest.attente)">{{ eRest.attente || 'Restaurer et redémarrer' }}</button></div>
  </form>
</template>
