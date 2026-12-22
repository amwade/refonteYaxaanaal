<!-- Ajouter une caméra : recherche sur le réseau, ajout d'une ou de plusieurs caméras -->
<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { post } from '../api.js';
import { HOSTED } from '../etat.js';
import { boitiers, useVia } from './boitiers.js';
import ChoixBoitier from './ChoixBoitier.vue';
import { S, refresh } from '../etat.js';
import { closeModal, fenetre, gardes, useFenetre } from '../ui.js';
import ChampSite from '../ChampSite.vue';
import { lsBody } from '../parametres/sites-locaux.js';
import LigneRecherche from './LigneRecherche.vue';
import { camTitle, scanUsable } from './recherche.js';

const form = ref(null);
const scan = reactive({ busy: false, res: null, sel: new Set() });
let netsModifies = false;
// Ajout groupé : état de chaque adresse { state: wait|run|ok|fail|skip, text }
const lot = reactive({ running: false, stop: false, items: new Map() });
const prog = ref(null), erreur = ref(''), occupe = ref(false), modele = ref('ex. Entrée principale');
// Boîtier par lequel joindre la caméra ('' : réseau de la passerelle) : la recherche se fait alors sur son réseau
const via = useVia('cam');
let tour = 0; // une réponse arrivée après un changement de boîtier est ignorée
watch(via, (v, avant) => {
  if (fenetre.nom !== 'cam' || v === avant) return;
  scan.sel.clear(); lot.items.clear(); prog.value = null; erreur.value = '';
  champs().host.value = '';
  champs().namedItem('nets').value = ''; netsModifies = false;
  tour++; scan.busy = false; scan.res = null; etat.value = '';
  if (v || !HOSTED) chercher();
});

const champs = () => form.value.elements;
const trouvees = computed(() => scan.res?.cameras || []);
const utilisables = computed(() => trouvees.value.filter(scanUsable));
const n = computed(() => scan.sel.size);
const multi = computed(() => n.value > 1);
const tout = computed(() => utilisables.value.length > 0 && utilisables.value.every((c) => scan.sel.has(c.address)));
const etat = ref('');

function annoncer() {
  const r = scan.res;
  if (!r) return '';
  if (r.error) return r.error;
  const k = r.cameras.length, net = (r.networks.length ? ` · ${via.value ? 'réseau du site' : 'réseau de la passerelle'} : ${r.networks.join(' ; ')}` : '') +
    (r.swept?.length ? ` · ${r.swept.map((x) => x.text).join(', ')} : ${nf(r.scanned)} adresse${r.scanned > 1 ? 's' : ''} analysée${r.scanned > 1 ? 's' : ''}` : '');
  return k ? `${nf(k)} caméra${k > 1 ? 's' : ''} trouvée${k > 1 ? 's' : ''}${net}` : `Aucune caméra n'a répondu${net}.`;
}
// Une caméra cochée : champ « Adresse IP » rempli ; plusieurs : ajout groupé (ni adresse ni nom à saisir)
function remplir() { if (scan.sel.size === 1) champs().host.value = [...scan.sel][0]; }
function cocher(c, on) {
  if (!scanUsable(c) || lot.running) return;
  if (on) scan.sel.add(c.address); else scan.sel.delete(c.address);
  if (scan.sel.size === 1) {
    const only = trouvees.value.find((x) => x.address === [...scan.sel][0]);
    modele.value = only?.model ? `ex. ${camTitle(only)}` : 'ex. Entrée principale';
  } else if (!scan.sel.size && champs().host.value.trim() === c.address) champs().host.value = '';
  remplir();
}
function toutCocher() {
  const all = tout.value;
  scan.sel = new Set(all ? [] : utilisables.value.map((c) => c.address));
  if (all) champs().host.value = '';
  remplir();
}
async function chercher() {
  if (scan.busy || lot.running) return;
  scan.busy = true; scan.res = null; lot.items.clear();
  const nets = champs().namedItem('nets').value.trim(), boitier = via.value, n = ++tour;
  etat.value = boitier ? `Le boîtier cherche les caméras sur le réseau du site${nets ? ` et dans ${nets}` : ''}…` : nets ? `Recherche des caméras sur le réseau de la passerelle et dans ${nets}… (jusqu'à une quinzaine de secondes)` : 'Recherche des caméras sur le réseau (environ 4 secondes)…';
  try {
    const r = boitier ? await post(`/boxes/${encodeURIComponent(boitier)}/scan`, { kind: 'cameras', ...(netsModifies ? { networks: nets } : {}) }) : await post('/cameras/discover', netsModifies ? { networks: nets } : {});
    if (n !== tour) return;
    netsModifies = false; champs().namedItem('nets').value = r.savedNetworks || '';
    // D'abord les caméras qu'on peut ajouter, puis celles à régler (autre réseau, non activée), enfin celles déjà ajoutées
    const rank = (c) => (c.known ? 2 : c.onLan && c.activated !== false ? 0 : 1);
    r.cameras.sort((x, y) => rank(x) - rank(y));
    scan.res = r;
    const still = new Set(r.cameras.filter(scanUsable).map((c) => c.address));
    for (const a of [...scan.sel]) if (!still.has(a)) scan.sel.delete(a);
  } catch (err) { if (n === tour) scan.res = { error: err.message }; }
  finally { if (n === tour) { scan.busy = false; etat.value = annoncer(); remplir(); } }
}

