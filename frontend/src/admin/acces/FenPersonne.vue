<!-- Fiche d'une personne : identité, portes autorisées, photo, empreintes et état d'envoi aux terminaux -->
<script setup>
import { computed, nextTick, ref } from 'vue';
import Icone from '../../commun/Icone.vue';
import { toast } from '../../commun/session.js';
import { enc } from '../api.js';
import { closeModal, fenetre, openModal, ouverture, useFenetre } from '../ui.js';
import BoutonConfirme from '../BoutonConfirme.vue';
import PhotoSource from './PhotoSource.vue';
import { ACC, DOIGTS, accDay, accDel, accLoad, accPost, accPutUser, accTerm, accUser, cleAttente } from './acces.js';
import { photoDepuisFichier } from './photo.js';
import Avatar from './Avatar.vue';

const form = ref(null), fichier = ref(null), fterm = ref(null), doigt = ref(null);
const editId = ref(null), neuve = ref(null), nom = ref(''), mode = ref('all'), cochees = ref([]), terms = ref([]);
const erreur = ref(''), occupe = ref('');
const u = computed(() => (editId.value ? accUser(editId.value) : null));
const capF = computed(() => terms.value.filter((t) => t.capabilities.captureFace));
const capP = computed(() => terms.value.filter((t) => t.capabilities.captureFinger));
const libelle = (t) => `${t.name} (${t.brandLabel})${t.online ? '' : ' · hors ligne'}`;

// form.reset() vide aussi les champs liés par v-model sans que Vue le sache : ce compteur, en :key, les redessine
const vue = ref(0);
useFenetre('acc-user', async (ctx) => {
  const f = form.value, p = ctx?.id ? accUser(ctx.id) : null;
  if (ctx?.id && !p) { closeModal(); toast('Personne introuvable : la liste a peut-être changé'); return; }
  f.reset();
  vue.value += 1;
  editId.value = p ? p.id : null; neuve.value = null; nom.value = p?.name || ''; erreur.value = ''; occupe.value = ''; ACC.waiting = null;
  if (p) {
    f.matricule.value = p.id; f.nom.value = p.name; f.department.value = p.department; f.card.value = p.card;
    f.status.value = p.status; f.validFrom.value = p.validFrom || ''; f.validTo.value = p.validTo || '';
  }
  terms.value = ACC.st.terminals.slice();
  const some = Boolean(p) && p.doors !== 'all';
  mode.value = some ? 'some' : 'all';
  cochees.value = some ? [...p.doors] : terms.value.map((t) => t.id);
  await nextTick();
  if (doigt.value) doigt.value.value = '1';
  if (!p) setTimeout(() => f.nom.focus(), 40);
});

// ---------- Parties qui évoluent seules ----------
const sousTitre = computed(() => (u.value ? `Matricule ${u.value.id} · ${u.value.source ? `${u.value.source} · ` : ''}ajoutée le ${accDay(u.value.createdAt)}`
  : 'Laissez le matricule vide pour qu’il soit attribué automatiquement.'));
const infoPhoto = computed(() => (u.value?.face ? `Photo ${(u.value.face.source || '').replace(/^photo\s*/, '')} le ${accDay(u.value.face.at)}`.replace(/\s+/g, ' ')
  : neuve.value ? 'Photo prête : elle sera enregistrée avec la personne.' : 'Aucune photo : la reconnaissance faciale ne fonctionnera pas pour cette personne.'));
const empreintes = computed(() => {
  const par = new Map();
  for (const x of u.value?.fingers || []) (par.get(x.finger) || par.set(x.finger, []).get(x.finger)).push(x);
  return [...par].sort((a, b) => a[0] - b[0]);
});
const detail = (xs) => xs.map((x) => `${x.brandLabel} · ${x.source || ''} · ${accDay(x.at)}`).join(' ; ');
const ENVOI = { ok: ['ok', 'à jour'], pending: ['on', 'envoi en cours'], error: ['bad', 'erreur'], removing: ['on', 'retrait en cours'], none: ['off', 'pas d’accès'] };
const envoi = (x) => ENVOI[x.state] || ['off', x.state];
const nomTerm = (id) => accTerm(id)?.name || id;
const attente = computed(() => ACC.waiting);

