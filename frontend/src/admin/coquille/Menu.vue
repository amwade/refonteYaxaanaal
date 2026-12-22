<!-- Menu latéral : marque, pages, puis les blocs rangés dans leurs cases par chrome.js -->
<script setup>
import { computed } from 'vue';
import Icone from '../../commun/Icone.vue';
import { useTheme } from '../../supervision/theme.js';
import { S } from '../etat.js';
import BlocSite from '../sites/BlocSite.vue';
import BlocPasserelle from './BlocPasserelle.vue';
import BlocCompte from './BlocCompte.vue';
import { LIENS } from './liens.js';
import { MENU_V8, ICONE_V8 } from './menu-v8.js';
import { habillage, INTERFACES, choisirInterface } from '../../commun/habillage.js';
import { can } from '../../commun/session.js';
import { basculerMenu, hideTip, menu, openMePop, closeMePop, showTip } from './chrome.js';

const { libelle, icone, basculer } = useTheme();
const repli = computed(() => (menu.deplie ? 'Replier le menu' : 'Déplier le menu'));
const compte = computed(() => (S.me ? `Mon compte : ${S.me.user.name}, ${(S.me.user.roleLabel || 'compte').toLowerCase()}` : 'Mon compte'));
const groupe = (p) => (p === 'overview' ? ['Gestion', undefined] : p === 'reports' ? ['Administration', 'manage'] : null);
const dessin = (page) => LIENS.find((l) => l[0] === page)?.[4] || '';
// Plusieurs entrées partagent une page : seule la première est marquée comme affichée
const actifV8 = (id) => MENU_V8.find((m) => m[2] === S.page)?.[0] === id;
const visibleV8 = (need) => !need || can(need);
const bulle = (e) => showTip(e.target.closest('[data-tip]'));
const bulleClavier = (e) => { const el = e.target.closest('[data-tip]'); if (el?.matches(':focus-visible')) showTip(el); };
</script>

<template>
  <nav class="side" id="side" aria-label="Navigation du back-office" @mouseover="bulle" @mouseleave="hideTip" @focusin="bulleClavier" @focusout="hideTip" @scroll.passive="hideTip">
    <div class="brand">
      <img class="brand-mark" src="/img/mark-40.png" srcset="/img/mark-80.png 2x, /img/mark-120.png 3x" width="40" height="40" alt="">
      <span><span class="brand-name">Yaxaanaal</span><span class="brand-tag">Back-office</span></span>
    </div>
    <div class="slot" id="s-site"><BlocSite /></div>

    <template v-if="habillage.actif">
      <template v-for="[id, l, page, need, sous] in MENU_V8" :key="id">
        <template v-if="visibleV8(need)">
          <a :href="`#${page}`" :data-page="page" :data-tip="l" :aria-current="actifV8(id) ? 'page' : undefined" >
            <svg viewBox="0 0 24 24" aria-hidden="true" v-html="dessin(ICONE_V8[id])"></svg><span class="nav-l">{{ l }}</span></a>
          <div v-if="sous.length && actifV8(id)" class="v8-sub">
            <template v-for="[sl, sp, sneed] in sous" :key="sl">
              <a v-if="sp && visibleV8(sneed)" :href="`#${sp}`" :aria-current="S.page === sp && sous.find((x) => x[1] === sp)?.[0] === sl ? 'page' : undefined">{{ sl }}</a>
              <span v-else-if="!sp" aria-disabled="true">{{ sl }} (projet)</span>
            </template>
          </div>
        </template>
      </template>
    </template>
    <template v-else><template v-for="[page, need, l, barre, svg] in LIENS" :key="page">
      <div v-if="groupe(page)" class="nav-group" :data-need="groupe(page)[1]">{{ groupe(page)[0] }}</div>
      <a :href="`#${page}`" :data-page="page" :data-need="need || undefined" :data-tip="l" :data-bar="barre ? '' : undefined" :aria-current="S.page === page ? 'page' : undefined">
        <svg viewBox="0 0 24 24" aria-hidden="true" v-html="svg"></svg><span class="nav-l">{{ l }}</span></a>
    </template></template>

    <div class="side-foot">
      <fieldset v-if="habillage.actif" class="v8-ui-bloc"><div class="v8-ui" role="radiogroup" aria-label="Interface">
        <label v-for="i in INTERFACES" :key="i.id"><input type="radio" name="v8-ui" :value="i.id" :checked="habillage.ui === i.id" @change="choisirInterface(i.id)"> {{ i.label }}</label>
      </div></fieldset>
      <div class="slot" id="s-front"><a class="btn-ghost" id="to-front" href="/" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>Ouvrir la supervision</a></div>
      <div class="slot" id="s-gw"><BlocPasserelle /></div>
      <div class="slot" id="s-me"><BlocCompte /></div>
      <div class="slot" id="s-theme"><button type="button" class="nav-b" id="side-theme" data-theme-toggle data-theme-label :data-tip="libelle" :aria-label="libelle" @click="basculer"><Icone :n="icone" /><span class="nav-l">{{ libelle }}</span></button></div>
      <button type="button" class="nav-b me-btn" id="me-btn" aria-haspopup="dialog" :aria-expanded="menu.compte" aria-controls="me-pop" :data-tip="compte" @click="menu.compte ? closeMePop() : openMePop()"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg><span class="nav-l">{{ compte }}</span></button>
      <button type="button" class="nav-b side-toggle" id="side-toggle" :data-tip="repli" @click="basculerMenu"><Icone :n="menu.deplie ? 'railClose' : 'railOpen'" /><span class="nav-l">{{ repli }}</span></button>
    </div>
  </nav>
</template>
