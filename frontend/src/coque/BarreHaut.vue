<!-- Barre du haut (topbar) : site, état, cloche, profil. Connect Home n'a pas de menu latéral : le logo est ici, les menus dessous -->
<script setup>
import { computed } from 'vue';
import Ico from '../ui/Ico.vue';
import MenuPrincipal from './MenuPrincipal.vue';
import { ouvrir } from '../ui/fenetres.js';
import { S } from '../etat/magasin.js';
import { nbAlertes } from '../etat/donnees.js';
import { NIVEAUX, compteDistant, niveau } from '../etat/session.js';
import { choisirSite, iconeSite, site, siteId, sites, sousTitreSite } from '../etat/site.js';
import { SANS_BATIMENT, batimentChoisi, batiments, choisirBatiment, sansBatiment } from '../etat/equipements.js';
import { liaison } from './liaison.js';
import { ui } from './interface.js';
import { aller, page, visible } from './navigation.js';

const horsLigne = computed(() => S.gw === 'down' || liaison.value === 'coupee');
const etat = computed(() => (S.gw === 'down' ? 'Passerelle injoignable' : liaison.value === 'coupee' ? 'Mode local' : 'Système en ligne'));
// Choix du bâtiment là où il agit, et seulement si le site en a plusieurs (sinon la barre reste celle de la maquette)
const choixBatiment = computed(() => !compteDistant.value && ['dashboard', 'devices'].includes(page.value) && batiments.value.length + (sansBatiment.value ? 1 : 0) > 1);
function changer(e) { choisirSite(e.target.value); aller('dashboard'); }
</script>

<template>
  <header class="topbar">
    <div class="site-picker"><div v-if="ui === 'home'" class="logo"><img src="/img/logo-160.png" alt="Yaxaanaal" width="34" height="34"></div><div class="site-icon"><Ico :n="iconeSite(site)" :s="19" /></div>
      <div><select v-if="!compteDistant" id="site-select" aria-label="Site" :value="siteId" @change="changer"><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option></select><b v-else>Autres passerelles</b><select v-if="choixBatiment" class="site-bat" aria-label="Bâtiment" :value="batimentChoisi" @change="choisirBatiment($event.target.value)"><option value="">Tous les bâtiments</option><option v-for="b in batiments" :key="b" :value="b">{{ b }}</option><option v-if="sansBatiment" :value="SANS_BATIMENT">Sans bâtiment</option></select><small v-else-if="sousTitreSite(site)">{{ sousTitreSite(site) }}</small></div></div>
    <div class="top-right">
      <span class="status" role="status"><span class="dot" :class="{ off: horsLigne }"></span>{{ etat }}</span>
      <button v-if="visible('notifications')" type="button" class="icon-btn" :aria-label="nbAlertes ? `Alertes : ${nbAlertes} à traiter` : 'Alertes'" @click="aller('notifications')"><Ico n="bell" :s="18" /><span v-if="nbAlertes" class="count">{{ nbAlertes > 99 ? '99+' : nbAlertes }}</span></button>
      <button type="button" class="btn profile" aria-haspopup="dialog" @click="ouvrir('profil')"><Ico n="settings" :s="15" />{{ NIVEAUX[niveau] }} ▾</button>
    </div>
  </header>
  <nav v-if="ui === 'home'" class="home-nav" aria-label="Navigation principale"><MenuPrincipal /></nav>
</template>
