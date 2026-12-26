// Équipements et capteurs : état en clair, lieux, icônes, chiffres du site. Tout vient des relevés ; une valeur absente reste absente.
import { computed, ref } from 'vue';
import { calWhen, dur, hhmm, nf, plural, senDeg, senIssue, senMotion } from '../commun/outils.js';
import { SUPERVISION } from './api.js';
import { S, capteurs, compteur, equipements } from './donnees.js';
import { choix, garderChoix } from './magasin.js';

const net = (v) => String(v || '').trim();
const fr = (a, b) => a.localeCompare(b, 'fr', { numeric: true });
export const pieceDe = (x) => net(x.room), batimentDe = (x) => net(x.building);
export const lieu = (x) => [batimentDe(x), pieceDe(x)].filter(Boolean).join(' › ');
export const plusieursBatiments = computed(() => new Set([...equipements.value, ...capteurs.value].map(batimentDe).filter(Boolean)).size > 1);
// Bâtiment choisi en haut du tableau de bord et des équipements ; un bâtiment disparu : retour à « tous »
export const SANS_BATIMENT = '__sans__';
const lieux = computed(() => [...equipements.value, ...capteurs.value]);
export const batiments = computed(() => [...new Set(lieux.value.map(batimentDe).filter(Boolean))].sort(fr));
export const sansBatiment = computed(() => batiments.value.length > 0 && lieux.value.some((x) => !batimentDe(x)));
export const batimentChoisi = computed(() => ((choix.building === SANS_BATIMENT ? sansBatiment.value : batiments.value.includes(choix.building)) ? choix.building : ''));
export const dansBatiment = (x) => !batimentChoisi.value || batimentDe(x) === (batimentChoisi.value === SANS_BATIMENT ? '' : batimentChoisi.value);
export function choisirBatiment(b) { choix.building = b; garderChoix(); }
// Lieu court : le bâtiment n'est rappelé que si le site en a plusieurs
export const lieuCourt = (x) => (plusieursBatiments.value ? lieu(x) : pieceDe(x) || batimentDe(x));

export const enMarche = (d) => Boolean(d.online && d.status?.output);
export const seuil = (d) => d.onThresholdW ?? 3;
export const consomme = (d) => d.online && (d.status?.apower || 0) >= seuil(d);
export const horsHorairesMaintenant = (d) => Boolean(enMarche(d) && d.offHoursNow && consomme(d));
export const attendRaccordement = (d) => !d.online && d.link?.state === 'waiting'; // par Internet, pas encore raccordé : pas une panne
export const estVolet = (d) => d.control === 'cover';
export const commandable = (d) => Boolean(d.relay || estVolet(d));
export const watts = (w) => (w == null ? '–' : `${nf(w, w > 0 && w < 10 ? 1 : 0)} W`);
export const puissance = (d) => (d.online && Number.isFinite(d.status?.apower) ? d.status.apower : null);

const ICONES_TYPE = { light: 'light', ac: 'snow', outlet: 'plug', heater: 'temp', pump: 'activity', other: 'plug' };
export const iconeEquipement = (d) => (estVolet(d) ? 'cover' : ICONES_TYPE[d.type] || 'plug');
export const iconeCapteur = (s) => (s.kind === 'motion' ? 'motion' : 'temp');
export function iconePiece(nom) {
  const n = nom.toLowerCase();
  return /salon|séjour|sejour|réunion|reunion|attente/.test(n) ? 'sofa' : /chambre|dortoir/.test(n) ? 'bed' : /cuisine|cafétéria|réfectoire/.test(n) ? 'kitchen' : /technique|serveur|local|atelier/.test(n) ? 'server' : 'door';
}

// Le protocole est montré dans l'espace client, jamais sur la supervision. Aucune marque, nulle part.
export const protocole = (d) => (SUPERVISION ? '' : d.internet ? 'WebSocket · Internet' : d.via ? 'HTTP · boîtier de site' : 'HTTP · réseau local');
export const sousTitre = (d) => lieuCourt(d) || d.typeLabel || '';

