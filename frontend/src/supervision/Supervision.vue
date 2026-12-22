<!-- Supervision en consultation (piste 4) : mêmes éléments, classes et identifiants que l'ancienne page -->
<script setup>
import { computed, onMounted, ref } from 'vue';
import Icone from '../commun/Icone.vue';
import Menu from './Menu.vue';
import EnTete from './EnTete.vue';
import Alertes from './Alertes.vue';
import TableauDeBord from './TableauDeBord.vue';
import Domotique from './Domotique.vue';
import Cameras from './Cameras.vue';
import Alarme from './Alarme.vue';
import Acces from './Acces.vue';
import Fenetres from './Fenetres.vue';
import { message, suivreActivite } from '../commun/session.js';
import { closeModal, fenetre, aLaFermeture } from '../commun/fenetres.js';
import { hhmm } from '../commun/outils.js';
import { preparerGraphiques } from './graphiques.js';
import { S, demarrer, go, openAlerts, placePop, refresh } from './etat.js';

// Téléphone : la barre du bas n'a de place que pour les pages ; le pied du menu descend en bas de la page
const etroit = matchMedia('(max-width: 860px)');
const telephone = ref(etroit.matches);
etroit.addEventListener('change', () => (telephone.value = etroit.matches));

const horsService = computed(() => {
  const at = S.lastOk ? hhmm(S.lastOk) : null;
  return at ? `Valeurs reçues à ${at}, elles ont pu changer. Nouvel essai toutes les 5 s.` : "Aucune valeur reçue pour l'instant. Nouvel essai toutes les 5 s.";
});

onMounted(() => {
  preparerGraphiques();
  suivreActivite();
  aLaFermeture(() => (S.view = null));
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));
  window.addEventListener('resize', () => { if (S.alertesOuvertes) placePop(); });
  // clic en dehors de la fenêtre À traiter (menu, autre page…) : elle se ferme ; un lien suit son cours
  document.addEventListener('click', (e) => {
    if (S.alertesOuvertes && !e.target.closest('#alerts-pop') && !e.target.closest('#bell')) openAlerts(false);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (fenetre.nom) closeModal(); else if (S.alertesOuvertes) openAlerts(false);
  });
  demarrer();
});
</script>

<template>
  <div class="shell">
    <Menu :telephone="telephone" />
    <main class="main">
      <EnTete />
      <!-- Passerelle injoignable : dernières valeurs gardées, grisées (html.is-stale) -->
      <div class="gw-down" id="gw-down" role="alert" :hidden="S.gw !== 'down'">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/></svg>
        <div class="grow"><b>La passerelle ne répond pas.</b><p class="muted" id="gw-down-t">{{ S.gw === 'init' ? '' : horsService }}</p></div>
        <button type="button" class="btn-ghost" id="gw-retry" @click="refresh(true)">Réessayer maintenant</button>
      </div>
      <Alertes />
      <TableauDeBord />
      <Domotique />
      <Cameras />
      <Alarme />
      <Acces />
      <footer class="m-foot" id="m-foot" aria-label="État de la passerelle et réglages du poste" :hidden="!telephone"></footer>
    </main>
  </div>
  <Fenetres />
  <div class="toast" id="toast" role="status" :hidden="!message.visible">{{ message.texte }}</div>
</template>
