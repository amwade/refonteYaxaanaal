<!-- Icônes au trait des pages de connexion Horizon -->
<script setup>
const TRACES = {
  home: 'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
  shield: 'M12 2L3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2q0-5 8-5t8 5v2',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M3 3l18 18 M9 5q8-2 13 7l-3 4 M5 8l-3 4q5 8 13 6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6M12 7v.5',
  phone: 'M6 2h12v20H6Z M11 18h2',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
  moon: 'M21 14a9 9 0 0 1-11-11 9.4 9.4 0 1 0 11 11Z',
  power: 'M14 2 4 14h7l-1 8 10-12h-7z',
  wallet: 'M3 6h18v14H3z M3 6l14-4v4 M21 11h-6v4h6',
  server: 'M3 3h18v7H3z M3 14h18v7H3zM6 6.5h1m-1 11h1',
  mail: 'M3 5h18v14H3z M3 6l9 7 9-7',
  file: 'M6 2h8l5 5v15H6z M14 2v5h5',
  close: 'M6 6l12 12M6 18 18 6'
};
defineProps({ n: { type: String, required: true }, s: { type: Number, default: 19 } });
</script>

<template>
  <svg :width="s" :height="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="TRACES[n]" /></svg>
</template>
