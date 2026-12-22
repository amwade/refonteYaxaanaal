<!-- Menu : colonne d'icônes ou déplié, au choix du poste (theme.js, yax.menu) ; barre du bas sur téléphone -->
<script setup>
import { computed, ref } from 'vue';
import Icone from '../commun/Icone.vue';
import { session } from '../commun/session.js';
import { plural } from '../commun/outils.js';
import { useTheme } from './theme.js';
import { PAGES, S, seDeconnecter } from './etat.js';

defineProps({ telephone: Boolean });
const chemins = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  devices: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  cameras: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/>',
  alarm: '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>',
  access: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>'
};
const { libelle, icone, basculer } = useTheme();
const deplie = ref(window.yaxMenu?.current() === 'open');
document.addEventListener('yax-menu', () => (deplie.value = window.yaxMenu?.current() === 'open'));
const libelleMenu = computed(() => (deplie.value ? 'Replier le menu' : 'Déplier le menu'));
function plier() { window.yaxMenu?.toggle(); deplie.value = window.yaxMenu?.current() === 'open'; }

const releve = computed(() => Math.max(0, ...S.devices.map((d) => d.lastSeen || 0)));
const resume = computed(() => {
  if (S.gw === 'init') return '';
  if (S.gw === 'down') return S.lastOk ? `Dernières valeurs à ${new Date(S.lastOk).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'Aucune valeur reçue';
  const online = S.devices.filter((d) => d.online).length;
  const camsOn = S.cameras.filter((c) => c.online).length;
  const cams = S.cameras.length ? ` · ${camsOn}/${S.cameras.length} ${plural(S.cameras.length, 'caméra')}` : '';
  return `${online}/${S.devices.length} ${plural(S.devices.length, 'équipement')}${cams} · relevé ${releve.value ? `il y a ${Math.max(0, Math.round((Date.now() - releve.value) / 1000))} s` : '–'}`;
});
</script>

<template>
  <nav class="side" id="side" aria-label="Navigation principale">
    <div class="brand">
      <img class="brand-mark" src="/img/mark-40.png" srcset="/img/mark-80.png 2x, /img/mark-120.png 3x" width="40" height="40" alt="">
      <span class="brand-name">Yaxaanaal</span>
    </div>
    <a v-for="(titre, p) in PAGES" :key="p" :href="`#${p}`" :data-page="p" :data-tip="titre" :aria-current="S.page === p ? 'page' : undefined">
      <svg viewBox="0 0 24 24" aria-hidden="true" v-html="chemins[p]"></svg><span class="nav-l">{{ titre }}</span></a>
    <Teleport defer to="#m-foot" :disabled="!telephone">
      <div class="side-foot">
        <div class="gw" id="gw">
          <div class="gw-t"><span class="dot" :class="{ ok: S.gw === 'up', bad: S.gw === 'down' }"></span><span>{{ S.gw === 'init' ? 'Connexion…' : S.gw === 'up' ? 'Passerelle en ligne' : 'Passerelle injoignable' }}</span></div>
          <div class="gw-s num">{{ resume }}</div>
        </div>
        <button type="button" class="nav-b" data-theme-toggle data-theme-label :aria-label="libelle" :data-tip="libelle" @click="basculer"><Icone :n="icone" /><span class="nav-l">{{ libelle }}</span></button>
        <a class="nav-b me-link" :class="{ 'is-on': session.me }" id="me-link" href="/admin/" :data-tip="session.me ? 'Back-office' : 'Se connecter pour commander'">
          <span id="me-ic"><Icone v-if="session.known" :n="session.me ? 'lock' : 'login'" /></span>
          <span class="nav-l"><b id="me-link-t">{{ session.me ? session.me.name : 'Back-office' }}</b><small id="me-link-s">{{ session.me ? 'Connecté, ouvrir le back-office' : 'Se connecter pour commander' }}</small></span></a>
        <button type="button" class="nav-b" id="front-logout" data-tip="Se déconnecter de ce poste" :hidden="!session.me" @click="seDeconnecter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg><span class="nav-l">Se déconnecter de ce poste</span></button>
        <button type="button" class="nav-b side-toggle" id="side-toggle" :data-tip="libelleMenu" @click="plier"><Icone :n="deplie ? 'railClose' : 'railOpen'" /><span class="nav-l">{{ libelleMenu }}</span></button>
      </div>
    </Teleport>
  </nav>
</template>
