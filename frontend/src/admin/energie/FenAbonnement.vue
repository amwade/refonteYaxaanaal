<!-- Abonnement repris de la facture : puissance souscrite, heures de pointe, prix, seuil d'alerte -->
<script setup>
import { ref } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { chargerCompteurs } from './compteurs.js';

const form = ref(null), m = ref(null);
const envoi = useEnvoi('abonnement');
const CHAMPS = ['subscribedKw', 'peakStart', 'peakEnd', 'peakPrice', 'offPrice', 'fixedPerKw', 'alertPct', 'pfMin', 'imbalanceMaxPct'];
const rouvrir = () => { for (const [k, v] of [['peakStart', '19:00'], ['peakEnd', '23:00']]) form.value.elements.namedItem(k).value = v; };
useFenetre('abonnement', (ctx) => {
  m.value = ctx;
  for (const k of CHAMPS) form.value.elements.namedItem(k).value = ctx?.contract[k] ?? '';
});
const envoyer = () => envoi.envoyer('Enregistrement…', async () => {
  await post(`/meters/${enc(m.value.id)}/contract`, Object.fromEntries(new FormData(form.value)));
  closeModal(); toast('Abonnement enregistré');
  await chargerCompteurs();
});
</script>

<template>
  <form class="modal" id="m-abonnement" ref="form" :hidden="fenetre.nom !== 'abonnement'" @submit.prevent="envoyer">
    <h3>Abonnement</h3>
    <p class="muted small">Recopiez ces valeurs d'une facture Senelec du site. Un champ vide reste « non renseigné ».</p>
    <div class="form-grid">
      <label>Puissance souscrite (kW)<input name="subscribedKw" inputmode="decimal" autocomplete="off"></label>
      <label>Alerte à partir de (%)<input name="alertPct" type="number" min="50" max="100" step="1"></label>
      <label>Début des heures de pointe<input name="peakStart" type="time" required></label>
      <label>Fin des heures de pointe<input name="peakEnd" type="time" required></label>
      <label>Prix du kWh en pointe (FCFA)<input name="peakPrice" inputmode="decimal" autocomplete="off"></label>
      <label>Prix du kWh hors pointe (FCFA)<input name="offPrice" inputmode="decimal" autocomplete="off"></label>
      <label>Prime fixe (FCFA par kW et par mois)<input name="fixedPerKw" inputmode="decimal" autocomplete="off"></label>
      <label>Facteur de puissance minimal<input name="pfMin" inputmode="decimal" autocomplete="off" placeholder="non réglé"></label>
      <label>Déséquilibre maximal des courants (%)<input name="imbalanceMaxPct" inputmode="decimal" autocomplete="off" placeholder="non réglé"></label>
    </div>
    <p class="hint">Heures de pointe de la grille Senelec approuvée par la CRSE (décision n° 2025-140, applicable le 1er janvier 2026) : 19 h à 23 h, tous les jours, pour les catégories à pointe (grande puissance, moyenne et haute tension). Modifiez-les si votre contrat dit autre chose. <button type="button" class="btn-link" @click="rouvrir">Rétablir 19:00 à 23:00</button></p>
    <p class="hint">Facteur de puissance et déséquilibre : laissez vide si vous n'avez pas de seuil. Sans seuil, l'écran affiche la valeur seule, sans jugement.</p>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || 'Enregistrer' }}</button></div>
  </form>
</template>
