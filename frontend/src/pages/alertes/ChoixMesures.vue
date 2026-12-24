<!-- Ce que contient le rapport énergétique : équipements, période, pas de regroupement, plage horaire. Expose { q, erreur } à la page,
     dont les boutons PDF, Excel et CSV téléchargent. Rempli d'office : les 7 derniers jours, une ligne par heure. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import Panneau from '../../ui/Panneau.vue';
import Segments from '../../ui/Segments.vue';
import { CAL_ORDER, DAYS, cap1, nf, plural } from '../../commun/outils.js';
import { S } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { nomSite, plusieursSites, surSite } from '../../etat/site.js';
import { PAS, PERIODES, PLAGES, UNITE, instantLocal, lireInstant, nombreLignes, periode } from './exports.js';

const info = useLecture('/export/info', 0);
const appareils = computed(() => S.tous.devices);
const f = reactive({ rapide: '', du: '', au: '', pas: '60', plage: 'all', de: '08:00', a: '18:00', jours: [...(S.cfg.occupancy?.days || [1, 2, 3, 4, 5])] });
const pasTouche = ref(false);
// Décochés d'office : les équipements des autres sites de la passerelle
const exclus = ref(new Set(appareils.value.filter((d) => !surSite(d)).map((d) => d.id)));
const cocher = (id, oui) => { const s = new Set(exclus.value); if (oui) s.delete(id); else s.add(id); exclus.value = s; };
const cocherTout = (oui) => { exclus.value = new Set(oui ? [] : appareils.value.map((d) => d.id)); };
function choisirPeriode(k) { const [du, au, pas] = periode(k); Object.assign(f, { rapide: k, du: instantLocal(du), au: instantLocal(au) }); if (!pasTouche.value) f.pas = pas; }
choisirPeriode('7d');

const choisis = computed(() => appareils.value.filter((d) => !exclus.value.has(d.id)).map((d) => d.id));
const jours = computed(() => CAL_ORDER.filter((d) => f.jours.includes(d)));
const bornes = computed(() => [lireInstant(f.du), Math.min(lireInstant(f.au), Date.now())]);
const lignes = computed(() => Math.max(1, nombreLignes(...bornes.value, f.pas)));
const erreur = computed(() => {
  const [a, b] = bornes.value, n = lignes.value * choisis.value.length;
  return !choisis.value.length ? 'Choisissez au moins un équipement.' : !Number.isFinite(a) || !Number.isFinite(b) ? 'Indiquez le début et la fin de la période.' : a >= b ? 'La fin de la période doit être après son début, et pas dans le futur.'
    : f.plage === 'custom' && (!f.de || !f.a || f.de === f.a) ? 'Plage personnalisée : indiquez deux heures différentes.' : f.plage === 'custom' && !jours.value.length ? 'Plage personnalisée : cochez au moins un jour.'
      : info.v && n > info.v.maxRows ? `Trop de lignes (environ ${nf(n)}) : choisissez un pas plus grand ou une période plus courte.` : '';
});
const q = computed(() => {
  const x = new URLSearchParams({ from: String(bornes.value[0]), to: String(bornes.value[1]), step: f.pas, slot: f.plage });
  if (choisis.value.length !== appareils.value.length) x.set('devices', choisis.value.join(','));
  if (f.plage === 'custom') { x.set('slotStart', f.de); x.set('slotEnd', f.a); x.set('days', jours.value.join(',')); }
  return x.toString();
});
const date = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const resume = computed(() => {
  const n = choisis.value.length, l = lignes.value, avant = info.v?.first && bornes.value[0] < info.v.first;
  return `${n} ${plural(n, 'équipement')} · du ${date(bornes.value[0])} au ${date(bornes.value[1])} · une ligne par ${UNITE[f.pas]}, au plus ${nf(l)} par équipement.${avant ? ` Pas de mesure avant le ${date(info.v.first)} : le fichier commencera à cette date.` : ''}`;
});
defineExpose({ q, erreur });
</script>

<template>
  <Panneau class="espace-haut" titre="Contenu du rapport énergétique" sous="Le classeur Excel contient une synthèse, un comparatif et une feuille par équipement ; le CSV, une ligne par équipement et par pas.">
    <Segments :model-value="f.rapide" :options="PERIODES" libelle="Période rapide" class="al-periodes" @update:model-value="choisirPeriode" />
    <div class="champs">
      <Champ v-slot="{ id }" libelle="Du"><input :id="id" v-model="f.du" name="from" type="datetime-local" @input="f.rapide = ''"></Champ>
      <Champ v-slot="{ id }" libelle="Au"><input :id="id" v-model="f.au" name="to" type="datetime-local" @input="f.rapide = ''"></Champ>
      <Champ v-slot="{ id }" libelle="Pas (une ligne par…)"><select :id="id" v-model="f.pas" name="step" @change="pasTouche = true"><option v-for="[k, t] in PAS.filter(([k]) => !info.v || info.v.steps.includes(k))" :key="k" :value="k">{{ t }}</option></select></Champ>
      <Champ v-slot="{ id }" libelle="Plage horaire"><select :id="id" v-model="f.plage" name="slot"><option v-for="(t, k) in PLAGES" :key="k" :value="k">{{ t }}</option></select></Champ>
    </div>
    <fieldset v-if="f.plage === 'custom'"><legend>Plage personnalisée</legend>
      <div class="champs"><Champ v-slot="{ id }" libelle="De"><input :id="id" v-model="f.de" name="slotStart" type="time"></Champ><Champ v-slot="{ id }" libelle="À"><input :id="id" v-model="f.a" name="slotEnd" type="time"></Champ></div>
      <div class="rang"><label v-for="d in CAL_ORDER" :key="d" class="coche"><input v-model="f.jours" type="checkbox" name="jour" :value="d">{{ cap1(DAYS[d]) }}</label></div>
      <p class="aide">Une plage qui finit avant de commencer (ex. 22:00 à 06:00) court jusqu'au lendemain matin.</p></fieldset>
    <fieldset><legend>Équipements</legend>
      <p v-if="!appareils.length" class="aide">Aucun équipement pour l'instant.</p>
      <template v-else><label class="coche"><input type="checkbox" name="tous" :checked="!exclus.size" @change="cocherTout($event.target.checked)"><b>Tous les équipements</b></label>
        <div class="defile al-equipements"><label v-for="d in appareils" :key="d.id" class="coche"><input type="checkbox" name="equipement" :value="d.id" :checked="!exclus.has(d.id)" @change="cocher(d.id, $event.target.checked)"><span>{{ d.name }}<small v-if="d.room || plusieursSites">{{ [d.room, plusieursSites && nomSite(d.site)].filter(Boolean).join(' · ') }}</small></span></label></div></template></fieldset>
    <p class="small no-margin" :class="{ warn: erreur }" role="status">{{ erreur || resume }}</p>
    <p v-if="info.v" class="aide">{{ info.v.first ? `Mesures conservées ${nf(info.v.retentionDays)} jours, disponibles depuis le ${date(info.v.first)}.` : "Aucune mesure enregistrée pour l'instant." }}</p>
  </Panneau>
</template>
