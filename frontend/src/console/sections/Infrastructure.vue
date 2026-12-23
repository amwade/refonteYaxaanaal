<!-- Infrastructure : d'après les derniers relevés des passerelles raccordées -->
<script setup>
import { etat, formuleDe } from '../etat.js';
import LienClient from '../briques/LienClient.vue';
import Pastille from '../briques/Pastille.vue';
import Tableau from '../briques/Tableau.vue';

const occupation = (c) => Math.round((100 * c.devices) / formuleDe(c.plan).devices);
</script>

<template>
  <Tableau :colonnes="['Client', 'Passerelles en ligne', 'Équipements', 'Occupation du quota', 'État']" :lignes="etat.donnees.clients.length" vide="Aucun client enregistré">
    <tr v-for="c in etat.donnees.clients" :key="c.id">
      <td><LienClient :id="c.id" /></td><td>{{ c.online }} / {{ c.online + c.offline }}</td><td>{{ c.devices }}</td><td>{{ occupation(c) }} %</td>
      <td><template v-if="c.offline"><Pastille etat="Hors ligne" /> × {{ c.offline }}</template><Pastille v-else-if="c.online" etat="En ligne" /><template v-else>Non provisionné</template></td>
    </tr>
  </Tableau>
</template>
