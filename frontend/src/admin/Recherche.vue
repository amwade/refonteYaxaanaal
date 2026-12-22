<!-- Section « trouvés sur le réseau » d'une fenêtre d'ajout : une ligne choisie remplit l'adresse (et la marque d'un terminal) -->
<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Icone from '../commun/Icone.vue';
import { nf } from '../commun/outils.js';
import { toast } from '../commun/session.js';
import { enc, post } from './api.js';
import { refresh } from './etat.js';
import { fenetre, useFenetre } from './ui.js';
import { accRelire } from './acces/acces.js';
import { DSC_VIA, KINDS, RESEAUX, dscEmptyHint, dscNotes, dscPlural, dscTitle, dscUsable } from './recherche.js';

const p = defineProps({ k: String, actif: { type: Boolean, default: true }, auto: { type: Boolean, default: true }, boitier: { type: String, default: '' } });
const K = KINDS[p.k];
const racine = ref(null), champ = ref(null), liste = ref(null);
const occupe = ref(false), res = ref(null), choix = ref(null), deplace = ref(null), echec = ref(null);
const reseauxBoitier = ref(''); // autres réseaux retenus pour le boîtier choisi
const retenus = computed(() => (p.boitier ? reseauxBoitier.value : RESEAUX.saved));
let modifie = false, tour = 0; // une réponse arrivée après un changement de boîtier est ignorée
const form = () => racine.value.closest('form');
const bouton = (i) => liste.value?.querySelector(`[data-dsc-pick="${i}"]`);

async function chercher() {
  if (occupe.value) return;
  const focus = document.activeElement?.dataset?.dscPick;
  const nets = champ.value.value.trim(), boitier = p.boitier, n = ++tour;
  occupe.value = true; res.value = null;
  try {
    const r = boitier ? await post(`/boxes/${enc(boitier)}/scan`, { kind: K.kind, ...(modifie ? { networks: nets } : {}) }) : await post(K.url, modifie ? { networks: nets } : {});
    if (n !== tour) return;
    modifie = false;
    if (boitier) reseauxBoitier.value = r.savedNetworks || ''; else RESEAUX.saved = r.savedNetworks || '';
    champ.value.value = r.savedNetworks || '';
    // D'abord ce qu'on peut ajouter, puis les appareils dont l'adresse a changé, les probables, ce qui est à régler,
    // enfin ce qui est déjà ajouté
    const rank = (c) => (c.known?.moved ? 1 : c.known ? 4 : !dscUsable(c) ? 3 : c.sure === false ? 2 : 0);
    r.items.sort((a, b) => rank(a) - rank(b));
    res.value = r;
    if (choix.value && !r.items.some((c) => c.address === choix.value && dscUsable(c))) choix.value = null;
  } catch (err) { if (n === tour) res.value = { error: boitier || err.status === 400 || err.status === 403 ? err.message : `Recherche impossible : ${err.message}` }; }
  finally { if (n === tour) occupe.value = false; if (focus !== undefined) nextTick(() => bouton(focus)?.focus()); }
}
useFenetre(p.k, async () => {
  tour++; occupe.value = false; res.value = null;
  choix.value = null; modifie = false; echec.value = null;
  if (RESEAUX.saved !== null) champ.value.value = RESEAUX.saved;
  await nextTick();
  if (p.actif && p.auto) chercher();
});
// Boîtier choisi (ou changé) dans la fenêtre : nouvelle recherche, sur son réseau
watch(() => p.boitier, async () => {
  tour++; occupe.value = false; res.value = null; choix.value = null; echec.value = null;
  modifie = false; reseauxBoitier.value = ''; champ.value.value = p.boitier ? '' : RESEAUX.saved || '';
  await nextTick();
  if (fenetre.nom === p.k && p.actif && p.auto) chercher();
});
watch(() => RESEAUX.saved, (v) => { if (!modifie && !p.boitier && champ.value) champ.value.value = v || ''; });

