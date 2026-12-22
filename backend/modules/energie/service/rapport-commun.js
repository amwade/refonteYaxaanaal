'use strict';
// Éléments communs aux rapports : feuille de synthèse Excel (en-tête du site, repères, indicateurs, interprétation, graphiques)
// et repères du site. Le rendu PDF passe par core/pdf-rapport.js.
const { loadImage } = require('../../../core/pdf');

const H = 16; // hauteur d'un graphique, en lignes de feuille (environ 15 pt chacune)

function logoBox(logo) {
  if (!logo) return null;
  try {
    const buf = Buffer.from(logo.data, 'base64'), img = loadImage(buf), k = Math.min(140 / img.width, 56 / img.height);
    return { type: logo.type, buf, from: [3, 0], w: img.width * k, h: img.height * k };
  } catch { return null; }
}

/**
 * Feuille « Synthèse » : { site, title, period, now, landmarks: [{label, value}], kpis: [{label, value, sub}], bullets: [texte],
 * charts: [{ kind, title, yTitle, data, cat, series }] } ; les graphiques se placent deux par ligne sous le texte.
 */
function freeCover({ site, title, period, now, landmarks = [], kpis = [], bullets = [], charts = [] }) {
  const rows = [], merges = [], W = 8;
  const row = (cells, h) => { rows.push({ cells, h }); return rows.length; };
  const span = (r, c0, c1) => merges.push(`${String.fromCharCode(65 + c0)}${r}:${String.fromCharCode(65 + c1)}${r}`);
  const full = (v, s, h) => { const r = row([[v, s]], h); span(r, 0, W - 1); return r; };
  row([], site.logo ? 62 : 6);
  full(site.name, 9, 34);
  const info = [site.address, site.phone].filter(Boolean).join('  ·  ');
  if (info) full(info, 11, 18);
  row([], 8);
  full(title, 14, 26);
  full(`${period} · édité le ${new Date(now).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`, 11, 18);
  row([], 10);
  const quads = (items) => {
    for (let i = 0; i < items.length; i += 4) {
      const part = items.slice(i, i + 4);
      const lab = row(part.flatMap((x) => [[x.label, 11], null]), 16), val = row(part.flatMap((x) => [[x.value, 15], null]), 24);
      const sub = part.some((x) => x.sub) ? row(part.flatMap((x) => [[x.sub || '', 16], null]), 30) : 0;
      part.forEach((_, j) => { span(lab, j * 2, j * 2 + 1); span(val, j * 2, j * 2 + 1); if (sub) span(sub, j * 2, j * 2 + 1); });
      row([], 6);
    }
  };
  quads(landmarks);
  quads(kpis);
  if (bullets.length) {
    full('Interprétation', 13, 20);
    for (const text of bullets) full(`• ${text}`, 12, Math.max(1, Math.ceil(text.length / 105)) * 15 + 3);
    row([], 10);
  }
  const top = rows.length;
  const placed = charts.map((c, i) => ({ ...c, from: [(i % 2) * 4, top + Math.floor(i / 2) * (H + 1)], to: [(i % 2) * 4 + 4, top + Math.floor(i / 2) * (H + 1) + H] }));
  return { name: 'Synthèse', free: true, widths: Array(W).fill(14), rows, merges, charts: placed, image: logoBox(site.logo) };
}

// Repères du site : nombres d'appareils seulement s'il y en a
function siteLandmarks(site) {
  const c = site.counts || {};
  const n = (k, one, many) => (c[k] ? `${c[k]} ${c[k] > 1 ? many : one}` : '');
  return [
    { label: "Horaires d'ouverture", value: site.hours },
    { label: 'Abonnement Senelec', value: site.plan },
    { label: 'Prix du kWh', value: site.price },
    { label: 'Équipements suivis', value: n('devices', 'équipement', 'équipements') },
    { label: 'Caméras', value: n('cameras', 'caméra', 'caméras') },
    { label: "Centrales d'alarme", value: n('alarms', 'centrale', 'centrales') },
    { label: "Terminaux d'accès", value: n('terminals', 'terminal', 'terminaux') }
  ];
}

module.exports = { freeCover, siteLandmarks, logoBox };
