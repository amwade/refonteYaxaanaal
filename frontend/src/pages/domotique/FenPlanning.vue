<!-- Planning d'un équipement. Sans équipement ({}) : « Nouveau planning » (fonction newSchedule), arrêt quotidien d'office, équipement au
     choix. Avec ({ id }) : le planning de cet équipement. Aperçu des prochaines actions calculé par la passerelle. -->
<script setup>
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { toast } from '../../ui/message.js';
import Semaine from '../../blocs/Semaine.vue';
import { pourEditer, pourEnvoyer, semaineVide } from '../../blocs/semaine.js';
import { calWhen } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { S, equipements, rafraichir } from '../../etat/donnees.js';
import { lieuCourt, parLieu } from '../../etat/equipements.js';
import { siteDe, sites } from '../../etat/site.js';
import { copieModule, planRegle } from './textes.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const nouveau = !p.ctx.id;
const programme = (d) => Boolean(d.planning || d.autoOffAt);
// Ceux qui n'ont encore rien d'abord
const choix = computed(() => equipements.value.filter((d) => d.relay).sort((a, b) => programme(a) - programme(b) || parLieu(a, b)));
const id = ref(p.ctx.id || choix.value[0]?.id || '');
const d = computed(() => S.tous.devices.find((x) => x.id === id.value) || null);

const f = reactive({ regle: '', heure: '23:00', offAfter: 0, on: false, onBefore: 15, pauses: semaineVide(), pausesOn: true, week: semaineVide(), onCustom: true, feries: false, copie: false });
const semaineDuSite = (x) => { const s = sites.value.find((y) => y.id === siteDe(x)); return ((s?.main ? S.cfg.calendar : s?.calendar) || s?.calendar)?.week; };
function remplir(x) {
  const pl = x?.planning || null, site = pl?.mode === 'site' ? pl : null, propre = pl?.mode === 'custom' ? pl : null;
  Object.assign(f, { offAfter: site ? site.offAfter : 0, on: Boolean(site?.on), onBefore: site?.on ? site.onBefore : 15, pauses: pourEditer(site?.pauses), pausesOn: site?.pauses ? Boolean(site.pausesOn) : true,
    week: pourEditer(propre ? propre.week : semaineDuSite(x)), onCustom: propre ? Boolean(propre.on) : true, feries: propre?.holidays === 'normal', copie: x?.copyOffs ?? Boolean(x?.internet) });
  if (!nouveau) f.regle = !pl ? '' : pl.mode === 'custom' ? 'custom' : pl.pauses ? 'pauses' : 'site';
}
if (nouveau) f.regle = 'jour';
watch(id, () => remplir(d.value), { immediate: true });

const duSite = computed(() => f.regle === 'site' || f.regle === 'pauses');
const REGLES = [['site', 'Suivre les horaires du site', 'Semaine type, jours fériés et périodes particulières (ramadan) de la page Horaires et plannings.'],
  ['pauses', 'Horaires du site et arrêts propres', "Suit le site, plus des plages d'arrêt de cet équipement (pause du midi, délestage), avec rallumage à la fin si vous le souhaitez."],
  ['custom', 'Horaires propres à cet équipement', 'Éclairage extérieur, chambre froide, pompe : une plage peut finir le lendemain matin.']];
const options = nouveau ? [['jour', 'Arrêt quotidien', 'Éteint chaque jour à la même heure, sans jamais rallumer.'], ...REGLES] : [['', 'Aucun planning', 'La passerelle ne commande pas cet équipement selon les horaires.'], ...REGLES];
const aide = computed(() => options.find(([v]) => v === f.regle)?.[2] || '');
const entier = (v) => Math.min(120, Math.max(0, Math.round(Number(v) || 0)));
function planning() {
  if (duSite.value) {
    const site = { mode: 'site', offAfter: entier(f.offAfter), on: f.on, onBefore: entier(f.onBefore) };
    return f.regle === 'pauses' ? { ...site, pauses: pourEnvoyer(f.pauses), pausesOn: f.pausesOn } : site;
  }
  if (f.regle === 'custom') return { mode: 'custom', week: pourEnvoyer(f.week), on: f.onCustom, holidays: f.feries ? 'normal' : 'closed' };
  return f.regle === 'jour' ? d.value?.planning || null : null;
}
const arretQuotidien = () => (f.regle === 'jour' ? f.heure || null : d.value?.autoOffAt || null);