// ---------- Enregistrement ----------
function corps(f) {
  const b = {
    name: f.nom.value.trim(), department: f.department.value.trim(), card: f.card.value.trim(), status: f.status.value,
    validFrom: f.validFrom.value || null, validTo: f.validTo.value || null,
    doors: mode.value === 'all' ? 'all' : terms.value.map((t) => t.id).filter((id) => cochees.value.includes(id))
  };
  if (f.pin.value) b.pin = f.pin.value; else if (f.pinClear.checked) b.pin = '';
  if (!editId.value) { if (f.matricule.value.trim()) b.id = f.matricule.value.trim(); if (neuve.value) b.photo = neuve.value; }
  return b;
}
async function enregistrer() {
  const body = corps(form.value);
  if (body.doors !== 'all' && !body.doors.length && ACC.st.terminals.length && body.status === 'active') {
    erreur.value = 'Cochez au moins une porte, ou choisissez « Toutes les portes ».'; return;
  }
  occupe.value = 'save'; erreur.value = '';
  try {
    if (editId.value) {
      const p = await accPost(`/users/${enc(editId.value)}`, body);
      accPutUser(p); closeModal();
      toast(`${p.name} : fiche enregistrée · envoi aux terminaux en cours`);
    } else {
      const p = await accPost('/users', body);
      accPutUser(p);
      toast(`${p.name} ajouté(e) · matricule ${p.id} · envoi aux terminaux en cours`);
      openModal('acc-user', { id: p.id }); // on reste sur la fiche pour la capture du visage et des empreintes
    }
    accLoad();
  } catch (err) { erreur.value = err.message; }
  finally { if (occupe.value === 'save') occupe.value = ''; }
}
// Action de la fiche : erreurs affichées dans la fiche
async function action(cle, run) {
  occupe.value = cle; erreur.value = '';
  try { await run(); }
  catch (err) { erreur.value = err.message; }
  finally { occupe.value = ''; }
}

async function choisirPhoto(e) {
  const file = e.target.files[0]; e.target.value = '';
  erreur.value = '';
  try { await garderPhoto(await photoDepuisFichier(file)); }
  catch (err) { erreur.value = err.message; }
}
// Photo choisie ou prise à la webcam : gardée avec la nouvelle fiche, ou enregistrée tout de suite
async function garderPhoto(data) {
  erreur.value = '';
  try {
    if (!editId.value) { neuve.value = data; return; }
    await action('photo', async () => {
      const r = await accPost(`/users/${enc(editId.value)}/face`, { photo: data });
      accPutUser(r.user); toast(`Photo de ${r.user.name} enregistrée · envoi aux terminaux en cours`);
    });
  } catch (err) { erreur.value = err.message; }
}
const supprimerPhoto = () => action('photo-del', async () => { accPutUser(await accDel(`/users/${enc(editId.value)}/face`)); toast('Photo supprimée · retrait des terminaux en cours'); });
function attendre(kind, finger, term, message) {
  const p = u.value; if (!p) return;
  const w = { id: p.id, kind, finger, terminal: term.name, message, since: Date.now() };
  ACC.waiting = { ...w, base: cleAttente(p, w) };
}
function capturer(id) {
  const term = accTerm(id); if (!term || !editId.value) return;
  action('face', async () => {
    const r = await accPost(`/users/${enc(editId.value)}/face`, { terminal: term.id });
    if (r.pending) attendre('face', null, term, r.message);
    else { accPutUser(r.user); toast(`Photo capturée sur ${term.name}`); }
  });
}
function enroler() {
  const term = accTerm(fterm.value.value), finger = Number(doigt.value.value);
  if (!term || !editId.value) return;
  action('enrol', async () => {
    const r = await accPost(`/users/${enc(editId.value)}/fingers`, { terminal: term.id, finger });
    if (r.pending) attendre('finger', finger, term, r.message);
    else { accPutUser(r.user); toast(`Empreinte enregistrée sur ${term.name} : ${DOIGTS[finger].toLowerCase()}`); }
  });
}
const supprimerDoigt = (n) => action(`finger-${n}`, async () => { accPutUser(await accDel(`/users/${enc(editId.value)}/fingers/${n}`)); toast('Empreinte supprimée · retrait des terminaux en cours'); });
function supprimer() {
  const p = u.value; if (!p) return;
  action('user-del', async () => {
    await accDel(`/users/${enc(p.id)}`);
    ACC.users = ACC.users.filter((x) => x.id !== p.id);
    closeModal(); toast(`${p.name} supprimé(e) : fiche et données biométriques effacées, retrait des terminaux en cours`);
    accLoad();
  });
}
</script>

