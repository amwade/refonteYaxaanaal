// Factures Senelec : champs saisis et résultat de la comparaison faite par la passerelle
import { jourAn, deCle } from './textes.js';

export const CHAMPS = [['kwh', 'Énergie facturée (kWh)'], ['total', 'Montant total à payer'], ['peakKwh', 'Dont pointe (kWh)'], ['offKwh', 'Dont hors pointe (kWh)'], ['maxKw', 'Puissance maximale lue (kW)'], ['subscribedKw', 'Puissance souscrite (kW)'],
  ['fixed', 'Prime fixe'], ['penalty', 'Pénalités de dépassement'], ['taxes', 'Autres taxes et redevances']];
export const VERDICT = { ok: ['Cohérent', 'good'], check: ['À vérifier', 'warn'], impossible: ['Comparaison impossible', ''] };
export const ligneEnergie = (f) => f.cmp.lines.find((x) => x.key === 'energy') || null;
export const periode = (f) => `du ${jourAn(deCle(f.from))} au ${jourAn(deCle(f.to))}`;
