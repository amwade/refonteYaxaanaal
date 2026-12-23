<!-- Restaurer une sauvegarde : le fichier et sa phrase, le résumé à confirmer, puis l'attente du redémarrage -->
<script setup>
import { computed, onScopeDispose, ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import { api, post } from '../../etat/api.js';
import { quitterPour } from '../../etat/session.js';
import { useGarde } from '../../ui/fenetres.js';
import { resume } from './sauvegarde.js';

const fichier = ref(null), phrase = ref(''), lue = ref(null), attente = ref('');
const lignes = computed(() => (lue.value ? resume(lue.value.summary) : []));
useGarde(() => !attente.value);
async function verifier() {
  const f = fichier.value.files[0];
  if (!f) throw new Error('Choisissez le fichier de sauvegarde (.yaxsave)');
  if (!phrase.value) throw new Error('Saisissez la phrase de sauvegarde');
  lue.value = await api('/backup/inspect', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': encodeURIComponent(phrase.value) }, body: f });
  phrase.value = '';
}
async function restaurer() {
  const { supervised } = await post('/backup/restore', { token: lue.value.token });
  attente.value = 'Sauvegarde déposée. La passerelle redémarre pour la poser : cette page se rouvrira sur la connexion dans quelques secondes.';
  attendre(supervised);
}
// La session est en mémoire : elle disparaît avec l'ancien processus, signe que la passerelle a redémarré
let suite = null;
onScopeDispose(() => clearTimeout(suite));
function attendre(supervised) {
  const debut = Date.now();
  const tour = async () => {
    try { const r = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' }), me = await r.json(); if (r.ok && !me.user) { quitterPour('/connexion?restauree=1'); return; } } catch { /* redémarrage en cours */ }
    if (Date.now() - debut > 60000) attente.value = supervised ? 'La passerelle tarde à redémarrer. Vérifiez son service (systemd ou pm2) sur place.' : 'La passerelle tarde à redémarrer. Relancez-la sur place : node server.js';
    suite = setTimeout(tour, 1500);
  };
  suite = setTimeout(tour, 1500);
}
</script>

<template>
  <Fenetre v-if="attente" titre="Restauration en cours"><p role="status">{{ attente }}</p></Fenetre>
  <FormFenetre v-else-if="lue" key="confirmer" reste danger titre="Restaurer cette sauvegarde ?" ok="Restaurer et redémarrer" attente="Restauration…" :envoyer="restaurer">
    <LigneReglage v-for="[t, x] in lignes" :key="t" :titre="t" :texte="x" />
    <p class="warn"><b>Tout le contenu de cette passerelle est remplacé</b> : réglages, modules, comptes, personnes, historique.</p>
    <p class="aide">Rien n'est effacé : les données actuelles sont gardées dans le dossier <code>data/avant-restauration-…</code>. La passerelle redémarre et tous les postes sont déconnectés. On se reconnecte ensuite avec un compte de la sauvegarde.</p>
  </FormFenetre>
  <FormFenetre v-else key="verifier" reste titre="Restaurer une sauvegarde" texte="Remplace tout le contenu de cette passerelle, puis la redémarre. Un résumé est affiché avant de confirmer. Sur une passerelle neuve, la restauration se fait aussi depuis la page de connexion, avant de créer un compte." ok="Vérifier la sauvegarde" attente="Vérification…" :envoyer="verifier">
    <Champ v-slot="{ id }" libelle="Fichier de sauvegarde (.yaxsave)"><input :id="id" ref="fichier" name="file" type="file" accept=".yaxsave"></Champ>
    <Champ v-slot="{ id }" libelle="Phrase de sauvegarde"><input :id="id" v-model="phrase" name="phrase" type="password" autocomplete="off" spellcheck="false" maxlength="200"></Champ>
  </FormFenetre>
</template>
