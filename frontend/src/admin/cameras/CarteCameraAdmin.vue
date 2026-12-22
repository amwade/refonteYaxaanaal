<script setup>
import { computed, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import Relais from '../../commun/Relais.vue';
import { hhmm, plural } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { del, enc, post } from '../api.js';
import { refresh } from '../etat.js';
import { openModal } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import { camInfo, camLabel, camMatches, sorties } from './commun.js';

const p = defineProps({ c: Object });
const lien = ref(null), recherche = ref(false);
const etat = computed(() => (p.c.online === false ? ['bad', 'Hors ligne'] : p.c.online ? ['ok', 'En ligne'] : ['off', 'Vérification en cours']));
const notes = computed(() => {
  const c = p.c;
  return c.online === false ? [['bad', 'warn', c.lastError || 'Injoignable']]
    : c.snapshotPausedUntil > Date.now() ? [['warn', 'warn', `Mot de passe refusé : image et vidéo suspendues jusqu'à ${hhmm(c.snapshotPausedUntil)}. S'il a été changé dans la caméra, retirez-la puis ajoutez-la de nouveau.`]]
      : (c.notes || []).map((n) => ['', 'info', n]);
});
async function copier() {
  try {
    await navigator.clipboard.writeText(p.c.rtspUrl);
    toast('Lien copié. Le lecteur vidéo demandera le mot de passe de la caméra.');
  } catch {
    // navigator.clipboard n'existe qu'en https ou sur localhost : on sélectionne le lien à la place
    const r = document.createRange();
    r.selectNodeContents(lien.value); getSelection().removeAllRanges(); getSelection().addRange(r);
    toast('Lien sélectionné : copiez-le avec Ctrl+C (Cmd+C sur Mac).');
  }
}
async function chercherSorties() {
  recherche.value = true;
  try {
    const c = await post(`/cameras/${enc(p.c.id)}/relays`);
    toast(c.relays.length ? `${c.relays.length} ${plural(c.relays.length, 'sortie relais trouvée', 'sorties relais trouvées')}` : 'Cette caméra ne déclare aucune sortie relais');
  } catch (err) { toast(err.message); }
  await refresh(true);
  recherche.value = false;
}
async function retirer() {
  try { await del(`/cameras/${enc(p.c.id)}`); toast(`Caméra ${p.c.name} retirée. Rien n'est modifié dans la caméra elle-même.`); await refresh(true); } catch (err) { toast(err.message); }
}
</script>

<template>
  <article class="card cam-card" :id="`camc-${c.id}`" :hidden="!camMatches(c)">
    <div class="dev-h">
      <span class="dev-ic"><Icone n="cam" /></span>
      <div class="grow"><div class="dev-n">{{ c.name }}</div><div class="dev-m num">{{ [c.room, c.boxName && `boîtier « ${c.boxName} »`, c.host, camLabel(c)].filter(Boolean).join(' · ') }}</div></div>
      <span class="state" :class="etat[0]" data-f="st">{{ etat[1] }}</span>
    </div>
    <div class="cam-info num"><span v-for="x in camInfo(c)" :key="x">{{ x }}</span></div>
    <div class="stack-sm" data-f="note"><div v-for="[k, i, t] in notes" :key="t" class="dev-note" :class="k"><Icone :n="i" /><span>{{ t }}</span></div></div>
    <div data-f="relays"><Relais title="Sorties relais de la caméra" :rows="sorties(c)" /></div>
    <div v-if="c.rtspUrl" class="rtsp"><span>Lien du flux (VLC, enregistreur)</span><code data-f="rtsp" ref="lien">{{ c.rtspUrl }}</code></div>
    <div class="tools">
      <button type="button" class="btn-ghost sm cam-ctl-btn" :data-cam-ctl="c.id" @click="openModal('camctl', { id: c.id })">Contrôler{{ c.controls?.driver ? ' (PTZ)' : '' }}</button>
      <button v-if="c.rtspUrl" type="button" class="btn-ghost sm" :data-copy="c.id" @click="copier"><Icone n="copy" />Copier le lien</button>
      <a v-if="c.webUrl" class="btn-ghost sm" data-need="admin" :href="c.webUrl" target="_blank" rel="noopener noreferrer"><Icone n="ext" />Interface de la caméra</a>
      <a class="btn-ghost sm" href="/#cameras" target="_blank" rel="noopener"><Icone n="screen" />Voir en direct</a>
      <button v-if="c.method === 'onvif' && !(c.relays || []).length" type="button" class="btn-ghost sm" :data-cam-relays="c.id" :disabled="recherche" @click="chercherSorties"><template v-if="recherche">Recherche…</template><template v-else><Icone n="power" />Rechercher les sorties relais</template></button>
      <button v-if="c.method === 'onvif' || c.controls?.image" type="button" class="btn-ghost sm cam-img-btn" data-need="manage" :data-cam-image="c.id" @click="openModal('camimg', { id: c.id })"><Icone n="cam" />Réglages d'image</button>
      <button type="button" class="btn-ghost sm" :data-cam-edit="c.id" @click="openModal('camedit', { id: c.id })"><Icone n="edit" />Modifier</button>
      <span class="grow"></span>
      <BoutonConfirme class="btn-ghost sm btn-danger" :data-cam-del="c.id" confirm="Confirmer le retrait" @ok="retirer">Retirer</BoutonConfirme>
    </div>
  </article>
</template>
