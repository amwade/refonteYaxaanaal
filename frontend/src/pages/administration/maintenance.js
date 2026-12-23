// Diagnostic et interventions : ce que l'écran en dit
import { nf, plural } from '../../commun/outils.js';

export { dateHeure } from './passerelles.js';
export const ETATS = { ok: ['good', 'Normal'], warn: ['warn', 'À surveiller'], bad: ['bad', 'En défaut'] };
export const bilan = (c) => `${nf(c.ok)} ${plural(c.ok, 'contrôle normal', 'contrôles normaux')}, ${nf(c.warn)} à surveiller, ${nf(c.bad)} en défaut`;
// Par groupe, dans l'ordre reçu ; dans un groupe, ce qui demande attention d'abord
export function parGroupe(checks) {
  const g = new Map(), rang = { bad: 0, warn: 1, ok: 2 };
  for (const c of checks) { if (!g.has(c.group)) g.set(c.group, { id: c.group, nom: c.groupLabel, liste: [] }); g.get(c.group).liste.push(c); }
  return [...g.values()].map((x) => ({ ...x, liste: [...x.liste].sort((a, b) => rang[a.status] - rang[b.status]) }));
}
const TONS = { todo: 'warn', planned: '', doing: 'warn', done: 'good', cancelled: '' };
export const tonIntervention = (s) => TONS[s] || '';
// Date sans heure : lue telle quelle, sans passer par un fuseau
export const jour = (d) => String(d || '').split('-').reverse().join('/');
export const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
