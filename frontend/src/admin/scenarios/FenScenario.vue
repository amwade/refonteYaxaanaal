<!-- Fenêtre « Ajouter un scénario » ou « Modifier le scénario » -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { toast } from '../../commun/session.js';
import { enc, post } from '../api.js';
import { closeModal, fenetre, useEnvoi, useFenetre } from '../ui.js';
import { SCN, SCN_ALARM, SCN_HINT, SCN_PHOTO, SCN_NEED, SCN_PRESETS, SCN_LEVEL, SCN_SENSOR, SCN_TIMED, loadScn } from './scenarios.js';

const form = ref(null);
const envoi = useEnvoi('scen');
const vide = () => ({ name: '', kind: 'armed', alarm: '', subsystem: '', mode: 'any', minutes: 15, sensor: '', threshold: '', offHoursOnly: false, switch: 'off', terminals: [], types: [], devices: [], cameras: [] });
const f = reactive(vide());
const edit = ref(null), o = ref(null), types = ref([]);

async function ouvrir(ctx) {
  if (!SCN.v) await loadScn(true);
  if (!SCN.v) { closeModal(); return; }
  const v = SCN.v, id = ctx?.id;
  const sc = id ? v.scenarios.find((x) => x.id === id) : SCN_PRESETS[ctx?.preset] || null;
  const w = sc?.when || { kind: 'armed', alarm: '', subsystem: '', mode: 'any' }, t = sc?.then || { switch: 'off', types: [], devices: [], cameras: [] };
  edit.value = id || null;
  o.value = v.options;
  Object.assign(f, vide(), {
    name: sc?.name || '', kind: w.kind, alarm: v.options.alarms.length > 1 ? w.alarm || '' : '', subsystem: String(w.subsystem ?? ''), mode: w.mode || 'any',
    minutes: w.minutes ?? (SCN_LEVEL[w.kind] ? 0 : 15), sensor: w.sensor || '', threshold: w.threshold ?? '', offHoursOnly: Boolean(sc?.offHoursOnly), switch: t.switch || '',
    terminals: [...(w.terminals || [])], types: [...(t.types || [])], devices: [...(t.devices || [])], cameras: [...(t.cameras || [])]
  });
  types.value = Object.keys(v.options.types).filter((k) => compte(k) || (t.types || []).includes(k));
  if (!subsPermises.value.includes(f.subsystem)) f.subsystem = '';
}
useFenetre('scen', ouvrir);

const compte = (k) => o.value.devices.filter((d) => d.type === k).length;
// Partitions de la centrale choisie (une seule centrale : la sienne)
const subs = computed(() => {
  if (!o.value) return [];
  const a = o.value.alarms;
  return (f.alarm ? a.find((x) => x.id === f.alarm) : a.length === 1 ? a[0] : null)?.subsystems || [];
});
const subsPermises = computed(() => ['', 'all', ...subs.value.map((s) => String(s.id))]);
// Capteurs que le déclencheur choisi sait lire
const capteurs = computed(() => (o.value?.sensors || []).filter((c) => c.kind === SCN_NEED[f.kind]));
const sansCapteur = computed(() => SCN_SENSOR.has(f.kind) && o.value && !capteurs.value.length);
watch(() => f.kind, (k) => {
  if (SCN_SENSOR.has(k) && !capteurs.value.some((c) => c.id === f.sensor)) f.sensor = '';
  if (SCN_LEVEL[k] && Number(f.minutes) > 30) f.minutes = 0;
  if (k === 'still' && Number(f.minutes) < 5) f.minutes = 15;
});
watch(() => f.alarm, () => { if (!subsPermises.value.includes(f.subsystem)) f.subsystem = ''; });
const veille = computed(() => f.kind === 'offhours-on');
const agit = computed(() => Boolean(veille.value ? 'off' : f.switch));
const photos = computed(() => SCN_PHOTO.has(f.kind));
const conseil = computed(() => `${SCN_HINT[f.kind] || ''}${sansCapteur.value ? (` Aucun capteur ${SCN_LEVEL[f.kind]?.aucun || 'de mouvement'} ajouté : ce scénario ne se déclenchera pas tant qu'il n'y en a pas.`) : ''}${SCN_ALARM.has(f.kind) && o.value && !o.value.alarms.length ? " Aucune centrale d'alarme enregistrée : ce scénario ne se déclenchera pas tant qu'il n'y en a pas." : ''}`);
const conseilPhotos = computed(() => {
  if (!photos.value || !o.value) return '';
  const n = SCN.v.notify;
  return !n.enabled ? "L'envoi des alertes est désactivé : les images ne partiront pas (voir Envoi des alertes)."
    : !n.recipients ? 'Aucun destinataire des alertes : ajoutez-en un dans Envoi des alertes pour recevoir les images.'
      : `Images envoyées par Telegram ou e-mail aux destinataires des alertes ${f.kind === 'forced' ? "du contrôle d'accès" : "de l'alarme"} (${o.value.maxCameras} caméras au plus).`;
});
// Un équipement déjà couvert par son type est coché d'office
const couvert = (d) => f.types.includes(d.type);
const coche = (d) => couvert(d) || f.devices.includes(d.id);
const cocher = (d, oui) => { f.devices = oui ? [...f.devices, d.id] : f.devices.filter((x) => x !== d.id); };
const camBloquee = (c) => !f.cameras.includes(c.id) && (!c.snapshot || f.cameras.length >= o.value.maxCameras);

