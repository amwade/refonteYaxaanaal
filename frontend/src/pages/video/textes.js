// Vidéosurveillance : textes et lectures partagés par la page et ses fenêtres
import { computed, ref } from 'vue';
import { hhmm, nf } from '../../commun/outils.js';
import { SUPERVISION } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';
import { enPause } from '../../etat/images.js';
import { stocke, stocker } from '../../etat/magasin.js';

// Vidéo en direct ou images fixes : choix du poste (même clé qu'avant)
const CLE = 'yax.camMode';
export const affichage = ref(stocke(CLE) === 'snap' ? 'snap' : 'live');
export const choisirAffichage = (v) => { affichage.value = v; stocker(CLE, v); };
export const AFFICHAGES = [['live', 'Vidéo en direct'], ['snap', 'Images fixes']];

export const noteVideo = computed(() => {
  const v = S.video, fixes = 'Image fixe de chaque caméra, actualisée toutes les 2 secondes.';
  if (!v.installed) return `Vidéo en direct indisponible : le service vidéo (go2rtc) n'est pas installé sur la passerelle. ${fixes}`;
  if (!v.running) return `Vidéo en direct indisponible${v.error ? ` : ${v.error}` : ' pour le moment'}. ${fixes}`;
  return affichage.value === 'live' ? "Vidéo en direct sur le réseau local (WebRTC, sinon MSE). Une vidéo hors de l'écran est mise en pause." : fixes;
});

export const camera = (id) => S.tous.cameras.find((c) => c.id === id) || null;
export const modele = (c) => [c.manufacturer, c.model].filter(Boolean).join(' ') || (c.brandHint ? `chemin RTSP ${c.brandHint}` : '');
export const etatCamera = (c) => (c.online === false ? { ton: 'bad', texte: 'Hors ligne' } : c.online ? { ton: 'good', texte: 'En ligne' } : { ton: '', texte: 'Vérification en cours' });

const format = (s) => [s.width && s.height ? `${s.width}×${s.height}` : '', s.encoding].filter(Boolean).join(' ') || s.name;
export const protocole = (c) => (c.method === 'onvif' ? `ONVIF, port ${c.onvifPort}` : `RTSP, port ${c.rtspPort}`);
export const fluxCamera = (c) => (c.streams?.length ? `${c.streams.length} flux : ${c.streams.map(format).join(', ')}` : 'Aucun flux');

// [ton, icône, texte]
export function notesCamera(c) {
  if (c.restricted) return [['', 'info', "Contenu non autorisé depuis Internet : seul l'état est visible."]];
  if (c.online === false) return [['bad', 'warning', c.lastError || 'Injoignable']];
  if (enPause(c)) return [['warn', 'warning', `Mot de passe refusé : image et vidéo suspendues jusqu'à ${hhmm(c.snapshotPausedUntil)}.${SUPERVISION ? '' : " S'il a été changé dans la caméra, retirez-la puis ajoutez-la de nouveau."}`]];
  return (c.notes || []).map((n) => ['', 'info', n]);
}

// Sorties relais (ONVIF) : l'état n'est connu que par la dernière commande
export const sorties = (c) => (c.relays || []).map((r) => ({
  kind: 'cam', id: c.id, sub: r.token, nom: r.name, on: Boolean(r.active), disabled: c.online === false || enPause(c), label: `${c.name} · ${r.name}`,
  etat: r.mode === 'Monostable' ? `Impulsion de ${nf(r.delay || 1)} s${r.active ? ' en cours' : ''}` : r.active === null ? 'État inconnu : pas encore commandée depuis la plateforme' : r.active ? 'Activée' : 'Désactivée'
}));

export const imageReglable = (c) => c.method === 'onvif' || Boolean(c.controls?.image);
export const orientable = (c) => Boolean(c.controls?.driver);
export const pauseEnCours = (c) => (enPause(c) ? `Mot de passe refusé : la caméra n'est plus interrogée jusqu'à ${hhmm(c.snapshotPausedUntil)}, pour ne pas bloquer le compte.` : '');
