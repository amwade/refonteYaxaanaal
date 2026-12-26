<!-- Délestage (« energy-load » de la maquette) : mode, simulation, journal. Dessous : seuils, décisions, équipements délestables.
     Le bouton « Simuler » de la maquette n'a pas de route : la ligne montre la simulation en cours. -->
<script setup>
import { computed, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import Entete from '../../ui/Entete.vue';
import Etat from '../../ui/Etat.vue';
import Ico from '../../ui/Ico.vue';
import LigneReglage from '../../ui/LigneReglage.vue';
import Panneau from '../../ui/Panneau.vue';
import Pastille from '../../ui/Pastille.vue';
import SectionTitre from '../../ui/SectionTitre.vue';
import Tableau from '../../ui/Tableau.vue';
import Evenements from '../../blocs/Evenements.vue';
import { nf, plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { compteur, rafraichir } from '../../etat/donnees.js';
import { useLecture } from '../../etat/lecture.js';
import { aller } from '../../coque/navigation.js';
import { demander, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import SansCompteur from './SansCompteur.vue';
import SeuilsDelestage from './SeuilsDelestage.vue';
import { AIDE, MODES, decision, etatDelestable, instant, nomMode } from './decisions.js';

const id = computed(() => compteur.value?.id || '');
const l = useLecture(() => (id.value ? `/meters/${enc(id.value)}/shed` : ''), 10000);
const d = computed(() => l.v);
const occupe = ref(''), echec = ref('');
async function regler(corps) {
  const cible = id.value, v = await post(`/meters/${enc(cible)}/shed`, corps);
  if (cible === id.value) l.poser(v);
  await rafraichir();
}
const coupes = computed(() => d.value.items.filter((x) => x.shed).map((x) => x.name));
const sous = computed(() => (d.value?.mode === 'on' ? 'Mode actif : de vrais équipements sont coupés, puis rallumés.' : 'Configuration et simulation, sans action sur les équipements.'));
const simulation = computed(() => {
  const v = d.value, n = coupes.value.length, derniere = v.decisions.find((x) => x.sim);
  if (v.unavailable) return 'Arrêtée.';
  if (v.mode === 'off') return "Arrêtée. En mode Simulation, la plateforme note ce qu'elle couperait, sans rien couper.";
  if (v.mode === 'on') return 'Arrêtée : en mode Actif, les décisions sont appliquées.';
  if (!v.subscribedKw || !v.items.length) return 'Aucune décision possible pour le moment.';
  return `${n ? `${n} ${plural(n, 'équipement')} ${plural(n, 'serait', 'seraient')} ${plural(n, 'coupé')} en ce moment : ${coupes.value.join(', ')}.` : "Rien ne serait coupé en ce moment."}${derniere ? ` Dernière décision : ${instant(derniere.ts)}.` : ''}`;
});
async function changerMode(ev) {
  const mode = ev.target.value, v = d.value;
  ev.target.value = v.mode; // la liste suit le mode en service, pas le choix en attente
  if (mode === v.mode) return;
  const faire = async () => { const rallume = v.mode === 'on'; await regler({ mode }); toast(`Délestage : mode ${nomMode(mode).toLowerCase()}${rallume ? ', équipements coupés rallumés' : ''}`); };
  if (mode === 'on') {
    const n = v.items.length, seuil = v.subscribedKw ? `au-dessus de ${nf((v.subscribedKw * v.startPct) / 100, 1)} kW (${nf(v.startPct)} % de la souscription)` : '';
    demander({ titre: 'Passer le délestage en mode actif', texte: !seuil ? "La puissance souscrite n'est pas renseignée : aucun équipement ne sera coupé tant qu'elle manque. Ensuite, de vrais équipements seront coupés." : n ? `De vrais équipements seront coupés ${seuil} : ${v.items.map((x) => x.name).join(', ')}. Chacun est rallumé quand la puissance redescend, ou après ${v.limits.maxShedMin} min au plus.` : `Aucun équipement n'est délestable pour l'instant. Ceux que vous désignerez seront réellement coupés ${seuil}.`, ok: 'Activer le délestage', danger: true }, faire);
    return;
  }
  occupe.value = 'mode'; echec.value = '';
  try { await faire(); } catch (e) { echec.value = e.message; } finally { occupe.value = ''; }
}
async function priorite(it, ev) {
  const p = ev.target.value;
  occupe.value = it.id; echec.value = '';
  try { await post(`/devices/${enc(it.id)}/settings`, { shed: p ? { priority: Number(p) } : null }); toast(p ? `${it.name} : priorité ${p}` : `${it.name} n'est plus délestable`); await Promise.all([l.recharger(), rafraichir()]); }
  catch (e) { echec.value = e.message; ev.target.value = String(it.priority); } finally { occupe.value = ''; }
}
const duDelestage = (e) => e.kind === 'shed' || (e.kind === 'settings' && e.deviceId === id.value && e.text.includes('délestage'));
</script>

<template>
  <Entete titre="Délestage" :sous="sous" />
  <template v-if="!compteur"><SansCompteur /><p class="small">Le délestage compare la puissance du compteur principal à la puissance souscrite : sans compteur, il ne décide jamais.</p></template>
  <Etat v-else-if="!d" :charge="l.charge" :erreur="l.erreur" @essayer="l.recharger()" />
  <template v-else>
    <Panneau titre="Mode de délestage" class="mode-delestage">
      <p v-if="d.unavailable" class="small" role="note">{{ d.unavailable }}.</p>
      <LigneReglage titre="Mode" :texte="AIDE[d.mode]"><select id="load-mode" class="module-select" aria-label="Mode de délestage" :value="d.mode" :disabled="occupe === 'mode' || Boolean(d.unavailable)" @change="changerMode"><option v-for="[k, t] in MODES" :key="k" :value="k">{{ t }}</option></select></LigneReglage>
      <LigneReglage titre="Simulation" :texte="simulation"><Pastille :ton="d.mode === 'sim' ? 'good' : ''" :point="d.mode === 'sim'">{{ d.mode === 'sim' ? 'En cours' : 'Arrêtée' }}</Pastille></LigneReglage>
      <LigneReglage v-if="!d.subscribedKw && !d.unavailable" titre="Puissance souscrite" texte="Non renseignée : sans elle, le délestage ne décide jamais."><Bouton primaire @click="ouvrir('abonnement-compteur', { id })">Renseigner l'abonnement</Bouton></LigneReglage>
      <LigneReglage v-if="d.mode === 'on' && coupes.length" :titre="`${coupes.length} ${plural(coupes.length, 'équipement')} ${plural(coupes.length, 'coupé')} en ce moment`" :texte="coupes.join(', ')"><Pastille ton="warn">Délestage en cours</Pastille></LigneReglage>
      <p v-if="echec" class="error form-erreur" role="alert">{{ echec }}</p>
    </Panneau>
    <SectionTitre titre="Journal des événements" />
    <Evenements :limite="5" :filtre="duDelestage" />
    <div class="dash-grid espace-haut"><SeuilsDelestage v-if="!d.unavailable" :key="id" :d="d" :regler="regler" />
      <Panneau titre="Dernières décisions" :sous="`Compteur « ${compteur.name} »`">
        <div v-if="d.decisions.length" class="defile"><div v-for="x in d.decisions.map((q) => ({ q, t: decision(q) }))" :key="`${x.q.ts}${x.q.deviceId}${x.q.kind}`" class="event-row"><div class="cell-flex"><span class="device-logo" :class="x.t.coupe ? 'attention' : 'normal'"><Ico :n="x.t.coupe ? 'warning' : 'check'" :s="18" /></span><div><b>{{ x.t.titre }}</b><span class="small">{{ x.t.detail }}</span></div></div><div class="small"><time :datetime="new Date(x.q.ts).toISOString()">{{ instant(x.q.ts) }}</time></div></div></div>
        <div v-else class="empty">Aucune décision pour l'instant.</div>
      </Panneau></div>
    <SectionTitre titre="Équipements délestables"><button type="button" class="text-btn" @click="aller('devices')">Tous les équipements</button></SectionTitre>
    <Tableau :nombre="d.items.length" titre="Équipements délestables" vide="Aucun équipement délestable. Choisissez la priorité d'un équipement dans Domotique, Équipements, Modifier." :cols="['Équipement', 'Priorité', { t: 'Puissance', droite: true }, 'État', 'Dernière coupure']">
      <tr v-for="it in d.items" :key="it.id"><td class="nom-long"><b>{{ it.name }}</b><span v-if="it.building || it.room" class="small sous-nom">{{ [it.building, it.room].filter(Boolean).join(' › ') }}</span></td>
        <td><select class="module-select choix-priorite" :aria-label="`Priorité de ${it.name}`" :value="String(it.priority)" :disabled="occupe === it.id" @change="priorite(it, $event)"><option value="1">1 (d'abord)</option><option value="2">2</option><option value="3">3 (en dernier)</option><option value="">Retirer</option></select></td>
        <td class="droite">{{ it.online ? `${nf(it.powerW)} W` : '–' }}</td><td><Pastille :ton="etatDelestable(it, d.mode)[0]">{{ etatDelestable(it, d.mode)[1] }}</Pastille></td><td>{{ it.lastCut ? instant(it.lastCut) : '–' }}</td></tr>
    </Tableau>
  </template>
</template>