<template>
  <form class="modal acc-um" id="m-acc-user" aria-labelledby="acc-u-t" ref="form" :hidden="fenetre.nom !== 'acc-user'" @submit.prevent="enregistrer">
    <div><h3 id="acc-u-t">{{ u ? u.name : 'Nouvelle personne' }}</h3><p class="muted small num" id="acc-u-sub">{{ sousTitre }}</p></div>
    <div class="acc-u-top">
      <div class="acc-photo">
        <div class="acc-ph" id="acc-u-ph"><img v-if="neuve" :src="neuve" alt="Photo choisie"><Avatar v-else :u="u || undefined" :nom="nom" big /></div>
        <p class="hint" id="acc-u-phinfo">{{ infoPhoto }}</p>
        <div class="acc-ph-a">
          <input type="file" id="acc-u-file" ref="fichier" accept="image/*" hidden @change="choisirPhoto">
          <BoutonConfirme v-if="u" :key="ouverture.n" class="btn-link btn-danger" id="acc-u-phdel" data-acc="photo-del" confirm="Confirmer la suppression" :hidden="!u.face" :disabled="occupe === 'photo-del'" @ok="supprimerPhoto">Supprimer la photo</BoutonConfirme>
          <button v-else type="button" class="btn-link btn-danger" id="acc-u-phdel" data-acc="photo-del" data-confirm="Confirmer la suppression" :hidden="!neuve" @click="neuve = null">Supprimer la photo</button>
        </div>
        <PhotoSource :key="vue" :u="u" :lecteurs="capF" :libelle="libelle" :occupe="occupe" @fichier="fichier.click()" @image="garderPhoto"
          @capturer="capturer" @attendre="(m) => attendre('face', null, { name: 'votre téléphone' }, m)" />
        <p class="hint">Visage de face, bien éclairé, sans lunettes de soleil ni masque. L'image est réduite automatiquement (JPEG, 200 ko au plus).</p>
      </div>
      <div class="form-grid acc-u-fields">
        <label class="span2">Nom et prénom<input name="nom" maxlength="32" required autocomplete="off" placeholder="ex. Awa Ndiaye" @input="nom = $event.target.value"></label>
        <label>Matricule<input name="matricule" inputmode="numeric" pattern="[0-9]{1,9}" maxlength="9" autocomplete="off" placeholder="automatique" title="1 à 9 chiffres" :readonly="Boolean(u)"></label>
        <label>Service<input name="department" maxlength="40" autocomplete="off" placeholder="ex. Scolarité"></label>
        <label>Numéro de badge<input name="card" inputmode="numeric" pattern="[0-9]{1,20}" maxlength="20" autocomplete="off" placeholder="aucun" title="Chiffres uniquement"></label>
        <label>Code personnel<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="new-password" :placeholder="u?.hasPin ? 'inchangé (déjà défini)' : 'aucun'" title="4 à 8 chiffres"></label>
        <label>Accès valable du<input name="validFrom" type="date"></label>
        <label>au (inclus)<input name="validTo" type="date"></label>
        <label class="span2">État<select name="status"><option value="active">Accès actif</option><option value="suspended">Accès suspendu (retiré de tous les terminaux)</option></select></label>
        <label class="check span2" id="acc-u-pinclear" :hidden="!u?.hasPin"><input type="checkbox" name="pinClear">Retirer le code personnel</label>
      </div>
    </div>
    <fieldset class="acc-doors">
      <legend>Portes autorisées</legend>
      <div :key="vue" class="acc-dm">
        <label class="check"><input type="radio" name="doorsMode" value="all" v-model="mode">Toutes les portes, y compris celles ajoutées plus tard</label>
        <label class="check"><input type="radio" name="doorsMode" value="some" v-model="mode">Seulement les portes cochées</label>
      </div>
      <div :key="vue" class="acc-door-list" id="acc-u-doors" :class="{ off: mode !== 'some' }">
        <label v-for="t in terms" :key="t.id" class="check"><input type="checkbox" name="door" :value="t.id" v-model="cochees" :disabled="mode !== 'some'">{{ t.name }}<span class="muted small">{{ [t.location, t.brandLabel].filter(Boolean).join(' · ') }}</span></label>
        <p v-if="!terms.length" class="hint">Aucun terminal pour l’instant : la personne sera envoyée aux terminaux ajoutés ensuite.</p>
      </div>
    </fieldset>
    <section class="acc-bio" id="acc-u-bio" aria-label="Empreintes et envoi aux terminaux" :hidden="!u">
      <h4>Empreintes digitales</h4>
      <ul class="mini-list acc-fingers" id="acc-u-fingers">
        <li v-for="[n, xs] in empreintes" :key="n"><span><Icone n="finger" /><b>{{ DOIGTS[n] }}</b><small>{{ detail(xs) }}</small></span><BoutonConfirme class="btn-link btn-danger" data-acc="finger-del" :data-finger="n" confirm="Confirmer la suppression" :disabled="occupe === `finger-${n}`" @ok="supprimerDoigt(n)">Supprimer</BoutonConfirme></li>
        <li v-if="!empreintes.length" class="muted small">Aucune empreinte enregistrée.</li>
      </ul>
      <div class="acc-enrol" id="acc-u-enrol" :hidden="!capP.length">
        <label>Terminal<select id="acc-u-fterm" ref="fterm" data-nofocus><option v-for="t in capP" :key="t.id" :value="t.id">{{ libelle(t) }}</option></select></label>
        <label>Doigt<select id="acc-u-finger" ref="doigt" data-nofocus><option v-for="(n, i) in DOIGTS" :key="n" :value="i">{{ n }}</option></select></label>
        <button type="button" class="btn-ghost" data-acc="enrol" :disabled="occupe === 'enrol'" @click="enroler"><template v-if="occupe === 'enrol'">Posez le doigt sur le terminal…</template><template v-else><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v3a8 8 0 0 1-1.5 4.7M8.5 7.5A5 5 0 0 1 17 11v2.5a12 12 0 0 1-.8 4.3M5.6 9.5A7 7 0 0 1 12 4a7 7 0 0 1 6.9 6M7 12v1a12 12 0 0 1-1.3 5.4M14.5 15.5a14 14 0 0 1-1.6 5"/></svg>Enregistrer l'empreinte</template></button>
      </div>
      <p class="hint" id="acc-u-nocap" :hidden="capP.length > 0">Aucun terminal ne permet d'enregistrer une empreinte depuis la plateforme : enregistrez-la sur le terminal, puis importez ses utilisateurs.</p>
      <div class="dev-note" :class="{ warn: attente?.late }" id="acc-u-wait" role="status" :hidden="!attente"><template v-if="attente"><Icone :n="attente.late ? 'warn' : 'clock'" /><span>{{ attente.late ? `Toujours rien reçu de ${attente.terminal}. Vérifiez que la personne a terminé sur le terminal, puis réessayez si besoin.` : attente.message }}</span></template></div>
      <p class="hint">Une empreinte n'est envoyée qu'aux terminaux de la même marque que celui où elle a été enregistrée (formats incompatibles entre marques). La photo du visage, elle, est envoyée à tous les terminaux qui la gèrent.</p>
      <h4>Envoi aux terminaux</h4>
      <div class="periph" id="acc-u-sync">
        <template v-if="u?.terminals.length">
          <span v-for="x in u.terminals" :key="x.id" class="chip acc-chip" :class="envoi(x)[0]" :title="x.error || undefined">{{ nomTerm(x.id) }} · {{ envoi(x)[1] }}</span>
          <div v-for="x in u.terminals.filter((y) => y.error)" :key="`e-${x.id}`" class="dev-note bad"><Icone n="warn" /><span>{{ nomTerm(x.id) }} : {{ x.error }}</span></div>
        </template>
        <span v-else class="hint">Aucun terminal pour l’instant.</span>
      </div>
    </section>
    <p class="hint" id="acc-u-newhint" :hidden="Boolean(u)">Une fois la personne ajoutée, vous pourrez capturer son visage et enregistrer ses empreintes sur un terminal.</p>
    <p class="form-err" :hidden="!erreur">{{ erreur }}</p>
    <div class="modal-a"><BoutonConfirme :key="ouverture.n" class="btn-ghost btn-danger" id="acc-u-del" data-acc="user-del" confirm="Confirmer : tout effacer" :hidden="!u" :disabled="occupe === 'user-del'" @ok="supprimer">Supprimer la personne</BoutonConfirme><span class="grow"></span><button type="button" class="btn-ghost" data-close @click="closeModal">Fermer</button><button class="btn-primary" id="acc-u-save" :disabled="occupe === 'save'">{{ u ? 'Enregistrer' : 'Ajouter la personne' }}</button></div>
  </form>
</template>
