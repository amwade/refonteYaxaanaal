<!-- Tableau des équipements de Control Center (reference/index.html, deviceTable) -->
<script setup>
import Interrupteur from '../../commun/Interrupteur.vue';
import IconeV8 from './IconeV8.vue';
import { etatEquipement, iconeType, lieu, puissanceW, watts } from './donnees.js';
import { ouvrirFiche } from './fiches.js';

defineProps({ liste: Array });
</script>

<template>
  <div class="x-panel x-table-wrap"><table>
    <thead><tr><th>Équipement</th><th>Modèle</th><th>Espace</th><th>État</th><th>Puissance</th><th>Action</th></tr></thead>
    <tbody><tr v-for="d in liste" :key="d.id">
      <td><div class="x-cell-flex"><span class="x-device-logo"><IconeV8 :n="iconeType(d.type)" :s="17" /></span><b>{{ d.name }}</b></div></td>
      <td>{{ d.modelLabel || d.typeLabel }}<br><span class="x-small">{{ d.typeLabel }}</span></td>
      <td>{{ lieu(d) || '–' }}</td>
      <td><span class="x-pill" :class="etatEquipement(d)[0]"><span class="x-dot" :class="{ off: !d.online }"></span>{{ etatEquipement(d)[1] }}</span></td>
      <td class="num">{{ d.online ? watts(puissanceW(d)) : '–' }}</td>
      <td><div class="x-actions"><Interrupteur v-if="d.relay" kind="dev" :id="d.id" :on="Boolean(d.status?.output)" :label="d.name" :disabled="!d.online" /><span v-else aria-hidden="true">–</span>
        <button type="button" class="x-text-btn" :aria-label="`Détails de ${d.name}`" @click="ouvrirFiche('v8dev', d.id)">Détails</button></div></td>
    </tr></tbody>
  </table></div>
</template>
