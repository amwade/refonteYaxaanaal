// Plusieurs sites : console centrale, rattachement de ce site, sites permis à chaque compte
import { reactive } from 'vue';
import { nf } from '../../commun/outils.js';
import { api } from '../api.js';
import { S } from '../etat.js';
import { fenetre } from '../ui.js';

export const ST = reactive({ v: null, open: null, detail: null, err: '', msErr: '', menu: false, tick: 0 });
// Compte limité à d'autres sites : seulement la page Sites
export const stRemoteOnly = () => Boolean(S.me?.user?.sites && !S.me.user.sites.includes('local') && !S.me.user.sites.some((x) => String(x).startsWith('local:')));

export const stAgo = (ts) => {
  if (!ts) return 'jamais';
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60); if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 48) return `il y a ${h} h`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
};
export const stWhen = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const stHm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const stKwh = (wh) => (wh == null ? '–' : `${nf(wh / 1000, wh >= 100000 ? 0 : 1)} kWh`);
export const ST_STATE = { ok: ['ok', 'Joignable'], down: ['bad', 'Injoignable'], invited: ['warn', 'En attente du site'], expired: ['', 'Clé expirée'], detached: ['', 'Détaché'] };
const ST_POWER = { normal: 'Normal', dark: 'Coupure', low: 'Sous-tension', high: 'Surtension' };
export const stLinked = (s) => s.local || s.state === 'ok' || s.state === 'down';
export const stEtat = (s) => (s.local ? ['ok', 'Ce site'] : ST_STATE[s.state] || ['', s.state]);

export function stAll() { const v = ST.v; return v ? [...(v.local ? [v.local] : []), ...v.sites] : []; }
export function stAlerts(r) {
  const a = r?.alerts || [];
  return { critical: a.filter((x) => x.level === 'critical').length, warning: a.filter((x) => x.level === 'warning').length };
}
export function stAlarm(r) {
  const parts = (r?.alarms || []).flatMap((a) => a.partitions);
  if (!r?.alarms?.length) return ['–', ''];
  if (parts.some((p) => p.alarm)) return ['Intrusion', 'warn'];
  if (r.alarms.some((a) => !a.online)) return ['Centrale injoignable', 'warn'];
  const armed = parts.filter((p) => p.arming && p.arming !== 'disarm').length;
  if (!armed) return ['Désarmée', ''];
  return [armed === parts.length ? 'Armée' : `Armée (${armed} sur ${parts.length})`, ''];
}
export function stBackup(r) {
  const b = r?.backup;
  if (!b) return ['–', ''];
  if (!b.key) return ['Aucune phrase', 'warn'];
  if (b.failing) return ['En échec', 'warn'];
  if (!b.lastOk) return [b.auto ? 'Pas encore faite' : 'Jamais automatique', 'warn'];
  return [stAgo(b.lastOk), Date.now() - b.lastOk > 9 * 86400000 ? 'warn' : ''];
}
export function stPower(r) {
  const p = r?.power;
  if (!p) return ['–', ''];
  if (p.state === 'normal') return [p.voltage ? `Normal · ${nf(p.voltage, 0)} V` : 'Normal', ''];
  return [`${ST_POWER[p.state]}${p.since ? ` depuis ${stHm(p.since)}` : ''}`, 'warn'];
}
export function stMoney(r) {
  const s = r?.savings;
  if (!s) return '–';
  return s.savedCost != null ? `${nf(s.savedCost, 0)} ${r.currency || 'FCFA'}` : stKwh(s.savedWh);
}

export async function loadSiteDetail() {
  const id = ST.open;
  try { ST.detail = id === 'local' ? ST.v.local : await api(`/sites/${encodeURIComponent(id)}`); }
  catch (e) { ST.msErr = e.message; }
}
export async function loadSites() {
  try {
    ST.v = await api('/sites');
    ST.err = '';
    if (ST.open && fenetre.nom === 'site') await loadSiteDetail();
  } catch (e) { if (e.status !== 401) ST.err = e.message; }
}
