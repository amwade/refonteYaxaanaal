'use strict';
// Export des mesures (Excel, CSV)
const { buildWorkbook } = require('../../../core/xlsx');
const mesures = require('./mesures');
const { describeWeek } = require('./calendrier');
const rapportMesures = require('./rapport-mesures');

exports.fonctions = (app) => {
;

// ---------- Export des mesures (période, pas, plage horaire) ----------
// q : URLSearchParams (devices, from, to, step, slot, slotStart, slotEnd, days ; hours/device pour les anciens liens)
app.exportParams = function exportParams(q) {
  return mesures.parseExport(q, { bucketMin: app.BUCKET_MIN, occupancy: { ...app.config.occupancy, label: describeWeek(app.calendar.cal.week) }, deviceIds: [...app.devices.keys()] });
};
;
app.exportData = function exportData(p) {
  return p.ids.map((id) => {
    const dev = app.devices.get(id);
    const rows = mesures.aggregate(app.store.history(id, p.from), { from: p.from, to: p.to, step: p.step, slot: p.slot, bucketMin: app.BUCKET_MIN,
      thresholdW: dev.cfg.onThresholdW ?? 3, isOffHours: (ts) => app.isOffHours(ts, app.localSites.of(dev.cfg)) });
    return { dev, rows };
  });
};
app.exportName = function exportName(p, ext) {
  const who = p.ids.length === 1 ? p.ids[0] : p.ids.length === app.devices.size ? 'tous' : `${p.ids.length}-equipements`;
  const step = p.stepLabel.replace(/\s/g, '');
  return `yaxaanaal-mesures-${who}-${app.dateTag(p.from)}_${app.dateTag(p.to)}-${step}.${ext}`;
};
;
// Équipements de l'export, au format du rapport : nom, type, pièce, tarif du site, lignes
app.exportRapportDonnees = function exportRapportDonnees(p, per = app.exportData(p)) {
  const sites = [...new Set(per.map(({ dev }) => app.localSites.of(dev.cfg)))];
  return { p, site: app.siteIdentity(sites.length === 1 ? sites[0] : null), cur: app.config.currency || 'FCFA', bucketMin: app.BUCKET_MIN, now: Date.now(),
    per: per.map(({ dev, rows }) => ({ name: dev.cfg.name, type: app.TYPE_LABEL[dev.cfg.type] || '', room: dev.cfg.room || '', tariff: app.localSites.tariff(app.localSites.of(dev.cfg)), rows })) };
};
app.exportPdf = function exportPdf(p) { return rapportMesures.buildPdf(app.exportRapportDonnees(p)); };
;
app.exportWorkbook = function exportWorkbook(p) {
  const per = app.exportData(p);
  const kwh = p.unit === 'kWh', k = kwh ? 1000 : 1, unit = p.unit;
  const longStep = !(typeof p.step === 'number' && p.step <= 60);
  const tariffOf = (dev) => app.localSites.tariff(app.localSites.of(dev.cfg)), cur = app.config.currency || 'FCFA';
  const tariff = per.some(({ dev }) => tariffOf(dev)); // colonne « Coût » si un équipement au moins a un tarif
  const withOff = p.slot.kind === 'all' || p.slot.kind === 'custom';
  const r = (x, d) => (x == null ? null : app.round(x, d));
  const summaryRows = per.map(({ dev, rows }) => {
    const e = rows.reduce((a, b) => a + b.energyWh, 0), off = rows.reduce((a, b) => a + b.offWh, 0);
    const n = rows.reduce((a, b) => a + b.buckets, 0);
    const avg = n ? rows.reduce((a, b) => a + b.avgPower * b.buckets, 0) / n : null;
    const max = rows.length ? Math.max(...rows.map((b) => b.maxPower)) : null;
    const onH = rows.reduce((a, b) => a + b.onMin, 0) / 60;
    return [dev.cfg.name, app.TYPE_LABEL[dev.cfg.type] || '', dev.cfg.room || '', r(e / 1000, 3), withOff ? r(off / 1000, 3) : null,
      tariffOf(dev) ? r((e / 1000) * tariffOf(dev), 0) : null, r(avg, 1), r(max, 1), r(onH, 2), n];
  });
  const sub = `Du ${app.fmtDate(p.from)} au ${app.fmtDate(p.to)} · pas : ${p.stepLabel} · plage : ${p.slot.label} · mesures de base : tranches de ${app.BUCKET_MIN} min`;
  const keep = (cols, rows) => { // retire les colonnes optionnelles inutiles (coût sans tarif, hors horaires sans objet)
    const on = cols.map((c) => !c.optional || c.optional());
    return { columns: cols.filter((_, i) => on[i]), rows: rows.map((row) => row.filter((_, i) => on[i])) };
  };
  const sheets = [{
    name: 'Résumé', title: `Yaxaanaal · mesures électriques · ${[...new Set(per.map(({ dev }) => app.localSites.name(app.localSites.of(dev.cfg))))].join(', ') || app.config.siteName || 'Site principal'}`, subtitle: sub,
    ...keep([
      { header: 'Équipement', width: 24 }, { header: 'Type', width: 14 }, { header: 'Pièce', width: 14 },
      { header: 'Énergie (kWh)', type: 'n3', width: 14 }, { header: 'Dont hors horaires (kWh)', type: 'n3', width: 22, optional: () => withOff },
      { header: `Coût (${cur})`, type: 'n1', width: 13, optional: () => Boolean(tariff) }, { header: 'Puissance moy. (W)', type: 'n1', width: 18 },
      { header: 'Puissance max (W)', type: 'n1', width: 17 }, { header: 'Heures de marche', type: 'n1', width: 16 },
      { header: `Tranches de ${app.BUCKET_MIN} min mesurées`, type: 'int', width: 24 }
    ], summaryRows)
  }];
  if (per.length > 1) { // comparatif : énergie de chaque équipement par pas, et total
    const starts = [...new Set(per.flatMap(({ rows }) => rows.map((x) => x.start)))].sort((a, b) => a - b);
    const idx = per.map(({ rows }) => new Map(rows.map((x) => [x.start, x])));
    sheets.push({
      name: 'Comparatif', title: `Énergie par ${p.stepLabel} (${unit})`, subtitle: sub,
      columns: [{ header: 'Début', type: 'date', width: 17 }, { header: 'Fin', type: 'date', width: 17 },
        ...per.map(({ dev }) => ({ header: dev.cfg.name, type: 'n3', width: Math.min(28, Math.max(12, dev.cfg.name.length + 2)) })),
        { header: 'Total', type: 'n3', width: 12 }],
      rows: starts.map((t) => {
        const cells = idx.map((m) => (m.has(t) ? r(m.get(t).energyWh / k, 3) : null));
        const any = idx.find((m) => m.has(t)).get(t);
        return [any.start, any.end, ...cells, r(cells.reduce((a, b) => a + (b || 0), 0), 3)];
      })
    });
  }
  for (const { dev, rows } of per) {
    sheets.push({
      name: dev.cfg.name,
      ...keep([
        { header: 'Début', type: 'date', width: 17 }, { header: 'Fin', type: 'date', width: 17 },
        { header: `Énergie (${unit})`, type: 'n3', width: 13 }, { header: `Dont hors horaires (${unit})`, type: 'n3', width: 22, optional: () => withOff },
        { header: `Coût (${cur})`, type: 'n1', width: 12, optional: () => Boolean(tariff) },
        { header: 'Puissance moy. (W)', type: 'n1', width: 18 }, { header: 'Puissance max (W)', type: 'n1', width: 17 },
        { header: 'Tension moy. (V)', type: 'n1', width: 15 }, { header: 'Courant moy. (A)', type: 'n3', width: 15 },
        { header: 'Température moy. (°C)', type: 'n1', width: 19 },
        { header: longStep ? 'Temps de marche (h)' : 'Temps de marche (min)', type: longStep ? 'n1' : 'int', width: 20 },
        { header: `Tranches de ${app.BUCKET_MIN} min`, type: 'int', width: 16 }, { header: 'Remarque', width: 14 }
      ], rows.map((b) => [b.start, b.end, r(b.energyWh / k, 3), r(b.offWh / k, 3), tariffOf(dev) ? r((b.energyWh / 1000) * tariffOf(dev), 1) : null,
        b.avgPower, b.maxPower, b.voltage, b.current, b.tempC, longStep ? r(b.onMin / 60, 2) : b.onMin, b.buckets, b.partial ? 'en cours' : '']))
    });
  }
  // Synthèse en première feuille ; graphique de l'énergie par pas si le tableau reste raisonnable (3 000 lignes au plus)
  const dataSheet = per.length > 1 ? { name: 'Comparatif', cat: 0, energy: 2 + per.length, off: null } : { name: per[0]?.dev.cfg.name, cat: 0, energy: 2, off: withOff ? 3 : null };
  const rowsOf = per.length > 1 ? sheets.find((s) => s.name === 'Comparatif').rows.length : per[0]?.rows.length || 0;
  sheets.unshift(rapportMesures.cover({ ...app.exportRapportDonnees(p, per), dataSheet: per.length && rowsOf && rowsOf <= 3000 ? dataSheet : null }));
  return buildWorkbook(sheets);
};
;
// CSV « à la française » : point-virgule, virgule décimale, dates JJ/MM/AAAA HH:MM, BOM UTF-8 pour Excel
app.exportCsv = function exportCsv(p) {
  const num = (x, d) => (x == null ? '' : String(app.round(x, d)).replace('.', ','));
  const cell = (v) => (/[;"\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const unit = p.unit, k = unit === 'kWh' ? 1000 : 1;
  const head = ['equipement', 'piece', 'debut', 'fin', `energie_${unit}`, `energie_hors_horaires_${unit}`, 'puissance_moy_W', 'puissance_max_W',
    'tension_moy_V', 'courant_moy_A', 'temperature_moy_C', 'minutes_de_marche', `tranches_${app.BUCKET_MIN}min`, 'en_cours'];
  const lines = [head.join(';')];
  for (const { dev, rows } of app.exportData(p)) {
    for (const b of rows) {
      lines.push([cell(dev.cfg.name), cell(dev.cfg.room || ''), app.fmtDate(b.start), app.fmtDate(b.end), num(b.energyWh / k, 3), num(b.offWh / k, 3),
        num(b.avgPower, 1), num(b.maxPower, 1), num(b.voltage, 1), num(b.current, 3), num(b.tempC, 1), b.onMin, b.buckets, b.partial ? 'oui' : 'non'].join(';'));
    }
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
};
;
// Plus ancienne tranche conservée (pour le formulaire d'export)
app.measuresInfo = function measuresInfo() {
  const firsts = [...app.devices.keys()].map((id) => app.store.history(id, 0)[0]?.ts).filter(Boolean);
  return { first: firsts.length ? Math.min(...firsts) : null, now: Date.now(), bucketMinutes: app.BUCKET_MIN, retentionDays: app.config.retentionDays || 30,
    steps: Object.keys(mesures.STEP_LABEL).filter((k) => !/^\d+$/.test(k) || (Number(k) >= app.BUCKET_MIN && Number(k) % app.BUCKET_MIN === 0)),
    maxRows: mesures.MAX_ROWS };
};
};

exports.demarrer = (app) => {
;
app.fmtDate = (ts) => new Date(ts).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
app.dateTag = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
};