const minuit = () => new Date().setHours(0, 0, 0, 0);
export const quand = (ts) => (ts >= minuit() ? hhmm(ts) : ts >= minuit() - 86400000 ? `hier ${hhmm(ts)}` : `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`);
const depuis = (ts) => (ts ? ` depuis ${quand(ts)}` : '');
// « depuis 08:12 » écrit sur la carte et dans le tableau (l'infobulle ne se voit pas au doigt) ; jamais d'heure inventée
export function depuisCourt(d) {
  if (attendRaccordement(d)) return '';
  if (!d.online) return depuis(d.lastSeen).trim();
  return d.relay ? depuis(horsHorairesMaintenant(d) ? d.offHoursSince ?? d.stateSince : d.stateSince).trim() : '';
}
const VOLET = { open: 'Ouvert', closed: 'Fermé', opening: 'Ouverture en cours', closing: 'Fermeture en cours', stopped: 'Arrêté' };

// État en un ou deux mots : { ton : '', good, warn, bad ; texte }
export function etatCourt(d) {
  if (attendRaccordement(d)) return { ton: '', texte: 'À raccorder' };
  if (!d.online) return { ton: 'warn', texte: 'Hors ligne' };
  if (d.status?.overtemp) return { ton: 'bad', texte: 'Surchauffe' };
  if (estVolet(d)) return { ton: 'good', texte: d.cover?.position != null ? `Ouvert à ${nf(d.cover.position)} %` : VOLET[d.cover?.state] || 'En ligne' };
  if (!d.relay) return { ton: 'good', texte: consomme(d) ? 'En marche' : 'En ligne' };
  if (horsHorairesMaintenant(d)) return { ton: 'warn', texte: 'Actif hors horaires' };
  return enMarche(d) ? { ton: 'good', texte: 'Actif' } : { ton: '', texte: 'Inactif' };
}
// Phrase complète : depuis quand, prochain arrêt, cause d'une panne
export function etatLong(d) {
  const s = d.status || {}, on = Boolean(s.output), lumiere = d.type === 'light', suite = [];
  if (attendRaccordement(d)) return 'En attente de raccordement';
  if (!d.online) return `Hors ligne${depuis(d.lastSeen)}, ${S.power?.state === 'dark' ? S.power.darkWhy || 'coupure de courant ou panne du Wi-Fi' : d.internet ? 'liaison par Internet coupée' : 'module injoignable'}`;
  if (s.overtemp) return 'Surchauffe du module, relais coupé';
  if (estVolet(d)) return `Volet : ${(VOLET[d.cover?.state] || 'état inconnu').toLowerCase()}${d.cover?.position != null ? `, ${nf(d.cover.position)} %` : ''}`;
  if (s.timerEndsAt > Date.now()) suite.push(`arrêt à ${hhmm(s.timerEndsAt)}`);
  else if (d.nextAction && d.nextAction.on !== on) suite.push(`${d.nextAction.on ? 'allumage' : 'arrêt'} programmé ${calWhen(d.nextAction.ts)}`);
  else if (on && d.autoOffAt) suite.push(`arrêt automatique à ${d.autoOffAt}`);
  if (horsHorairesMaintenant(d)) return [`En marche hors horaires${depuis(d.offHoursSince ?? d.stateSince)}`, ...suite].join(', ');
  if (!on && d.offHours24hWh >= 50) suite.push(`${dur(d.offHours24hMin)} de marche hors horaires sur 24 h`);
  return [(on ? (lumiere ? 'Allumé' : 'En marche') : (lumiere ? 'Éteint' : 'Arrêté')) + depuis(d.stateSince), ...suite].join(', ');
}
// Ce qui demande attention d'abord : hors ligne, hors horaires, en marche, à l'arrêt ; puis l'ordre des lieux et des noms
const rang = (d) => (!d.online && !attendRaccordement(d) ? 0 : horsHorairesMaintenant(d) ? 1 : enMarche(d) ? 2 : 3);
export const parLieu = (a, b) => (!batimentDe(a)) - (!batimentDe(b)) || fr(batimentDe(a), batimentDe(b)) || (!pieceDe(a)) - (!pieceDe(b)) || fr(pieceDe(a), pieceDe(b)) || fr(a.name || '', b.name || '');
export const parAttention = (a, b) => rang(a) - rang(b) || parLieu(a, b);

