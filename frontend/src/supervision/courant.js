// Courant électrique : coupures, sous- et surtensions (données de GET /api/power, lib/courant.js). Repris de pages/courant.js.
import { dur, hhmm, nf, plural } from '../commun/outils.js';

export const PW_STATE = { normal: ['off', 'Normal'], dark: ['alarm', 'Modules injoignables'], low: ['alarm', 'Sous-tension'], high: ['alarm', 'Surtension'] };
const pwDur = (ms) => (ms < 60000 ? "moins d'1 min" : dur(ms / 60000));
export const pwWhen = (ts) => {
  const d = new Date(ts);
  return d.toDateString() === new Date().toDateString() ? hhmm(ts) : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hhmm(ts)}`;
};
const pwNames = (list) => list.map((d) => d.name).join(', ');

export function pwEvent(e) {
  const span = e.startKnown ? `${hhmm(e.start)} → ${e.end ? hhmm(e.end) : 'en cours'}` : `passerelle arrêtée aussi, retour à ${hhmm(e.end)}`;
  const len = `${e.startKnown ? '' : 'au plus '}${pwDur(e.durationMs)}`;
  const n = e.devices.length;
  const restarts = (e.restarts || []).map((r) => `${r.name} ${r.result === 'planned' ? `: redémarrage prévu à ${hhmm(r.at)}` : `${r.label}${r.result === 'ok' && r.at ? ` à ${hhmm(r.at)}` : ''}`}`);
  if (e.kind === 'cut') return { warn: true, title: `${e.label} · ${len}`, detail: [span, `${n > 1 ? `les ${n} équipements` : pwNames(e.devices)}`, ...restarts] };
  if (e.kind === 'partial') return { warn: true, title: `${e.label} · ${len}`, detail: [span, pwNames(e.devices), ...restarts] };
  if (e.kind === 'reboot') return { warn: false, title: `${e.label} · ${pwNames(e.devices)}`, detail: [span, 'privé de courant ou redémarré seul', ...restarts] };
  if (e.kind === 'network') return { warn: false, title: `${e.label} · ${pwDur(e.durationMs)}`, detail: [span, "modules injoignables sans redémarrage : ce n'était pas une coupure de courant"] };
  const ext = e.kind === 'low' ? `${nf(e.minV)} V au plus bas` : `${nf(e.maxV)} V au plus haut`;
  return { warn: true, title: `${e.label} · ${ext}${e.open ? ' · en cours' : ''}`, detail: [e.open ? `depuis ${hhmm(e.start)}` : `${span} (${pwDur(e.durationMs)})`, `seuil ${nf(e.limit)} V`, pwNames(e.devices)] };
}

// Six chiffres de la carte : [libellé, valeur, unité, précision]
export function pwMetrics(p) {
  const m = p.month, v = p.now;
  const range = v.modules > 1 && v.max - v.min >= 1 ? `${nf(v.min)} à ${nf(v.max)} V` : '';
  return [
    ['Tension', v.voltage != null ? nf(v.voltage) : '–', v.voltage != null ? 'V' : '', range || (v.modules ? `${v.modules} ${plural(v.modules, 'module')}` : 'aucune mesure')],
    ['Fréquence', v.freq != null ? nf(v.freq, 1) : '–', v.freq != null ? 'Hz' : '', ''],
    ['Coupures ce mois', nf(m.cuts), '', m.cuts ? `${m.unknownStart ? 'au plus ' : ''}${pwDur(m.cutMs)} au total` : 'aucune'],
    ['La plus longue', m.cuts ? pwDur(m.longestMs) : '–', '', m.partial ? `dont ${m.partial} ${plural(m.partial, 'partielle')}` : ''],
    ['Sous- et surtensions', nf(m.low + m.high), '', `seuils ${nf(p.limits.lowV)} et ${nf(p.limits.highV)} V`],
    ['Climatiseurs rallumés', nf(m.restarts), '', p.restart ? `${p.restart.enabled.length} ${plural(p.restart.enabled.length, 'équipement')} en redémarrage échelonné` : 'par la passerelle, ce mois']
  ];
}
