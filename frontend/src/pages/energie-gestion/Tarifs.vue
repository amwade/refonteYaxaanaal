<!-- Senelec et Woyofal (advancedPage, energy-tariffs) : tarif du site, coût du jour, crédit et recharges d'un compteur prépayé.
     Un site facturé après consommation n'a ni crédit ni recharge : ses factures prennent la place. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Kpi from '../../ui/Kpi.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf, plural } from '../../commun/outils.js';
import { S } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { avecSite, monnaie, site, tarif } from '../../etat/site.js';
import { aller } from '../../coque/navigation.js';
import { ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import ChampNombre from './ChampNombre.vue';
import Recharges from './Recharges.vue';
import { jour, nomMois, prix, reglerSite } from './textes.js';

const plan = computed(() => site.value.tariffPlan || null);
const entree = computed(() => (S.cfg.tariffCatalog || []).find((c) => c.code === plan.value?.code) || null);
const prepaye = computed(() => plan.value?.meter === 'woyofal');
const abonnement = computed(() => (!plan.value ? 'Prix unique, saisi à la main' : [entree.value?.name || plan.value.code, prepaye.value ? 'compteur Woyofal (prépayé)' : 'facturé après consommation'].join(' · ')));

// Le coût est celui du graphique : un seul calcul, celui de la passerelle
const duJour = useLecture(() => avecSite('/energy/chart?period=day&source=auto'), 60000);
const duMois = useLecture(() => (prepaye.value ? '' : avecSite('/energy/chart?period=month&source=auto')), 60000);
const cout = computed(() => (duJour.v?.cost != null ? { v: `${nf(duJour.v.cost)} ${duJour.v.currency}`, d: `Estimation · ${duJour.v.name || 'consommation mesurée'}` } : { v: '–', d: duJour.v ? (tarif.value == null ? 'Tarif non renseigné' : 'Aucune mesure aujourd\'hui') : duJour.erreur ? 'Lecture impossible' : 'Lecture en cours' }));
const mois = nomMois(new Date().toISOString().slice(0, 7), false);

const resume = useLecture(() => (prepaye.value ? avecSite('/recharges/summary') : ''), 60000);
const vue = useLecture(() => (prepaye.value ? avecSite('/recharges') : ''), 60000);
const credit = computed(() => {
  const r = resume.v;
  if (!r?.active) return { v: '–', d: resume.erreur ? 'Lecture impossible' : 'Lecture en cours' };
  if (r.credit) return { v: `${nf(r.credit.kwh, 1)} kWh`, d: r.credit.days != null ? `Estimé, environ ${nf(r.credit.days, 1)} ${plural(r.credit.days, 'jour')}` : 'Estimé' };
  if (r.reading) return { v: `${nf(r.reading.kwh, 1)} kWh`, d: `Lu le ${jour(r.reading.at)}` };
  return { v: '–', d: 'Aucune lecture notée' };
});
const detailCredit = computed(() => {
  const r = resume.v;
  if (!r?.active) return '';
  if (r.credit) return `Crédit estimé : lecture du ${jour(r.credit.readAt)} (${nf(r.credit.readKwh, 1)} kWh), moins la consommation moyenne depuis.`;
  return r.reading ? 'Crédit lu sur le compteur. Sans consommation mesurée, le reste ne peut pas être estimé.' : 'Crédit inconnu : lisez-le sur le compteur avec le code 801, puis notez-le.';
});
async function reglerTarif(n) { await reglerSite({ tariffPerKwh: n }); toast(n == null ? 'Tarif retiré : le coût n\'est plus affiché' : 'Tarif enregistré'); }
</script>

<template>
  <Entete titre="Senelec et Woyofal" sous="Tarification et crédit prépayé du site." />
  <div class="kpis"><Kpi ico="zap" libelle="Tarif configuré" :valeur="tarif == null ? '–' : `${prix(tarif)} ${monnaie}`" :detail="tarif == null ? 'Tarif non renseigné' : `par kWh · ${plan ? site.tariffInfo?.text || entree?.name || plan.code : 'prix unique'}`" />
    <Kpi ico="activity" libelle="Coût du jour" :valeur="cout.v" :detail="cout.d" />
    <Kpi v-if="prepaye" ico="zap" libelle="Crédit Woyofal" :valeur="credit.v" :detail="credit.d" /><Kpi v-else ico="zap" libelle="Abonnement Senelec" :valeur="plan?.code || '–'" :detail="plan ? 'Facturé après consommation' : 'Non renseigné'" /></div>
  <div class="dash-grid">
    <Panneau titre="Tarification">
      <LigneReglage titre="Tarif unitaire" :texte="plan ? 'Calculé d\'après l\'abonnement ci-dessous.' : 'Modifiez le prix puis validez avec Entrée. Vide, le coût n\'est pas affiché.'"><ChampNombre :key="plan ? 'plan' : 'unique'" libelle="Tarif unitaire" :unite="`${monnaie}/kWh`" :valeur="plan ? tarif : site.manualTariff !== undefined ? site.manualTariff : tarif" :min="0" :max="100000" pas="0.01" :disabled="Boolean(plan) || !droits.gerer" :envoyer="reglerTarif" /></LigneReglage>
      <LigneReglage v-if="S.cfg.tariffCatalog?.length" titre="Abonnement Senelec" :texte="abonnement"><Bouton v-if="droits.gerer" ico="edit" @click="ouvrir('abonnement-site')">Modifier</Bouton></LigneReglage>
      <LigneReglage v-if="droits.administrer" titre="Grille tarifaire" texte="Prix, seuils et prélèvements, valables pour tous les sites qui les suivent."><Bouton ico="settings" @click="ouvrir('grille-tarifaire')">Ouvrir la grille</Bouton></LigneReglage>
    </Panneau>
    <Panneau v-if="prepaye" titre="Recharge prépayée"><div class="value">{{ credit.v }}</div><p class="small">{{ detailCredit || credit.d }}</p>
      <div v-if="droits.gerer" class="rang"><Bouton class="gestion-serre" ico="plus" primaire @click="ouvrir('recharge')">Enregistrer une recharge</Bouton><Bouton ico="edit" @click="ouvrir('lecture-credit')">Noter le crédit lu</Bouton></div></Panneau>
    <Panneau v-else titre="Facture Senelec"><div class="value">{{ duMois.v?.cost != null ? `${nf(duMois.v.cost)} ${duMois.v.currency}` : '–' }}</div><p class="small">{{ duMois.v?.cost != null ? `Coût estimé depuis le 1er ${mois}` : duMois.erreur || 'Aucun coût à estimer ce mois-ci' }}. Pas de crédit ni de recharge sur ce site.</p>
      <Bouton class="gestion-serre" ico="file" primaire @click="aller('factures')">Comparer une facture</Bouton></Panneau>
  </div>
  <template v-if="prepaye"><Etat v-if="!vue.v" :charge="vue.charge" :erreur="vue.erreur" attente="Lecture des recharges…" @essayer="vue.recharger()" /><Recharges v-else :v="vue.v" :resume="resume.v?.active ? resume.v : null" @change="vue.poser" /></template>
</template>
