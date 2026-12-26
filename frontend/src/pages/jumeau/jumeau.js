// Jumeaux numériques des pièces du site affiché : droit de les voir, jumeau de la pièce choisie, et ce que l'écran dit de l'équipement d'un repère.
// Rien n'est gardé sur le poste : ni modèle, ni position. Un repère n'est qu'un endroit de la scène : son état vient toujours
// du relevé commun de l'équipement qui lui est associé, jamais du modèle.
import { computed, watch } from 'vue';
import { aller, parametre } from '../../coque/navigation.js';
import { enc } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { attendRaccordement, enMarche, espaceChoisi, pieceChoisie, pieces, etatCapteur, etatCourt, etatLong, iconeCapteur, iconeEquipement, puissance, watts } from '../../etat/equipements.js';
import { relire, useLecture } from '../../etat/lecture.js';
import { cleRelais, enCours } from '../../etat/relais.js';
import { droits, session } from '../../etat/session.js';
import { siteId } from '../../etat/site.js';
import { hhmmss, kwh, nf, senDeg, senMotion } from '../../commun/outils.js';
import { sceneDuScan } from './scene.js';

export const RENDUS = [['amenage', 'Intérieur 3D'], ['scan', 'Scan d’origine'], ['structure', 'Structure'], ['plan2d', 'Plan 2D simplifié']];
export const MURS = [['auto', 'Coupe auto'], ['entiers', 'Murs entiers'], ['bas', 'Murs bas']];
export const ICONES = { fridge: 'snow', lamp: 'light', water: 'humidity', tv: 'screen', other: 'plug' };

// Un jumeau montre les pièces cochées à l'import ; sans pièce cochée, celle qui porte son nom
const plat = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
export const couvre = (t, x) => (t.rooms.length ? t.rooms : [t.name]).some((r) => plat(r) === plat(x.nom)) && (!t.building || !x.batiment || plat(t.building) === plat(x.batiment));

// Page « Jumeau numérique » : celui de la pièce choisie dans Domotique. Adresse : #twins/<pièce>, ou #twins/<id> d'un jumeau précis.
export function useJumeaux() {
  const liste = useLecture(() => `/twins?site=${enc(siteId.value)}`, 60000);
  // null : permis ; sinon la raison (grant : compte non habilité, internet : contenu coupé, site : site fermé au compte)
  const acces = computed(() => (liste.v ? (siteId.value in liste.v.access ? liste.v.access[siteId.value] : 'site') : undefined));
  const tous = computed(() => (acces.value === null ? liste.v.items : [])), demande = computed(() => tous.value.find((t) => t.id === parametre.value) || null);
  watch([parametre, tous, pieces], ([par]) => { const x = pieces.value.find((y) => y.cle === par) || (demande.value && !(pieceChoisie.value && couvre(demande.value, pieceChoisie.value)) && pieces.value.find((y) => couvre(demande.value, y))); if (x) espaceChoisi.value = x.cle; }, { immediate: true });
  // Un jumeau demandé dont la pièce n'est pas dans Domotique s'ouvre seul, pour qu'un gestionnaire puisse le ranger
  const ici = computed(() => { const l = pieceChoisie.value ? tous.value.filter((t) => couvre(t, pieceChoisie.value)) : []; return demande.value && !l.includes(demande.value) ? [demande.value] : l; });
  const id = computed(() => (demande.value || ici.value.find((x) => !x.archived) || ici.value[0])?.id || '');
  const aRanger = computed(() => tous.value.filter((t) => t.id !== id.value && !pieces.value.some((x) => couvre(t, x))));
  const lecture = useLecture(() => (id.value ? `/twins/${enc(id.value)}` : ''), 60000);
  // Droit retiré pendant que l'écran est ouvert : la pièce disparaît, la dernière valeur reçue n'est pas gardée
  const fiche = computed(() => (id.value && lecture.v?.id === id.value && ![401, 403, 404].includes(lecture.statut) ? lecture.v : null));
  return { liste, acces, ici, id, aRanger, lecture, fiche, ouvrirPiece: (x) => aller('twins', x) };
}
// Réponse d'une écriture : la fiche affichée est remplacée tout de suite, la liste est relue
export function poserFiche(lecture, f) { if (f?.id) lecture.poser(f); return relire('/twins?'); }

// Onglet « Jumeau numérique » de Domotique : une pièce est choisie, et ce compte peut y voir un jumeau, ou en importer un
export function useOnglet() {
  const habilite = computed(() => Boolean(session.me?.interieurs?.includes(siteId.value))), gere = computed(() => droits.gerer);
  const liste = useLecture(() => (pieceChoisie.value && habilite.value && !gere.value ? `/twins?site=${enc(siteId.value)}` : ''), 300000);
  return computed(() => Boolean(pieceChoisie.value) && (gere.value || Boolean(liste.v?.items.some((t) => !t.archived && couvre(t, pieceChoisie.value)))));
}

// Scène d'une pièce : celle de sa version, ou celle qui est tirée du scan seul ; points de vue de la scène, puis vues enregistrées
export const sceneDe = (f) => f.scene || sceneDuScan(f.model);
export const pointsDeVue = (f) => [...sceneDe(f).views, ...f.views.map((v) => ({ ...v, label: v.name }))];

