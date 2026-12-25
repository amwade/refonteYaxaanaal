<!-- Protection contre les arrêts (administrateur) : équipement qui marche en continu, comptes qui peuvent quand même l'éteindre à la main, délai de l'alerte -->
<script setup>
import { computed, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { enc, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const d = computed(() => S.tous.devices.find((x) => x.id === p.ctx.id)), route = `/devices/${enc(p.ctx.id)}/guard`;
const lu = useLecture(route, 0), actif = ref(null), permis = ref([]), delai = ref(120);
const DELAIS = [[30, '30 minutes'], [60, '1 heure'], [120, '2 heures'], [240, '4 heures'], [480, '8 heures'], [0, 'Pas d\'alerte']];
const delais = computed(() => (DELAIS.some(([v]) => v === delai.value) ? DELAIS : [[delai.value, `${delai.value} minutes`], ...DELAIS])); // autre délai posé par l'API
watch(() => lu.v, (v) => { if (v && actif.value === null) { actif.value = v.on; permis.value = [...v.allow]; delai.value = v.idleMin; } }, { immediate: true });
const basculer = (u, on) => { permis.value = on ? [...permis.value, u] : permis.value.filter((x) => x !== u); };
async function enregistrer() {
  lu.poser(await post(route, { on: actif.value, ...(actif.value && { allow: permis.value, idleMin: delai.value }) }));
  await rafraichir(); toast(actif.value ? `${d.value.name} : protégé contre les arrêts` : `${d.value.name} : protection retirée`);
}
</script>

<template>
  <Fenetre v-if="!lu.v || !d" titre="Protection contre les arrêts"><Etat nu :charge="lu.charge" :erreur="lu.erreur" @essayer="lu.recharger()" /></Fenetre>
  <FormFenetre v-else titre="Protection contre les arrêts" :texte="d.name" :envoyer="enregistrer">
    <label class="coche"><input v-model="actif" type="checkbox"><span>Protéger cet équipement<small>Aucun arrêt groupé, planning, minuterie, scénario, délestage ni console centrale ne peut l'éteindre. L'interrupteur du mur et le module lui-même ne sont pas bloqués.</small></span></label>
    <fieldset v-if="actif"><legend>Comptes autorisés à l'éteindre à la main</legend>
      <div class="defile"><label v-for="a in lu.v.accounts" :key="a.username" class="coche"><input type="checkbox" :checked="permis.includes(a.username)" @change="basculer(a.username, $event.target.checked)"><span>{{ a.name }}<small>{{ [a.username, a.roleLabel].filter(Boolean).join(' · ') }}</small></span></label></div>
      <small class="aide">Personne n'est autorisé d'office, même un administrateur. Une confirmation est demandée à chaque arrêt.</small></fieldset>
    <Champ v-if="actif" v-slot="{ id }" libelle="Alerte s'il ne consomme plus depuis" aide="Un réfrigérateur fait des pauses entre deux cycles : 2 heures évitent les fausses alertes. S'il est éteint ou injoignable, l'alerte part sans attendre ce délai."><select :id="id" v-model="delai"><option v-for="[v, t] in delais" :key="v" :value="v">{{ t }}</option></select></Champ>
  </FormFenetre>
</template>