useFenetre('cam', () => {
  form.value.reset();
  scan.sel.clear(); lot.items.clear(); netsModifies = false; prog.value = null; erreur.value = ''; modele.value = 'ex. Entrée principale';
  tour++; scan.busy = false; scan.res = null; etat.value = '';
  if (!HOSTED) chercher();
});
// Ajout groupé en cours : ni Échap ni clic à côté ne ferment la fenêtre
gardes.push(() => !(fenetre.nom === 'cam' && lot.running));
function annuler() {
  if (lot.running) { lot.stop = true; return; }
  closeModal();
}

function progres(total, done = false) {
  const v = [...lot.items.values()], c = (s) => v.filter((x) => x.state === s).length;
  const ok = c('ok'), fail = c('fail'), skip = c('skip'), dupl = v.filter((x) => x.state === 'skip' && /déjà/i.test(x.text || '')).length;
  const parts = [`${nf(ok)} ajoutée${ok > 1 ? 's' : ''}`, fail && `${nf(fail)} en échec`, skip - dupl && `${nf(skip - dupl)} non essayée${skip - dupl > 1 ? 's' : ''}`, dupl && `${nf(dupl)} déjà enregistrée${dupl > 1 ? 's' : ''}`].filter(Boolean);
  prog.value = { warn: done && (fail > 0 || skip - dupl > 0), texte: done
    ? `${parts.join(' · ')}.${fail || skip - dupl ? ' Les caméras non ajoutées restent cochées : corrigez le mot de passe ou la caméra, puis relancez.' : ''}`
    : `Ajout en cours : ${nf(ok + fail + skip)} sur ${nf(total)} · ${parts.join(' · ')}` };
}
async function ajouterLot() {
  const f = form.value;
  // Celles qui ont refusé le mot de passe depuis peu passent en dernier : le premier essai se fait sur une autre
  const cams = utilisables.value.filter((c) => scan.sel.has(c.address)).sort((x, y) => Number(Boolean(x.refusedAt)) - Number(Boolean(y.refusedAt)));
  if (!cams.length) return;
  const common = { username: champs().username.value.trim() || 'admin', password: champs().password.value, room: champs().room.value.trim(), batch: true, ...lsBody(f), ...(via.value ? { via: via.value } : {}) };
  const taken = new Set(S.cameras.map((c) => c.name));
  const nameFor = (c) => {
    const p = String(c.ip || c.address).split(':')[0].split('.');
    let nom = p.length === 4 ? `Caméra ${p[3]}` : 'Caméra';
    if (taken.has(nom) && p.length === 4) nom = `Caméra ${p[2]}.${p[3]}`;
    for (let k = 2, base = nom; taken.has(nom); k++) nom = `${base} (${k})`;
    taken.add(nom); return nom;
  };
  lot.running = true; lot.stop = false;
  lot.items = new Map(cams.map((c) => [c.address, { state: 'wait' }]));
  erreur.value = '';
  const set = (c, state, text) => { lot.items.set(c.address, { state, text }); progres(cams.length); };
  let confirmed = false, refusedBy = null;
  const addOne = async (c) => {
    set(c, 'run');
    const name = nameFor(c);
    try {
      const cam = await post('/cameras', { ...common, host: c.address, name });
      confirmed = true; c.known = { id: cam.id, name: cam.name }; scan.sel.delete(c.address);
      set(c, 'ok', `Ajoutée : ${cam.name} · ${cam.method === 'onvif' ? 'ONVIF' : 'RTSP'} · ${cam.streams.length} flux`);
      return 'ok';
    } catch (err) {
      taken.delete(name); // nom rendu disponible pour la caméra suivante
      if (err.status === 401) lot.stop = true; // session expirée : la page part vers la connexion
      if (err.reason === 'duplicate') { c.known = { name: '' }; scan.sel.delete(c.address); set(c, 'skip', err.message); return 'dup'; }
      if (err.reason === 'auth') c.refusedAt = Date.now();
      set(c, 'fail', err.message);
      return err.reason === 'auth' ? 'auth' : 'fail';
    }
  };
  // Une caméra à la fois tant que les identifiants ne sont pas acceptés ; arrêt au premier refus
  const queue = [...cams];
  while (queue.length && !confirmed && !lot.stop) {
    const c = queue.shift();
    if ((await addOne(c)) === 'auth') { refusedBy = c; break; }
  }
  if (confirmed) await Promise.all([0, 1, 2].map(async () => { while (queue.length && !lot.stop) await addOne(queue.shift()); }));
  for (const c of queue) {
    lot.items.set(c.address, { state: 'skip', text: refusedBy ? `Non essayée : identifiants refusés par ${refusedBy.address}, aucune autre caméra contactée` : 'Non essayée : ajout arrêté' });
  }
  lot.running = false; lot.stop = false;
  const v = [...lot.items.values()], count = (s) => v.filter((x) => x.state === s).length;
  const ok = count('ok'), fail = count('fail'), skip = v.filter((x) => x.state === 'skip' && !/déjà/i.test(x.text)).length;
  remplir(); progres(cams.length, true);
  if (ok) await refresh(true);
  if (ok && !fail && !skip) {
    closeModal(); f.reset(); scan.res = null; lot.items.clear();
    toast(`${nf(ok)} caméra${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''}. Renommez-les avec « Modifier ».`);
    location.hash = 'cameras';
  } else if (ok) toast(`${nf(ok)} caméra${ok > 1 ? 's' : ''} ajoutée${ok > 1 ? 's' : ''} sur ${nf(cams.length)}`);
}
async function ajouter() {
  if (lot.running) return;
  if (multi.value) { await ajouterLot(); return; }
  const f = form.value;
  occupe.value = true; erreur.value = '';
  try {
    const data = Object.fromEntries(new FormData(f));
    delete data.nets;
    const c = await post('/cameras', data);
    closeModal(); f.reset(); scan.res = null; scan.sel.clear(); lot.items.clear();
    toast(`Caméra ${c.name} ajoutée · ${c.method === 'onvif' ? 'ONVIF' : 'RTSP'} · ${c.streams.length} flux`);
    await refresh(true);
    location.hash = 'cameras';
  } catch (err) { erreur.value = err.message; }
  finally { occupe.value = false; }
}
</script>

