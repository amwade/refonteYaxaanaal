<!-- Fiche d'une personne : identité, badge, code, validité, portes, photo, empreintes, envoi aux terminaux. ctx : { id? }
     Après un ajout, la fiche reste ouverte pour la photo et les empreintes. -->
<script setup>
import { computed, reactive, ref } from 'vue';
import Bouton from '../../ui/Bouton.vue';
import BoutonConfirme from '../../ui/BoutonConfirme.vue';
import Champ from '../../ui/Champ.vue';
import FormFenetre from '../../ui/FormFenetre.vue';
import { del, enc, post } from '../../etat/api.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { fermer, ouvrir } from '../../ui/fenetres.js';
import { toast } from '../../ui/message.js';
import { DOIGTS, attendreDe, attente, classer, jourDe, nomTerminal } from './acces.js';
import SourcePhoto from './SourcePhoto.vue';
import Visage from './Visage.vue';

const p = defineProps({ ctx: { type: Object, default: () => ({}) } });
const acces = useLecture('/access', 3000), base = useLecture('/access/users', 3000);
const personnes = computed(() => (Array.isArray(base.v) ? base.v : []));
const u = computed(() => (p.ctx?.id ? personnes.value.find((x) => x.id === p.ctx.id) || null : null));
const terminaux = computed(() => acces.v?.terminals || []), depart = u.value;
if (!attente.w || attente.w.id !== p.ctx?.id) attente.w = null;

const f = reactive({ id: '', name: depart?.name || '', department: depart?.department || '', card: depart?.card || '', pin: '', sansCode: false, status: depart?.status || 'active', validFrom: depart?.validFrom || '', validTo: depart?.validTo || '' });
const toutes = ref(!depart || depart.doors === 'all'), portes = ref(depart && depart.doors !== 'all' ? [...depart.doors] : []), neuve = ref('');
const occupe = ref(''), erreur = ref('');
const capVisage = computed(() => terminaux.value.filter((t) => t.capabilities?.captureFace)), capDoigt = computed(() => terminaux.value.filter((t) => t.capabilities?.captureFinger));

const sous = computed(() => (u.value ? `Matricule ${u.value.id} · ${u.value.source ? `${u.value.source} · ` : ''}ajoutée le ${jourDe(u.value.createdAt)}` : "Laissez le matricule vide pour qu'il soit attribué automatiquement."));
const infoPhoto = computed(() => (u.value?.face ? `Photo ${(u.value.face.source || '').replace(/^photo\s*/, '')} le ${jourDe(u.value.face.at)}`.replace(/\s+/g, ' ')
  : neuve.value ? 'Photo prête : elle sera enregistrée avec la personne.' : 'Aucune photo : la reconnaissance faciale ne fonctionnera pas pour cette personne.'));
const empreintes = computed(() => {
  const m = new Map();
  for (const x of u.value?.fingers || []) m.set(x.finger, [...(m.get(x.finger) || []), x]);
  return [...m].sort((a, b) => a[0] - b[0]).map(([n, xs]) => ({ n, nom: DOIGTS[n], detail: xs.map((x) => [x.brandLabel, x.source, jourDe(x.at)].filter(Boolean).join(' · ')).join(' ; ') }));
});
const ETATS = { ok: ['good', 'à jour'], pending: ['', 'envoi en cours'], error: ['bad', 'erreur'], removing: ['', 'retrait en cours'], none: ['', "pas d'accès"] };
const nomDe = (id) => terminaux.value.find((t) => t.id === id)?.name || id;
const poser = (x) => base.poser(classer(personnes.value, x));

