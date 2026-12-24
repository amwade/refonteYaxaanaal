<!-- Armer ou désarmer (« arm » de la maquette) : centrale et partition s'il y en a plusieurs, mode total ou partiel, puis le code.
     ctx : { sens: 'arm' | 'disarm', centrale?, partition? } -->
<script setup>
import { computed, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Segments from '../../ui/Segments.vue';
import { toast } from '../../ui/message.js';
import { centrales } from '../../etat/donnees.js';
import { site } from '../../etat/site.js';
import { alerteZones, commander, etatPartie, ouverte, prete, zonesDe } from './alarme.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const armer = p.ctx.sens !== 'disarm';
const liste = computed(() => centrales.value.filter((a) => a.id === p.ctx.centrale || (!p.ctx.centrale && !a.restricted)));
const id = ref(p.ctx.centrale || liste.value.find(prete)?.id || liste.value[0]?.id || ''), partition = ref(String(p.ctx.partition ?? 'all')), mode = ref('away'), code = ref('');
const a = computed(() => liste.value.find((x) => x.id === id.value));
watch(id, () => { partition.value = 'all'; });
const parties = computed(() => a.value?.subsystems || []);
const partie = computed(() => parties.value.find((s) => String(s.id) === partition.value));
const enAlarme = computed(() => (partie.value ? [partie.value] : parties.value).some((s) => s.alarm));
const alerte = computed(() => (armer && a.value ? alerteZones(zonesDe(a.value, partition.value).filter((z) => !z.bypassed && (ouverte(z) || z.fault) && !(mode.value === 'stay' && z.stayAway))) : ''));
const cible = computed(() => (partie.value ? partie.value.name : parties.value.length > 1 ? 'toutes les partitions' : parties.value[0]?.name || ''));

async function envoyer() {
  if (!a.value) throw new Error("Cette centrale n'est plus enregistrée.");
  if (!/^\d{4,8}$/.test(code.value)) throw new Error('Saisissez le code : 4 à 8 chiffres');
  const subsystem = partie.value ? partie.value.id : parties.value.length === 1 ? parties.value[0].id : 'all', nom = `${a.value.name} · ${cible.value}`;
  try { await commander(a.value, armer ? { action: 'arm', subsystem, mode: mode.value, code: code.value } : { action: 'disarm', subsystem, code: code.value }); }
  catch (e) { code.value = ''; throw /refusé l'armement/.test(e.message) ? new Error(`${e.message}. Une zone ouverte ou en défaut peut empêcher l'armement : fermez-la ou contournez-la.`) : e; }
  toast(armer ? `${nom} : armement en cours (temporisation de sortie)` : `${nom} : désarmée`);
}
</script>

<template>
  <FormFenetre simple ico="shield" :titre="armer ? 'Armer la centrale ?' : 'Désarmer la centrale ?'" :texte="`${site.name}${a ? ` · ${a.name}${partie ? ` · ${partie.name}` : ''}` : ''}`" ok="Confirmer" attente="Envoi à la centrale…" :envoyer="envoyer">
    <Champ v-if="!ctx.centrale && liste.length > 1" v-slot="{ id: c }" libelle="Centrale"><select :id="c" v-model="id"><option v-for="x in liste" :key="x.id" :value="x.id">{{ x.name }}{{ x.online === false ? ' (hors ligne)' : '' }}</option></select></Champ>
    <Champ v-if="ctx.partition == null && parties.length > 1" v-slot="{ id: c }" libelle="Partition"><select :id="c" v-model="partition"><option value="all">Toutes les partitions</option><option v-for="s in parties" :key="s.id" :value="String(s.id)">{{ s.name }} ({{ etatPartie(s).toLowerCase() }})</option></select></Champ>
    <div v-if="armer" class="field"><b class="sec-libelle">Mode</b><Segments v-model="mode" libelle="Mode d'armement" :options="[['away', 'Total'], ['stay', 'Partiel']]" />
      <small class="aide">{{ mode === 'stay' ? 'Présence sur place : les zones « ignorées en partiel » restent désactivées.' : 'Toutes les zones sont surveillées. La temporisation de sortie démarre dès la validation.' }}</small></div>
    <p v-if="!armer && enAlarme" class="warn">L'alarme et la sirène s'arrêteront.</p>
    <p v-if="alerte" class="warn" role="status">{{ alerte }}</p>
    <Champ v-slot="{ id: c }" libelle="Code de commande" aide="4 à 8 chiffres, choisis à l'ajout de la centrale."><input :id="c" v-model.trim="code" type="password" inputmode="numeric" autocomplete="off" maxlength="8" autofocus></Champ>
  </FormFenetre>
</template>
