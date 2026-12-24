<!-- Site sans compteur : la page le dit, et rappelle d'où viennent les chiffres -->
<script setup>
import Bouton from '../../ui/Bouton.vue';
import Ico from '../../ui/Ico.vue';
import { plural } from '../../commun/outils.js';
import { equipements } from '../../etat/donnees.js';
import { suivisW, watts } from '../../etat/equipements.js';
import { droits } from '../../etat/session.js';
import { ouvrir } from '../../ui/fenetres.js';
</script>

<template>
  <section class="panel main-meter" aria-label="Compteur principal">
    <div class="panel-head meter-heading"><div class="meter-ident"><div class="kpi-icon energy"><Ico n="zap" :s="24" /></div><div><h2>Compteur principal</h2><p class="small no-margin">Aucun compteur sur ce site</p></div></div>
      <Bouton v-if="droits.administrer" ico="plus" primaire @click="ouvrir('compteur')">Ajouter le compteur</Bouton></div>
    <div class="empty"><template v-if="equipements.length">Les chiffres du site viennent des équipements suivis : {{ watts(suivisW) }} pour {{ equipements.length }} {{ plural(equipements.length, 'équipement') }}. Le reste de l'installation n'est pas mesuré.</template><template v-else>Aucune mesure électrique : ce site n'a ni compteur, ni équipement suivi.</template></div>
  </section>
</template>
