<!-- Centrales d'alarme : chaque commande demande le code de la centrale -->
<script setup>
import CarteCentrale from '../../commun/CarteCentrale.vue';
import CarteIntrusions from './CarteIntrusions.vue';
import Icone from '../../commun/Icone.vue';
import { S, can } from '../etat.js';
import { openModal } from '../ui.js';
import { commande, contourner, retirer } from './codes.js';

function clic(e) {
  const t = e.target;
  const ac = t.closest('[data-alarm-cmd]'); if (ac) { commande(ac); return; }
  const ab = t.closest('[data-alarm-bypass]'); if (ab) { contourner(ab); return; }
  const ar = t.closest('[data-alarm-remove]'); if (ar) retirer(ar);
}
</script>

<template>
  <section class="page" id="page-alarm" :hidden="S.page !== 'alarm'">
    <p class="muted small">Centrales d'alarme Hikvision AX PRO et AX Hybrid PRO. Toute commande (armer, désarmer, contourner une zone, retirer la centrale) demande en plus le code de la centrale, choisi à son ajout.</p>
    <div class="stack-lg" id="alarm-list" @click="clic">
      <CarteCentrale v-for="a in S.alarms" :key="a.id" :a="a" admin :search="S.page === 'alarm' ? S.search : ''" />
      <button type="button" class="add-card" data-open="alarm" @click="openModal('alarm')"><span class="dev-ic"><Icone n="plus" /></span><b>Ajouter une centrale d'alarme</b><span class="t">Hikvision AX PRO ou AX Hybrid PRO : adresse IP, identifiant et mot de passe de la centrale, puis un code de commande.</span></button>
    </div>
    <CarteIntrusions v-if="can('manage')" />
  </section>
</template>
