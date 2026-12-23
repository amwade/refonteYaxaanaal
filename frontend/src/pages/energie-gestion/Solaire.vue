<!-- Solaire et batteries (energy-solar) : compteur de production du site. Aucune batterie n'est lue par la passerelle : rien n'est inventé. -->
<script setup>
import { computed } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Kpi from '../../ui/Kpi.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Graphique from '../../blocs/Graphique.vue';
import { nf } from '../../commun/outils.js';
import { quand, watts } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { droits } from '../../etat/session.js';
import { avecSite } from '../../etat/site.js';
import { ouvrir } from '../../ui/fenetres.js';

const l = useLecture(() => avecSite('/solar'), 15000);
const s = computed(() => l.v), ok = computed(() => Boolean(s.value?.configured));
const kwh = (n, d = 0) => (n == null ? '–' : `${nf(n, d)} kWh`);
const etat = computed(() => (!ok.value ? 'Aucun compteur de production' : s.value.online ? 'Compteur en ligne' : s.value.state === 'waiting' ? 'En attente de raccordement' : 'Compteur hors ligne'));
const liaison = computed(() => { const x = s.value; return [x.name, x.online ? 'En ligne' : x.state === 'waiting' ? 'En attente de raccordement' : x.lastSeen ? `Hors ligne, dernier relevé ${quand(x.lastSeen)}` : 'Hors ligne', x.brand, x.modelLabel, x.protocol].filter(Boolean).join(' · '); });
const mois = computed(() => { const x = s.value; return [['Production du mois', kwh(x.monthKwh), 'mesurée par le compteur'], ['Consommé sur place', x.selfUse ? kwh(x.selfUse.kwh) : '–', x.selfUse ? `${nf(x.selfUse.pct)} % de la production du mois` : 'demande un compteur principal en ligne'],
  ['Rendu au réseau', kwh(x.injectedKwh), x.injectedKwh == null ? 'non mesuré' : 'ce mois-ci'], ['Puissance installée', x.peakKwp == null ? '–' : `${nf(x.peakKwp, x.peakKwp % 1 ? 1 : 0)} kWc`, x.peakKwp == null ? 'non renseignée' : 'saisie à la configuration']]; });
</script>

<template>
  <Entete titre="Solaire et batteries" sous="Production photovoltaïque mesurée par un compteur sur la sortie de l'onduleur." />
  <Etat v-if="!s" :charge="l.charge" :erreur="l.erreur" attente="Lecture de la production…" @essayer="l.recharger()" />
  <template v-else>
    <div class="kpis"><Kpi ico="sun" libelle="Production du jour" :valeur="ok ? kwh(s.todayKwh, 2) : '–'" :detail="etat" ton="energy" /><Kpi ico="zap" libelle="Production instantanée" :valeur="ok && s.online && s.powerKw != null ? watts(s.powerKw * 1000) : '–'" :detail="ok && s.online && s.peakKwp ? `${nf((s.powerKw / s.peakKwp) * 100)} % de la puissance installée` : etat" /><Kpi ico="activity" libelle="État batterie" valeur="–" detail="Non raccordée" /></div>
    <Panneau titre="État de charge" sous="Aucune batterie raccordée."><div class="value">–</div><div class="phase-gauge"><div class="gestion-vide"></div></div></Panneau>
    <Panneau v-if="!ok" class="espace-haut" titre="Compteur de production"><p class="small">Un compteur posé par un électricien sur la sortie de l'onduleur mesure la production. La passerelle le lit seulement : elle ne règle ni l'onduleur ni la batterie.</p><Bouton v-if="droits.administrer" class="espace-haut" ico="plus" primaire @click="ouvrir('solaire', {})">Ajouter le compteur de production</Bouton><p v-else class="small">Un administrateur peut l'ajouter.</p></Panneau>
    <template v-else>
      <Graphique class="espace-haut" source="solar" titre="Production solaire" />
      <Panneau class="espace-haut" titre="Bilan du mois"><div class="meter-totals bilan"><div v-for="[k, v, d] in mois" :key="k"><span>{{ k }}</span><strong>{{ v }}</strong><span>{{ d }}</span></div></div>
        <LigneReglage titre="Compteur de production" :texte="liaison"><Bouton v-if="droits.administrer" ico="settings" @click="ouvrir('solaire', { compteur: s })">Configurer</Bouton></LigneReglage><p v-if="s.lastError" class="bad small">{{ s.lastError }}</p></Panneau>
    </template>
  </template>
</template>
