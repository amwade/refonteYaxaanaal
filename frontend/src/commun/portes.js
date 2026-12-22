// Lignes « porte maintenue ouverte » d'un terminal d'accès, pour le bloc des relais
import { hhmm } from './outils.js';

export function rangeesPortes(t) {
  if (!t.canHold) return [];
  return Array.from({ length: t.doors || 1 }, (_, i) => {
    const door = i + 1, h = (t.holdOpen || []).find((x) => x.door === door);
    return { kind: 'door', id: t.id, sub: door, name: t.doors > 1 ? `Porte ${door} maintenue ouverte` : 'Porte maintenue ouverte', on: Boolean(h),
      disabled: t.online === false, label: t.doors > 1 ? `${t.name} · porte ${door}` : t.name, state: h ? `déverrouillée depuis ${hhmm(h.since)}` : 'fonctionnement normal (verrouillée)' };
  });
}
