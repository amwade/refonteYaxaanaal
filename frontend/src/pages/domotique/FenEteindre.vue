<!-- Éteindre plusieurs équipements : ceux en marche hors horaires ({ hors: true }), ou ceux d'un lieu ({ titre, ids }).
     Dans un lieu, seuls éclairages et climatiseurs sont cochés d'office : une prise ou une pompe peut devoir rester allumée.
     tout : liste choisie équipement par équipement (jumeau numérique), tous cochés. -->
<script setup>
import { computed, reactive } from 'vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { plural } from '../../commun/outils.js';
import { equipements } from '../../etat/donnees.js';
import { attendRaccordement, consomme, enMarche, horsHorairesListe, lieu, parLieu, puissance, quand, watts } from '../../etat/equipements.js';
import { eteindrePlusieurs } from '../../etat/relais.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const ids = p.ctx.hors ? horsHorairesListe.value.map((d) => d.id) : p.ctx.ids || [];
const tous = computed(() => equipements.value.filter((d) => ids.includes(d.id)).sort(parLieu));
const enMarcheIci = computed(() => tous.value.filter((d) => d.relay && enMarche(d)));
const liste = computed(() => enMarcheIci.value.filter((d) => !d.guarded)), proteges = computed(() => enMarcheIci.value.filter((d) => d.guarded)); // réfrigérateur… : jamais dans un arrêt groupé
const coches = reactive(new Set(liste.value.filter((d) => p.ctx.hors || p.ctx.tout || d.type === 'light' || d.type === 'ac').map((d) => d.id)));
const choisis = computed(() => liste.value.filter((d) => coches.has(d.id)));
const n = computed(() => choisis.value.length);
const texte = computed(() => {
  if (p.ctx.hors) return "Ils sont en marche en dehors des horaires d'occupation. Décochez un équipement qui doit rester allumé.";
  const hors = tous.value.filter((d) => !d.online && !attendRaccordement(d)).length, sans = tous.value.filter((d) => !d.relay && consomme(d)).length, autres = liste.value.some((d) => d.type !== 'light' && d.type !== 'ac');
  return [p.ctx.tout ? 'Seulement les équipements de cette liste. Décochez celui qui doit rester allumé.' : `Les éclairages et les climatiseurs en marche sont cochés${autres ? " ; cochez les autres seulement s'ils peuvent être coupés" : ''}.`, hors && `${hors} hors ligne, non ${plural(hors, 'proposé')}.`, sans && `${sans} sans relais, à éteindre sur place.`].filter(Boolean).join(' ');
});
const titre = p.ctx.titre || (ids.length === 1 && liste.value[0] ? `Éteindre ${liste.value[0].name}` : ids.length ? `Éteindre ${ids.length} équipements` : 'Éteindre des équipements');
const depuis = (d) => (d.stateSince ? `en marche depuis ${quand(d.stateSince)}` : d.offHoursSince ? `hors horaires depuis ${quand(d.offHoursSince)}` : p.ctx.hors ? 'en marche hors horaires' : 'en marche');
</script>

<template>
  <FormFenetre :titre="titre" :texte="texte" danger attente="Arrêt en cours…" :ok="n ? `Éteindre ${n} ${plural(n, 'équipement')}` : 'Éteindre'" :disabled="!n" :envoyer="() => eteindrePlusieurs(choisis)">
    <fieldset v-if="liste.length" class="defile"><legend>Équipements à éteindre</legend>
      <label v-for="d in liste" :key="d.id" class="coche"><input type="checkbox" :value="d.id" :checked="coches.has(d.id)" @change="$event.target.checked ? coches.add(d.id) : coches.delete(d.id)"><span class="dom-nom">{{ d.name }}<small>{{ [lieu(d), depuis(d)].filter(Boolean).join(' · ') }}</small></span><b class="pousse">{{ watts(puissance(d) || 0) }}</b></label></fieldset>
    <div v-else class="empty">Aucun équipement en marche à éteindre.</div>
    <p v-if="proteges.length"><b>{{ proteges.map((d) => d.name).join(', ') }}</b> : {{ proteges.length > 1 ? 'protégés contre les arrêts, ils restent' : 'protégé contre les arrêts, il reste' }} en marche.</p>
    <p>Un arrêt pendant la fermeture du site compte dans les économies du mois. Chaque équipement peut être rallumé ensuite.</p>
  </FormFenetre>
</template>
