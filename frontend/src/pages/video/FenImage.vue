<!-- Réglages d'image d'une caméra, avec un aperçu chaque seconde. Seules les valeurs changées partent ; elles modifient la caméra. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import Vignette from '../../blocs/Vignette.vue';
import { api, enc, post } from '../../etat/api.js';
import { camera, pauseEnCours } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const LIBELLES = { brightness: 'Luminosité', contrast: 'Contraste', saturation: 'Saturation', sharpness: 'Netteté' }, MODES = { AUTO: 'Automatique', ON: 'Jour', OFF: 'Nuit' };
const c = computed(() => camera(p.ctx.id));
const lu = ref(null), echec = ref(''), saisie = reactive({});
function reprendre(r) {
  lu.value = r;
  for (const n of r.niveaux) saisie[n.key] = n.value;
  if (r.irCut) saisie.irCut = r.irCut.value;
}
async function lire() {
  echec.value = pauseEnCours(c.value || {});
  if (echec.value) return;
  try { reprendre(await api(`/cameras/${enc(p.ctx.id)}/image`)); } catch (e) { echec.value = e.message; }
}
if (c.value) lire();

const change = computed(() => {
  if (!lu.value) return {};
  const v = Object.fromEntries(lu.value.niveaux.filter((n) => Number(saisie[n.key]) !== n.value).map((n) => [n.key, Number(saisie[n.key])]));
  if (lu.value.irCut && saisie.irCut !== lu.value.irCut.value) v.irCut = saisie.irCut;
  return v;
});
const inchange = computed(() => !Object.keys(change.value).length);
async function appliquer() {
  if (inchange.value) return;
  reprendre(await post(`/cameras/${enc(p.ctx.id)}/image`, change.value));
  toast('Réglages appliqués à la caméra');
}
const retablir = async () => { reprendre(await post(`/cameras/${enc(p.ctx.id)}/image/restore`)); toast('Anciens réglages rétablis'); };
</script>

<template>
  <Fenetre v-if="!c" titre="Caméra introuvable" texte="Elle n'est plus sur la plateforme, ou votre compte n'y a pas accès."><template #actions><Bouton @click="fermer">Fermer</Bouton></template></Fenetre>
  <FormFenetre v-else reste titre="Réglages d'image" :texte="c.name" ok="Appliquer" attente="Envoi à la caméra…" annuler="Fermer" :disabled="inchange" :envoyer="appliquer">
    <template #default="{ envoi }">
      <Vignette v-if="c.hasSnapshot" :c="c" direct="" :rythme="1000" />
      <Etat v-if="!lu" nu :charge="!echec" :erreur="echec" attente="Lecture des réglages de la caméra…" @essayer="lire" />
      <template v-else>
        <div class="champs"><div v-for="n in lu.niveaux" :key="n.key" class="field"><label :for="`img-${n.key}`" class="vid-niveau">{{ LIBELLES[n.key] }}<b>{{ saisie[n.key] }}</b></label><input :id="`img-${n.key}`" v-model="saisie[n.key]" type="range" :min="n.min" :max="n.max" :step="n.max - n.min > 10 ? 1 : 'any'"></div>
          <Champ v-if="lu.irCut" v-slot="{ id }" libelle="Jour ou nuit"><select :id="id" v-model="saisie.irCut"><option v-for="m in lu.irCut.modes" :key="m" :value="m">{{ MODES[m] || m }}</option></select></Champ></div>
        <p class="aide">Ces réglages modifient la caméra elle-même : l'enregistreur et les autres écrans voient la même image.</p>
        <Bouton v-if="lu.avant" ico="refresh" :disabled="envoi.occupe" @click="envoi.envoyer(retablir)">Rétablir les anciens réglages</Bouton>
      </template>
    </template>
    <template #gauche><Bouton class="vid-gauche" ico="edit" @click="ouvrir('modifier-camera', { id: c.id })">Nom et espace</Bouton></template>
  </FormFenetre>
</template>
