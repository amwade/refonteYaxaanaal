// Données relevées en continu et site choisi. Les listes complètes (tous les sites) sont dans S.tous ; les écrans lisent les listes du
// site affiché, exportées par donnees.js.
import { reactive, shallowReactive } from 'vue';

export const stocke = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
export const stocker = (cle, v) => { try { localStorage.setItem(cle, v); } catch { /* navigation privée : choix non gardé */ } };

export const S = shallowReactive({
  cfg: { bucketMinutes: 5, pollIntervalSeconds: 10, retentionDays: 30, tariffPerKwh: null, currency: 'FCFA', siteName: '', sites: [], occupancy: { start: '07:30', end: '18:30', days: [1, 2, 3, 4, 5] } },
  cfgLue: false, lu: false, gw: 'init', recuA: null, // gw : init, up (la passerelle répond), down
  tous: { devices: [], sensors: [], cameras: [], alarms: [], meters: [] },
  alerts: [], events: [], anomalies: 0, generator: null, power: null, video: { installed: false, running: false, error: null }, lecteur: false
});
export const majCfg = (o) => { S.cfg = { ...S.cfg, ...o }; };

// Site, bâtiment et regroupement choisis sur ce poste (même clé qu'avant : le choix d'un poste est repris)
const CLE = 'yax.place';
const lu = (() => { try { const v = JSON.parse(stocke(CLE)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } })();
export const choix = reactive({ site: String(lu.site || ''), building: String(lu.building || ''), group: ['building', 'room'].includes(lu.group) ? lu.group : 'none' });
export const garderChoix = () => stocker(CLE, JSON.stringify({ ...lu, site: choix.site, building: choix.building, group: choix.group }));
