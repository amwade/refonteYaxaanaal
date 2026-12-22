<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { PAGES, S, SEARCH, alertesTexte, boutonAjout, sousTitre } from '../etat.js';
import { openModal } from '../ui.js';
import { accOpen } from '../acces/acces.js';
import { menu, openSheet } from './chrome.js';
import { useTheme } from '../../supervision/theme.js';

const { libelle, icone, basculer } = useTheme();
const ajout = computed(() => boutonAjout());
const invite = computed(() => SEARCH[S.page] || '');
const etat = computed(() => (S.gw === 'down' ? 'Passerelle injoignable' : S.gw === 'up' ? `Passerelle en ligne · ${S.alerts.length ? alertesTexte(S.alerts.length) : 'aucune alerte'}` : ''));
const ajouter = (nom) => (nom.startsWith('acc-') ? accOpen(nom) : openModal(nom));
const chercher = (e) => (S.search = e.target.value.trim().toLowerCase());
</script>

<template>
  <header class="top">
    <img class="top-mark" src="/img/mark-40.png" srcset="/img/mark-80.png 2x, /img/mark-120.png 3x" width="32" height="32" alt="">
    <div class="top-t">
      <h1 id="title">{{ PAGES[S.page] }}</h1>
      <div class="top-sub"><p id="subtitle" class="muted">{{ S.ouvert ? sousTitre(menu.rail) : '' }}</p><p class="muted top-gw" id="top-gw"><template v-if="etat"><span class="dot" :class="S.gw === 'up' ? 'ok' : 'bad'"></span><span>{{ etat }}</span></template></p></div>
    </div>
    <button type="button" class="mm-open" id="mm-open" aria-haspopup="dialog" :aria-expanded="menu.feuille" aria-controls="mm" @click="openSheet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>Menu</button>
    <div class="slot" id="t-site"></div>
    <div class="slot" id="t-front"></div>
    <label class="search" id="search-box" :hidden="!invite"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <span class="sr">{{ invite || 'Rechercher' }}</span><input id="search" type="search" :placeholder="invite" @input="chercher"></label>
    <button type="button" class="btn-primary" id="top-add" :data-open="ajout?.[0]" :hidden="!ajout" @click="ajout && ajouter(ajout[0])"><Icone n="plus" />{{ ajout?.[1] || 'Ajouter' }}</button>
    <button type="button" class="icon-btn top-theme" data-theme-toggle :aria-label="libelle" :title="libelle" @click="basculer"><Icone :n="icone" /></button>
  </header>
</template>
