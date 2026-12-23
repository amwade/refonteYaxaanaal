// Délestage : textes du mode et des décisions (GET /meters/:id/shed)
import { hhmm, nf } from '../../commun/outils.js';

export const MODES = [['off', 'Désactivé'], ['sim', 'Simulation'], ['on', 'Actif']];
export const AIDE = { off: 'Aucune décision.', sim: "La plateforme note ce qu'elle couperait, sans rien couper.", on: 'La plateforme coupe et rallume de vrais équipements.' };
export const nomMode = (m) => MODES.find(([k]) => k === m)?.[1] || '–';
export const instant = (ts) => (new Date(ts).toDateString() === new Date().toDateString() ? hhmm(ts) : `${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hhmm(ts)}`);
export function decision(d) {
  const coupe = d.kind === 'cut';
  return { titre: `${d.sim ? `Simulation : aurait ${coupe ? 'coupé' : 'rallumé'}` : coupe ? 'A coupé' : 'A rallumé'} «\u00a0${d.name}\u00a0»`, detail: coupe ? `${nf(d.kw, 1)} kW appelés, ${nf(d.pct)} % de la souscription` : d.reason || '', coupe };
}
export const etatDelestable = (it, mode) => (!it.online ? ['', 'Hors ligne'] : it.shed ? ['warn', mode === 'on' ? 'Coupé' : 'Coupé (simulation)'] : it.manualUntil ? ['', `Rallumé à la main, respecté jusqu'à ${hhmm(it.manualUntil)}`] : ['good', 'Prêt']);
