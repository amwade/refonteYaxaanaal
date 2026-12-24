<!-- Appareils trouvés sur le réseau, dans une fenêtre d'ajout (module, centrale, terminal) : une ligne choisie remplit l'adresse.
     genre : modules, alarm ou access ; boitier : identifiant du boîtier de site qui cherche ('' : la passerelle) ;
     v-model : adresse choisie ; @choisir : la ligne entière (marque, nom, mot de passe demandé), ou null. -->
<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import Bouton from '../ui/Bouton.vue';
import Champ from '../ui/Champ.vue';
import Ico from '../ui/Ico.vue';
import { nf } from '../commun/outils.js';
import { enc, post } from '../etat/api.js';
import { rafraichir } from '../etat/donnees.js';
import { relire } from '../etat/lecture.js';
import { toast } from '../ui/message.js';
import { DSC_VIA, GENRES, RESEAUX, dscEmptyHint, dscNotes, dscPlural, dscTitle, dscUsable } from './recherche.js';

const p = defineProps({ genre: { type: String, required: true }, boitier: { type: String, default: '' }, actif: { type: Boolean, default: true }, modelValue: { type: String, default: '' } });
const emit = defineEmits(['update:modelValue', 'choisir']);
const K = GENRES[p.genre];
const reseaux = ref(''), modifie = ref(false), occupe = ref(false), res = ref(null), deplace = ref(''), echec = ref(null);
let tour = 0; // réponse d'une recherche dépassée (autre boîtier) : ignorée

async function chercher() {
  if (occupe.value) return;
  const n = ++tour, boitier = p.boitier;
  occupe.value = true; res.value = null;
  const choixReseaux = modifie.value ? { networks: reseaux.value.trim() } : {};
  try {
    const r = boitier ? await post(`/boxes/${enc(boitier)}/scan`, { kind: p.genre, ...choixReseaux }) : await post(K.url, choixReseaux);
    if (n !== tour) return;
    modifie.value = false; reseaux.value = r.savedNetworks || '';
    if (!boitier) RESEAUX.saved = r.savedNetworks || '';
    // D'abord ce qu'on peut ajouter, puis les adresses changées, les probables, ce qui est à régler, enfin ce qui est déjà ajouté
    const rang = (c) => (c.known?.moved ? 1 : c.known ? 4 : !dscUsable(c) ? 3 : c.sure === false ? 2 : 0);
    r.items.sort((a, b) => rang(a) - rang(b));
    res.value = r;
  } catch (e) { if (n === tour) res.value = { erreur: e.message }; } finally { if (n === tour) occupe.value = false; }
}
const repartir = () => { tour++; occupe.value = false; res.value = null; echec.value = null; modifie.value = false; reseaux.value = p.boitier ? '' : RESEAUX.saved || ''; if (p.actif) chercher(); };
onMounted(repartir);
watch(() => [p.boitier, p.actif], repartir);

