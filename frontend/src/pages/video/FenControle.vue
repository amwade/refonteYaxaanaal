<!-- Contrôle d'une caméra : image en direct, orientation et zoom tant que le bouton est tenu, positions, photo -->
<script setup>
import { computed, onMounted, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Champ from '../../ui/Champ.vue';
import Fenetre from '../../ui/Fenetre.vue';
import Ico from '../../ui/Ico.vue';
import Segments from '../../ui/Segments.vue';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import Vignette from '../../blocs/Vignette.vue';
import { enc, enregistrer, post } from '../../etat/api.js';
import { S, rafraichir } from '../../etat/donnees.js';
import { droits } from '../../etat/session.js';
import PositionsCamera from './PositionsCamera.vue';
import { useMouvement } from './mouvement.js';
import { AFFICHAGES, camera, orientable } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const c = computed(() => camera(p.ctx.id));
const erreur = ref(''), mode = ref('live'), occupe = ref(''), lecture = ref(0);
const { tenu, vitesse, tenir } = useMouvement(p.ctx.id, () => c.value?.controls, erreur);
const CROIX = [['haut', 'up', 'Vers le haut'], ['gauche', 'left', 'Vers la gauche'], ['droite', 'right', 'Vers la droite'], ['bas', 'down', 'Vers le bas']];
const premier = ref(null);
// Le clavier commande la caméra dès l'ouverture
onMounted(() => setTimeout(() => premier.value?.querySelector('[data-sens]')?.focus(), 90));

const agir = (nom, faire) => async () => {
  occupe.value = nom; erreur.value = '';
  try { await faire(); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
};
const photo = agir('photo', async () => {
  const r = await fetch(`/api/cameras/${enc(p.ctx.id)}/snapshot`, { cache: 'no-store', credentials: 'same-origin' });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
  const quand = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  toast(`Photo téléchargée : ${await enregistrer(r, `${p.ctx.id}-${quand}.${r.headers.get('Content-Type') === 'image/png' ? 'png' : 'jpg'}`)}`);
});
const relire = agir('capacites', async () => { await post(`/cameras/${enc(p.ctx.id)}/controls`); await rafraichir(); lecture.value++; });
</script>

<template>
  <Fenetre v-if="!c" titre="Caméra introuvable" texte="Elle n'est plus sur la plateforme, ou votre compte n'y a pas accès."><template #actions><Bouton @click="fermer">Fermer</Bouton></template></Fenetre>
  <Fenetre v-else large :titre="`Contrôler · ${c.name}`" :texte="c.room || ''">
    <Vignette :c="c" :direct="mode === 'live' ? 'sub' : ''" :rythme="1000" />
    <div v-if="S.video.running && c.live && c.hasSnapshot" class="rang espace-haut"><Segments v-model="mode" :options="AFFICHAGES" libelle="Affichage de la caméra" /></div>
    <div v-if="orientable(c)" class="vid-controle">
      <div ref="premier"><h3>Orientation et zoom</h3>
        <div class="vid-ptz">
          <div v-if="c.controls.pan" class="vid-croix" role="group" aria-label="Orienter la caméra"><button v-for="[s, i, l] in CROIX" :key="s" type="button" class="btn" :class="[`vers-${s}`, { primary: tenu === s }]" :data-sens="s" :aria-label="l" :title="l" @pointerdown.prevent="tenir(s)" @contextmenu.prevent><Ico :n="i" :s="18" /></button></div>
          <div class="vid-col"><div v-if="c.controls.zoom" class="rang" role="group" aria-label="Zoom"><button v-for="[s, l] in [['avant', 'Zoom +'], ['arriere', 'Zoom −']]" :key="s" type="button" class="btn" :class="{ primary: tenu === s }" :data-sens="s" @pointerdown.prevent="tenir(s)" @contextmenu.prevent>{{ l }}</button></div>
            <Champ v-slot="{ id }" libelle="Vitesse"><select :id="id" v-model="vitesse"><option :value="0.25">Lente</option><option :value="0.5">Normale</option><option :value="1">Rapide</option></select></Champ></div>
        </div>
        <p class="aide">Maintenez un bouton, ou les flèches et + ou − du clavier. La caméra s'arrête au relâchement.</p></div>
      <PositionsCamera :key="lecture" :c="c" @erreur="erreur = $event" />
    </div>
    <p v-else class="aide">{{ c.controls ? 'Caméra fixe : ni orientation ni zoom commandable.' : 'Capacités de la caméra pas encore lues.' }}</p>
    <p v-if="erreur" class="error form-erreur" role="alert">{{ erreur }}</p>
    <template #actions><Bouton v-if="c.hasSnapshot" ico="download" :occupe="occupe === 'photo'" @click="photo">Photo</Bouton><Bouton v-if="c.controls?.image && droits.gerer" ico="sun" @click="ouvrir('camera-image', { id: c.id })">Réglages d'image</Bouton><Bouton v-if="droits.administrer" ico="refresh" :occupe="occupe === 'capacites'" @click="relire">Relire les capacités</Bouton><Bouton primaire @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
