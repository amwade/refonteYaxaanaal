// Bilan et économies : page Rapports et exports et chiffre « Économisé ce mois » de la vue d'ensemble.
import { reactive } from 'vue';
import { kwh, nf, plural } from '../../commun/outils.js';
import { api } from '../api.js';
import { lsSites } from '../parametres/sites-locaux.js';

export const SAV = reactive({ v: null, month: '', site: '', sum: null, erreur: '' }); // site : '' = ensemble des sites
let occupe = false;

// Montant ou énergie, selon que le tarif est renseigné
export const savMoney = (cost, wh, cur) => (cost != null ? `${nf(cost)} ${cur}` : `${kwh(wh)} kWh`);
// Les quatre chiffres du mois : bandeau de la page et carte du bilan
export function chiffresBilan(x) {
  const tt = x.totals, money = tt.cost != null, share = tt.wh > 0 ? (tt.offWh / tt.wh) * 100 : 0, days = x.complete ? x.totalDays : x.elapsedDays;
  return [
    ['Économisé', savMoney(tt.savedCost, tt.savedWh, x.currency), `${money ? `${kwh(tt.savedWh)} kWh · ` : ''}${tt.cuts} ${plural(tt.cuts, 'coupure')}`, ''],
    ['Consommation', `${kwh(tt.wh)} kWh`, money ? `≈ ${nf(tt.cost)} ${x.currency}` : 'tarif non renseigné', ''],
    ['Hors horaires', `${kwh(tt.offWh)} kWh`, `${nf(share, 1)} %${money ? ` · ${nf(tt.offCost)} ${x.currency}` : ''}`, share >= 5 ? 'warn' : ''],
    ['Jours mesurés', `${x.measuredDays} / ${days}`, x.complete ? 'mois complet' : 'mois en cours', '']
  ];
}
export const savPct = (p) => (p == null ? null : p > 0 ? `+${p} %` : p < 0 ? `−${-p} %` : '0 %');

export async function loadSavSummary() {
  try { SAV.sum = await api('/savings/summary'); } catch { /* relu au prochain passage */ }
}
export async function loadSav() {
  if (occupe) return;
  occupe = true;
  try {
    if (SAV.site && !lsSites().some((x) => x.id === SAV.site)) SAV.site = '';
    const q = new URLSearchParams({ ...(SAV.month ? { month: SAV.month } : {}), ...(SAV.site ? { site: SAV.site } : {}) }).toString();
    SAV.v = await api(`/savings${q ? `?${q}` : ''}`);
    SAV.month = SAV.v.month;
    SAV.erreur = '';
  } catch (err) { SAV.erreur = err.message; }
  finally { occupe = false; }
}
