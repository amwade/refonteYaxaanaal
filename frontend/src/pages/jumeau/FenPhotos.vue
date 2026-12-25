<!-- Photos d'une pièce : ajout (redressées, réduites, sans métadonnées) et retrait -->
<script setup>
import { ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Fenetre from '../../ui/Fenetre.vue';
import { del, enc, post } from '../../etat/api.js';
import { fermer, useGarde } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { preparerPhoto } from './fichiers.js';
import { poserFiche } from './jumeau.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const f = ref(p.ctx.fiche), champ = ref(null), occupe = ref(''), avance = ref(''), erreurs = ref([]);
const route = `/twins/${enc(f.value.id)}/photos`;
useGarde(() => !occupe.value);
const poser = (x) => { f.value = x; poserFiche(p.ctx.lecture, x); };
async function ajouter(e) {
  const fichiers = [...(e.target.files || [])];
  e.target.value = ''; erreurs.value = [];
  if (!fichiers.length) return;
  occupe.value = 'ajout';
  let n = 0;
  for (const [i, x] of fichiers.entries()) {
    avance.value = `Photo ${i + 1} sur ${fichiers.length}…`;
    // Une photo illisible n'arrête pas les autres
    try { poser(await post(route, { title: '', ...(await preparerPhoto(x)) })); n++; } catch (err) { erreurs.value.push(err.message); if (err.status === 409 || err.status === 401 || err.status === 403) break; }
  }
  occupe.value = ''; avance.value = '';
  if (n) toast(n > 1 ? `${n} photos ajoutées` : 'Photo ajoutée');
}
async function retirer(x) {
  occupe.value = x.id; erreurs.value = [];
  try { poser(await del(`${route}/${enc(x.id)}`)); toast('Photo retirée'); } catch (e) { erreurs.value = [e.message]; } finally { occupe.value = ''; }
}
</script>

<template>
  <Fenetre titre="Photos de la pièce" :texte="f.name" large>
    <div class="rang"><Bouton primaire ico="upload" :occupe="occupe === 'ajout'" @click="champ.click()">{{ avance || 'Ajouter des photos' }}</Bouton><input ref="champ" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden aria-label="Photos à ajouter" @change="ajouter"></div>
    <p class="aide">24 photos au plus. Chaque photo est redressée et réduite sur ce poste ; le lieu, la date et l'appareil enregistrés dans l'image ne sont pas envoyés.</p>
    <p v-for="(x, i) in erreurs" :key="i" class="error" role="alert">{{ x }}</p>
    <div v-if="f.photos.length" class="jumeau-photos gestion"><figure v-for="(x, i) in f.photos" :key="x.id"><img :src="`/api/twins/${enc(f.id)}/photos/${enc(x.id)}/thumb`" :alt="x.title || `Photo ${i + 1}`" loading="lazy"><BoutonConfirme ico="trash" question="Retirer ?" :occupe="occupe === x.id" :disabled="Boolean(occupe)" @confirme="retirer(x)">Retirer</BoutonConfirme></figure></div>
    <div v-else class="empty">Aucune photo pour cette pièce.</div>
    <template #actions><Bouton primaire :disabled="Boolean(occupe)" @click="fermer">Fermer</Bouton></template>
  </Fenetre>
</template>
