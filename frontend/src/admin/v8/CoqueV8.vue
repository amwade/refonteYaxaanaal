<!-- Coque de la refonte V8 (Yaxaanaal_V8/reference) : menu latéral (Nexus, Control Center) ou barre horizontale (Connect Home),
     barre du haut (site, état, alertes, profil), chemin et sous-menus du module, puis les pages existantes. -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { S, alertesTexte, sousTitre } from '../etat.js';
import { habillage } from '../../commun/habillage.js';
import { LS, lsMulti, lsName, lsPick, lsSites } from '../parametres/sites-locaux.js';
import Entete from '../coquille/Entete.vue';
import IconeV8 from './IconeV8.vue';
import ProfilV8 from './ProfilV8.vue';
import { MENUS, SOUS, libelle, menuVisible, nav, ouvrir, parent, premiere, sousVisible, suivre } from './nav.js';

const menus = computed(() => MENUS.filter(([id]) => menuVisible(id, habillage.ui)));
const actif = computed(() => parent(nav.sous));
const module = computed(() => MENUS.find((m) => m[0] === actif.value));
const sous = computed(() => (SOUS[actif.value] || []).filter((x) => sousVisible(x)));
const etat = computed(() => (S.gw === 'down' ? 'Passerelle injoignable' : S.gw === 'up' ? 'Système en ligne' : 'Connexion…'));
const choisirMenu = (id) => { const x = premiere(id); if (x) ouvrir(x[0]); };
const versAlertes = () => ouvrir('notifications');
const choisirSite = (e) => lsPick(e.target.value);
// Titre de la page : la section choisie ; « Vue d’ensemble » prend le nom du module, comme la maquette
const titre = computed(() => { const l = libelle(nav.sous); return l === 'Vue d’ensemble' ? module.value[2] : l; });
const adresse = computed(() => S.cfg.address || '');

// La section suit la page affichée (lien d'un autre écran, adresse saisie, retour arrière)
watch(() => S.page, (p) => suivre(p), { immediate: true });
// Connect Home : l'Administration n'est pas dans le menu ; une page d'administration reste ouverte par le profil
const profil = ref(false);
const fermer = (e) => { if (profil.value && !e.target.closest('.x-profile-w')) profil.value = false; };
onMounted(() => document.addEventListener('click', fermer));
onBeforeUnmount(() => document.removeEventListener('click', fermer));
</script>

<template>
  <div class="x-shell" :class="habillage.ui">
    <aside v-if="habillage.ui !== 'home'" class="x-sidebar">
      <div class="x-logo"><img src="/img/mark-40.png" srcset="/img/mark-80.png 2x, /img/mark-120.png 3x" width="34" height="34" alt=""><div><strong>Yaxaanaal</strong><small>Back-office</small></div></div>
      <nav aria-label="Navigation">
        <div class="x-nav-label">Supervision</div>
        <button v-for="[id, ic, l] in menus" :key="id" type="button" class="x-nav-btn" :class="{ active: actif === id }" :aria-current="actif === id ? 'page' : undefined" @click="choisirMenu(id)"><IconeV8 :n="ic" :s="18" /><span>{{ l }}</span></button>
      </nav>
      <div class="x-sidebar-bottom">
        <div class="x-edge-card"><div class="x-edge-top"><span class="x-dot" :class="{ off: S.gw !== 'up' }"></span>{{ S.gw === 'up' ? 'Passerelle en ligne' : S.gw === 'down' ? 'Passerelle injoignable' : 'Connexion…' }}</div><span class="num">{{ S.gw === 'up' ? alertesTexte(S.alerts.length) : '' }}</span></div>
      </div>
    </aside>
    <div class="x-area">
      <header class="x-topbar">
        <div class="x-site-picker">
          <img class="x-home-logo" :class="{ 'x-logo-mobile': habillage.ui !== 'home' }" src="/img/mark-40.png" srcset="/img/mark-80.png 2x, /img/mark-120.png 3x" width="34" height="34" alt="Yaxaanaal">
          <div class="x-site-icon"><IconeV8 :n="habillage.ui === 'home' ? 'home' : 'building'" :s="19" /></div>
          <div>
            <select v-if="lsMulti()" aria-label="Site" :value="LS.site" @change="choisirSite"><option v-for="x in lsSites()" :key="x.id" :value="x.id">{{ x.name }}</option></select>
            <strong v-else class="x-site-name">{{ lsName(LS.site) }}</strong>
            <small v-if="adresse">{{ adresse }}</small>
          </div>
        </div>
        <div class="x-top-right">
          <span class="x-status"><span class="x-dot" :class="{ off: S.gw !== 'up' }"></span>{{ etat }}</span>
          <button type="button" class="x-icon-btn" :aria-label="S.alerts.length ? alertesTexte(S.alerts.length) : 'Alertes : aucune alerte'" @click="versAlertes"><IconeV8 n="bell" :s="18" /><span v-if="S.alerts.length" class="x-count num">{{ S.alerts.length > 99 ? '99+' : S.alerts.length }}</span></button>
          <ProfilV8 v-model:ouvert="profil" />
        </div>
      </header>
      <nav v-if="habillage.ui === 'home'" class="x-home-nav" aria-label="Navigation principale">
        <button v-for="[id, ic, l] in menus" :key="id" type="button" class="x-nav-btn" :class="{ active: actif === id }" :aria-current="actif === id ? 'page' : undefined" @click="choisirMenu(id)"><IconeV8 :n="ic" :s="18" /><span>{{ l }}</span></button>
      </nav>
      <main class="x-main main">
        <div v-if="sous.length > 1 || (sous.length && sous[0][0] !== actif)" class="x-module-nav">
          <div class="x-module-path"><IconeV8 :n="module[1]" :s="17" /><span>{{ module[2] }}</span><span class="x-module-path-divider">/</span><b>{{ libelle(nav.sous) }}</b></div>
          <nav class="x-subnav" :aria-label="`Sections ${module[2]}`">
            <template v-for="x in sous" :key="x[0]">
              <button v-if="x[2]" type="button" class="x-subnav-btn" :class="{ selected: nav.sous === x[0] }" :aria-current="nav.sous === x[0] ? 'page' : undefined" @click="ouvrir(x[0])">{{ x[1] }}</button>
              <span v-else class="x-subnav-btn x-projet" aria-disabled="true" title="Aucun service : projet à spécifier">{{ x[1] }}</span>
            </template>
          </nav>
        </div>
        <div v-if="S.page !== 'overview'" class="x-head"><div><h1>{{ titre }}</h1><p>{{ S.ouvert ? sousTitre(false) : '' }}</p></div><Entete /></div>
        <slot />
      </main>
    </div>
  </div>
</template>
