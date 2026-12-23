<!-- Panneau à titre (panel) -->
<script setup>
defineProps({ titre: { type: String, required: true } });
</script>

<template>
  <section class="panel"><div class="line"><h2>{{ titre }}</h2><slot name="action" /></div><slot /></section>
</template>
