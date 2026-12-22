<script setup>
import Icone from '../../commun/Icone.vue';
import { can } from '../etat.js';
import { openModal } from '../ui.js';
import { SEN } from './releves.js';
import CarteCapteur from './CarteCapteur.vue';
</script>

<template>
  <section class="sen-sec" aria-labelledby="sen-h">
    <div class="sen-sec-h"><h2 id="sen-h">Capteurs</h2>
      <p class="muted small">Capteurs Bluetooth relayés par les modules : mesures lues à chaque relevé, alertes de pile faible, de silence et de température. Les courbes sont sur la supervision.</p></div>
    <p class="muted small" id="sen-empty" :hidden="SEN.list.length > 0 || can('admin')">Aucun capteur sur ce site.</p>
    <p class="dev-note bad" id="sen-err" :hidden="!SEN.err">{{ SEN.err ? `Capteurs : ${SEN.err}` : '' }}</p>
    <div class="dev-grid" id="sen-grid">
      <CarteCapteur v-for="s in SEN.list" :key="s.id" :s="s" />
      <button type="button" class="add-card" data-sen-add data-need="admin" @click="openModal('sensor')"><span class="dev-ic"><Icone n="plus" /></span><b>Ajouter un capteur</b><span class="t">Température, humidité ou mouvement : capteur Bluetooth déjà associé à un module.</span></button>
    </div>
  </section>
</template>
