<!-- Énergie des équipements suivis : période, bâtiment et espace, coût, hors horaires, cumul face à la période précédente, répartition -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import Barres from '../../ui/Barres.vue';
import Courbe from '../../ui/Courbe.vue';
import Etat from '../../ui/Etat.vue';
import Panneau from '../../ui/Panneau.vue';
import Segments from '../../ui/Segments.vue';
import Tableau from '../../ui/Tableau.vue';
import { nf } from '../../commun/outils.js';
import { batimentDe, pieceDe } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { avecSite, siteId } from '../../etat/site.js';
import { GROUPES, PERIODES, SANS, etiquette, kwhDe, lireHistorique, quandBarre, repartir } from './historique.js';

const periode = ref('30d'), par = ref('eq'), lieu = reactive({ batiment: '', piece: '' });
const l = useLecture(() => avecSite(`/energy/history?period=${periode.value}`), 60000);
const appareils = computed(() => l.v?.devices || []);
const noms = (f, liste) => { const n = [...new Set(liste.map(f))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })); return liste.some((d) => !f(d)) && n.length ? [...n, SANS] : n; };
const batiments = computed(() => noms(batimentDe, appareils.value));
const espaces = computed(() => noms(pieceDe, appareils.value.filter((d) => !lieu.batiment || (lieu.batiment === SANS ? !batimentDe(d) : batimentDe(d) === lieu.batiment))));
watch(siteId, () => Object.assign(lieu, { batiment: '', piece: '' }));
watch(() => lieu.batiment, () => { if (lieu.piece && !espaces.value.includes(lieu.piece)) lieu.piece = ''; });
const h = computed(() => lireHistorique(l.v, lieu));
const argent = (x) => (x == null ? 'Tarif non renseigné' : `≈ ${nf(x)} ${h.value.monnaie}`);
const barres = computed(() => h.value.barres.map((b) => ({ cle: b.cle, v: b.mesure ? b.wh / 1000 : null, hors: b.off / 1000, label: etiquette(periode.value, b.ts), titre: b.mesure ? `${quandBarre(periode.value, b.ts)} : ${kwhDe(b.wh)}${b.off >= 5 ? `, dont ${kwhDe(b.off)} hors horaires` : ''}` : '' })));
const tarif = computed(() => { const t = new Set(h.value.liste.map((r) => r.tariff)); return t.size === 1 ? [...t][0] : null; });
const valeurs = computed(() => h.value.barres.filter((b) => b.mesure).reverse().map((b) => [quandBarre(periode.value, b.ts), kwhDe(b.wh), kwhDe(b.off), tarif.value == null ? '–' : `${nf((b.wh / 1000) * tarif.value)} ${h.value.monnaie}`]));
const depuis = computed(() => { const x = h.value; return periode.value !== '1d' && x.debut && x.debut > x.barres[0].ts ? `Mesures à partir ${periode.value === '12m' ? 'de' : 'du'} ${new Date(x.debut).toLocaleDateString('fr-FR', periode.value === '12m' ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' })}.` : ''; });
const jour = computed(() => periode.value === '1d'), annee = computed(() => periode.value === '12m');
const series = computed(() => { const c = h.value.courbe, s = [{ nom: jour.value ? "Aujourd'hui" : annee.value ? 'Cumul' : 'Cette période', points: c.map((q) => [q.ts, q.v]), aire: true }]; if (h.value.ecart != null) s.push({ nom: jour.value ? 'Hier' : 'Période précédente', points: c.map((q) => [q.ts, q.avant]), tirets: true }); return s; });
const cumul = computed(() => (jour.value ? { titre: 'Puissance moyenne par heure', sous: h.value?.ecart == null ? "Aujourd'hui" : "Aujourd'hui, face à hier" } : annee.value ? { titre: 'Cumul sur 12 mois', sous: 'Depuis le premier mois mesuré' } : { titre: 'Cumul de la période', sous: h.value?.ecart == null ? 'Journées complètes' : h.value.face }));
const groupes = computed(() => GROUPES.filter(([g]) => g === 'eq' || appareils.value.some(g === 'room' ? pieceDe : batimentDe)));
const lignes = computed(() => repartir(h.value, groupes.value.some(([g]) => g === par.value) ? par.value : 'eq').filter((r) => r.wh > 0));
</script>

