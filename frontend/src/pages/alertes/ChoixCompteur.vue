<!-- Données du compteur principal : compteur, période et pas (5 min, 15 min, 1 h, 1 jour ou à définir). Expose { id, pas, q, erreur } à la page,
     dont les boutons de la carte téléchargent ; les deux boutons d'ici prennent les données de la période, sans le rapport du mois. -->
<script setup>
import { computed, reactive } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Panneau from '../../ui/Panneau.vue';
import { nf } from '../../commun/outils.js';
import { S, compteur } from '../../etat/donnees.js';
import { nomSite, plusieursSites } from '../../etat/site.js';
import { PAS_COMPTEUR, UNITES_PAS, jourIso, lignesCompteur, minuit, pasLibre } from './exports.js';

defineProps({ prepare: { type: String, default: '' } });
defineEmits(['prendre']);
const aujourdhui = jourIso(Date.now());
const f = reactive({ compteur: compteur.value?.id || '', du: jourIso(Date.now() - 29 * 86400000), au: aujourdhui, pas: '60', nombre: 30, unite: 'min' });
const compteurs = computed(() => S.tous.meters), id = computed(() => f.compteur || compteur.value?.id || compteurs.value[0]?.id || '');
const choisi = computed(() => compteurs.value.find((m) => m.id === id.value));
const libre = computed(() => f.pas === 'libre'), pas = computed(() => (libre.value ? pasLibre(f.nombre, f.unite) : f.pas));
const periodeOk = computed(() => Boolean(f.du && f.au && f.du <= f.au && minuit(f.au, 1) - minuit(f.du) <= 400 * 86400000));
const erreur = computed(() => (!periodeOk.value ? 'Période : début avant la fin, 400 jours au plus.' : pas.value ? '' : `Pas à définir : ${UNITES_PAS[f.unite].aide}.`));
const q = computed(() => `from=${minuit(f.du)}&to=${minuit(f.au, 1)}&step=${pas.value}`);
const date = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// Un pas qui n'est pas multiple de 10 min se calcule sur les tranches de 5 min, plus récentes que les autres mesures
const fin = computed(() => /^\d+$/.test(pas.value) && Number(pas.value) % 10 !== 0);
const depuis = computed(() => {
  const m = choisi.value, debut = minuit(f.du);
  if (!m || erreur.value) return '';
  if (fin.value && !m.fineSince) return 'Le détail de 5 min commence à s\'enregistrer : la première tranche est prête en 5 minutes. Pour les mesures plus anciennes, choisissez 10 min, 1 h ou 1 jour.';
  if (fin.value && m.fineSince > debut) return `Le détail de 5 min est gardé depuis le ${date(m.fineSince)} : le fichier commencera à cette date.${m.since < m.fineSince ? ' Pour les mesures plus anciennes, choisissez 10 min, 1 h ou 1 jour.' : ''}`;
  return !fin.value && m.since && m.since > debut ? `Pas de mesure avant le ${date(m.since)} : le fichier commencera à cette date.` : '';
});
const resume = computed(() => { const n = lignesCompteur(minuit(f.du), Math.min(minuit(f.au, 1), Date.now()), pas.value); return `Au plus ${nf(n)} ligne${n > 1 ? 's' : ''}. ${depuis.value}`; });
defineExpose({ id, pas, q, erreur });
</script>

<template>
  <Panneau class="espace-haut" titre="Données du compteur principal" sous="Une ligne par pas : énergie, heures de pointe, puissance, tension et courant de chaque phase. Le classeur Excel du rapport du mois contient aussi une feuille « Mesures » à ce pas.">
    <div class="champs">
      <Champ v-if="compteurs.length > 1" v-slot="{ id: x }" libelle="Compteur"><select :id="x" :value="id" name="compteur" @change="f.compteur = $event.target.value"><option v-for="m in compteurs" :key="m.id" :value="m.id">{{ plusieursSites ? `${m.name} · ${nomSite(m.site)}` : m.name }}</option></select></Champ>
      <Champ v-slot="{ id: x }" libelle="Du"><input :id="x" v-model="f.du" name="du" type="date" :max="f.au"></Champ>
      <Champ v-slot="{ id: x }" libelle="Au"><input :id="x" v-model="f.au" name="au" type="date" :min="f.du" :max="aujourdhui"></Champ>
      <Champ v-slot="{ id: x }" libelle="Pas (une ligne par…)"><select :id="x" v-model="f.pas" name="pas"><option v-for="[k, t] in PAS_COMPTEUR" :key="k" :value="k">{{ t }}</option></select></Champ>
    </div>
    <div v-if="libre" class="champs">
      <Champ v-slot="{ id: x }" libelle="Nombre" :aide="UNITES_PAS[f.unite].aide"><input :id="x" v-model="f.nombre" name="nombre" type="number" inputmode="numeric" :min="UNITES_PAS[f.unite].min" :max="UNITES_PAS[f.unite].max" :step="UNITES_PAS[f.unite].min"></Champ>
      <Champ v-slot="{ id: x }" libelle="Unité"><select :id="x" v-model="f.unite" name="unite"><option v-for="(u, k) in UNITES_PAS" :key="k" :value="k">{{ u.nom }}</option></select></Champ>
    </div>
    <p class="small no-margin" :class="{ warn: erreur }" role="status">{{ erreur || resume }}</p>
    <div class="office-actions"><Bouton v-for="[x, nom] in [['xlsx', 'Données en Excel'], ['csv', 'Données en CSV']]" :key="x" :occupe="prepare === `donnees ${x}`" :disabled="Boolean(prepare || erreur)" @click="$emit('prendre', x)">{{ nom }}</Bouton></div>
  </Panneau>
</template>