// Aperçu, un quart de seconde après la dernière saisie ; une réponse dépassée est ignorée
const apercu = ref(null);
let tour = 0, delai = null;
async function previsualiser() {
  const n = ++tour, x = d.value;
  if (!x) { apercu.value = null; return; }
  try { const r = await post('/plannings/preview', { planning: planning(), autoOffAt: arretQuotidien(), site: siteDe(x) }); if (n === tour) apercu.value = { suite: r.next }; }
  catch (e) { if (n === tour) apercu.value = { erreur: e.message }; }
}
watch([f, id], () => { clearTimeout(delai); delai = setTimeout(previsualiser, 250); }, { deep: true, immediate: true });
onScopeDispose(() => { clearTimeout(delai); tour++; });

const variateur = computed(() => d.value?.control === 'brightness'); // pas de copie des arrêts dans un variateur
const copiable = computed(() => !variateur.value && f.regle !== 'jour' && Boolean(f.regle || d.value?.autoOffAt || d.value?.offsCopy?.count));
const etatCopie = computed(() => copieModule(d.value));
async function enregistrer() {
  const x = d.value;
  if (!x) throw new Error('Choisissez un équipement.');
  if (f.regle === 'jour') {
    if (!f.heure) throw new Error("Saisissez l'heure d'arrêt.");
    await post(`/devices/${enc(x.id)}/settings`, { autoOffAt: f.heure });
    toast(`${x.name} : arrêt quotidien à ${f.heure}`);
  } else {
    const pl = planning();
    await post(`/devices/${enc(x.id)}/planning`, { planning: pl, ...(variateur.value ? {} : { copyOffs: f.copie }) });
    toast(pl ? `${x.name} : planning enregistré` : `${x.name} : planning retiré`);
  }
  await rafraichir();
}
const remplace = computed(() => {
  if (!nouveau || !d.value) return '';
  if (f.regle === 'jour') return d.value.autoOffAt ? `L'arrêt quotidien de ${d.value.autoOffAt} sera remplacé.` : '';
  return d.value.planning ? `Son planning actuel (${planRegle(d.value).toLowerCase()}) sera remplacé.` : '';
});
</script>

