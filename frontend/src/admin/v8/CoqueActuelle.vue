<!-- Coque actuelle du back-office (menu C+ et en-tête), gardée telle quelle tant que la refonte n'est pas activée -->
<script setup>
import Menu from '../coquille/Menu.vue';
import Entete from '../coquille/Entete.vue';
</script>
<template>
  <div class="shell">
    <Menu />
    <main class="main">
      <Entete />
      <slot />
    </main>
  </div>
</template>
