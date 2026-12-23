// Courant électrique du site : coupures, sous-tensions et surtensions relevées par les modules (GET /power)
import { dur, hhmm, nf, plural } from '../../commun/outils.js';

export const ETATS = { normal: ['good', 'Normal'], dark: ['bad', 'Modules injoignables'], low: ['warn', 'Sous-tension'], high: ['warn', 'Surtension'] };
const duree = (ms) => (ms < 60000 ? "moins d'1 min" : dur(ms / 60000));
const noms = (l) => l.map((d) => d.name).join(', ');

export function phrase(p) {
  const h = p.since ? ` depuis ${hhmm(p.since)}` : '';
  return p.state === 'dark' ? `Tous les modules sont injoignables${h} : ${p.darkWhy || 'coupure de courant ou panne du Wi-Fi'}.`
    : p.state === 'low' ? `Tension trop basse${h} : les climatiseurs et les moteurs chauffent.` : p.state === 'high' ? `Tension trop haute${h} : risque pour les équipements électroniques.`
      : 'Tension mesurée par les modules ; coupures repérées au redémarrage des modules.';
}
// Un événement : { titre, detail, attention }. Durée et équipements touchés toujours dits ; un début inconnu aussi.
export function evenement(e) {
  const plage = e.startKnown ? (e.end ? `de ${hhmm(e.start)} à ${hhmm(e.end)}` : `depuis ${hhmm(e.start)}, en cours`) : `passerelle arrêtée aussi, retour à ${hhmm(e.end)}`;
  const longueur = `${e.startKnown ? '' : 'au plus '}${duree(e.durationMs)}`, n = e.devices.length;
  const suites = (e.restarts || []).map((r) => (r.result === 'planned' ? `${r.name} : redémarrage prévu à ${hhmm(r.at)}` : `${r.name} ${r.label}${r.result === 'ok' && r.at ? ` à ${hhmm(r.at)}` : ''}`));
  const rendre = (attention, titre, ...detail) => ({ attention, titre, detail: detail.filter(Boolean).join(' · ') });
  if (e.kind === 'cut' || e.kind === 'partial') return rendre(true, `${e.label} · ${longueur}`, plage, e.kind === 'cut' && n > 1 ? `les ${n} équipements` : noms(e.devices), ...suites);
  if (e.kind === 'reboot') return rendre(false, `${e.label} · ${noms(e.devices)}`, plage, 'privé de courant ou redémarré seul', ...suites);
  if (e.kind === 'network') return rendre(false, `${e.label} · ${duree(e.durationMs)}`, plage, "modules injoignables sans redémarrage : ce n'était pas une coupure de courant");
  return rendre(true, `${e.label} · ${e.kind === 'low' ? `${nf(e.minV)} V au plus bas` : `${nf(e.maxV)} V au plus haut`}`, e.open ? `depuis ${hhmm(e.start)}, en cours` : `${plage} (${duree(e.durationMs)})`, `seuil ${nf(e.limit)} V`, noms(e.devices));
}
// Chiffres du mois : [libellé, valeur, précision]
export function chiffres(p) {
  const m = p.month, v = p.now;
  return [
    ['Tension', v.voltage == null ? '–' : `${nf(v.voltage)} V`, v.modules > 1 && v.max - v.min >= 1 ? `de ${nf(v.min)} à ${nf(v.max)} V` : v.modules ? `${v.modules} ${plural(v.modules, 'module')}` : 'aucune mesure'],
    ['Fréquence', v.freq == null ? '–' : `${nf(v.freq, 1)} Hz`, ''],
    ['Coupures ce mois', nf(m.cuts), m.cuts ? `${m.unknownStart ? 'au plus ' : ''}${duree(m.cutMs)} au total` : 'aucune'],
    ['La plus longue', m.cuts ? duree(m.longestMs) : '–', m.partial ? `dont ${m.partial} ${plural(m.partial, 'partielle')}` : ''],
    ['Tensions anormales', nf(m.low + m.high), `seuils ${nf(p.limits.lowV)} et ${nf(p.limits.highV)} V`],
    ['Climatiseurs rallumés', nf(m.restarts), p.restart ? `${p.restart.enabled.length} en redémarrage échelonné` : 'par la passerelle, ce mois']
  ];
}
export const attente = (s) => (s >= 60 ? `${nf(s / 60, s % 60 ? 1 : 0)} min` : `${nf(s)} s`);
