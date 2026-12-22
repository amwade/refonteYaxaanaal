<!-- Réglages de la reconnaissance : marche, ce que chaque caméra doit repérer, alertes hors horaires, conservation -->
<script setup>
import { computed, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { can } from '../etat.js';
import { quand } from '../quand.js';
import { RECO } from './reco.js';

const COLONNES = [['personne', 'Personnes'], ['animal', 'Animaux'], ['vehicule', 'Véhicules'], ['plaque', 'Plaques']];
const erreur = ref(''), attente = ref(false);
const e = computed(() => RECO.etat);
const modifiable = computed(() => can('manage') && !attente.value);
const suivies = computed(() => (e.value?.cameras || []).filter((c) => Object.values(c.choix).some(Boolean)));
const rythme = computed(() => {
  const m = e.value?.moteur;
  if (!e.value?.actif || !m?.images) return '';
  return `Chaque caméra est regardée environ toutes les ${nf(Math.max(1, m.cycle / 1000), 1)} s ; une image est analysée en ${nf(m.ms / 1000, 2)} s.`;
});

async function regler(corps, message) {
  attente.value = true; erreur.value = '';
  try { RECO.etat = await post('/detection', corps); if (message) toast(message); }
  catch (x) { erreur.value = x.message; }
  attente.value = false;
}
const cocher = (c, genre, v) => regler({ cameras: { [c.id]: { ...c.choix, [genre]: v } } });
function colonne(genre) {
  const v = !e.value.cameras.every((c) => c.choix[genre]);
  regler({ cameras: Object.fromEntries(e.value.cameras.map((c) => [c.id, { ...c.choix, [genre]: v }])) });
}
</script>

<template>
  <div class="reco-bloc">
    <p v-if="!e" class="muted">Lecture des réglages…</p>
    <template v-else>
      <div class="card">
        <h2>Marche</h2>
        <template v-if="!e.moteur.installe">
          <p class="dev-note warn"><Icone n="warn" /><span>Le moteur de reconnaissance n'est pas installé sur cet ordinateur. Dans le Terminal, depuis le dossier du projet, tapez <code>bash backend/ia/installer.sh</code>, puis relancez la passerelle.</span></p>
        </template>
        <template v-else>
          <label class="check"><input type="checkbox" role="switch" :checked="e.actif" :disabled="!modifiable" @change="regler({ actif: $event.target.checked }, $event.target.checked ? 'Reconnaissance activée' : 'Reconnaissance arrêtée')">Reconnaissance activée</label>
          <p v-if="e.actif && !suivies.length" class="hint">Cochez au moins une case dans le tableau ci-dessous.</p>
          <p v-else-if="rythme" class="muted small num">{{ rythme }}</p>
          <p v-if="e.moteur.erreur" class="form-err" role="alert">Moteur : {{ e.moteur.erreur }}</p>
        </template>
        <p class="muted small">La reconnaissance tourne tant que cet ordinateur est allumé et sur le même réseau que les caméras. En veille, rien n'est vu.</p>
      </div>

      <div class="card">
        <h2>Ce que chaque caméra repère</h2>
        <p class="muted small">Plaques : seulement pour une caméra qui voit l'arrière ou l'avant des véhicules de près. Une plaque lue de loin ou de biais est fausse ou illisible.</p>
        <p v-if="!e.cameras.length" class="hint">Aucune caméra.</p>
        <div v-else class="reco-table">
          <table>
            <thead>
              <tr><th scope="col">Caméra</th><th v-for="[g, l] in COLONNES" :key="g" scope="col"><button type="button" class="btn-link" :disabled="!modifiable" :title="`Tout cocher ou décocher : ${l}`" @click="colonne(g)">{{ l }}</button></th></tr>
            </thead>
            <tbody>
              <tr v-for="c in e.cameras" :key="c.id">
                <th scope="row">
                  {{ c.name }}
                  <small v-if="!c.image" class="state warn">Sans image fixe</small>
                  <small v-else-if="c.erreur" class="state bad">{{ c.erreur }}</small>
                  <small v-else-if="c.online === false" class="state off">Hors ligne</small>
                  <small v-else-if="c.derniere && e.actif" class="muted num">vue {{ quand(c.derniere) }}</small>
                </th>
                <td v-for="[g, l] in COLONNES" :key="g"><label><input type="checkbox" :checked="c.choix[g]" :disabled="!modifiable || !c.image" :aria-label="`${l}, ${c.name}`" @change="cocher(c, g, $event.target.checked)"></label></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2>Alertes hors horaires</h2>
        <p class="muted small">En dehors des horaires du site, envoyées aux destinataires des alertes de vidéosurveillance.</p>
        <label class="check"><input type="checkbox" :checked="e.alertes.personne" :disabled="!modifiable" @change="regler({ alertes: { personne: $event.target.checked } })">Une personne est vue</label>
        <label class="check"><input type="checkbox" :checked="e.alertes.animal" :disabled="!modifiable" @change="regler({ alertes: { animal: $event.target.checked } })">Un animal est vu</label>
        <label class="check"><input type="checkbox" :checked="e.alertes.inconnu" :disabled="!modifiable" @change="regler({ alertes: { inconnu: $event.target.checked } })">Une plaque non enregistrée est lue</label>
        <p v-if="!e.envoi" class="hint">L'envoi des alertes est désactivé : réglez-le dans la page Envoi des alertes.</p>
      </div>

      <div class="card">
        <h2>Conservation</h2>
        <label class="reco-jours">Garder les détections et leurs images pendant
          <select :value="e.joursGardes" :disabled="!modifiable" @change="regler({ joursGardes: Number($event.target.value) }, 'Durée de conservation enregistrée')">
            <option v-for="n in [...new Set([1, 7, 15, 30, 60, 90, e.joursGardes])].sort((a, b) => a - b)" :key="n" :value="n">{{ n }} {{ n > 1 ? 'jours' : 'jour' }}</option>
          </select>
        </label>
        <p class="muted small">Les images de personnes et les plaques sont des données personnelles. Avant un usage réel, déclarez le traitement à la CDP (loi n° 2008-12) et affichez que le site est filmé.</p>
      </div>
      <p class="form-err" :hidden="!erreur" role="alert">{{ erreur }}</p>
    </template>
  </div>
</template>
