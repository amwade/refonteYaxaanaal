<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { cap1, nf } from '../../commun/outils.js';
import { S } from '../etat.js';
import { openModal } from '../ui.js';
import { ACC, accDate, accPlural, accTerm } from './acces.js';
import Avatar from './Avatar.vue';

const FILTRES = [['all', 'Toutes'], ['active', 'Actives'], ['suspended', 'Suspendues'], ['expired', 'Expirées ou à venir']];
const ETAT = { actif: 'on', suspendu: 'off', 'expiré': 'off', 'à venir': 'off' };
const q = computed(() => (S.page === 'access' ? S.search : ''));
const liste = computed(() => {
  const f = ACC.userFilter;
  return ACC.users.filter((u) => (f === 'all' || (f === 'active' ? u.state === 'actif' : f === 'suspended' ? u.state === 'suspendu' : u.state === 'expiré' || u.state === 'à venir'))
    && (!q.value || [u.name, u.id, u.department, u.card].join(' ').toLowerCase().includes(q.value)));
});
const nom = (id) => accTerm(id)?.name || id;
function envoi(u) {
  const ts = u.terminals.filter((t) => t.state !== 'none');
  const err = ts.filter((t) => t.state === 'error'), pend = ts.filter((t) => t.state === 'pending' || t.state === 'removing');
  if (err.length) return ['bad', accPlural(err.length, 'erreur'), err.map((t) => `${nom(t.id)} : ${t.error}`).join('\n')];
  if (pend.length) return ['on', 'envoi en cours', pend.map((t) => nom(t.id)).join(', ')];
  const ok = ts.filter((t) => t.state === 'ok').length;
  return ok ? ['', `à jour (${nf(ok)})`, ts.map((t) => nom(t.id)).join(', ')] : ['off', 'aucun terminal', ''];
}
const identifications = (u) => [
  [!!u.face, 'face', u.face ? 'Visage enregistré' : 'Pas de visage'],
  [u.fingers.length > 0, 'finger', u.fingers.length ? accPlural(u.fingers.length, 'empreinte') : 'Pas d’empreinte', u.fingers.length],
  [!!u.card, 'card', u.card ? `Badge ${u.card}` : 'Pas de badge'],
  [u.hasPin, 'key', u.hasPin ? 'Code personnel défini' : 'Pas de code personnel']];
const portes = (u) => (u.doors === 'all' ? 'Toutes' : u.doors.length ? u.doors.map((id) => accTerm(id)?.name).filter(Boolean).join(', ') : 'Aucune');
const validite = (u) => (u.validFrom || u.validTo ? `${u.validFrom ? `du ${accDate(u.validFrom)}` : ''}${u.validTo ? ` au ${accDate(u.validTo)}` : ''}`.trim() : 'Permanente');
const ouvrir = (u) => openModal('acc-user', { id: u.id });
</script>

<template>
  <div class="acc-panel stack-lg" id="acc-p-users" role="tabpanel" aria-labelledby="acc-tab-users" :hidden="ACC.tab !== 'users'">
    <div class="acc-bar">
      <div class="seg" role="group" aria-label="Filtrer les personnes">
        <button v-for="[k, l] in FILTRES" :key="k" type="button" :data-acc-uf="k" :aria-pressed="ACC.userFilter === k" @click="ACC.userFilter = k">{{ l }}</button>
      </div>
      <span class="grow"></span>
      <button type="button" class="btn-ghost" data-open="acc-user" @click="openModal('acc-user', {})"><Icone n="plus" />Ajouter une personne</button>
    </div>
    <div class="card">
      <div class="zone-wrap"><table class="zones acc-table acc-users">
        <thead><tr><th scope="col">Personne</th><th scope="col">Matricule</th><th scope="col">Badge</th><th scope="col">Identification</th><th scope="col">Portes</th><th scope="col">Validité</th><th scope="col">État</th><th scope="col">Terminaux</th></tr></thead>
        <tbody id="acc-u-body">
          <tr v-for="u in liste" :key="u.id" :data-acc-user="u.id" tabindex="0" @click="ouvrir(u)" @keydown.enter.prevent="ouvrir(u)" @keydown.space.prevent="ouvrir(u)">
            <td><div class="acc-who"><Avatar :u="u" /><div><b>{{ u.name }}</b><small>{{ u.department || '–' }}</small></div></div></td>
            <td class="num">{{ u.id }}</td>
            <td class="num">{{ u.card || '–' }}</td>
            <td><div class="idfs"><span v-for="[on, i, l, n] in identifications(u)" :key="i" class="idf" :class="{ on }" :title="l"><Icone :n="i" /><span v-if="n > 1" class="num">{{ nf(n) }}</span><span class="sr">{{ l }}</span></span></div></td>
            <td class="acc-doors-c">{{ portes(u) }}</td>
            <td class="num">{{ validite(u) }}</td>
            <td><span class="state" :class="ETAT[u.state] || 'off'">{{ cap1(u.state) }}</span></td>
            <td><span class="acc-sync" :class="envoi(u)[0]" :title="envoi(u)[2]">{{ envoi(u)[1] }}</span></td>
          </tr>
        </tbody>
      </table></div>
      <p class="muted small acc-empty" id="acc-u-empty" :hidden="!ACC.st || liste.length > 0">{{ ACC.users.length ? 'Aucune personne ne correspond.' : 'Aucune personne pour l’instant. Ajoutez-en une, ou importez celles déjà enregistrées dans un terminal (onglet Terminaux, « Importer ses utilisateurs »).' }}</p>
      <p class="hint acc-foot">Cliquez sur une personne pour modifier sa fiche, capturer son visage ou enregistrer ses empreintes.</p>
    </div>
  </div>
</template>
