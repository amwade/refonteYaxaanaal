// Sites de cette passerelle : une passerelle peut suivre plusieurs lieux, chacun avec son nom, ses horaires, son tarif.
// À ne pas confondre avec la page Sites (console centrale, plusieurs passerelles).
import { reactive } from 'vue';
import { toast } from '../../commun/session.js';
import { api, enc } from '../api.js';
import { S, majCfg } from '../etat.js';
import { SEN } from '../energie/releves.js';

export const LS = reactive({ site: 'principal', items: null });
export const lsSites = () => (S.cfg.sites?.length ? S.cfg.sites
  : [{ id: 'principal', name: S.cfg.siteName, main: true, calendar: S.cfg.calendar, tariffPerKwh: S.cfg.tariffPerKwh, manualTariff: S.cfg.manualTariff, tariffPlan: S.cfg.tariffPlan, tariffInfo: S.cfg.tariffInfo, objectiveKwh: S.cfg.objectiveKwh }]);
export const lsMulti = () => lsSites().length > 1;
export const lsSite = (id) => lsSites().find((x) => x.id === id) || lsSites()[0];
export const lsName = (id) => lsSite(id).name;
export const lsOf = (x) => lsSite(x?.site || 'principal').id; // site inconnu : le premier, comme le serveur
export function lsLabel() {
  const l = lsSites();
  return l.length === 1 ? l[0].name : l.length === 2 ? `${l[0].name}, ${l[1].name}` : `${l[0].name} et ${l.length - 1} autres sites`;
}
// Calendrier d'un site (celui réglé dans Paramètres du site par défaut) ; chemin d'API avec ?site=
export const lsCal = (id = LS.site) => (lsSite(id).main ? S.cfg.calendar : lsSite(id).calendar);
export const lsQ = (path, id = LS.site) => (lsSite(id).main ? path : `${path}${path.includes('?') ? '&' : '?'}site=${enc(lsSite(id).id)}`);
// Calendrier modifié (réponse de /calendar) : rangé dans le bon site
export function lsSetCal(v, id = LS.site) {
  const c = { week: v.week, holidays: v.holidays, periods: v.periods, weekText: v.weekText };
  const main = lsSite(id).main;
  const sites = S.cfg.sites?.map((x) => (x.id === lsSite(id).id ? { ...x, calendar: c, ...(v.today ? { today: v.today } : {}) } : x));
  majCfg({ ...(sites ? { sites } : {}), ...(main ? { calendar: c, ...(v.today ? { today: v.today } : {}) } : {}) });
}
export const trimmed = (x) => String(x || '').trim();
// Fenêtre d'ajout : site du bâtiment saisi, s'il est déjà connu
export function lsGuess(form) {
  const b = trimmed(form.building?.value).toLocaleLowerCase('fr');
  if (!b) return null;
  const known = [...S.devices, ...SEN.list].find((x) => trimmed(x.building).toLocaleLowerCase('fr') === b);
  return known ? lsOf(known) : null;
}
// Champ « site » d'une requête : seulement s'il est proposé (plusieurs sites)
export const lsBody = (f) => (f.site && !f.site.disabled ? { site: f.site.value } : {});

export function lsApply(r) { majCfg({ sites: r.sites }); LS.items = r.items; }
export function lsPick(id) { LS.site = lsSite(id).id; }
export async function lsLoad() {
  try { lsApply(await api('/local-sites')); } catch (e) { if (e.status !== 401) toast(e.message); }
  if (!lsSites().some((x) => x.id === LS.site)) LS.site = 'principal';
}