<template>
  <form class="modal" id="m-cam" ref="form" :hidden="fenetre.nom !== 'cam'" @submit.prevent="ajouter">
    <h3>Ajouter une caméra</h3>
    <p class="muted small">Toutes marques. {{ HOSTED && !via ? "Saisissez l'adresse de la caméra sur son site." : 'Cochez une ou plusieurs caméras trouvées sur le réseau, ou saisissez une adresse IP.' }} La passerelle récupère ensuite elle-même la marque, le modèle et les flux vidéo (ONVIF, sinon RTSP), et teste la connexion avant l'ajout.</p>
    <ChoixBoitier v-model="via" quoi="La caméra" />
    <section class="scan" aria-labelledby="scan-t" :hidden="HOSTED && !via">
      <div class="scan-h">
        <b id="scan-t">{{ via ? 'Caméras trouvées sur le site' : 'Caméras trouvées sur le réseau' }}</b>
        <button type="button" class="btn-ghost sm" id="scan-btn" :disabled="scan.busy || lot.running" @click="chercher">{{ scan.busy ? 'Recherche…' : 'Rechercher de nouveau' }}</button>
      </div>
      <label class="scan-nets">Autres réseaux de caméras (VLAN), analysés adresse par adresse
        <input id="scan-nets" name="nets" data-nofocus placeholder="ex. 10.10.10.0/24" autocomplete="off" spellcheck="false" aria-describedby="scan-nets-h" @input="netsModifies = true" @keydown.enter.prevent="chercher">
      </label>
      <p class="hint" id="scan-nets-h">Le réseau {{ via ? 'du boîtier' : 'de la passerelle' }} est toujours parcouru. Ajoutez ici les réseaux des caméras s'ils sont ailleurs (séparés par une virgule, 1 024 adresses au plus) : ils sont retenus pour les prochaines recherches. Entrée ou « Rechercher de nouveau » pour lancer.</p>
      <p class="scan-st muted small" id="scan-st" role="status">{{ etat }}</p>
      <div class="scan-bar" id="scan-bar" :hidden="scan.busy || !scan.res?.cameras || utilisables.length < 2">
        <button type="button" class="btn-ghost sm" id="scan-all" :disabled="lot.running" @click="toutCocher">{{ tout ? 'Tout désélectionner' : `Tout sélectionner (${nf(utilisables.length)})` }}</button>
        <span class="muted small num" id="scan-count">{{ n ? `${nf(n)} cochée${n > 1 ? 's' : ''}` : '' }}</span>
      </div>
      <div class="scan-list" id="scan-list">
        <template v-if="!scan.busy && scan.res && !scan.res.error">
          <LigneRecherche v-for="(c, i) in trouvees" :key="c.address" :c="c" :i="i" :sel="scan.sel.has(c.address)" :etat="lot.items.get(c.address)" :bloque="lot.running" @cocher="(on) => cocher(c, on)" />
          <p v-if="!trouvees.length" class="hint">{{ via ? "Une caméra peut ne pas répondre si elle est éteinte ou si son réseau n'est pas relié à celui du boîtier (s'il s'agit d'un autre VLAN, indiquez-le ci-dessus). Saisissez sinon son adresse IP ci-dessous." : "Une caméra peut ne pas répondre si elle est éteinte, si son réseau n'est pas relié à celui de la passerelle, ou si ONVIF est désactivé et qu'elle est dans un autre réseau non indiqué ci-dessus. Saisissez alors son adresse IP ci-dessous." }}</p>
        </template>
      </div>
    </section>
    <label id="cam-host-l" :hidden="multi">Adresse IP<input name="host" placeholder="ex. 10.10.130.20" :required="!multi && fenetre.nom === 'cam'" autocomplete="off" spellcheck="false"></label>
    <div class="cam-batch" id="cam-batch" :hidden="!multi">
      <b class="num" id="cam-batch-n">{{ nf(n) }} caméras cochées</b>
      <p class="hint">Même identifiant et même mot de passe pour toutes. Ils sont d'abord essayés sur une seule caméra : les autres ne sont contactées que s'ils sont acceptés, pour ne bloquer aucun compte. Noms donnés d'office (« Caméra 11 » pour l'adresse en .11), à changer ensuite avec « Modifier ».</p>
    </div>
    <div class="form-grid">
      <label>Identifiant<input name="username" value="admin" required autocomplete="off" spellcheck="false"></label>
      <label>Mot de passe<input name="password" type="password" autocomplete="new-password"></label>
    </div>
    <div class="form-grid">
      <label id="cam-name-l" :hidden="multi">Nom (facultatif)<input name="name" maxlength="60" :placeholder="modele"></label>
      <label>Emplacement (facultatif)<input name="room" maxlength="60" placeholder="ex. Hall"></label>
    </div>
    <ChampSite modale="cam" />
    <p class="hint">Sur Hikvision, ONVIF est souvent désactivé : la caméra sera alors ajoutée par son flux RTSP. Pour tout récupérer, activez ONVIF dans la caméra (Réseau → Paramètres avancés → Protocole d'intégration).</p>
    <p class="cam-prog num" id="cam-prog" role="status" :class="{ warn: prog?.warn }" :hidden="!prog">{{ prog?.texte }}</p>
    <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
    <div class="modal-a"><span class="grow"></span><button type="button" class="btn-ghost" id="cam-cancel" data-close :disabled="lot.running && lot.stop" @click="annuler">{{ lot.running ? (lot.stop ? 'Arrêt après les caméras en cours…' : 'Arrêter') : lot.items.size ? 'Fermer' : 'Annuler' }}</button><button class="btn-primary" :disabled="lot.running || occupe || (HOSTED && !boitiers.length)">{{ occupe ? 'Recherche de la caméra…' : multi ? `Ajouter les ${nf(n)} caméras` : 'Détecter et ajouter' }}</button></div>
  </form>
</template>