<template>
  <section class="panel espace-haut">
    <div class="panel-head"><div><h2>Énergie des équipements suivis</h2><span class="small">Relevés des modules, par {{ jour ? 'heure' : annee ? 'mois' : 'jour' }}</span></div><Segments v-model="periode" :options="PERIODES" libelle="Période de l'historique" /></div>
    <div v-if="batiments.length > 1 || espaces.length > 1" class="filterbar">
      <select v-if="batiments.length > 1" v-model="lieu.batiment" aria-label="Bâtiment"><option value="">Tous les bâtiments</option><option v-for="b in batiments" :key="b" :value="b">{{ b === SANS ? 'Sans bâtiment' : b }}</option></select>
      <select v-if="espaces.length > 1 || lieu.piece" v-model="lieu.piece" aria-label="Espace"><option value="">Tous les espaces</option><option v-for="x in espaces" :key="x" :value="x">{{ x === SANS ? 'Sans espace' : x }}</option></select></div>
    <Etat v-if="!h" nu :charge="l.charge" :erreur="l.erreur" class="graphique-vide" @essayer="l.recharger()" />
    <div v-else-if="!h.mesure" class="empty graphique-vide">{{ appareils.length ? 'Aucune mesure sur cette période.' : 'Aucun équipement suivi sur ce site : rien à additionner.' }}</div>
    <template v-else>
      <div class="meter-totals bilan"><div><span>{{ jour ? 'Depuis minuit' : 'Énergie' }}</span><strong>{{ kwhDe(h.wh) }}</strong><span>{{ argent(h.cout) }}</span></div>
        <div><span>Dont hors horaires</span><strong :class="{ warn: h.off >= 5 }">{{ kwhDe(h.off) }}</strong><span>{{ h.coutOff == null ? '' : argent(h.coutOff) }}</span></div>
        <div v-if="!annee"><span>Écart</span><strong>{{ h.ecart == null ? '–' : `${h.ecart > 0 ? '+' : h.ecart < 0 ? '−' : ''}${Math.abs(h.ecart)} %` }}</strong><span>{{ h.ecart == null ? 'Mesures incomplètes, pas de comparaison' : h.face }}</span></div></div>
      <Barres :barres="barres" :resume="`Énergie des équipements suivis : ${kwhDe(h.wh)}, dont ${kwhDe(h.off)} hors horaires`" />
      <p class="small">{{ depuis }} La part hors des horaires d'occupation est en orange.</p>
      <details><summary>Voir les valeurs</summary><Tableau nu titre="Énergie par période" :cols="['Période', { t: 'Énergie', droite: true }, { t: 'Hors horaires', droite: true }, { t: 'Coût estimé', droite: true }]" :lignes="valeurs" /></details>
    </template>
  </section>
  <div v-if="h?.mesure" class="dash-grid espace-haut">
    <Panneau titre="Répartition de l'énergie" :sous="`Sur la même période, ${kwhDe(h.wh)} en tout`"><template v-if="groupes.length > 1" #tete><Segments v-model="par" :options="groupes" libelle="Répartir par" /></template>
      <Tableau nu :nombre="lignes.length" vide="Aucune consommation sur cette période." titre="Répartition de l'énergie" :cols="[par === 'building' ? 'Bâtiment' : par === 'room' ? 'Espace' : 'Équipement', { t: 'Énergie', droite: true }, 'Part', { t: 'Coût estimé', droite: true }, { t: 'Hors horaires', droite: true }]">
        <tr v-for="r in lignes" :key="r.cle"><td class="nom-long"><b>{{ r.nom }}</b><span v-if="r.ou" class="small sous-nom">{{ r.ou }}</span></td><td class="droite">{{ kwhDe(r.wh) }}</td><td><div class="part"><div class="phase-gauge"><div :style="{ width: `${r.part}%`, background: '#16a6a0' }"></div></div><span>{{ nf(r.part) }} %</span></div></td><td class="droite">{{ r.cout == null ? '–' : `${nf(r.cout)} ${h.monnaie}` }}</td><td class="droite" :class="{ warn: r.off >= 5 }">{{ kwhDe(r.off) }}</td></tr>
      </Tableau></Panneau>
    <Panneau :titre="cumul.titre" :sous="cumul.sous"><Courbe :series="series" :unite="jour ? 'kW' : 'kWh'" :dec="jour ? 2 : 1" :resume="cumul.titre">La courbe commence après une première journée complète.</Courbe></Panneau>
  </div>
</template>