const etat = computed(() => {
  if (occupe.value) return p.boitier ? `Le boîtier cherche les ${K.many} sur le réseau du site${reseaux.value.trim() ? ` et dans ${reseaux.value.trim()}` : ''}…` : `Recherche des ${K.many} sur le réseau de la passerelle${reseaux.value.trim() ? ` et dans ${reseaux.value.trim()}… (jusqu'à une quinzaine de secondes)` : `… (${K.seconds})`}`;
  const r = res.value;
  if (!r) return '';
  if (r.erreur) return r.erreur;
  const n = r.items.length, bouts = [], ici = r.swept.filter((x) => x.local), autres = r.swept.filter((x) => !x.local);
  if (r.networks.length) bouts.push(`${p.boitier ? 'réseau du site' : 'réseau de la passerelle'} : ${r.networks.join(' ; ')}`);
  if (ici.length) bouts.push(`adresses analysées : ${ici.map((x) => x.text).join(', ')}`);
  if (autres.length) bouts.push(`${autres.map((x) => x.text).join(', ')} : ${nf(autres.reduce((a, x) => a + x.count, 0))} adresses analysées`);
  if (r.ignored) bouts.push(`${nf(r.ignored)} autre${r.ignored > 1 ? 's appareils' : ' appareil'} de sécurité ignoré${r.ignored > 1 ? 's' : ''} (caméras, enregistreurs…)`);
  return `${n ? dscPlural(p.genre, n) : `Aucun${K.fem ? 'e' : ''} ${K.one} n'a répondu`}${bouts.length ? ` · ${bouts.join(' · ')}` : ''}${n ? '' : '.'}`;
});
const faits = (c) => [c.address, p.genre === 'modules' && c.supported ? (c.meterOnly ? 'mesure seule' : c.relays ? `${nf(c.relays)} relais` : '') : '', c.mac && `MAC ${c.mac}`, c.firmware && `version ${c.firmware}`, `trouvé${K.fem ? 'e' : ''} par ${c.via.map((v) => DSC_VIA[v] || v).join(', ')}`].filter(Boolean).join(' · ');
function choisir(c) {
  const oui = p.modelValue !== c.address;
  emit('update:modelValue', oui ? c.address : ''); emit('choisir', oui ? c : null);
}
// Appareil déjà ajouté, retrouvé à une autre adresse : le serveur vérifie que c'est bien lui, puis change son adresse
async function deplacer(c) {
  deplace.value = c.address; echec.value = null;
  try { await post(K.adresse(enc(c.known.id)), { address: c.address }); toast(`${c.known.name} : nouvelle adresse enregistrée`); await Promise.all([rafraichir(), relire('/access')]); await chercher(); }
  catch (e) { echec.value = { address: c.address, text: e.message }; } finally { deplace.value = ''; }
}
</script>

<template>
  <section v-if="actif" class="recherche">
    <div class="panel-head"><h3 class="no-margin">{{ boitier ? K.title.replace('sur le réseau', 'sur le site') : K.title }}</h3><Bouton ico="search" :occupe="occupe" @click="chercher">{{ occupe ? 'Recherche…' : 'Rechercher de nouveau' }}</Bouton></div>
    <p class="small" role="status">{{ etat }}</p>
    <div v-if="res && !res.erreur" class="defile">
      <div v-for="c in res.items" :key="c.address" class="site-row" :class="{ choisie: modelValue === c.address }"><div class="cell-flex"><span class="device-logo"><Ico :n="K.icon" /></span><div><b>{{ dscTitle(genre, c) }}</b><span class="small">{{ faits(c) }}</span><span v-for="[t, x] in dscNotes(genre, c, echec)" :key="x" class="small" :class="t === 'warn' ? 'warn' : ''">{{ x }}</span></div></div>
        <Bouton v-if="dscUsable(c)" :primaire="modelValue === c.address" :aria-pressed="modelValue === c.address" @click="choisir(c)">{{ modelValue === c.address ? 'Choisi' : 'Choisir' }}</Bouton>
        <Bouton v-else-if="c.known?.moved && c.onLan" :occupe="Boolean(deplace)" @click="deplacer(c)">{{ deplace === c.address ? 'Mise à jour…' : "Mettre à jour l'adresse" }}</Bouton></div>
      <p v-if="!res.items.length" class="small">{{ dscEmptyHint(genre, res, boitier) }}</p>
    </div>
    <details><summary>Autres réseaux (VLAN){{ reseaux && !modifie ? ` : ${reseaux}` : '' }}</summary>
      <Champ v-slot="{ id }" libelle="Réseaux analysés adresse par adresse" :aide="`${boitier ? 'Le réseau du boîtier est toujours parcouru.' : K.intro} Séparez par une virgule, 1 024 adresses au plus chacun. Ils sont retenus ${boitier ? 'pour ce boîtier' : 'pour les prochaines recherches de modules, de centrales et de terminaux'}.`"><input :id="id" v-model="reseaux" placeholder="ex. 10.10.20.0/24" autocomplete="off" spellcheck="false" @input="modifie = true" @keydown.enter.prevent="chercher"></Champ></details>
  </section>
</template>
