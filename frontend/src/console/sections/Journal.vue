<!-- Journal d'audit : lecture seule, les plus récentes d'abord, 200 lignes à la fois -->
<script setup>
import { ref } from 'vue';
import { annoncer, auditSuite, etat } from '../etat.js';
import { heure } from '../format.js';
import Tableau from '../briques/Tableau.vue';

const occupe = ref(false);
async function suite() { occupe.value = true; try { await auditSuite(); } catch (e) { annoncer(e.message); } finally { occupe.value = false; } }
</script>

<template>
  <div v-if="!etat.audit" class="empty" role="status">Lecture du journal…</div>
  <template v-else>
    <Tableau :colonnes="['Date et heure', 'Profil', 'Action']" :lignes="etat.audit.entries.length" vide="Aucune action enregistrée">
      <tr v-for="l in etat.audit.entries" :key="l.id"><td>{{ heure(l.ts) }}</td><td>{{ l.by ? `Super admin · ${l.by}` : 'Console' }}</td><td>{{ l.text }}</td></tr>
    </Tableau>
    <div v-if="etat.audit.more" class="suite"><button type="button" class="btn" :disabled="occupe" @click="suite">Afficher les actions plus anciennes</button></div>
  </template>
</template>
