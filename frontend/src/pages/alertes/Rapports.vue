<!-- Rapports et exports (page reports) : les six cartes de la maquette ; leurs boutons téléchargent le vrai fichier avec les choix du
     dessous (mois, site, compteur, jours, équipements), remplis d'office. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Entete from '../../ui/Entete.vue';
import Ico from '../../ui/Ico.vue';
import Panneau from '../../ui/Panneau.vue';
import ChoixMesures from './ChoixMesures.vue';
import { enc, telecharger } from '../../etat/api.js';
import { S, compteur } from '../../etat/donnees.js';
import { compteLimite } from '../../etat/session.js';
import { nomSite, plusieursSites, siteId, sites } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { douzeMois, jourIso } from './exports.js';

const CARTES = [['energy', 'zap', 'Rapport énergétique', 'Mesures, puissance et consommation'], ['meter', 'activity', 'Compteur principal', 'Mesures par phase'], ['power', 'zap', 'Qualité électrique', 'Tensions et fréquence'],
  ['access', 'lock', 'Contrôle d’accès', 'Passages anonymisés'], ['attendance', 'clock', 'Pointage', 'Présences par service'], ['savings', 'leaf', 'Économies', 'Énergie évitée et estimation']];
const mois = douzeMois(), aujourdhui = jourIso(Date.now());
const f = reactive({ mois: mois[0][0], site: siteId.value, compteur: compteur.value?.id || '', jours: 30, du: jourIso(Date.now() - 29 * 86400000), au: aujourdhui });
const compteurs = computed(() => S.tous.meters), idCompteur = computed(() => f.compteur || compteur.value?.id || compteurs.value[0]?.id || '');
const mesures = ref(null), prepare = ref('');
const duSite = computed(() => (plusieursSites.value && f.site ? `&site=${enc(f.site)}` : ''));
const trancheOk = computed(() => Boolean(f.du && f.au && f.du <= f.au && (new Date(f.au) - new Date(f.du)) / 86400000 < 400));
const minuit = (j, plus = 0) => { const d = new Date(`${j}T00:00:00`); d.setDate(d.getDate() + plus); return d.getTime(); };

const FICHIER = {
  energy: (x) => { if (mesures.value.erreur) throw new Error(mesures.value.erreur); return telecharger(`/export.${x}?${mesures.value.q}`); },
  meter: (x) => { if (x === 'csv') { if (!trancheOk.value) throw new Error('Tranches du compteur : début avant la fin, 400 jours au plus.'); return telecharger(`/meters/${enc(idCompteur.value)}/export.csv?from=${minuit(f.du)}&to=${minuit(f.au, 1)}`); } return telecharger(`/meters/${enc(idCompteur.value)}/report.${x}?month=${enc(f.mois)}`); },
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
      <template v-if="compteurs.length">
        <Champ v-if="compteurs.length > 1" v-slot="{ id }" libelle="Compteur"><select :id="id" :value="idCompteur" name="compteur" @change="f.compteur = $event.target.value"><option v-for="m in compteurs" :key="m.id" :value="m.id">{{ plusieursSites ? `${m.name} · ${nomSite(m.site)}` : m.name }}</option></select></Champ>
        <Champ v-slot="{ id }" libelle="CSV du compteur, du" aide="Tranches de 10 minutes, 400 jours au plus." :erreur="trancheOk ? '' : 'Début avant la fin, 400 jours au plus.'"><input :id="id" v-model="f.du" name="du" type="date" :max="f.au"></Champ>
        <Champ v-slot="{ id }" libelle="CSV du compteur, au"><input :id="id" v-model="f.au" name="au" type="date" :min="f.du" :max="aujourdhui"></Champ>
      </template>
    </div>
  </Panneau>
  <ChoixMesures ref="mesures" />
</template>
