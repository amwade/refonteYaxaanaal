<!-- Pointage sur la supervision : chiffres du jour sans aucun nom ; présences nominatives en lecture avec une session de gestionnaire -->
<script setup>
import { computed } from 'vue';
import Etat from '../../ui/Etat.vue';
import Kpi from '../../ui/Kpi.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import { nf } from '../../commun/outils.js';
import { useLecture } from '../../etat/lecture.js';
import { compteGere } from '../../etat/session.js';
import { usePointage } from './pointage.js';
import PeriodePointage from './PeriodePointage.vue';
import TablePointage from './TablePointage.vue';

const p = usePointage(() => compteGere.value);
const l = useLecture(() => (compteGere.value ? '' : '/access/attendance-today'), 15000);
const t = computed(() => l.v?.totals);
</script>

<template>
  <SectionTitre :titre="compteGere ? 'Pointage' : 'Pointage du jour'"><PeriodePointage v-if="compteGere" :c="p.c" /></SectionTitre>
  <TablePointage v-if="compteGere" :p="p" />
  <Etat v-else-if="!t" :charge="l.charge" :erreur="l.erreur" attente="Lecture du pointage…" @essayer="l.recharger()" />
  <template v-else><div class="kpis"><Kpi ico="clock" libelle="Présences" :valeur="nf(t.present)" :detail="t.expected ? `${nf(t.expected)} encore ${t.expected > 1 ? 'attendues' : 'attendue'}` : 'Personnes arrivées'" /><Kpi ico="activity" libelle="Retards" :valeur="nf(t.late)" detail="Après la tolérance" /><Kpi ico="devices" libelle="Absences" :valeur="nf(t.absent)" :detail="t.excused ? `${nf(t.excused)} ${t.excused > 1 ? 'justifiées' : 'justifiée'} en plus` : 'Sans justification'" /></div>
    <p class="small"><template v-if="l.v.holiday">Jour férié : {{ l.v.holiday }}. </template>Chiffres sans nom. Le détail des présences demande une session de gestionnaire.</p></template>
</template>
