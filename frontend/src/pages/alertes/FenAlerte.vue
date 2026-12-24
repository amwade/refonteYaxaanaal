<!-- Une alerte en entier : cause, niveau, suivi, report de 1, 4 ou 24 h, et ce qui la règle. ctx : { key } -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Fenetre from '../../ui/Fenetre.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Pastille from '../../ui/Pastille.vue';
import { alertes, enSommeil } from '../../etat/donnees.js';
import { droits } from '../../etat/session.js';
import { fermer } from '../../ui/fenetres.js';
import { NIVEAU, actions, liberer, masquees, prendre, prise, reportable, reporter, suivi } from './alertes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const a = computed(() => alertes.value.find((x) => x.key === p.ctx.key) || null);
const agir = (x) => { fermer(); x.faire(); };
const masquer = () => { masquees.add(p.ctx.key); fermer(); };
</script>

<template>
  <Fenetre :titre="a ? a.title : 'Alerte terminée'" :texte="a ? a.text : 'La cause a disparu, il n\'y a plus rien à traiter.'">
    <template v-if="a">
      <LigneReglage titre="Niveau"><template #texte><Pastille :ton="NIVEAU[a.level][0]">{{ NIVEAU[a.level][1] }}</Pastille></template></LigneReglage>
      <LigneReglage titre="Suivi" :texte="suivi(a)"><div v-if="droits.operer" class="rang"><Bouton v-if="!prise(a)" ico="check" @click="prendre(a)">Prendre en charge</Bouton><Bouton v-if="prise(a) || enSommeil(a)" :ico="prise(a) ? 'check' : 'clock'" @click="liberer(a)">{{ prise(a) ? 'Libérer' : 'Remettre en attente' }}</Bouton></div></LigneReglage>
      <LigneReglage v-if="reportable(a)" titre="Reporter" texte="L'alerte est mise en veille ; elle revient si la cause est toujours là."><div class="rang"><Bouton v-for="h in [1, 4, 24]" :key="h" @click="reporter(a, h)">{{ h }} h</Bouton></div></LigneReglage>
      <p v-else-if="!a.canSnooze" class="aide">Une alerte critique d'alarme ou de contrôle d'accès ne se reporte pas.</p>
    </template>
    <template #actions><Bouton v-if="a?.level === 'info'" class="al-gauche" @click="masquer">Masquer</Bouton><Bouton @click="fermer">Fermer</Bouton><template v-if="a"><Bouton v-for="(x, i) in actions(a)" :key="x.t" :primaire="i === 0" :href="x.href" @click="x.faire && agir(x)">{{ x.t }}</Bouton></template></template>
  </Fenetre>
</template>