// « il y a 8 s », « il y a 12 min », « il y a 3 h » ; vide sans mesure
export function anciennete(ts, maintenant) {
  if (!ts) return '';
  const s = Math.max(0, Math.round((maintenant - ts) / 1000));
  return s < 60 ? `il y a ${s} s` : s < 3600 ? `il y a ${Math.floor(s / 60)} min` : s < 172800 ? `il y a ${Math.floor(s / 3600)} h` : `il y a ${Math.floor(s / 86400)} jours`;
}
const SANS_EQUIPEMENT = { free: ['', 'À associer'], missing: ['warn', 'Équipement retiré de la plateforme'], site: ['warn', 'Équipement rangé dans un autre site'], room: ['warn', 'Équipement rangé dans une autre pièce'], gone: ['', 'Indisponible'] };
const jour = (ts) => (new Date(ts).toDateString() === new Date().toDateString() ? '' : `${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} `);
const releve = (ts, maintenant) => (ts ? `${jour(ts)}${hhmmss(ts)}, ${anciennete(ts, maintenant)}` : 'aucun');

// Mesures d'un capteur associé : seulement celles qu'il envoie
function mesuresCapteur(s, maintenant, perdu) {
  const e = etatCapteur(s), v = s.values || {}, muet = perdu ? 'non confirmé' : e.ton === 'good' ? '' : e.texte.toLowerCase(), de = [s.name, muet, s.heardAt && anciennete(s.heardAt, maintenant)].filter(Boolean).join(', ');
  return [v.temperature != null && ['Température', senDeg(v.temperature), de], v.humidity != null && ['Humidité', `${nf(v.humidity)} %`, de], v.illuminance != null && ['Éclairement mesuré', `${nf(v.illuminance)} lx`, de], s.kind === 'motion' && ['Mouvement', senMotion(s), de]].filter(Boolean);
}
// Un repère tel que l'écran le montre : { id, nom, ico, ton, etat, court, d, s, on, w, mesures: [[nom, valeur, précision]], attente }
export function decrire(m, maintenant) {
  const perdu = S.gw === 'down', lisible = ['ok', 'check'].includes(m.state) && m.deviceId;
  const d = lisible ? S.tous.devices.find((x) => x.id === m.deviceId) : null, s = lisible && !d ? S.tous.sensors.find((x) => x.id === m.deviceId) : null;
  const lies = m.sensors.map((id) => S.tous.sensors.find((x) => x.id === id)).filter(Boolean), capteurs = [...(s ? [s] : []), ...lies].flatMap((x) => mesuresCapteur(x, maintenant, perdu));
  const base = { id: m.id, nom: m.label, role: m.role, m, d, s, xyz: m.xyz, controler: m.state === 'check', on: null, w: null, attente: false, mesures: capteurs };
  const fini = (x) => ({ ...x, court: x.controler ? 'à contrôler' : (capteurs[0]?.[1] || (x.w != null && x.on !== false ? watts(x.w) : x.etat)) });
  if (SANS_EQUIPEMENT[m.state]) { const [ton, etat] = SANS_EQUIPEMENT[m.state]; return fini({ ...base, ico: ICONES[m.role], ton, etat }); }
  if (!d && !s) return fini({ ...base, ico: ICONES[m.role], ton: '', etat: m.deviceId ? (S.lu ? 'Aucune donnée' : 'Lecture…') : 'À associer' });
  if (s) { const e = etatCapteur(s); return fini({ ...base, ico: iconeCapteur(s), ton: perdu ? 'warn' : e.ton, etat: perdu ? 'Non confirmé' : e.texte }); }
  const e = etatCourt(d), attente = enCours.has(cleRelais('dev', d.id, d.channel)) || enCours.has(cleRelais('dev', d.id, 'niveau')), w = perdu ? null : puissance(d), ts = d.status?.ts || d.lastSeen;
  return fini({ ...base, ico: m.role === 'other' ? iconeEquipement(d) : ICONES[m.role], ton: attente ? '' : perdu ? 'warn' : e.ton, etat: attente ? 'En attente du module' : perdu ? 'Non confirmé' : e.texte, phrase: etatLong(d), attente, w, on: perdu || !d.online || !d.relay ? null : enMarche(d),
    mesures: [['Puissance', w != null ? watts(w) : attendRaccordement(d) ? 'En attente' : 'Indisponible', ''], ['Énergie aujourd’hui', d.todayWh == null ? 'Indisponible' : `${kwh(d.todayWh)} kWh`, ''], ...capteurs, ['Dernier relevé', releve(ts, maintenant), '']] });
}
// États donnés à l'éclairage de la scène : inconnu (null) si l'équipement ne répond pas ou n'est pas associé
export const etatsDe = (reperes) => Object.fromEntries(reperes.map((x) => [x.id, { on: x.on, level: x.d?.control === 'brightness' ? x.d.level : null }]));

export const metres = (v) => `${nf(v, 2)} m`;
export const position = (xyz) => xyz.map((v) => nf(v, 2)).join(' ; ');
// Même règle que le serveur : équipement du site, dans une pièce du jumeau, ou sans pièce
export const dansPiece = (f, d) => (!f.building || !d.building || d.building === f.building) && (!f.rooms.length || !d.room || f.rooms.includes(d.room));
export const lieuDe = (f) => [f.building, f.rooms.join(', ')].filter(Boolean).join(' › ');
