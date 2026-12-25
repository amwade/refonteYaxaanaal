<!-- Rapports et exports (page reports) : les six cartes de la maquette ; leurs boutons téléchargent le vrai fichier avec les choix du
     dessous (mois, site, compteur et pas, jours, équipements), remplis d'office. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Entete from '../../ui/Entete.vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import ChoixCompteur from './ChoixCompteur.vue';
import ChoixMesures from './ChoixMesures.vue';
import { enc, telecharger } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { compteLimite } from '../../etat/session.js';
import { plusieursSites, siteId, sites } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { douzeMois } from './exports.js';

const CARTES = [['energy', 'zap', 'Rapport énergétique', 'Mesures, puissance et consommation'], ['meter', 'activity', 'Compteur principal', 'Mesures par phase'], ['power', 'zap', 'Qualité électrique', 'Tensions et fréquence'],
  ['access', 'lock', 'Contrôle d’accès', 'Passages anonymisés'], ['attendance', 'clock', 'Pointage', 'Présences par service'], ['savings', 'leaf', 'Économies', 'Énergie évitée et estimation']];
const mois = douzeMois();
const f = reactive({ mois: mois[0][0], site: siteId.value, jours: 30 });
const compteurs = computed(() => S.tous.meters);
const mesures = ref(null), donnees = ref(null), prepare = ref('');
const duSite = computed(() => (plusieursSites.value && f.site ? `&site=${enc(f.site)}` : ''));

const FICHIER = {
  energy: (x) => { if (mesures.value.erreur) throw new Error(mesures.value.erreur); return telecharger(`/export.${x}?${mesures.value.q}`); },
  // PDF et Excel : le rapport du mois, le classeur avec une feuille au pas choisi ; CSV : les données de la période choisie
  meter: (x) => { const c = donnees.value; if (x === 'csv') return FICHIER.donnees(x); if (x === 'xlsx' && !c.pas) throw new Error(c.erreur); return telecharger(`/meters/${enc(c.id)}/report.${x}?month=${enc(f.mois)}${x === 'xlsx' ? `&step=${c.pas}` : ''}`); },
  donnees: (x) => { const c = donnees.value; if (c.erreur) throw new Error(c.erreur); return telecharger(x === 'csv' ? `/meters/${enc(c.id)}/export.csv?${c.q}` : `/meters/${enc(c.id)}/export.xlsx?${c.q}`); },
  power: (x) => telecharger(`/power/report.${x}?month=${enc(f.mois)}${duSite.value}`),
  savings: (x) => telecharger(`/savings/report.${x}?month=${enc(f.mois)}${duSite.value}`),
  access: (x) => (x === 'pdf' ? telecharger('/access/export.pdf', { corps: { days: f.jours } }) : telecharger('/access/export.xlsx', { corps: { days: f.jours } })),
  attendance: () => telecharger('/access/attendance/export.xlsx', { corps: { ym: f.mois } })
};
const formats = (id) => [...(id === 'attendance' ? [] : [['pdf', 'PDF']]), ['xlsx', 'Excel'], ...(id === 'energy' || id === 'meter' ? [['csv', 'CSV']] : [])];
// Carte sans fichier possible : la raison remplace la description
const ferme = (id) => (id === 'meter' && !compteurs.value.length ? 'Aucun compteur principal enregistré' : ['access', 'attendance'].includes(id) && compteLimite.value ? 'Fermé à un compte limité à certains sites' : '');
async function prendre(id, x) {
  prepare.value = `${id} ${x}`;
  try { await FICHIER[id](x); } catch (e) { toast(e.message); } finally { prepare.value = ''; }
}
</script>

<template>
  <Entete titre="Rapports et exports" sous="Fichiers du site sélectionné, pour les périodes choisies sous les rapports. Les formats varient selon le rapport." />
  <div class="reports-grid"><div v-for="[id, ico, t, d] in CARTES" :key="id" class="panel report-card"><div class="kpi-icon"><Ico :n="ico" :s="23" /></div><h2>{{ t }}</h2><p class="small">{{ ferme(id) || d }}</p>
    <div class="office-actions"><Bouton v-for="[x, nom] in formats(id)" :key="x" :primaire="x !== 'csv'" :occupe="prepare === `${id} ${x}`" :disabled="Boolean(prepare || ferme(id))" :aria-label="`${nom} : ${t}`" @click="prendre(id, x)">{{ nom }}</Bouton></div></div></div>
  <Panneau class="espace-haut" titre="Périodes des rapports" sous="Compteur principal, qualité électrique, pointage et économies sont des rapports de mois.">
    <div class="champs">
      <Champ v-slot="{ id }" libelle="Mois"><select :id="id" v-model="f.mois" name="mois"><option v-for="[k, t] in mois" :key="k" :value="k">{{ t }}</option></select></Champ>
      <Champ v-if="plusieursSites" v-slot="{ id }" libelle="Site" aide="Qualité électrique et économies."><select :id="id" v-model="f.site" name="site"><option v-if="!compteLimite" value="">Ensemble des sites</option><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></Champ>
      <Champ v-if="!compteLimite" v-slot="{ id }" libelle="Contrôle d'accès" aide="Le PDF ne contient aucun nom. Le classeur Excel est le journal complet, avec les personnes."><select :id="id" v-model="f.jours" name="jours"><option v-for="n in [7, 30, 90]" :key="n" :value="n">{{ n }} derniers jours</option></select></Champ>
    </div>
  </Panneau>
  <ChoixCompteur v-if="compteurs.length" ref="donnees" :prepare="prepare" @prendre="(x) => prendre('donnees', x)" />
  <ChoixMesures ref="mesures" />
</template>
