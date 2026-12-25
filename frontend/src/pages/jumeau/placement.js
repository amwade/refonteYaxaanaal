// Position des repères (mode édition) : une position se prépare sur la vue, se règle, puis s'enregistre. Rien n'est écrit avant
// « Enregistrer ». Chaque écriture porte la version du modèle et la révision du repère : une modification faite ailleurs est refusée.
import { reactive, ref, watch } from 'vue';
import { del, enc, post } from '../../etat/api.js';
import { toast } from '../../ui/message.js';
import { poserFiche } from './jumeau.js';

const mm = (v) => Math.round(v * 1000) / 1000;
export function usePlacement(fiche, lecture) {
  const e = reactive({ actif: false, id: '', nom: '', xyz: null, occupe: false, erreur: '' }); // id « + » : nouveau repère
  const passe = ref([]); // déplacements enregistrés pendant cette visite : { id, nom, xyz : position d'avant, null : celle d'origine, 'neuf' }
  const route = (suite = '') => `/twins/${enc(fiche.value.id)}/marks${suite}`, version = () => fiche.value.model.v;
  const trouver = (id) => fiche.value?.marks.find((m) => m.id === id);
  function abandonner() { Object.assign(e, { id: '', nom: '', xyz: null, erreur: '' }); }
  // Autre pièce ou autre version : une position préparée sur l'ancien modèle n'a plus de sens
  watch(() => (fiche.value ? `${fiche.value.id}|${fiche.value.model.v}` : ''), () => { abandonner(); passe.value = []; });

  async function faire(action, dit) {
    if (e.occupe) return false;
    e.occupe = true; e.erreur = '';
    try { poserFiche(lecture, await action()); toast(dit); return true; }
    catch (err) { e.erreur = err.message; if (err.conflict) lecture.recharger(); return false; } finally { e.occupe = false; }
  }
  const envoyer = (m, corps) => post(route(`/${enc(m.id)}`), { version: version(), rev: m.rev, ...corps });
  const noter = (m) => { passe.value = [...passe.value, { id: m.id, nom: m.label, xyz: m.moved || m.own ? [...(m.xyz || [])] : null }].slice(-20); };
  // Les repères sont traités l'un après l'autre : chacun a sa révision
  const tous = (liste, corps, dit) => faire(async () => { let f = null; for (const m of liste) f = await envoyer(m, corps); return f; }, dit);

  return { e, passe, abandonner,
    activer(on) { e.actif = on; abandonner(); },
    commencer(m) { e.actif = true; Object.assign(e, { id: m.id, nom: m.label, xyz: m.xyz ? [...m.xyz] : null, erreur: '' }); },
    nouveau(nom) { Object.assign(e, { id: '+', nom, xyz: null, erreur: '' }); },
    // Point visé ; hauteur absente (plan 2D) : celle déjà choisie, sinon le niveau du sol
    viser(xyz) { if (e.id) e.xyz = xyz.map((v, k) => v ?? e.xyz?.[k] ?? fiche.value.model.floor?.level ?? fiche.value.model.bounds.min[k]).map(mm); },
    regler(k, v) { if (e.xyz && Number.isFinite(v)) e.xyz = e.xyz.map((x, i) => (i === k ? mm(v) : x)); },
    async enregistrer() {
      const { id, nom, xyz } = e, m = trouver(id), avant = passe.value, connus = new Set(fiche.value.marks.map((x) => x.id));
      if (!xyz || (id !== '+' && !m)) return;
      if (id === '+') { if (await faire(() => post(route(), { version: version(), label: nom, xyz: [...xyz] }), `Repère « ${nom} » ajouté`)) { const neuf = fiche.value.marks.find((x) => !connus.has(x.id)); if (neuf) passe.value = [...passe.value, { id: neuf.id, nom, xyz: 'neuf' }]; abandonner(); } return; }
      noter(m);
      if (await faire(() => envoyer(m, { xyz: [...xyz] }), `${nom} : position enregistrée`)) abandonner(); else passe.value = avant;
    },
    async initiale(m) { const avant = passe.value; noter(m); if (!await faire(() => envoyer(m, { reset: true }), `${m.label} : position initiale rétablie`)) passe.value = avant; },
    async toutInitial() { if (await tous(fiche.value.marks.filter((m) => m.moved), { reset: true }, 'Positions initiales rétablies')) { passe.value = []; abandonner(); } },
    async retirer(m) { if (await faire(() => del(route(`/${enc(m.id)}`)), `Repère « ${m.label} » retiré`)) { passe.value = passe.value.filter((x) => x.id !== m.id); if (e.id === m.id) abandonner(); } },
    async annulerDernier() {
      const d = passe.value.at(-1), m = d && trouver(d.id);
      if (!d) return;
      if (!m) { passe.value = passe.value.slice(0, -1); return; }
      if (await faire(() => (d.xyz === 'neuf' ? del(route(`/${enc(m.id)}`)) : envoyer(m, d.xyz ? { xyz: d.xyz } : { reset: true })), `${d.nom} : modification annulée`)) passe.value = passe.value.slice(0, -1);
    },
    confirmer: (liste) => tous(liste, { confirm: true }, liste.length > 1 ? `${liste.length} positions confirmées` : 'Position confirmée') };
}