// Pièces du site : { cle, nom, batiment, n, actifs, ids }
export const clePiece = (x) => `${batimentDe(x)}\u001f${pieceDe(x)}`;
export const pieces = computed(() => {
  const m = new Map();
  for (const d of [...equipements.value].sort(parLieu)) {
    const cle = clePiece(d), x = m.get(cle) || { cle, nom: pieceDe(d) || 'Sans pièce', batiment: batimentDe(d), n: 0, actifs: 0, capteurs: 0, ids: [] };
    x.n++; x.ids.push(d.id); if (enMarche(d)) x.actifs++;
    m.set(cle, x);
  }
  for (const s of capteurs.value) {
    const cle = clePiece(s), x = m.get(cle) || { cle, nom: pieceDe(s) || 'Sans pièce', batiment: batimentDe(s), n: 0, actifs: 0, capteurs: 0, ids: [] };
    x.capteurs++; m.set(cle, x);
  }
  return [...m.values()];
});

// Pièce choisie dans Domotique : gardée d'une section à l'autre (coque/navigation.js l'oublie en quittant Domotique). null : aucune, ou « Sans pièce »
export const espaceChoisi = ref('');
export const pieceChoisie = computed(() => (espaceChoisi.value.split('\u001f')[1] ? pieces.value.find((x) => x.cle === espaceChoisi.value) || null : null));

// Chiffres du site. La puissance est celle du compteur général s'il répond, sinon la somme des équipements suivis (jamais les deux).
export const enLigne = computed(() => equipements.value.filter((d) => d.online).length);
export const suivisW = computed(() => equipements.value.reduce((a, d) => a + (puissance(d) || 0), 0));
export const suivisWh = computed(() => equipements.value.reduce((a, d) => a + (d.todayWh || 0), 0));
export const horsHorairesListe = computed(() => equipements.value.filter(horsHorairesMaintenant));
export const horsHorairesWh = computed(() => equipements.value.reduce((a, d) => a + (d.offHoursTodayWh || 0), 0));
export const compteurW = computed(() => (compteur.value?.online && compteur.value.powerKw != null ? compteur.value.powerKw * 1000 : null));
export const totalW = computed(() => compteurW.value ?? (equipements.value.length ? suivisW.value : null));
export const totalKwh = computed(() => (compteur.value ? compteur.value.today?.kwh ?? null : equipements.value.length ? suivisWh.value / 1000 : null));
export const typeCompteur = (m) => ((m?.phaseCount ?? 3) === 1 ? 'Monophasé' : 'Triphasé');
// Compteur lu après coup par le service de son fabricant : sa puissance n'est pas celle de l'instant, son heure est toujours dite
export const heureMesure = (m) => (m?.delayed && m.online && m.lastSeen ? `dernière mesure : ${quand(m.lastSeen)}` : '');
export const sourceMesure = computed(() => (compteur.value ? ['compteur général', heureMesure(compteur.value)].filter(Boolean).join(', ') : 'équipements suivis'));

// Température intérieure : moyenne des capteurs de température du site qui répondent ; null sans capteur
export const temperature = computed(() => {
  const vs = capteurs.value.filter((s) => s.state === 'ok' && Number.isFinite(s.values?.temperature)).map((s) => s.values.temperature);
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
});

// Capteurs : disponibilité en pastille, mesure en texte
export function etatCapteur(s) {
  if (s.state === 'silent') return { ton: 'warn', texte: 'Aucune nouvelle' };
  const p = senIssue(s);
  if (p) return { ton: p[0] === 'off' ? '' : p[0] === 'bad' ? 'bad' : 'warn', texte: p[1] };
  return { ton: 'good', texte: 'En ligne' };
}
export function mesureCapteur(s) {
  const v = s.values || {}, out = [];
  if (s.kind === 'motion') out.push(senMotion(s));
  if (v.temperature != null) out.push(senDeg(v.temperature));
  if (v.humidity != null) out.push(`${nf(v.humidity)} %`);
  if (v.illuminance != null) out.push(`${nf(v.illuminance)} lx`);
  return out.join(' · ') || 'Aucune mesure';
}
export { S, plural };
