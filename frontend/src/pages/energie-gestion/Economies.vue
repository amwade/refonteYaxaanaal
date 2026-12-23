<!-- Économies d'énergie (advancedPage, energy-savings) : énergie évitée ce mois, objectif modifiable, historique ; dessous, le bilan d'un mois au choix -->
<script setup>
import { computed } from 'vue';
import Entete from '../../ui/Entete.vue';
import Jauge from '../../ui/Jauge.vue';
import Kpi from '../../ui/Kpi.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Graphique from '../../blocs/Graphique.vue';
import { kwh, nf } from '../../commun/outils.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { avecSite, monnaie, site, tarif } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import Bilan from './Bilan.vue';
import ChampNombre from './ChampNombre.vue';
import { reglerSite } from './textes.js';

const eco = useLecture(() => avecSite('/savings/summary'));
const mois = useLecture(() => avecSite('/energy/history?period=month'));
const nom = new Date().toLocaleDateString('fr-FR', { month: 'long' });
const attente = computed(() => (eco.erreur ? 'Lecture impossible' : 'Lecture en cours'));
const evitee = computed(() => (eco.v ? { v: `${kwh(eco.v.savedWh)} kWh`, d: `En ${nom}${eco.v.cuts ? ` · ${eco.v.cuts} coupure${eco.v.cuts > 1 ? 's' : ''}` : ' · aucune coupure comptée'}` } : { v: '–', d: attente.value }));
const argent = computed(() => (eco.v?.savedCost != null ? { v: `${nf(eco.v.savedCost)} ${eco.v.currency}`, d: 'Au tarif du site' } : { v: '–', d: eco.v ? 'Tarif du site non renseigné' : attente.value }));
const cible = computed(() => site.value.objectiveKwh ?? null);
const objectif = computed(() => {
  const o = cible.value ? mois.v?.objective : null;
  if (!o) return null;
  const fin = new Date(); fin.setDate(1); fin.setMonth(fin.getMonth() + 1, 0);
  return { pct: o.pct, alerte: o.wh >= o.targetWh * 0.8, valeur: `${kwh(o.wh)} kWh · ${nf(o.pct)} %`,
    texte: o.wh > o.targetWh ? `Objectif dépassé de ${kwh(o.wh - o.targetWh)} kWh.` : o.projectedWh ? `Au rythme actuel : environ ${kwh(o.projectedWh)} kWh au ${fin.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.` : 'Rythme de fin de mois calculé après cinq journées complètes de mesure.' };
});
const aide = computed(() => `${cible.value && tarif.value ? `Soit environ ${nf(cible.value * tarif.value)} ${monnaie.value} par mois au tarif actuel. ` : ''}Consommation des équipements suivis, pas celle de la facture. Une alerte à 80 %, une autre au dépassement. Vide : pas d'objectif.`);
async function regler(n) { await reglerSite({ objectiveKwh: n }); toast(n == null ? 'Objectif retiré' : 'Objectif enregistré'); }
</script>

<template>
  <Entete titre="Économies d’énergie" sous="Suivi de l'objectif du mois et de l'énergie évitée." />
  <div class="kpis"><Kpi ico="leaf" ton="energy" libelle="Énergie évitée" :valeur="evitee.v" :detail="evitee.d" /><Kpi ico="activity" libelle="Économie estimée" :valeur="argent.v" :detail="argent.d" />
    <Kpi ico="zap" libelle="Objectif mensuel" :valeur="cible == null ? '–' : `${nf(cible, cible % 1 ? 1 : 0)} kWh`" :detail="cible == null ? 'Aucun objectif' : objectif ? `${nf(objectif.pct)} % consommés` : 'Aucune mesure ce mois-ci'" /></div>
  <Panneau titre="Objectif de consommation">
    <LigneReglage titre="Objectif mensuel" texte="Définir un objectif pour le site."><ChampNombre libelle="Objectif mensuel" unite="kWh" :valeur="cible" :min="1" :max="10000000" pas="0.1" :disabled="!droits.gerer" :envoyer="regler" /></LigneReglage>
    <template v-if="objectif"><Jauge libelle="Consommé ce mois" :valeur="objectif.valeur" :pct="objectif.pct" :couleur="objectif.alerte ? '#f59e0b' : undefined" /><p class="small no-margin" :class="{ warn: objectif.pct > 100 }">{{ objectif.texte }}</p></template>
    <p class="aide">{{ aide }}</p>
  </Panneau>
  <SectionTitre titre="Historique énergétique" /><Graphique />
  <Bilan />
</template>
