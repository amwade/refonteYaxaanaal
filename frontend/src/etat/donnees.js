// Relevé continu de la passerelle (5 s) et données du site affiché.
import { computed, watch } from 'vue';
import { SUPERVISION, api } from './api.js';
import { S, majCfg } from './magasin.js';
import { auChangementDeSession, compteDistant, lireSession, niveau, quitterPour, session } from './session.js';
import { avecSite, choisirSite, siteId, surSite } from './site.js';
import { toast } from '../ui/message.js';

export { S, majCfg };
export const equipements = computed(() => S.tous.devices.filter(surSite));
export const capteurs = computed(() => S.tous.sensors.filter(surSite));
export const cameras = computed(() => S.tous.cameras.filter(surSite));
export const centrales = computed(() => S.tous.alarms.filter(surSite));
// Compteur général du site (un au plus) ; null s'il n'y en a pas
export const compteur = computed(() => S.tous.meters.find(surSite) || null);
// Appareils des autres sites : leurs événements ne sont pas ceux du site affiché
const ailleurs = computed(() => new Set(Object.values(S.tous).flat().filter((x) => !surSite(x)).map((x) => x.id)));
export const evenements = computed(() => S.events.filter((e) => !ailleurs.value.has(e.deviceId)));
// À traiter : tous les sites (le nom du site est devant le titre). En sommeil : gardée dans la liste, pas dans la cloche.
export const enSommeil = (a) => a.ack?.kind === 'snooze' && a.ack.until > Date.now();
export const alertes = computed(() => S.alerts);
export const nbAlertes = computed(() => S.alerts.filter((a) => !enSommeil(a) && a.level !== 'info').length);

// Nouvelle alerte pendant que l'écran est ouvert : un message, une seule fois
let connues = null;
function annoncer() {
  const titres = S.alerts.filter((a) => a.level !== 'info' && !enSommeil(a)).map((a) => a.title);
  if (connues) {
    const neuves = titres.filter((t) => !connues.has(t));
    if (neuves.length) toast(neuves.length > 1 ? `${neuves.length} nouvelles alertes à traiter` : `Nouvelle alerte : ${neuves[0]}`);
  }
  connues = new Set(titres);
}
auChangementDeSession(() => { connues = null; Object.assign(S, { alerts: [], events: [], anomalies: 0 }); if (S.lu) rafraichir(); });

let demande = null, encore = false;
// Une seule relecture à la fois ; demandée pendant une autre (après une commande) : une de plus derrière elle
export function rafraichir() {
  if (demande) { encore = true; return demande; }
  demande = relever().finally(() => { demande = null; if (encore) { encore = false; return rafraichir(); } });
  return demande;
}
async function relever() {
  if (compteDistant.value) return; // compte réservé aux autres passerelles : rien d'ici
  const qui = session.me?.username, prive = (c) => (session.me ? api(c) : Promise.resolve([]));
  // 401 sur une liste ouverte à tous : la supervision exige une connexion sur ce poste
  const libre = (c) => api(c).catch((e) => { e.fermee = e.status === 401; throw e; });
  // Une lecture secondaire en échec garde sa valeur précédente ; seules les principales disent si la passerelle répond
  const doux = (c, avant) => api(c).catch(() => avant);
  try {
    const [devices, cams, alarms, sensors, meters, generator, video, power, alerts, events, anomalies] = await Promise.all([
      libre('/devices'), libre('/cameras'), libre('/alarms'), doux('/sensors', S.tous.sensors), doux('/meters', S.tous.meters), doux('/generator', S.generator), api('/video'), doux(avecSite('/power'), null),
      prive('/alerts'), prive('/events?limit=100'), session.me ? doux('/anomalies/count', { count: S.anomalies }) : { count: 0 }]);
    if (session.me?.username !== qui) return; // compte changé pendant la lecture
    Object.assign(S, { tous: { devices, cameras: cams, alarms, sensors, meters }, generator, video, power, alerts, events, anomalies: anomalies.count || 0, gw: 'up', recuA: Date.now(), lu: true });
    if (session.me) annoncer();
    if (video.running) chargerLecteur();
  } catch (e) {
    if (e.status === 401) { if (SUPERVISION && e.fermee) quitterPour('/connexion?retour=supervision'); return; }
    if (!e.status || e.status >= 500) S.gw = 'down'; // injoignable : les dernières valeurs restent affichées, le bandeau le dit
  }
}
// Centrales seules, relues plus souvent quand elles sont à l'écran (useSondage(rafraichirCentrales, 2000))
export async function rafraichirCentrales() { S.tous = { ...S.tous, alarms: await api('/alarms') }; }

// Lecteur vidéo en direct : script de go2rtc servi par la passerelle, chargé seulement s'il y a de la vidéo
let lecteur = null;
function chargerLecteur() {
  if (S.lecteur || lecteur) return;
  lecteur = (async () => {
    try {
      const [{ VideoRTC }, { defineYaxVideo }] = await Promise.all([import(/* @vite-ignore */ `${location.origin}/go2rtc/video-rtc.js?v=${Date.now()}`), import('../commun/live.js')]);
      defineYaxVideo(VideoRTC); S.lecteur = true;
    } catch (e) { console.warn('Lecteur vidéo indisponible', e); } finally { lecteur = null; }
  })();
}

export async function lireConfig() { majCfg(await api('/config')); S.cfgLue = true; }

export async function demarrer() {
  const [me] = await Promise.all([lireSession().catch(() => null), lireConfig().catch(() => { S.gw = 'down'; })]);
  if (!SUPERVISION && me && !session.me) { quitterPour('/connexion?expire=1'); return; }
  session.connue = true;
  await rafraichir();
  setInterval(() => { if (!document.hidden) rafraichir(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rafraichir(); });
  // Session (un autre onglet a pu se connecter ou se déconnecter) et réglages du site modifiés ailleurs
  setInterval(() => { if (!document.hidden) lireSession().catch(() => {}); }, 60000);
  setInterval(() => { if (!document.hidden) lireConfig().catch(() => {}); }, 300000);
  setInterval(() => { if (!S.cfgLue && !document.hidden) lireConfig().catch(() => {}); }, 5000);
}
// Site retiré ou compte limité à d'autres sites : retour au premier site permis
// L'état du courant est celui du site affiché : relu dès que le site change
watch(siteId, () => { S.power = null; if (S.lu) rafraichir(); });
watch(() => S.cfg.sites, () => { if (siteId.value !== undefined) choisirSite(siteId.value); });
export { niveau };
