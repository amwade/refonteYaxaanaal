<!-- Répartition de la puissance (fonction usagePanel). « Autres usages » : le compteur moins les équipements suivis, seulement si les
     deux sont mesurés. Sans compteur, le total est celui des équipements suivis. -->
<script setup>
import { computed } from 'vue';
import Jauge from '../../ui/Jauge.vue';
import Panneau from '../../ui/Panneau.vue';
import { plural } from '../../commun/outils.js';
import { compteur, equipements } from '../../etat/donnees.js';
import { compteurW, heureMesure, puissance, suivisW, watts } from '../../etat/equipements.js';

const mesures = computed(() => equipements.value.filter((d) => puissance(d) != null).sort((a, b) => puissance(b) - puissance(a) || a.name.localeCompare(b.name, 'fr', { numeric: true })));
const muets = computed(() => equipements.value.length - mesures.value.length);
const total = computed(() => compteurW.value ?? suivisW.value);
const autres = computed(() => (compteurW.value == null || !mesures.value.length ? null : Math.max(0, compteurW.value - suivisW.value)));
const sous = computed(() => (!compteur.value ? 'Aucun compteur principal sur ce site : le total est celui des équipements suivis.' : compteurW.value == null ? 'Compteur principal sans mesure : parts calculées sur les équipements suivis.' : compteur.value.delayed ? `Compteur principal, ${heureMesure(compteur.value)} ; équipements lus en direct. L'écart entre les deux est une indication.` : 'Le compteur principal reste la référence : aucun double comptage.'));
const part = (w) => (total.value > 0 ? (w / total.value) * 100 : 0);
</script>

<template>
  <Panneau titre="Répartition de la puissance" :sous="sous">
    <div v-if="mesures.length" class="puissances" :class="{ defile: mesures.length > 8 }"><Jauge v-for="d in mesures" :key="d.id" :libelle="d.name" :valeur="watts(puissance(d))" :pct="part(puissance(d))" /></div>
    <div v-else class="empty">{{ equipements.length ? 'Aucun équipement joignable : rien à répartir.' : 'Aucun équipement suivi sur ce site.' }}</div>
    <Jauge v-if="autres != null" libelle="Autres usages" :valeur="watts(autres)" :pct="part(autres)" couleur="#94a3b8" />
    <div class="meter-balance"><span>Usages suivis</span><b>{{ mesures.length ? watts(suivisW) : '–' }}</b><template v-if="compteur"><span>Total de référence</span><b>{{ watts(compteurW) }}</b></template></div>
    <p v-if="muets" class="small no-margin espace-haut">{{ muets }} {{ plural(muets, 'équipement') }} hors ligne, {{ plural(muets, 'non compté') }}.</p>
  </Panneau>
</template>
