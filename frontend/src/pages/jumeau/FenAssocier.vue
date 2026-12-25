<!-- Associer un repère à un équipement déjà ajouté à la plateforme : module, canal, puis capteurs séparés de la même pièce.
     Tout est choisi à la main ; rien n'est deviné d'après un nom, une adresse ou un numéro. -->
<script setup>
import { computed, ref, watch } from 'vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import Ico from '../../ui/Ico.vue';
import { enc, post } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { etatCourt, lieu, parLieu } from '../../etat/equipements.js';
import { rafraichir } from '../../etat/donnees.js';
import { siteDe } from '../../etat/site.js';
import { toast } from '../../ui/message.js';
import { dansPiece, lieuDe, poserFiche } from './jumeau.js';

const p = defineProps({ ctx: { type: Object, required: true } });
const f = p.ctx.fiche, m = f.marks.find((x) => x.id === p.ctx.id);
const nom = ref(m.label), equipement = ref(m.deviceId || ''), capteurs = ref([...m.sensors]);
const module = (d) => d.host || d.id, dit = (d) => [d.name, lieu(d)].filter(Boolean).join(' · ');
const pris = (id) => f.marks.find((x) => x.id !== m.id && (x.deviceId === id || x.sensors.includes(id)))?.label || '';
const duSite = computed(() => S.tous.devices.filter((d) => siteDe(d) === f.site)), ici = computed(() => duSite.value.filter((d) => dansPiece(f, d) || d.id === m.deviceId).sort(parLieu));
const ailleurs = computed(() => duSite.value.length - ici.value.length);
// Un module à plusieurs relais apporte un équipement par canal : on choisit le module, puis le canal
const modules = computed(() => { const g = new Map(); for (const d of ici.value) g.set(module(d), [...(g.get(module(d)) || []), d]); return [...g].map(([cle, l]) => ({ cle, canaux: l.sort((a, b) => (a.channel || 0) - (b.channel || 0)), nom: l.length > 1 ? `${l[0].modelLabel || 'Module'}, ${l.length} canaux : ${l.map((d) => d.name).join(', ')}` : dit(l[0]) })); });
const choisi = ref(''), canaux = computed(() => modules.value.find((x) => x.cle === choisi.value)?.canaux || []);
watch(modules, (l) => { if (!choisi.value) choisi.value = l.find((x) => x.canaux.some((d) => d.id === equipement.value))?.cle || ''; }, { immediate: true });
function choisirModule() { equipement.value = canaux.value.length === 1 && !pris(canaux.value[0].id) ? canaux.value[0].id : ''; }
const d = computed(() => duSite.value.find((x) => x.id === equipement.value) || null);
const lesCapteurs = computed(() => S.tous.sensors.filter((s) => (siteDe(s) === f.site && dansPiece(f, s)) || m.sensors.includes(s.id)).sort(parLieu));
// Un repère ajouté à la main peut aussi représenter un capteur seul
const capteurSeul = computed(() => m.role === 'other'), seul = ref(S.tous.sensors.some((s) => s.id === m.deviceId));
const cible = computed(() => equipement.value || null);
const module1 = computed(() => [d.value.modelLabel, d.value.channelCount > 1 && `relais ${(d.value.channel || 0) + 1} sur ${d.value.channelCount}`, d.value.host, etatCourt(d.value).texte.toLowerCase()].filter(Boolean).join(' · '));
const ROLES = { lamp: 'La lampe reçoit la luminosité seulement si le module est un variateur.', tv: 'Le module donne la puissance et coupe la prise. L’état propre du téléviseur n’est pas connu.', water: 'Le module donne l’état du relais et la puissance.', fridge: '' };
function basculer(id, on) { capteurs.value = on ? [...capteurs.value, id] : capteurs.value.filter((x) => x !== id); }
async function enregistrer() {
  if (choisi.value && !seul.value && !cible.value) throw new Error('Choisissez le canal du module');
  const corps = { version: f.model.v, rev: m.rev, label: nom.value.trim(), deviceId: cible.value, sensors: capteurs.value.filter((x) => x !== cible.value) };
  let r;
  try { r = await post(`/twins/${enc(f.id)}/marks/${enc(m.id)}`, corps); } catch (e) { if (e.conflict) p.ctx.lecture.recharger(); throw e; }
  poserFiche(p.ctx.lecture, r); rafraichir();
  toast(cible.value ? `${corps.label} : associé` : `${corps.label} : à associer`);
}
</script>

