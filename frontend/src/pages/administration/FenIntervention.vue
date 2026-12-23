<!-- Nouvelle intervention, ou modification : objet et date (maquette), puis statut, équipement et note -->
<script setup>
import { computed, reactive } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { del, enc, post } from '../../etat/api.js';
import { equipements } from '../../etat/donnees.js';
import { relire } from '../../etat/lecture.js';
import { siteId } from '../../etat/site.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { aujourdhui } from './maintenance.js';

const p = defineProps({ ctx: { type: Object, required: true } }), x = p.ctx.x;
const f = reactive({ title: x?.title || '', date: x?.date || aujourdhui(), status: x?.status || 'todo', deviceId: x?.deviceId || '', note: x?.note || '' });
// Équipement retiré depuis : son dernier nom reste proposé, pour ne pas l'effacer en changeant autre chose
const retire = computed(() => (x?.deviceId && !equipements.value.some((d) => d.id === x.deviceId) ? x : null));
async function enregistrer() {
  if (!f.title.trim()) throw new Error("Indiquez l'intervention");
  if (!f.date) throw new Error('Indiquez la date');
  const c = { title: f.title.trim(), date: f.date, status: f.status, note: f.note.trim() };
  if (!retire.value || f.deviceId !== x.deviceId) c.deviceId = f.deviceId || null;
  await post(x ? `/interventions/${enc(x.id)}` : '/interventions', x ? c : { ...c, site: siteId.value });
  toast(x ? 'Intervention enregistrée' : 'Intervention ajoutée'); relire('/interventions');
}
const supprimer = (envoi) => envoi.envoyer(async () => { await del(`/interventions/${enc(x.id)}`); toast('Intervention supprimée'); relire('/interventions'); fermer(); });
</script>

<template>
  <FormFenetre v-slot="{ envoi }" :titre="x ? 'Modifier l’intervention' : 'Nouvelle intervention'" :ok="x ? 'Enregistrer' : 'Ajouter'" :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Intervention"><input :id="id" v-model="f.title" name="title" required maxlength="80" autocomplete="off"></Champ>
    <Champ v-slot="{ id }" libelle="Date"><input :id="id" v-model="f.date" name="date" type="date" required></Champ>
    <Champ v-slot="{ id }" libelle="Statut"><select :id="id" v-model="f.status" name="status"><option v-for="s in ctx.statuts" :key="s.id" :value="s.id">{{ s.label }}</option></select></Champ>
    <Champ v-slot="{ id }" libelle="Équipement concerné"><select :id="id" v-model="f.deviceId" name="deviceId"><option value="">Aucun en particulier</option><option v-if="retire" :value="retire.deviceId">{{ retire.deviceName }} (retiré)</option><option v-for="d in equipements" :key="d.id" :value="d.id">{{ d.name }}</option></select></Champ>
    <Champ v-slot="{ id }" libelle="Note"><textarea :id="id" v-model="f.note" name="note" rows="3" maxlength="500"></textarea></Champ>
    <div v-if="x" class="rang"><BoutonConfirme question="Supprimer cette intervention ?" :occupe="envoi.occupe" @confirme="supprimer(envoi)">Supprimer</BoutonConfirme></div>
  </FormFenetre>
</template>
