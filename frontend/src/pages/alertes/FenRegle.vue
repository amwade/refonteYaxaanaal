<!-- Fenêtre « Nouvelle automatisation » (fonction fieldsForRule), aussi pour modifier une règle. Mêmes champs, dans le même ordre ;
     « Plusieurs équipements » ouvre le choix par type et un par un. ctx : { id } pour modifier, { modele } pour partir d'un modèle. -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import Etat from '../../ui/Etat.vue';
import Fenetre from '../../ui/Fenetre.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import ChoixDeclencheur from './ChoixDeclencheur.vue';
import ChoixEquipements from './ChoixEquipements.vue';
import { del, enc, post } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { quand } from '../../etat/equipements.js';
import { useLecture } from '../../etat/lecture.js';
import { nomSite, plusieursSites } from '../../etat/site.js';
import { fermer } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { IMAGES, MODELES, SEUIL } from './regles.js';

const p = defineProps({ ctx: { type: Object, default: null } });
const l = useLecture('/scenarios', 30000);
const o = computed(() => l.v?.options);
const id = p.ctx?.id || '';
const regle = computed(() => l.v?.scenarios.find((x) => x.id === id) || null);
const f = reactive({ name: '', kind: '', alarm: '', subsystem: '', mode: 'any', minutes: 15, sensor: '', threshold: '', at: '19:00', days: [], offHoursOnly: false, switch: 'on', terminals: [], types: [], devices: [], cameras: [] });
const pret = ref(false), plusieurs = ref(false);

// Rempli une fois, à la première lecture : la relecture suivante n'efface pas ce qui est en cours de saisie
watch(() => l.v, (v) => {
  if (!v || pret.value) return;
  const sc = id ? v.scenarios.find((x) => x.id === id) : MODELES[p.ctx?.modele], w = sc?.when || {}, t = sc?.then || {};
  Object.assign(f, { name: sc?.name || '', kind: w.kind || ('motion' in v.options.kinds ? 'motion' : 'armed'), alarm: v.options.alarms.length > 1 ? w.alarm || '' : '', subsystem: String(w.subsystem ?? ''), mode: w.mode || 'any',
    minutes: w.minutes ?? (SEUIL[w.kind] ? 0 : 15), sensor: w.sensor || '', threshold: w.threshold ?? '', at: w.at || '19:00', days: w.days?.length === 7 ? [] : [...(w.days || [])], offHoursOnly: Boolean(sc?.offHoursOnly),
    switch: sc ? t.switch || '' : 'on', terminals: [...(w.terminals || [])], types: [...(t.types || [])], devices: [...(t.devices || [])], cameras: [...(t.cameras || [])] });
  plusieurs.value = f.types.length + f.devices.length > 1;
  pret.value = true;
}, { immediate: true });

const types = computed(() => Object.entries(o.value.types).map(([t, label]) => ({ id: t, label, count: o.value.devices.filter((d) => d.type === t).length })).filter((t) => t.count || f.types.includes(t.id)));
const equipements = computed(() => o.value.devices.map((d) => ({ ...d, sous: [d.room, plusieursSites.value && nomSite(S.tous.devices.find((x) => x.id === d.id)?.site)].filter(Boolean).join(' · ') })));
const surveille = computed(() => f.kind === 'offhours-on'); // les équipements surveillés sont ceux qu'elle éteint
const images = computed(() => IMAGES.has(f.kind)), commande = computed(() => (surveille.value ? 'off' : f.switch));
watch(images, (oui) => { if (!oui && !f.switch) f.switch = 'off'; });

// Champ « Équipement » : un type, un seul équipement, ou plusieurs (les cases)
const cible = computed({
  get: () => (plusieurs.value ? '*' : f.types.length ? `type ${f.types[0]}` : f.devices.length ? `un ${f.devices[0]}` : ''),
  set: (v) => { plusieurs.value = v === '*'; if (v === '*') return; f.types = v.startsWith('type ') ? [v.slice(5)] : []; f.devices = v.startsWith('un ') ? [v.slice(3)] : []; }
});
const bloquee = (c) => !f.cameras.includes(c.id) && (!c.snapshot || f.cameras.length >= o.value.maxCameras);
const conseilImages = computed(() => { const n = l.v.notify; return !n.enabled ? "L'envoi des alertes est désactivé : les images ne partiront pas (Alertes, Destinataires)."
  : !n.recipients ? 'Aucun destinataire : ajoutez-en un dans Alertes, Destinataires, pour recevoir les images.'
    : `Images envoyées par Telegram ou e-mail aux destinataires des alertes ${f.kind === 'forced' ? "du contrôle d'accès" : "de l'alarme"} (${o.value.maxCameras} caméras au plus).`; });