const enregistrer = () => envoi.envoyer('Enregistrement…', async () => {
  const k = f.kind, dansOrdre = (liste, choix) => liste.filter((x) => choix.includes(x.id)).map((x) => x.id);
  const body = {
    name: f.name.trim(), offHoursOnly: f.offHoursOnly,
    when: { kind: k, sensor: f.sensor, threshold: f.threshold, alarm: f.alarm, subsystem: f.subsystem, mode: f.mode, minutes: f.minutes === '' ? '' : Number(f.minutes), terminals: dansOrdre(o.value.terminals, f.terminals) },
    then: { switch: k === 'offhours-on' ? 'off' : f.switch, types: types.value.filter((x) => f.types.includes(x)),
      devices: o.value.devices.filter((d) => !couvert(d) && f.devices.includes(d.id)).map((d) => d.id), cameras: dansOrdre(o.value.cameras, f.cameras) }
  };
  SCN.v = edit.value ? await post(`/scenarios/${enc(edit.value)}`, body) : await post('/scenarios', body);
  closeModal();
  toast(edit.value ? 'Scénario enregistré' : 'Scénario ajouté : « Exécuter » le lance une fois pour vérifier.');
});
</script>

<template>
  <form class="modal" id="m-scen" ref="form" :hidden="fenetre.nom !== 'scen'" @submit.prevent="enregistrer">
    <h3 id="m-scen-t">{{ edit ? 'Modifier le scénario' : 'Ajouter un scénario' }}</h3>
    <label>Nom<input name="name" v-model="f.name" maxlength="60" required placeholder="ex. Fermeture du soir"></label>
    <fieldset class="scn-box">
      <legend>Quand</legend>
      <label>Déclencheur<select name="kind" v-model="f.kind"><option v-for="(label, k) in o?.kinds" :key="k" :value="k">{{ label }}</option></select></label>
      <div class="form-grid" id="scn-alarm" :hidden="!SCN_ALARM.has(f.kind)">
        <label>Centrale<select name="alarm" v-model="f.alarm">
          <option value="">{{ !o || o.alarms.length > 1 ? 'Toutes les centrales' : o.alarms.length ? o.alarms[0].name : 'Aucune centrale enregistrée' }}</option>
          <template v-if="o?.alarms.length > 1"><option v-for="a in o.alarms" :key="a.id" :value="a.id">{{ a.name }}</option></template>
        </select></label>
        <label>Partition<select name="subsystem" v-model="f.subsystem"><option value="">N'importe quelle partition</option><option value="all">Toutes les partitions</option><option v-for="s in subs" :key="s.id" :value="String(s.id)">{{ s.name }}</option></select></label>
      </div>
      <label id="scn-mode" :hidden="f.kind !== 'armed'">Armement<select name="mode" v-model="f.mode"><option value="any">Total ou partiel</option><option value="away">Total seulement</option><option value="stay">Partiel seulement</option></select></label>
      <fieldset class="ntf-mods" id="scn-doors" :hidden="f.kind !== 'forced' && f.kind !== 'last-passage'"><legend>Terminaux (aucun coché : tous)</legend>
        <label v-for="x in o?.terminals" :key="x.id"><input type="checkbox" name="term" :value="x.id" v-model="f.terminals"> {{ x.name }}</label>
        <p v-if="o && !o.terminals.length" class="hint">Aucun terminal de contrôle d'accès enregistré : ce scénario ne se déclenchera pas tant qu'il n'y en a pas.</p>
      </fieldset>
      <div class="form-grid" id="scn-sensor" :hidden="!SCN_SENSOR.has(f.kind)">
        <label>Capteur<select name="sensor" v-model="f.sensor">
          <option value="">{{ SCN_LEVEL[f.kind]?.tous || 'Tous les capteurs de mouvement' }}</option>
          <option v-for="c in capteurs" :key="c.id" :value="c.id">{{ c.name }}{{ c.room ? ` · ${c.room}` : '' }}</option>
        </select></label>
        <label v-if="SCN_LEVEL[f.kind]">{{ SCN_LEVEL[f.kind].haut ? 'Au-dessus de' : 'En dessous de' }} ({{ SCN_LEVEL[f.kind].unit }})<input name="threshold" v-model="f.threshold" type="number" :min="SCN_LEVEL[f.kind].min" :max="SCN_LEVEL[f.kind].max" :step="SCN_LEVEL[f.kind].step" inputmode="decimal" required :placeholder="SCN_LEVEL[f.kind].ph"></label>
        <label v-if="SCN_LEVEL[f.kind]">Depuis (minutes, 0 à 30)<input name="minutes" v-model="f.minutes" type="number" min="0" max="30" step="1" inputmode="numeric" placeholder="0"></label>
        <label v-if="f.kind === 'still'">Sans mouvement depuis (minutes)<input name="minutes" v-model="f.minutes" type="number" min="5" max="240" step="1" inputmode="numeric" placeholder="15"></label>
      </div>
      <label id="scn-min" :hidden="!SCN_TIMED.has(f.kind)">{{ veille ? 'En marche depuis (minutes)' : 'Sans passage depuis (minutes)' }}<input name="minutes" v-model="f.minutes" type="number" min="5" max="240" step="1" inputmode="numeric" placeholder="15"></label>
      <div class="ntf-mods" id="scn-off" :hidden="SCN_TIMED.has(f.kind)"><label><input type="checkbox" name="offHoursOnly" v-model="f.offHoursOnly"> Seulement hors horaires d'occupation</label></div>
      <p class="hint" id="scn-when-hint">{{ conseil }}</p>
    </fieldset>
    <fieldset class="scn-box">
      <legend>Alors</legend>
      <label id="scn-sw" :hidden="veille">Équipements<select name="switch" v-model="f.switch"><option value="">Ne rien commander</option><option value="off">Les éteindre</option><option value="on">Les allumer</option></select></label>
      <fieldset class="ntf-mods" id="scn-types" :hidden="!agit"><legend>{{ veille ? 'Équipements surveillés, par type (y compris ceux ajoutés plus tard)' : 'Par type (y compris ceux ajoutés plus tard)' }}</legend>
        <label v-for="k in types" :key="k"><input type="checkbox" name="type" :value="k" v-model="f.types"> {{ o.types[k] }} ({{ compte(k) }})</label>
        <p v-if="o && !types.length" class="hint">Aucun équipement à relais enregistré.</p>
      </fieldset>
      <fieldset class="ntf-mods" id="scn-devs" :hidden="!agit || !o?.devices.length"><legend>Ou un par un</legend>
        <label v-for="d in o?.devices" :key="d.id"><input type="checkbox" name="dev" :value="d.id" :data-type="d.type" :checked="coche(d)" :disabled="couvert(d)" @change="cocher(d, $event.target.checked)"> {{ d.name }}<span v-if="d.room" class="muted">· {{ d.room }}</span></label>
      </fieldset>
      <fieldset class="ntf-mods scn-cams" id="scn-cams" :hidden="!photos"><legend>Envoyer l'image de ces caméras</legend>
        <label v-for="c in o?.cameras" :key="c.id"><input type="checkbox" name="cam" :value="c.id" v-model="f.cameras" :disabled="camBloquee(c)"> {{ c.name }}<span v-if="c.room" class="muted">· {{ c.room }}</span><span v-if="!c.snapshot" class="muted">(pas d'image fixe)</span></label>
        <p v-if="o && !o.cameras.length" class="hint">Aucune caméra enregistrée.</p>
      </fieldset>
      <p class="hint" id="scn-cams-hint" :hidden="!photos">{{ conseilPhotos }}</p>
    </fieldset>
    <p class="form-err" :hidden="!envoi.erreur">{{ envoi.erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Annuler</button><button class="btn-primary" :disabled="Boolean(envoi.attente)">{{ envoi.attente || (edit ? 'Enregistrer' : 'Ajouter') }}</button></div>
  </form>
</template>
