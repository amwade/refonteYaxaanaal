<script setup>
import { computed } from 'vue';
import { S } from '../etat.js';
import { openMe, logout } from '../comptes/comptes.js';
import { closeMePop, closeSheet, menu } from './chrome.js';
const u = computed(() => S.me?.user);
const initiales = computed(() => (u.value ? u.value.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?' : '–'));
function agir(f) {
  if (menu.compte) closeMePop(false);
  closeSheet(false);
  f();
}
</script>

<template>
  <div class="me-w" id="me-w">
    <div class="me"><span class="avatar" id="me-av">{{ initiales }}</span><span class="grow"><b id="me-name">{{ u?.name || '–' }}</b><small id="me-sub">{{ u ? `${u.roleLabel || 'Compte'} · ${u.username}` : 'Administrateur' }}</small></span></div>
    <div class="me-a">
      <button type="button" class="btn-link" data-adm="me" @click="agir(openMe)">Mon compte</button>
      <button type="button" class="btn-link" data-adm="logout" @click="agir(logout)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg>Se déconnecter</button>
    </div>
  </div>
</template>