async function enregistrer() {
  const k = f.kind, garder = (liste, choix) => liste.filter((x) => choix.includes(x.id)).map((x) => x.id);
  const corps = { name: f.name.trim(), offHoursOnly: f.offHoursOnly,
    when: { kind: k, sensor: f.sensor, threshold: f.threshold, alarm: f.alarm, subsystem: f.subsystem, mode: f.mode, minutes: f.minutes === '' ? '' : Number(f.minutes), terminals: garder(o.value.terminals, f.terminals), ...(k === 'time' && { at: f.at, days: f.days }) },
    then: { switch: commande.value, types: garder(types.value, f.types), devices: o.value.devices.filter((d) => !f.types.includes(d.type) && f.devices.includes(d.id)).map((d) => d.id), cameras: images.value ? garder(o.value.cameras, f.cameras) : [] } };
  l.poser(id ? await post(`/scenarios/${enc(id)}`, corps) : await post('/scenarios', corps));
  toast(id ? 'Règle enregistrée' : 'Règle créée : « Tester » la lance une fois pour vérifier.');
}
async function retirer() {
  try { const nom = regle.value.name; l.poser(await del(`/scenarios/${enc(id)}`)); fermer(); toast(`Règle retirée : ${nom}`); } catch (e) { toast(e.message); }
}
</script>

<template>
  <Fenetre v-if="!pret || (id && !regle)" :titre="id ? 'Modifier l\'automatisation' : 'Nouvelle automatisation'"><Etat nu :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()">Cette règle a été retirée.</Etat></Fenetre>
  <FormFenetre v-else :titre="id ? 'Modifier l\'automatisation' : 'Nouvelle automatisation'" texte="Définissez un déclencheur puis une action à tester." :ok="id ? 'Enregistrer' : 'Créer la règle'" :envoyer="enregistrer">
    <Champ v-slot="{ id: c }" libelle="Nom de la règle"><input :id="c" v-model="f.name" name="name" required maxlength="60" placeholder="Ex. lumière du soir" autofocus></Champ>
    <Champ v-slot="{ id: c }" libelle="Déclencheur"><select :id="c" v-model="f.kind" name="trigger"><option v-for="(t, k) in o.kinds" :key="k" :value="k">{{ t }}</option></select></Champ>
    <ChoixDeclencheur :f="f" :o="o" />
    <Champ v-slot="{ id: c }" :libelle="surveille ? 'Équipement surveillé' : 'Équipement'"><select :id="c" v-model="cible" name="target" :disabled="!commande">
      <option value="" disabled>{{ types.length ? 'Choisir' : 'Aucun équipement à relais enregistré' }}</option>
      <optgroup v-if="types.length" label="Tous ceux d'un type"><option v-for="t in types" :key="t.id" :value="`type ${t.id}`">{{ t.label }} ({{ t.count }})</option></optgroup>
      <optgroup v-if="equipements.length" label="Un seul"><option v-for="d in equipements" :key="d.id" :value="`un ${d.id}`">{{ [d.name, d.sous].filter(Boolean).join(' · ') }}</option></optgroup>
      <option v-if="types.length" value="*">Plusieurs équipements…</option></select></Champ>
    <ChoixEquipements v-if="plusieurs" v-model:choix-types="f.types" v-model:choix-un="f.devices" :legende="surveille ? 'Équipements surveillés' : 'Équipements'" :types="types" :equipements="equipements" :disabled="!commande" />
    <Champ v-slot="{ id: c }" libelle="Action"><select v-if="surveille" :id="c" name="action" disabled><option>Désactiver</option></select>
      <select v-else :id="c" v-model="f.switch" name="action"><option value="on">Activer</option><option value="off">Désactiver</option><option v-if="images" value="">Aucune commande, images seulement</option></select></Champ>
    <fieldset v-if="images"><legend>Envoyer l'image de ces caméras</legend>
      <div class="defile"><label v-for="c in o.cameras" :key="c.id" class="coche"><input v-model="f.cameras" type="checkbox" name="camera" :value="c.id" :disabled="bloquee(c)"><span>{{ c.name }}<small v-if="c.room || !c.snapshot">{{ [c.room, !c.snapshot && "pas d'image fixe"].filter(Boolean).join(' · ') }}</small></span></label></div>
      <p class="aide">{{ o.cameras.length ? conseilImages : 'Aucune caméra enregistrée.' }}</p></fieldset>
    <p v-if="regle?.last" class="aide" :class="{ warn: !regle.last.ok }">{{ regle.last.ok ? 'Dernière exécution' : 'Dernière exécution, en partie en échec' }} : {{ quand(regle.last.at) }} · {{ regle.last.reason }} · {{ regle.last.result }}</p>
    <template v-if="id" #gauche><BoutonConfirme ico="trash" class="al-gauche" question="Confirmer le retrait" @confirme="retirer">Retirer</BoutonConfirme></template>
  </FormFenetre>
</template>
