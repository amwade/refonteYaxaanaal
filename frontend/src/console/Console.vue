<!-- Console de l'éditeur : coque de la maquette (menu, barre du haut, titre, page), fenêtre unique et message en bas d'écran -->
<script setup>
import { computed, nextTick, onMounted } from 'vue';
import Ico from '../ui/Ico.vue';
import { SECTIONS, aller, charger, demarrer, etat, ouvrir } from './etat.js';
import { api } from './api.js';
import { montant } from './format.js';
import Fenetre from './Fenetre.vue';
import VueGlobale from './sections/VueGlobale.vue';
import Clients from './sections/Clients.vue';
import Offres from './sections/Offres.vue';
import TableauFactures from './sections/TableauFactures.vue';
import Paiements from './sections/Paiements.vue';
import Infrastructure from './sections/Infrastructure.vue';
import Support from './sections/Support.vue';
import Journal from './sections/Journal.vue';

const GROUPES = { 0: 'Pilotage', 1: 'Gestion commerciale', 6: 'Exploitation' };
const PAGES = [VueGlobale, Clients, Offres, Clients, TableauFactures, Paiements, Infrastructure, Support, Journal];
const AJOUTS = { 0: ['Ajouter un client', 'compte'], 1: ['Ajouter un client', 'compte'], 4: ['Créer une facture', 'nouvelle-facture'], 7: ['Nouveau ticket', 'ticket'] };
const descriptions = computed(() => ['Activité commerciale et disponibilité des sites', 'Comptes et parcs des clients', 'Grille tarifaire et quotas, en FCFA', 'Formules, essais et renouvellements', 'Factures des abonnements Yaxaanaal',
  `Règlements reçus · total ${montant(etat.donnees?.summary.received || 0)}`, 'Disponibilité des passerelles et utilisation des quotas', 'Suivi des demandes des clients', 'Historique des actions sur la console']);
const etats = computed(() => (etat.page === 4 ? ['En attente', 'En retard', 'Payée'] : ['Actif', 'Essai', 'Suspendu']));
const initiales = computed(() => (etat.moi?.name || 'Super admin').split(/\s+/).map((m) => m[0]).slice(0, 2).join('').toUpperCase());
const titre = computed(() => SECTIONS[etat.page][0]);

async function ouvrirMenu() { etat.menu = true; await nextTick(); document.querySelector('#menu .active')?.focus(); }
async function deconnecter() {
  try { await api('POST', '/auth/logout', {}, { rester: true }); } catch { /* session déjà finie, ou console injoignable : la page de connexion le dira */ }
  location.replace('/connexion');
}
onMounted(demarrer);
</script>

<template>
  <div class="shell business">
    <aside class="sidebar" :class="{ open: etat.menu }">
      <div class="logo"><img alt="" src="/logo.png"><div><strong>Yaxaanaal</strong><small>CONSOLE SAAS</small></div></div>
      <nav id="menu" aria-label="Sections"><template v-for="([nom, icone], i) in SECTIONS" :key="nom"><div v-if="GROUPES[i]" class="nav-label">{{ GROUPES[i] }}</div><button type="button" class="nav-btn" :class="{ active: i === etat.page }" :aria-current="i === etat.page ? 'page' : undefined" @click="aller(i)"><Ico :n="icone" :s="19" />{{ nom }}</button></template></nav>
      <div class="sidebar-bottom"><span class="tag">{{ etat.moi ? `Super admin · ${etat.moi.name}` : 'Super admin' }}</span><button type="button" class="nav-btn" @click="deconnecter"><Ico n="door" /> Se déconnecter</button></div>
    </aside>
    <div class="area">
      <header class="topbar">
        <div class="identity"><button type="button" class="icon-btn mobile" aria-label="Ouvrir le menu" aria-controls="menu" :aria-expanded="etat.menu" @click="ouvrirMenu"><Ico n="grid" /></button><b>Supervision globale</b><span class="small">/ Tous les clients</span></div>
        <button type="button" class="identity" aria-label="Super admin : ouvrir mon compte" @click="ouvrir('mon-compte')"><span class="pill good">Super admin</span><span class="avatar">{{ initiales }}</span></button>
      </header>
      <main class="main">
        <div class="head">
          <div><h1>{{ titre }}</h1><p>{{ descriptions[etat.page] }}</p></div>
          <button v-if="AJOUTS[etat.page]" type="button" class="btn primary" :disabled="!etat.donnees" @click="ouvrir(AJOUTS[etat.page][1])"><Ico v-if="etat.page" n="plus" :s="17" />{{ AJOUTS[etat.page][0] }}</button>
        </div>
        <div v-if="etat.panne" class="offline-banner" role="alert"><Ico n="warning" /><span>{{ etat.erreur }} Les valeurs affichées sont les dernières reçues.</span><button type="button" class="link" @click="charger">Réessayer</button></div>
        <section v-if="!etat.donnees" class="panel"><div id="rows"><div class="empty" :role="etat.erreur ? 'alert' : 'status'">{{ etat.erreur || 'Lecture des données de la console…' }}<br v-if="etat.erreur"><button v-if="etat.erreur" type="button" class="btn" @click="charger">Réessayer</button></div></div></section>
        <VueGlobale v-else-if="etat.page === 0" />
        <section v-else class="panel">
          <div v-if="[1, 3, 4].includes(etat.page)" class="filterbar"><input id="search" v-model="etat.recherche" aria-label="Rechercher" placeholder="Rechercher…"><select id="filter" v-model="etat.filtre" aria-label="Filtrer par état"><option value="">Tous les états</option><option v-for="e in etats" :key="e">{{ e }}</option></select></div>
          <div id="rows"><component :is="PAGES[etat.page]" v-bind="etat.page === 3 ? { abonnements: true } : {}" /></div>
        </section>
        <p class="notice">Les paiements sont saisis à la main : la console ne débite aucun compte et n’envoie aucune facture.</p>
      </main>
    </div>
  </div>
  <div v-if="etat.menu" class="shade" @click="etat.menu = false"></div>
  <Teleport to="body">
    <Fenetre />
    <div id="toast" role="status" :class="{ visible: etat.messageVu }">{{ etat.message }}</div>
  </Teleport>
</template>
