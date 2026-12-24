// Sites de cette passerelle : une passerelle suit un ou plusieurs lieux, chacun avec ses horaires, son tarif et ses appareils.
// À ne pas confondre avec les autres passerelles de la console centrale (page Sites et bâtiments).
import { computed } from 'vue';
import { calDay, calOff, hm } from '../commun/outils.js';
import { enc } from './api.js';
import { S, choix, garderChoix, majCfg } from './magasin.js';

export const sites = computed(() => (S.cfg.sites?.length ? S.cfg.sites
  : [{ id: 'principal', name: S.cfg.siteName, main: true, calendar: S.cfg.calendar, tariffPerKwh: S.cfg.tariffPerKwh }]));
export const plusieursSites = computed(() => sites.value.length > 1);
export const site = computed(() => sites.value.find((s) => s.id === choix.site) || sites.value[0]);
export const siteId = computed(() => site.value.id);
export const nomSite = (id) => (sites.value.find((s) => s.id === id) || sites.value[0]).name;
// Site d'un appareil : inconnu ou absent, le premier (même règle que le serveur)
export const siteDe = (x) => (sites.value.some((s) => s.id === x?.site) ? x.site : sites.value[0].id);
export const surSite = (x) => !plusieursSites.value || siteDe(x) === siteId.value;
// Adresse de l'API pour le site affiché (ou celui donné)
export const avecSite = (chemin, id = siteId.value) => `${chemin}${chemin.includes('?') ? '&' : '?'}site=${enc(id)}`;
export function choisirSite(id) { if (id !== siteId.value) choix.building = ''; choix.site = id; garderChoix(); }

export const calendrier = computed(() => (site.value.main ? S.cfg.calendar : site.value.calendar) || null);
export const tarif = computed(() => (site.value.main ? S.cfg.tariffPerKwh : site.value.tariffPerKwh) ?? null);
export const monnaie = computed(() => S.cfg.currency || 'FCFA');
// Hors des horaires d'occupation du site
export function horsHoraires(ts) {
  const c = calOff(ts, calendrier.value);
  if (c !== null) return c;
  const d = new Date(ts), o = S.cfg.occupancy, m = d.getHours() * 60 + d.getMinutes();
  return !o?.days?.includes(d.getDay()) || m < hm(o.start) || m >= hm(o.end);
}
export { calDay };

// « Dakar · Résidentiel » : seulement ce qui est renseigné ; sinon les horaires d'ouverture du jour
export const TYPES_SITE = { residential: 'Résidentiel', professional: 'Professionnel', public: 'Établissement public' };
export const sousTitreSite = (s) => [s.city, s.kindLabel || TYPES_SITE[s.kind]].filter(Boolean).join(' · ');
export const iconeSite = (s) => (s.kind === 'residential' ? 'home' : 'building');

// Réponse de /calendar : rangée dans le bon site
export function poserCalendrier(v, id = siteId.value) {
  const c = { week: v.week, holidays: v.holidays, periods: v.periods, weekText: v.weekText }, principal = sites.value.find((s) => s.id === id)?.main;
  const suite = v.today ? { today: v.today } : {};
  majCfg({ ...(S.cfg.sites && { sites: S.cfg.sites.map((s) => (s.id === id ? { ...s, calendar: c, ...suite } : s)) }), ...(principal && { calendar: c, ...suite }) });
}
