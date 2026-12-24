<!-- Historique des automatisations (page automation-history) : événements des règles, des plannings et des scènes, puis la dernière
     exécution de chaque règle -->
<script setup>
import { computed } from 'vue';
import Evenements from '../../blocs/Evenements.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import { quand } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { sorteDe } from './alertes.js';

const l = useLecture('/scenarios', 30000);
const regles = computed(() => [...(l.v?.scenarios || [])].sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0)));
const automatique = (e) => sorteDe(e) === 'automatisations';
</script>

<template>
  <Entete titre="Historique des automatisations" sous="Événements et exécutions du site." />
  <Evenements :limite="12" :filtre="automatique" />
  <SectionTitre titre="Dernière exécution de chaque règle" />
  <Etat v-if="!l.v" :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" />
  <Tableau v-else :cols="['Règle', 'Exécution', 'Cause', 'Résultat']" :nombre="regles.length" vide="Aucune règle."><tr v-for="r in regles" :key="r.id"><td class="texte">{{ r.name }}</td><td>{{ r.last ? quand(r.last.at) : 'Pas encore exécutée' }}</td><td class="texte">{{ r.last?.reason || '–' }}</td><td class="texte"><span :class="{ warn: r.last && !r.last.ok }">{{ r.last ? `${r.last.ok ? '' : 'En partie en échec : '}${r.last.result}` : '–' }}</span></td></tr></Tableau>
</template>
