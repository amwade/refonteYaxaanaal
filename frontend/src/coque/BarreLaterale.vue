<!-- Menu latéral (sidebar) : Nexus et Control Center -->
<script setup>
import { computed } from 'vue';
import Ico from '../ui/Ico.vue';
import MenuPrincipal from './MenuPrincipal.vue';
import { EN_LIGNE, SUPERVISION } from '../etat/api.js';
import { S } from '../etat/magasin.js';
import { seDeconnecter, session } from '../etat/session.js';
import { liaison } from './liaison.js';

const etat = computed(() => (S.gw === 'down' ? 'Passerelle injoignable' : liaison.value === 'coupee' ? 'Mode local' : 'Edge connecté'));
const suite = computed(() => (S.gw === 'down' ? 'Dernières valeurs affichées' : { ok: 'Console centrale synchronisée', coupee: 'Synchronisation en attente' }[liaison.value] || (EN_LIGNE ? 'Serveur en ligne' : 'Fonctionnement local')));
</script>

<template>
  <aside class="sidebar">
    <div class="logo"><img src="/img/logo-160.png" alt="" width="34" height="34"><div><strong>Yaxaanaal</strong><small>{{ SUPERVISION ? 'Supervision' : 'Espace client' }}</small></div></div>
    <nav aria-label="Navigation"><div class="nav-label">Supervision</div><MenuPrincipal /></nav>
    <div class="sidebar-bottom">
      <div class="edge-card"><div class="edge-top"><span class="dot" :class="{ off: S.gw === 'down' || liaison === 'coupee' }"></span>{{ etat }}</div>Passerelle {{ S.cfg.siteName }} · RPC<br><span class="small">{{ suite }}</span></div>
      <button v-if="session.me" type="button" class="nav-btn" @click="seDeconnecter"><Ico n="logout" :s="17" />Se déconnecter</button>
      <a v-else class="nav-btn" href="/connexion"><Ico n="user" :s="17" />Se connecter</a>
    </div>
  </aside>
</template>
