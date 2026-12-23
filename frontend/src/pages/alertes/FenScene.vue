<!-- Réglage d'une scène du site : ce qu'elle active, ce qu'elle désactive, et l'armement d'une centrale (absence et nuit). Une scène
     jamais réglée s'ouvre avec la proposition de la passerelle ; rien n'est commandé avant l'enregistrement puis un appui sur la scène. -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import ChoixEquipements from './ChoixEquipements.vue';
import { enc, post } from '../../etat/api.js';
import { useLecture } from '../../etat/lecture.js';
import { avecSite, plusieursSites, site, siteId } from '../../etat/site.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const du = siteId.value; // site affiché à l'ouverture : la fenêtre règle la scène de ce site
const l = useLecture(avecSite('/scenes', du), 30000);
const scene = computed(() => l.v?.scenes.find((x) => x.id === p.ctx.id) || null);
const o = computed(() => l.v.options);
const f = reactive({ on: { types: [], devices: [] }, off: { types: [], devices: [] }, armer: false, alarm: '', subsystem: 'all', mode: 'away' });
const pret = ref(false);
const copie = (x) => ({ types: [...(x?.types || [])], devices: [...(x?.devices || [])] });
watch(scene, (s) => {
  if (!s || pret.value) return;
  const r = s.configured ? s : s.suggested || s;
  Object.assign(f, { on: copie(r.on), off: copie(r.off), armer: Boolean(r.arm), alarm: r.arm?.alarm || l.v.options.alarms[0]?.id || '', subsystem: String(r.arm?.subsystem ?? 'all'), mode: r.arm?.mode || (s.id === 'night' ? 'stay' : 'away') });
  pret.value = true;
}, { immediate: true });
const equipements = computed(() => o.value.devices.map((d) => ({ ...d, sous: [d.building, d.room].filter(Boolean).join(' › ') })));
const arme = computed(() => ['away', 'night'].includes(p.ctx.id));
const partitions = computed(() => o.value.alarms.find((a) => a.id === f.alarm)?.subsystems || []);
watch(() => f.alarm, () => { if (f.subsystem !== 'all' && !partitions.value.some((s) => String(s.id) === f.subsystem)) f.subsystem = 'all'; });

const envoyer = async (corps) => l.poser(await post(`/scenes/${enc(p.ctx.id)}`, { site: du, ...corps }));
const vide = () => ({ types: [], devices: [] });
const propre = (x) => ({ types: x.types, devices: x.devices.filter((id) => !x.types.includes(o.value.devices.find((d) => d.id === id)?.type)) });
async function enregistrer() {
  const armement = arme.value && f.armer && f.alarm ? { alarm: f.alarm, subsystem: f.subsystem === 'all' ? 'all' : Number(f.subsystem), mode: f.mode } : null, on = propre(f.on), off = propre(f.off);
  if (!armement && ![on, off].some((x) => x.types.length || x.devices.length)) throw new Error('Choisissez au moins un équipement à activer ou à désactiver');
  await envoyer({ on, off, arm: armement });
  toast(`Scène réglée : ${scene.value.name}`);
}
async function retirer() {
  try { const nom = scene.value.name; await envoyer({ on: vide(), off: vide(), arm: null }); fermer(); toast(`Réglage retiré : ${nom}`); } catch (e) { toast(e.message); }
}
</script>

<template>
  <Fenetre v-if="!pret" titre="Réglage d'une scène"><Etat nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()">Scène inconnue.</Etat></Fenetre>
  <FormFenetre v-else :titre="scene.name" :texte="`${scene.detail}${plusieursSites ? `, ${site.name}` : ''}. ${scene.configured ? 'Un appui sur la scène exécute ce réglage.' : 'Proposition à vérifier : rien ne se passe avant l\'enregistrement, puis un appui sur la scène.'}`" :envoyer="enregistrer">
    <ChoixEquipements v-model:choix-types="f.on.types" v-model:choix-un="f.on.devices" legende="Activer" :types="o.types" :equipements="equipements" :autres="f.off" />
    <ChoixEquipements v-model:choix-types="f.off.types" v-model:choix-un="f.off.devices" legende="Désactiver" :types="o.types" :equipements="equipements" :autres="f.on" />
    <fieldset v-if="arme"><legend>Alarme</legend>
      <p v-if="!o.alarms.length" class="aide">Aucune centrale d'alarme sur ce site.</p>
      <template v-else>
        <label class="coche"><input v-model="f.armer" type="checkbox" name="armer"><span>Armer la centrale<small>Le code de commande est demandé à chaque exécution, il n'est pas gardé.</small></span></label>
        <div v-if="f.armer" class="champs">
          <Champ v-slot="{ id }" libelle="Centrale"><select :id="id" v-model="f.alarm" name="alarm"><option v-for="a in o.alarms" :key="a.id" :value="a.id">{{ a.name }}</option></select></Champ>
          <Champ v-slot="{ id }" libelle="Partition"><select :id="id" v-model="f.subsystem" name="subsystem"><option value="all">Toutes les partitions</option><option v-for="s in partitions" :key="s.id" :value="String(s.id)">{{ s.name }}</option></select></Champ>
          <Champ v-slot="{ id }" libelle="Armement"><select :id="id" v-model="f.mode" name="mode"><option value="away">Total</option><option value="stay">Partiel</option></select></Champ>
        </div>
      </template></fieldset>
    <p class="aide">Un équipement protégé par un code de commande n'est jamais commandé par une scène.</p>
    <template v-if="scene.configured" #gauche><BoutonConfirme ico="trash" class="al-gauche" question="Confirmer le retrait" @confirme="retirer">Retirer le réglage</BoutonConfirme></template>
  </FormFenetre>
</template>