const etat = computed(() => {
  if (occupe.value) {
    if (p.boitier) return `Le boîtier cherche les ${K.many} sur le réseau du site${champ.value?.value.trim() ? ` et dans ${champ.value.value.trim()}` : ''}…`;
    const nets = champ.value?.value.trim();
    return `Recherche des ${K.many} sur le réseau de la passerelle${nets ? ` et dans ${nets}… (jusqu'à une quinzaine de secondes)` : `… (${K.seconds})`}`;
  }
  const r = res.value;
  if (!r) return '';
  if (r.error) return r.error;
  const n = r.items.length, parts = [];
  const local = r.swept.filter((x) => x.local), other = r.swept.filter((x) => !x.local);
  if (r.networks.length) parts.push(`${p.boitier ? 'réseau du site' : 'réseau de la passerelle'} : ${r.networks.join(' ; ')}`);
  if (local.length) parts.push(`adresses analysées : ${local.map((x) => x.text).join(', ')}`);
  if (other.length) parts.push(`${other.map((x) => x.text).join(', ')} : ${nf(other.reduce((a, x) => a + x.count, 0))} adresses analysées`);
  if (r.ignored) parts.push(`${nf(r.ignored)} autre${r.ignored > 1 ? 's' : ''} appareil${r.ignored > 1 ? 's' : ''} de sécurité ignoré${r.ignored > 1 ? 's' : ''} (caméras, enregistreurs…)`);
  return `${n ? dscPlural(p.k, n) : `Aucun${K.fem ? 'e' : ''} ${K.one} n'a répondu`}${parts.length ? ` · ${parts.join(' · ')}` : ''}${n ? '' : '.'}`;
});
const faits = (c) => {
  const relays = p.k === 'add' && c.supported ? (c.meterOnly ? 'mesure seule' : c.relays ? `${nf(c.relays)} relais` : '') : '';
  return [c.address, relays, c.mac && `MAC ${c.mac}`, c.firmware && `version ${c.firmware}`, `trouvé${K.fem ? 'e' : ''} par ${c.via.map((v) => DSC_VIA[v] || v).join(', ')}`].filter(Boolean).join(' · ');
};
const notes = (c) => dscNotes(p.k, c, echec.value);

// Choisir une ligne : adresse (et marque d'un terminal) remplies, puis le champ suivant utile prend la main
function choisir(c) {
  const f = form();
  if (!dscUsable(c)) return;
  choix.value = choix.value === c.address ? null : c.address;
  if (!choix.value) { if (f.host.value.trim() === c.address) f.host.value = ''; return; }
  let suivant = null;
  if (p.k === 'acc-term') {
    const brand = c.zk ? 'zkteco' : ['hikvision', 'dahua'].includes(c.brandId) ? c.brandId : 'auto';
    if (f.brand.value !== brand) { f.brand.value = brand; f.brand.dispatchEvent(new Event('change', { bubbles: true })); }
    if (!c.zk) { f.host.value = c.address; suivant = f.password; }
  } else {
    f.host.value = c.address;
    if (p.k === 'add') {
      if (c.deviceName && !f.name.value.trim()) f.name.value = c.deviceName;
      suivant = c.authEnabled ? f.password : f.name.value.trim() ? null : f.name;
    } else suivant = f.password;
  }
  if (suivant && !suivant.disabled) nextTick(() => suivant.focus()); // amené à l'écran : la liste peut être longue
}
// Appareil déjà ajouté retrouvé à une autre adresse : le serveur vérifie que c'est bien lui puis change son adresse
const CHEMIN = { add: (id) => `/devices/${enc(id)}/address`, alarm: (id) => `/alarms/${enc(id)}/address`, 'acc-term': (id) => `/access/terminals/${enc(id)}/address` };
async function deplacer(c) {
  if (!c.known?.moved || deplace.value || occupe.value) return;
  deplace.value = c.address; echec.value = null;
  try {
    await post(CHEMIN[p.k](c.known.id), { address: c.address });
    toast(`${c.known.name} : nouvelle adresse ${c.address} enregistrée`);
    if (p.k === 'acc-term') accRelire(); else refresh(true);
    deplace.value = null;
    await chercher();
  } catch (err) { echec.value = { address: c.address, text: err.message }; }
  finally { deplace.value = null; }
}
// Adresse modifiée à la main : la ligne choisie ne l'est plus
onMounted(() => form().host.addEventListener('input', () => { if (choix.value && form().host.value.trim() !== choix.value) choix.value = null; }));
</script>

<template>
  <section class="scan" ref="racine" :aria-labelledby="`dsc-${k}-t`" :hidden="!actif">
    <div class="scan-h"><b :id="`dsc-${k}-t`">{{ boitier ? K.title.replace('sur le réseau', 'sur le site') : K.title }}</b>
      <button type="button" class="btn-ghost sm" :id="`dsc-${k}-btn`" :disabled="occupe" @click="chercher">{{ occupe ? 'Recherche…' : 'Rechercher de nouveau' }}</button></div>
    <details class="scan-more"><summary>Autres réseaux (VLAN)<span class="num" :id="`dsc-${k}-sum`">{{ retenus ? ` : ${retenus}` : '' }}</span></summary>
      <label class="scan-nets">Réseaux analysés adresse par adresse
        <input :id="`dsc-${k}-nets`" ref="champ" data-nofocus placeholder="ex. 10.10.20.0/24" autocomplete="off" spellcheck="false" :aria-describedby="`dsc-${k}-h`" @input="modifie = true" @keydown.enter.prevent="chercher"></label>
      <p class="hint" :id="`dsc-${k}-h`">{{ boitier ? 'Le réseau du boîtier est toujours parcouru.' : K.intro }} Ajoutez ici les réseaux des appareils s'ils sont ailleurs (séparés par une virgule, 1 024 adresses au plus chacun) : ils sont retenus {{ boitier ? 'pour ce boîtier' : 'pour les prochaines recherches de modules, de centrales et de terminaux' }}. Entrée ou « Rechercher de nouveau » lance la recherche.</p>
    </details>
    <p class="scan-st muted small" :id="`dsc-${k}-st`" role="status">{{ etat }}</p>
    <div class="scan-list" :id="`dsc-${k}-list`" ref="liste">
      <template v-if="!occupe && res && !res.error">
        <div v-for="(c, i) in res.items" :key="c.address" class="scan-it" :class="{ off: !dscUsable(c), sel: choix === c.address }" :data-dsc-row="i" @click="dscUsable(c) && choisir(c)">
          <span class="dev-ic"><Icone :n="K.icon" /></span>
          <div class="grow">
            <div class="dev-n">{{ dscTitle(k, c) }}</div>
            <div class="dev-m num">{{ faits(c) }}</div>
            <div v-for="[t, x] in notes(c)" :key="x" class="dev-note" :class="t === 'info' ? '' : t"><Icone :n="t === 'ok' ? 'ok' : t === 'warn' ? 'warn' : 'info'" /><span>{{ x }}</span></div>
          </div>
          <button v-if="dscUsable(c)" type="button" class="btn-ghost sm" :data-dsc-pick="i" :aria-pressed="choix === c.address"><template v-if="choix === c.address"><Icone n="ok" />Choisi</template><template v-else>Choisir</template><span class="sr"> {{ dscTitle(k, c) }} {{ c.address }}</span></button>
          <button v-else-if="c.known?.moved && c.onLan" type="button" class="btn-ghost sm" :data-dsc-move="i" :disabled="Boolean(deplace)" @click.stop="deplacer(c)">{{ deplace === c.address ? 'Mise à jour…' : "Mettre à jour l'adresse" }}<span class="sr"> de {{ c.known.name }} : {{ c.address }}</span></button>
        </div>
        <p v-if="!res.items.length" class="hint">{{ dscEmptyHint(k, res, boitier) }}</p>
      </template>
    </div>
  </section>
</template>
