<!-- Repères d'un fichier JSON (maquette ou export) : contrôlés par la passerelle, puis rattachés à la main aux repères de la pièce.
     Un fichier d'un autre scan est refusé : ses coordonnées n'ont pas de sens ici. Aucune association n'en vient jamais. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Tableau from '../../ui/Tableau.vue';
import { enc, post } from '../../etat/api.js';
import { toast } from '../../ui/message.js';
import { position, poserFiche } from './jumeau.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const f = p.ctx.fiche, route = `/twins/${enc(f.id)}/marks/import`;
const donnees = ref(null), marques = ref(null), liens = reactive({}), erreur = ref('');
const pris = (id, marque) => id !== '+' && Object.entries(liens).some(([m, d]) => d === id && m !== marque);
const n = computed(() => Object.values(liens).filter(Boolean).length);
async function lire(e) {
  const x = e.target.files?.[0];
  marques.value = null; erreur.value = ''; for (const k of Object.keys(liens)) delete liens[k];
  if (!x) return;
  try {
    if (x.size > 200000) throw new Error('Fichier de repères trop volumineux');
    let data; try { data = JSON.parse(await x.text()); } catch { throw new Error("Ce fichier n'est pas un JSON lisible"); }
    marques.value = (await post(route, { version: f.model.v, data })).marks; donnees.value = data;
  } catch (err) { erreur.value = err.message; }
}
async function importer() {
  const r = await post(route, { version: f.model.v, data: donnees.value, links: Object.fromEntries(Object.entries(liens).filter(([, d]) => d)) });
  poserFiche(p.ctx.lecture, r.twin); toast(r.placed > 1 ? `${r.placed} positions importées` : 'Position importée');
}
</script>

<template>
  <FormFenetre titre="Importer des repères" :texte="`${f.name} · scan ${f.model.scan}`" large :ok="n ? `Importer ${n} position${n > 1 ? 's' : ''}` : 'Importer'" :disabled="!n" :envoyer="importer">
    <Champ v-slot="{ id }" libelle="Fichier de repères (JSON)" :erreur="erreur" aide="Export d'une pièce issue de ce même scan : positions en mètres, axe Y vertical. Un fichier d'un autre scan est refusé."><input :id="id" type="file" accept=".json,application/json" @change="lire"></Champ>
    <template v-if="marques"><p>Choisissez le repère de la pièce qui reçoit chaque position. Une ligne sans choix est ignorée. L'équipement associé ne change pas.</p>
      <Tableau titre="Repères du fichier" :cols="['Repère du fichier', 'Position (m)', 'Repère de la pièce']"><tr v-for="x in marques" :key="x.id"><td><b>{{ x.label || x.id }}</b></td><td>{{ position(x.xyz) }}</td>
        <td><select v-model="liens[x.id]" class="champ" :aria-label="`Repère de la pièce pour ${x.label || x.id}`"><option :value="undefined">Ignorer</option><option v-for="m in f.marks" :key="m.id" :value="m.id" :disabled="pris(m.id, x.id)">{{ m.label }}</option><option value="+">Nouveau repère</option></select></td></tr></Tableau></template>
  </FormFenetre>
</template>