async function enregistrer() {
  const doors = toutes.value ? 'all' : terminaux.value.map((t) => t.id).filter((id) => portes.value.includes(id));
  if (!f.name.trim()) throw new Error('Indiquez le nom et le prénom.');
  if (doors !== 'all' && !doors.length && terminaux.value.length && f.status === 'active') throw new Error('Cochez au moins une porte, ou choisissez « Toutes les portes ».');
  if (f.pin && !/^\d{4,8}$/.test(f.pin)) throw new Error('Code personnel : 4 à 8 chiffres');
  const corps = { name: f.name.trim(), department: f.department.trim(), card: f.card.trim(), status: f.status, validFrom: f.validFrom || null, validTo: f.validTo || null, doors, ...(f.pin ? { pin: f.pin } : f.sansCode && { pin: '' }) };
  if (p.ctx?.id) {
    const x = await post(`/access/users/${enc(p.ctx.id)}`, corps);
    poser(x); fermer(); toast(`${x.name} : fiche enregistrée · envoi aux terminaux en cours`);
  } else {
    const x = await post('/access/users', { ...corps, ...(f.id.trim() && { id: f.id.trim() }), ...(neuve.value && { photo: neuve.value }) });
    poser(x); toast(`${x.name} · fiche ajoutée, matricule ${x.id} · envoi aux terminaux en cours`);
    ouvrir('personne', { id: x.id });
  }
  relire('/access');
}
// Photo, empreintes, suppression : effet immédiat ; l'erreur du serveur est montrée telle quelle
async function agir(cle, faire) {
  occupe.value = cle; erreur.value = '';
  try { await faire(); } catch (e) { erreur.value = e.message; } finally { occupe.value = ''; }
}
const chemin = () => `/access/users/${enc(p.ctx.id)}`;
function garder(image) {
  if (!p.ctx?.id) { neuve.value = image; erreur.value = ''; return; }
  agir('photo', async () => { const r = await post(`${chemin()}/face`, { photo: image }); poser(r.user); toast(`Photo de ${r.user.name} enregistrée · envoi aux terminaux en cours`); });
}
const retirerPhoto = () => (p.ctx?.id ? agir('photo-del', async () => { poser(await del(`/access/users/${enc(p.ctx.id)}/face`)); toast('Photo supprimée · retrait des terminaux en cours'); }) : (neuve.value = ''));
const capturer = (id) => agir('visage', async () => {
  const t = terminaux.value.find((x) => x.id === id); if (!t) return;
  const r = await post(`${chemin()}/face`, { terminal: id });
  if (r.pending) attendreDe(u.value, { genre: 'visage', source: t.name, message: r.message }); else { poser(r.user); toast(`Photo capturée sur ${t.name}`); }
});
const lecteur = ref(''), doigt = ref(0), lecteurDoigt = computed(() => capDoigt.value.find((t) => t.id === lecteur.value) || capDoigt.value[0]);
const enroler = () => agir('doigt', async () => {
  const t = lecteurDoigt.value, r = await post(`/access/users/${enc(p.ctx.id)}/fingers`, { terminal: t.id, finger: doigt.value });
  if (r.pending) attendreDe(u.value, { genre: 'doigt', doigt: doigt.value, source: t.name, message: r.message }); else { poser(r.user); toast(`Empreinte enregistrée sur ${t.name} : ${DOIGTS[doigt.value].toLowerCase()}`); }
});
const retirerDoigt = (n) => agir(`doigt-${n}`, async () => { poser(await del(`/access/users/${enc(p.ctx.id)}/fingers/${n}`)); toast('Empreinte supprimée · retrait des terminaux en cours'); });
const supprimer = () => agir('personne', async () => {
  const x = u.value; await del(`/access/users/${enc(x.id)}`);
  base.poser(personnes.value.filter((y) => y.id !== x.id)); fermer();
  toast(`${x.name} : fiche et données biométriques effacées, retrait des terminaux en cours`); relire('/access');
});
</script>

