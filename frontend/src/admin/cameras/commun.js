import { nf } from '../../commun/outils.js';
import { S } from '../etat.js';

export const camMatches = (c) => !S.search || `${c.name} ${c.room} ${c.host} ${c.manufacturer || ''} ${c.model || ''}`.toLowerCase().includes(S.search);
export const camLabel = (c) => [c.manufacturer, c.model].filter(Boolean).join(' ') || (c.brandHint ? `chemin RTSP ${c.brandHint}` : '');
export function camInfo(c) {
  const how = c.method === 'onvif' ? `ONVIF, port ${c.onvifPort}` : `RTSP, port ${c.rtspPort}`;
  const fmt = (s) => [s.width && s.height ? `${s.width}×${s.height}` : null, s.encoding].filter(Boolean).join(' ') || s.name;
  return [how, c.streams.length ? `${c.streams.length} flux : ${c.streams.map(fmt).join(', ')}` : 'aucun flux', c.firmware && `firmware ${c.firmware}`,
    `identifiant ${c.username}`, c.live ? 'vidéo en direct disponible' : null].filter(Boolean);
}
// Sorties relais (ONVIF) : l'état n'est connu que par la dernière commande
export function sorties(c) {
  const off = c.online === false || c.snapshotPausedUntil > Date.now();
  return (c.relays || []).map((r) => ({ kind: 'cam', id: c.id, sub: r.token, name: r.name, on: r.active, disabled: off, label: `${c.name} · ${r.name}`,
    state: r.mode === 'Monostable' ? `impulsion de ${nf(r.delay || 1, 0)} s${r.active ? ' en cours' : ''}`
      : r.active === null ? 'état inconnu : pas encore commandée depuis la plateforme' : r.active ? 'activée' : 'désactivée' }));
}