<template>
  <FormFenetre :large="Boolean(f.regle && f.regle !== 'jour')" :titre="nouveau ? 'Nouveau planning' : 'Planning de la semaine'" :texte="nouveau ? 'La passerelle envoie l\'arrêt à l\'équipement, à l\'heure prévue.' : [d?.name, d?.typeLabel, d && lieuCourt(d)].filter(Boolean).join(' · ')" :ok="nouveau ? 'Créer' : 'Enregistrer'" :disabled="!d" :envoyer="enregistrer">
    <p v-if="!d" class="empty">{{ nouveau ? "Aucun équipement avec relais sur ce site : rien à programmer." : "Cet équipement n'est plus sur la plateforme." }}</p>
    <template v-else>
      <Champ v-slot="{ id: c }" libelle="Planning" :aide="aide"><select :id="c" v-model="f.regle"><option v-for="[v, t] in options" :key="v" :value="v">{{ t }}</option></select></Champ>
      <Champ v-if="nouveau" v-slot="{ id: c }" libelle="Équipement" :aide="remplace"><select :id="c" v-model="id"><option v-for="x in choix" :key="x.id" :value="x.id">{{ [x.name, lieuCourt(x)].filter(Boolean).join(' · ') }}</option></select></Champ>
      <Champ v-if="f.regle === 'jour'" v-slot="{ id: c }" libelle="Heure d’arrêt"><input :id="c" v-model="f.heure" type="time"></Champ>
      <template v-if="duSite">
        <div class="champs"><Champ v-slot="{ id: c }" libelle="Éteindre après chaque fermeture (min)"><input :id="c" v-model.number="f.offAfter" type="number" min="0" max="120" step="1" inputmode="numeric"></Champ>
          <Champ v-slot="{ id: c }" libelle="Allumer avant l'ouverture (min)"><input :id="c" v-model.number="f.onBefore" type="number" min="0" max="120" step="1" inputmode="numeric" :disabled="!f.on"></Champ></div>
        <label class="coche"><input v-model="f.on" type="checkbox">Allumer aussi à chaque ouverture (climatiseur prêt à l'arrivée)</label>
      </template>
      <fieldset v-if="f.regle === 'pauses'"><legend>Plages d'arrêt</legend><Semaine v-model="f.pauses" />
        <p>Plages pendant lesquelles l'équipement est éteint. Une plage qui commence en dehors des ouvertures du site est sans effet ; elle ne peut pas passer minuit.</p>
        <label class="coche"><input v-model="f.pausesOn" type="checkbox">Rallumer à la fin de chaque plage, si le site est encore ouvert</label></fieldset>
      <fieldset v-if="f.regle === 'custom'"><legend>Plages de marche</legend><Semaine v-model="f.week" nuit />
        <p>Une plage qui finit avant de commencer (19:00 à 06:00) court jusqu'au lendemain matin ; elle doit être la dernière de la journée.</p>
        <label class="coche"><input v-model="f.onCustom" type="checkbox">Allumer au début de chaque plage (sinon, seulement éteindre à la fin)</label>
        <label class="coche"><input v-model="f.feries" type="checkbox">Appliquer aussi les jours fériés (sinon, rien ces jours-là)</label></fieldset>
      <div v-if="copiable"><label class="coche"><input v-model="f.copie" type="checkbox"><span>Copier aussi les arrêts dans le module<small>Le module éteint alors seul, 1 min après l'heure prévue, même sans Internet ou avec la passerelle arrêtée. Jamais d'allumage. 20 plannings au plus par module, avec ceux de l'application du fabricant.</small></span></label>
        <p v-if="etatCopie.texte" role="status" :class="{ bad: etatCopie.mal }">{{ etatCopie.texte }}</p></div>
      <h3>Prochaines actions (7 jours)</h3>
      <div aria-live="polite"><p v-if="!apercu">Calcul en cours…</p><p v-else-if="apercu.erreur" class="bad">{{ apercu.erreur }}</p>
        <ul v-else-if="apercu.suite.length" class="defile dom-actions"><li v-for="a in apercu.suite" :key="`${a.ts}${a.on}`"><time>{{ calWhen(a.ts) }}</time><b>{{ a.on ? 'Allumer' : 'Éteindre' }}</b><span class="small">{{ a.label }}</span></li></ul>
        <p v-else>{{ f.regle ? 'Aucune action dans les 7 prochains jours (jours fermés ou fériés).' : 'Aucune action programmée : la passerelle ne commande pas cet équipement selon les horaires.' }}</p></div>
      <p>Chaque action part une seule fois, à son heure ; un équipement rallumé à la main reste allumé jusqu'à l'action suivante. Passerelle arrêtée ou module injoignable à ce moment : rattrapage pendant 10 min pour un allumage, 1 h pour un arrêt.<template v-if="f.regle !== 'jour' && d.autoOffAt"> L'arrêt quotidien de {{ d.autoOffAt }} (Programmer l'arrêt) reste en place en plus du planning.</template></p>
    </template>
  </FormFenetre>
</template>