<template>
  <FormFenetre reste large :titre="u ? u.name : ctx?.id ? 'Personne introuvable' : 'Nouvelle personne'" :texte="ctx?.id && !u ? 'La liste a peut-être changé : fermez cette fenêtre puis réessayez.' : sous" :ok="ctx?.id ? 'Enregistrer' : 'Ajouter la personne'" annuler="Fermer" :disabled="Boolean(ctx?.id && !u)" :envoyer="enregistrer">
    <template v-if="u || !ctx?.id">
      <div class="sec-fiche">
        <div class="sec-photo"><img v-if="neuve" class="sec-visage grand" :src="neuve" alt="Photo choisie"><Visage v-else :u="u" :nom="f.name" grand />
          <p class="aide">{{ infoPhoto }}</p><BoutonConfirme v-if="u?.face || neuve" ico="trash" question="Supprimer la photo ?" :occupe="occupe === 'photo-del'" @confirme="retirerPhoto">Supprimer la photo</BoutonConfirme></div>
        <div><SourcePhoto :u="u" :lecteurs="capVisage" :occupe="occupe" @image="garder" @capturer="capturer" @attendre="(m) => attendreDe(u, { genre: 'visage', source: 'votre téléphone', message: m })" />
          <p class="aide">Visage de face, bien éclairé, sans lunettes de soleil ni masque. L'image est réduite automatiquement (JPEG, 200 ko au plus).</p></div>
      </div>
      <p v-if="attente.w && attente.w.id === ctx?.id" class="sec-attente" :class="{ warn: attente.w.tard }" role="status">{{ attente.w.tard ? `Toujours rien reçu de ${attente.w.source}. Vérifiez que la personne a terminé, puis réessayez si besoin.` : attente.w.message }}</p>
      <p v-if="erreur" class="form-erreur" role="alert">{{ erreur }}</p>

      <div class="champs">
        <Champ v-slot="{ id }" libelle="Nom et prénom"><input :id="id" v-model="f.name" name="name" maxlength="32" autocomplete="off" placeholder="Ex. Awa Ndiaye"></Champ>
        <Champ v-if="!ctx?.id" v-slot="{ id }" libelle="Matricule"><input :id="id" v-model="f.id" name="matricule" inputmode="numeric" maxlength="9" autocomplete="off" placeholder="Automatique"></Champ>
        <Champ v-slot="{ id }" libelle="Service"><input :id="id" v-model="f.department" name="department" maxlength="40" autocomplete="off" placeholder="Ex. Scolarité"></Champ>
        <Champ v-slot="{ id }" libelle="Numéro de badge"><input :id="id" v-model="f.card" name="card" inputmode="numeric" maxlength="20" autocomplete="off" placeholder="Aucun"></Champ>
        <Champ v-slot="{ id }" libelle="Code personnel (4 à 8 chiffres)"><input :id="id" v-model="f.pin" name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" :placeholder="u?.hasPin ? 'Inchangé (déjà défini)' : 'Aucun'" :disabled="f.sansCode"></Champ>
        <Champ v-slot="{ id }" libelle="Accès valable du"><input :id="id" v-model="f.validFrom" name="validFrom" type="date"></Champ>
        <Champ v-slot="{ id }" libelle="au (inclus)"><input :id="id" v-model="f.validTo" name="validTo" type="date"></Champ>
        <Champ v-slot="{ id }" libelle="État"><select :id="id" v-model="f.status" name="status"><option value="active">Accès actif</option><option value="suspended">Accès suspendu (retiré de tous les terminaux)</option></select></Champ>
      </div>
      <label v-if="u?.hasPin" class="coche"><input v-model="f.sansCode" type="checkbox" name="sansCode"><span>Retirer le code personnel</span></label>

      <fieldset><legend>Portes autorisées</legend>
        <label class="coche"><input v-model="toutes" type="radio" name="portes" :value="true"><span>Toutes les portes, y compris celles ajoutées plus tard</span></label>
        <label class="coche"><input v-model="toutes" type="radio" name="portes" :value="false"><span>Seulement les portes cochées</span></label>
        <div v-if="!toutes" class="champs sec-portes"><label v-for="t in terminaux" :key="t.id" class="coche"><input v-model="portes" type="checkbox" name="porte" :value="t.id"><span>{{ t.name }}<small>{{ [t.location, t.brandLabel].filter(Boolean).join(' · ') }}</small></span></label></div>
        <p v-if="!terminaux.length" class="aide">Aucun terminal pour l'instant : la personne sera envoyée aux terminaux ajoutés ensuite.</p></fieldset>

      <template v-if="u">
        <h3>Empreintes digitales</h3>
        <div v-for="x in empreintes" :key="x.n" class="setting-row"><div><b>{{ x.nom }}</b><p class="small no-margin">{{ x.detail }}</p></div><BoutonConfirme ico="trash" question="Supprimer l'empreinte ?" :occupe="occupe === `doigt-${x.n}`" @confirme="retirerDoigt(x.n)">Supprimer</BoutonConfirme></div>
        <p v-if="!empreintes.length" class="aide">Aucune empreinte enregistrée.</p>
        <div v-if="capDoigt.length" class="champs"><Champ v-slot="{ id }" libelle="Terminal"><select :id="id" :value="lecteurDoigt.id" name="lecteur" @change="lecteur = $event.target.value"><option v-for="t in capDoigt" :key="t.id" :value="t.id">{{ nomTerminal(t) }}</option></select></Champ>
          <Champ v-slot="{ id }" libelle="Doigt"><select :id="id" v-model.number="doigt" name="doigt"><option v-for="(n, i) in DOIGTS" :key="n" :value="i">{{ n }}</option></select></Champ></div>
        <Bouton v-if="capDoigt.length" ico="finger" :occupe="occupe === 'doigt'" @click="enroler">{{ occupe === 'doigt' ? 'Posez le doigt sur le terminal…' : "Enregistrer l'empreinte" }}</Bouton>
        <p v-else class="aide">Aucun terminal ne permet d'enregistrer une empreinte depuis la plateforme : enregistrez-la sur le terminal, puis importez ses utilisateurs.</p>
        <p class="aide">Une empreinte n'est envoyée qu'aux terminaux de la même marque que celui où elle a été enregistrée. La photo du visage est envoyée à tous les terminaux qui la gèrent.</p>
        <h3>Envoi aux terminaux</h3>
        <div v-for="x in u.terminals" :key="x.id" class="setting-row"><div><b>{{ nomDe(x.id) }}</b><p v-if="x.error" class="small bad no-margin">{{ x.error }}</p></div><span class="pill" :class="ETATS[x.state]?.[0]">{{ ETATS[x.state]?.[1] || x.state }}</span></div>
        <p v-if="!u.terminals.length" class="aide">Aucun terminal pour l'instant.</p>
      </template>
      <p v-else class="aide">Une fois la personne ajoutée, vous pourrez capturer son visage et enregistrer ses empreintes sur un terminal.</p>
    </template>
    <template v-if="u" #gauche><BoutonConfirme class="sec-gauche" ico="trash" question="Tout effacer ?" :occupe="occupe === 'personne'" @confirme="supprimer">Supprimer la personne</BoutonConfirme></template>
  </FormFenetre>
</template>
