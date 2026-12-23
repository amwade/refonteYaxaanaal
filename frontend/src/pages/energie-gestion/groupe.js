// Groupe électrogène : états, durée et cause d'une marche. La passerelle lit un contact : elle ne mesure ni le groupe ni le réseau.
import { dur } from '../../commun/outils.js';

export const ETATS = { run: ['En marche', 'warn'], stop: ['À l\'arrêt', ''], unknown: ['Inconnu', 'warn'], off: ['Non configuré', ''] };
export const cause = (r) => (r.open && r.cut !== true ? 'À déterminer à l\'arrêt' : r.cut === true ? 'Coupure du réseau détectée' : r.cut === false ? 'Aucune coupure détectée' : 'Non déterminée');
export const duree = (r) => dur(Math.max(0, Math.round(((r.end ?? Date.now()) - r.start) / 60000)));