<template>
  <FormFenetre :titre="`Associer · ${m.label}`" :texte="`${f.name}${lieuDe(f) ? `, ${lieuDe(f)}` : ''}. L'équipement doit déjà être ajouté dans Domotique.`" large :envoyer="enregistrer">
    <Champ v-slot="{ id }" libelle="Nom du repère"><input :id="id" v-model="nom" name="label" maxlength="60" autocomplete="off"></Champ>
    <fieldset v-if="capteurSeul"><legend>Ce que montre ce repère</legend><div class="rang"><label class="coche"><input v-model="seul" type="radio" :value="false" @change="equipement = ''"><span>Un équipement</span></label><label class="coche"><input v-model="seul" type="radio" :value="true" @change="equipement = ''; choisi = ''"><span>Un capteur seul</span></label></div></fieldset>
    <template v-if="!seul">
      <Champ v-slot="{ id }" libelle="Module" :aide="modules.length ? '' : 'Aucun équipement dans cette pièce. Ajoutez-le dans Domotique, ou corrigez sa pièce.'"><select :id="id" v-model="choisi" @change="choisirModule"><option value="">Aucun, à associer plus tard</option><option v-for="x in modules" :key="x.cle" :value="x.cle" :disabled="x.canaux.every((c) => pris(c.id))">{{ x.nom }}{{ x.canaux.length === 1 && pris(x.canaux[0].id) ? ` (déjà sur « ${pris(x.canaux[0].id)} »)` : '' }}</option></select></Champ>
      <Champ v-if="canaux.length > 1" v-slot="{ id }" libelle="Canal du module"><select :id="id" v-model="equipement"><option value="">Choisir…</option><option v-for="c in canaux" :key="c.id" :value="c.id" :disabled="Boolean(pris(c.id))">Relais {{ (c.channel || 0) + 1 }} : {{ c.name }}{{ pris(c.id) ? ` (déjà sur « ${pris(c.id)} »)` : '' }}</option></select></Champ>
      <p v-if="d" class="aide jumeau-choisi"><b>{{ d.name }}</b> {{ module1 }}</p>
      <p v-if="ailleurs" class="aide">{{ ailleurs }} {{ ailleurs > 1 ? 'équipements du site sont rangés' : 'équipement du site est rangé' }} dans une autre pièce : {{ ailleurs > 1 ? 'ils ne sont pas proposés' : 'il n’est pas proposé' }}.</p>
      <p v-if="m.role === 'fridge'" class="jumeau-protege"><Ico n="lock" :s="15" /><span>À l'association, cet équipement est protégé contre les arrêts : aucun arrêt groupé, planning, scénario ni délestage ne peut l'éteindre. Seul un administrateur retire cette protection.</span></p>
      <p v-else-if="ROLES[m.role]" class="aide">{{ ROLES[m.role] }}</p></template>
    <Champ v-else v-slot="{ id }" libelle="Capteur"><select :id="id" v-model="equipement"><option value="">Choisir…</option><option v-for="s in lesCapteurs" :key="s.id" :value="s.id" :disabled="Boolean(pris(s.id))">{{ dit(s) }}</option></select></Champ>
    <fieldset v-if="!seul && lesCapteurs.length"><legend>Capteurs séparés (facultatif)</legend>
      <label v-for="s in lesCapteurs" :key="s.id" class="coche"><input type="checkbox" :checked="capteurs.includes(s.id)" :disabled="Boolean(pris(s.id)) || (capteurs.length >= 4 && !capteurs.includes(s.id))" @change="basculer(s.id, $event.target.checked)"><span>{{ s.name }}<small>{{ [s.kindLabel, lieu(s), pris(s.id) && `déjà sur « ${pris(s.id)} »`].filter(Boolean).join(' · ') }}</small></span></label></fieldset>
  </FormFenetre>
</template>
