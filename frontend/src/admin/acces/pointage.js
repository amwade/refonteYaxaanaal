// Pointage : vue d'un jour ou d'un mois, calculée par la passerelle
import { reactive } from 'vue';
import { nf } from '../../commun/outils.js';
import { toast } from '../../commun/session.js';
import { saveFile } from '../api.js';
import { accApi, accPost } from './acces.js';

const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const PT = reactive({ vue: 'jour', date: iso(), mois: iso().slice(0, 7), jour: null, bilan: null, erreur: '', reglages: null });
export const ptAujourdhui = () => iso();
export const ptDuree = (m) => (m ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : '–');
export const ptDate = (d) => d.split('-').reverse().join('/');
export const ptEtat = (r) => ({ present: 'ok', extra: 'ok', late: 'warn', absent: 'no', excused: 'm', expected: 'm', rest: 'm' })[r.state];
export const ptPrecisions = (r) => [r.late && `${nf(r.late)} min de retard`, r.early && `parti ${nf(r.early)} min avant`, r.missingOut && 'départ non pointé',
  r.reasonLabel && `${r.reasonLabel}${r.note ? ` : ${r.note}` : ''}`].filter(Boolean).join(' · ');

let tour = 0;
export async function ptCharger() {
  const n = ++tour, vue = PT.vue;
  try {
    const r = await accApi(vue === 'jour' ? `/attendance?date=${PT.date}` : `/attendance/month?ym=${PT.mois}`);
    if (n !== tour) return;
    if (vue === 'jour') PT.jour = r; else PT.bilan = r;
    PT.erreur = '';
  } catch (e) { if (n === tour) PT.erreur = `Pointage illisible : ${e.message}`; }
}
export async function ptExporter(btn) {
  btn.disabled = true;
  try {
    const res = await accApi('/attendance/export.xlsx', { method: 'POST', body: { ym: PT.vue === 'jour' ? PT.date.slice(0, 7) : PT.mois }, raw: true });
    toast(`Pointage exporté : ${await saveFile(res, 'yaxaanaal-pointage.xlsx')}`);
  } catch (e) { toast(e.message); }
  finally { btn.disabled = false; }
}
export const ptCorriger = (body) => accPost('/attendance/fix', body);
export const ptReglages = async () => { PT.reglages = await accApi('/attendance/settings'); return PT.reglages; };
export const ptRegler = async (body) => { PT.reglages = await accPost('/attendance/settings', body); return PT.reglages; };
