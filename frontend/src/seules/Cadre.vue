<!-- Cadre des pages sans menu (connexion, certificat, photo) : la barre du haut de la maquette avec le logo, puis la page.
     imposee : interface fixe, quel que soit le choix du poste. -->
<script setup>
import { ui } from '../coque/interface.js';

defineProps({ sousTitre: { type: String, default: '' }, large: Boolean, imposee: { type: String, default: '' } });
</script>

<template>
  <div class="shell seule" :class="imposee || ui">
    <div class="area">
      <header class="topbar">
        <div class="logo"><img src="/img/logo-160.png" srcset="/img/logo-320.png 2x" alt=""><div><strong>Yaxaanaal</strong><small>{{ sousTitre }}</small></div></div>
        <div class="top-right"><slot name="droite" /></div>
      </header>
      <main class="main"><div class="seule-col" :class="{ large }"><slot /></div></main>
    </div>
  </div>
</template>
