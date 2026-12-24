<!-- Cadre des trois interfaces (fonction render) : menu, barre du haut, chemin et sections, page affichée. Commun à la supervision et à
     l'espace client ; chaque application donne ses pages (props) et ses fenêtres (ui/fenetres.js). -->
<script setup>
import { computed, onMounted } from 'vue';
import BarreHaut from './BarreHaut.vue';
import BarreInterfaces from './BarreInterfaces.vue';
import BarreLaterale from './BarreLaterale.vue';
import Dialogue from './Dialogue.vue';
import SousMenu from './SousMenu.vue';
import Ico from '../ui/Ico.vue';
import Etat from '../ui/Etat.vue';
import { hhmm } from '../commun/outils.js';
import { SUPERVISION } from '../etat/api.js';
import { S, demarrer, rafraichir } from '../etat/donnees.js';
import { NIVEAUX, compteDistant, niveau, session, suivreActivite } from '../etat/session.js';
import { siteId } from '../etat/site.js';
import { liaison, suivreLiaison } from './liaison.js';
import { ui } from './interface.js';
import { demarrerNavigation, page } from './navigation.js';

const p = defineProps({ pages: { type: Object, required: true } });
const Page = computed(() => p.pages[page.value] || null);
suivreLiaison();
onMounted(async () => { suivreActivite(); await demarrer(); demarrerNavigation(); });

const contexte = computed(() => (!SUPERVISION ? `Espace client · ${NIVEAUX[niveau.value].toLowerCase()}` : niveau.value ? 'Supervision · commandes autorisées' : 'Supervision · lecture seule'));
const pret = computed(() => page.value && (S.lu || compteDistant.value));
const releve = computed(() => (S.gw === 'down' ? '' : S.recuA ? `Dernier relevé à ${hhmm(S.recuA)}, actualisé toutes les ${S.cfg.pollIntervalSeconds || 10} s.` : ''));
</script>

<template>
  <BarreInterfaces />
  <div class="shell" :class="[ui, { fige: S.gw === 'down' }]">
    <BarreLaterale v-if="ui !== 'home'" />
    <div class="area">
      <BarreHaut />
      <main class="main">
        <div v-if="S.gw === 'down'" class="offline-banner" role="alert"><Ico n="wifi" /><span><b>La passerelle ne répond pas.</b> {{ S.recuA ? `Valeurs reçues à ${hhmm(S.recuA)}, elles ont pu changer.` : 'Aucune valeur reçue.' }} Nouvel essai toutes les 5 s.</span><span class="banniere-actions"><button type="button" class="btn" @click="rafraichir()">Réessayer</button></span></div>
        <div v-else-if="liaison === 'coupee'" class="offline-banner" role="status"><Ico n="wifi" /><span>Mode local : la console centrale est injoignable. Les commandes locales restent utilisables.</span></div>
        <div class="context-line"><span><Ico n="shield" :s="15" />{{ contexte }}</span>
          <a v-if="SUPERVISION" class="lien-contexte" :href="session.me ? '/admin/' : '/connexion'">{{ session.me ? 'Ouvrir l’espace client' : 'Se connecter' }}</a><a v-else-if="!compteDistant" class="lien-contexte" href="/" target="_blank" rel="noopener">Ouvrir la supervision</a></div>
        <SousMenu />
        <component :is="Page" v-if="pret && Page" :key="`${page}|${siteId}`" />
        <Etat v-else :charge="S.gw !== 'down'" attente="Lecture de la passerelle…">Aucune valeur reçue de la passerelle.</Etat>
        <p class="notice">{{ releve }}</p>
      </main>
    </div>
  </div>
  <Dialogue />
</template>
