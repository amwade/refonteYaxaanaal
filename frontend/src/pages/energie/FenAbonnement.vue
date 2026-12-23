<!-- Abonnement du compteur, recopié d'une facture : puissance souscrite, heures de pointe, prix, seuils. Un champ vide reste « non renseigné ». -->
<script setup>
import { reactive } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { monnaie } from '../../etat/site.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const m = S.tous.meters.find((x) => x.id === p.ctx.id), c = m?.contract || {};
const f = reactive(Object.fromEntries(['subscribedKw', 'alertPct', 'peakStart', 'peakEnd', 'peakPrice', 'offPrice', 'fixedPerKw', 'pfMin', 'imbalanceMaxPct'].map((k) => [k, c[k] == null ? '' : String(c[k])])));
async function envoyer() {
  await post(`/meters/${enc(p.ctx.id)}/contract`, { ...f });
  await Promise.all([rafraichir(), relire(`/meters/${enc(p.ctx.id)}`)]);
  toast('Abonnement enregistré');
}
</script>

<template>
  <FormFenetre titre="Abonnement du compteur" texte="Recopiez ces valeurs d'une facture Senelec du site. Un champ vide reste « non renseigné »." large :envoyer="envoyer">
    <div class="champs">
      <Champ v-slot="{ id }" libelle="Puissance souscrite (kW)"><input :id="id" v-model.trim="f.subscribedKw" name="subscribedKw" inputmode="decimal" autocomplete="off" autofocus></Champ>
      <Champ v-slot="{ id }" libelle="Alerte à partir de (%)"><input :id="id" v-model.trim="f.alertPct" name="alertPct" inputmode="numeric" autocomplete="off" placeholder="90"></Champ>
      <Champ v-slot="{ id }" libelle="Début des heures de pointe"><input :id="id" v-model="f.peakStart" name="peakStart" type="time" required></Champ>
      <Champ v-slot="{ id }" libelle="Fin des heures de pointe"><input :id="id" v-model="f.peakEnd" name="peakEnd" type="time" required></Champ>
      <Champ v-slot="{ id }" :libelle="`Prix du kWh en pointe (${monnaie})`"><input :id="id" v-model.trim="f.peakPrice" name="peakPrice" inputmode="decimal" autocomplete="off"></Champ>
      <Champ v-slot="{ id }" :libelle="`Prix du kWh hors pointe (${monnaie})`"><input :id="id" v-model.trim="f.offPrice" name="offPrice" inputmode="decimal" autocomplete="off"></Champ>
      <Champ v-slot="{ id }" :libelle="`Prime fixe (${monnaie} par kW et par mois)`"><input :id="id" v-model.trim="f.fixedPerKw" name="fixedPerKw" inputmode="decimal" autocomplete="off"></Champ>
      <Champ v-slot="{ id }" libelle="Facteur de puissance minimal"><input :id="id" v-model.trim="f.pfMin" name="pfMin" inputmode="decimal" autocomplete="off" placeholder="non réglé"></Champ>
      <Champ v-slot="{ id }" libelle="Déséquilibre maximal des courants (%)"><input :id="id" v-model.trim="f.imbalanceMaxPct" name="imbalanceMaxPct" inputmode="decimal" autocomplete="off" placeholder="non réglé"></Champ>
    </div>
    <p class="aide">Heures de pointe de la grille Senelec approuvée par la CRSE (décision n° 2025-140, applicable le 1er janvier 2026) : 19 h à 23 h, tous les jours, pour les catégories à pointe (grande puissance, moyenne et haute tension). Modifiez-les si votre contrat dit autre chose.</p>
    <Bouton ico="clock" @click="Object.assign(f, { peakStart: '19:00', peakEnd: '23:00' })">Rétablir 19 h à 23 h</Bouton>
    <p class="aide">Facteur de puissance et déséquilibre : sans seuil, l'écran affiche la valeur seule, sans jugement.</p>
  </FormFenetre>
</template>
