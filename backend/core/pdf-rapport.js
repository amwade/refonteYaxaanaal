'use strict';
// Mise en page des rapports PDF : en-tête du site, titres, paragraphes, indicateurs, tableaux, courbes et barres.
// S'appuie sur core/pdf.js (aucune dépendance). Unités en points, y vers le bas.
const fs = require('node:fs'), path = require('node:path');
const { Pdf, A4, textWidth, wrap, loadImage } = require('./pdf');

// Couleurs d'impression : mêmes rôles que le thème clair de l'interface (texte, accent, orange réservé au hors horaires)
const C = { ink: '#0F1B2D', soft: '#4B5B70', line: '#DDE4ED', band: '#0F1A2B', tile: '#F3F6FA', accent: '#09788F', orange: '#F2B655', orangeInk: '#A15C00',
  red: '#C2282D', green: '#157B4C', grey: '#6B7A90' };
const MARGIN = 42, BOTTOM = A4.h - 54, WIDTH = A4.w - 2 * MARGIN;

const nf = (x, d = 1) => Number(x).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 });

// Graduation « ronde » : plus petit maximum de la forme 1, 2, 2,5, 5 × 10^n au-dessus de la valeur
function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const k of [1, 2, 2.5, 5, 10]) if (v <= k * p + 1e-9) return k * p;
  return 10 * p;
}

// Logo de Yaxaanaal, lu une fois : à droite de l'en-tête de tous les rapports (copie de frontend/public/img/logo-320.png)
let editeur = null;
function logoEditeur() {
  if (!editeur) { const buf = fs.readFileSync(path.join(__dirname, 'logo-yaxaanaal.png')); editeur = { type: 'png', buf, img: loadImage(buf) }; }
  return editeur;
}

// Texte coupé par « … » pour tenir dans une largeur
function couper(t, w, size, bold) {
  if (textWidth(t, size, bold) <= w) return t;
  let s = t;
  while (s.length > 1 && textWidth(`${s}…`, size, bold) > w) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

class Mise {
  constructor({ title, author = 'Yaxaanaal', subject = '', footerLeft = '', editedAt = Date.now() }) {
    this.pdf = new Pdf({ title, author, subject });
    this.footerLeft = footerLeft;
    this.editedAt = editedAt;
    this.page = this.pdf.addPage();
    this.y = MARGIN;
  }
  newPage() { this.page = this.pdf.addPage(); this.y = MARGIN; }
  ensure(h) { if (this.y + h > BOTTOM) this.newPage(); }
  gap(h) { this.y += h; }

  // En-tête : logo du client à gauche, logo de Yaxaanaal à droite, entre les deux le nom du site, l'ID client, l'adresse et le
  // téléphone ; dessous le titre du rapport, la période et les repères
  header({ site, title, period, edited, landmarks = [] }) {
    const p = this.page, H = 58, top = this.y;
    const poser = (img, maxW, droite) => {
      const k = Math.min(maxW / img.width, H / img.height), w = img.width * k, h = img.height * k;
      p.image(img, droite ? A4.w - MARGIN - w : MARGIN, top + (H - h) / 2, w, h);
      return w;
    };
    let gauche = 0;
    try { if (site.logo) gauche = poser(loadImage(Buffer.from(site.logo.data, 'base64')), 120, false); } catch { /* logo illisible : ignoré */ }
    const cote = Math.max(gauche, poser(logoEditeur().img, H, true)) + 14, large = WIDTH - 2 * cote; // même marge des deux côtés : texte au centre de la page
    const lignes = wrap(site.name, 18, true, large).map((t) => [t, 22, { size: 18, bold: true }]);
    if (site.clientId) lignes.push([`ID client : ${site.clientId}`, 15, { size: 10, bold: true, color: C.accent }]);
    for (const x of [site.address, site.phone]) if (x) lignes.push(...wrap(x, 10, false, large).map((t) => [t, 13, { size: 10, color: C.soft }]));
    const h = lignes.reduce((n, l) => n + l[1], 0);
    let y = top + Math.max(0, (H - h) / 2);
    for (const [t, pas, style] of lignes) { p.text(A4.w / 2, y + pas - 5, t, { ...style, align: 'center' }); y += pas; }
    this.y = Math.max(top + H, y) + 6;
    this.y += 6;
    p.line(MARGIN, this.y, A4.w - MARGIN, this.y, { color: C.line });
    this.y += 24;
    p.text(A4.w / 2, this.y, title, { size: 16, bold: true, color: C.accent, align: 'center' });
    this.y += 18;
    p.text(A4.w / 2, this.y, `${period}  ·  édité le ${edited}`, { size: 10, color: C.soft, align: 'center' });
    this.y += 18;
    const items = landmarks.filter((x) => x.value);
    const per = 3, gap = 8, w = (WIDTH - gap * (per - 1)) / per;
    for (let i = 0; i < items.length; i += per) {
      const row = items.slice(i, i + per);
      const heights = row.map((x) => wrap(x.value, 10, true, w - 16).length * 13 + 24);
      const h = Math.max(...heights);
      row.forEach((x, j) => {
        const bx = MARGIN + j * (w + gap);
        p.rect(bx, this.y, w, h, { fill: C.tile });
        p.text(bx + 8, this.y + 14, x.label, { size: 8, color: C.soft });
        wrap(x.value, 10, true, w - 16).forEach((l, k) => p.text(bx + 8, this.y + 27 + k * 13, l, { size: 10, bold: true }));
      });
      this.y += h + gap;
    }
    this.y += 6;
  }

  // keep : place à garder sous le titre pour qu'il ne reste pas seul en bas de page
  h2(text, keep = 0) {
    this.ensure(50 + keep);
    this.y += 10;
    this.page.text(MARGIN, this.y + 12, text, { size: 13, bold: true });
    this.page.line(MARGIN, this.y + 19, MARGIN + WIDTH, this.y + 19, { color: C.line });
    this.y += 30;
  }

  paragraph(text, { size = 10, color = C.ink, bold = false, indent = 0, after = 6 } = {}) {
    for (const l of wrap(text, size, bold, WIDTH - indent)) {
      this.ensure(size + 5);
      this.page.text(MARGIN + indent, this.y + size, l, { size, color, bold });
      this.y += size + 4;
    }
    this.y += after;
  }

  bullets(list, { size = 10 } = {}) {
    for (const t of list) {
      const lines = wrap(t, size, false, WIDTH - 14);
      this.ensure(lines.length * (size + 4) + 4);
      this.page.rect(MARGIN + 2, this.y + size - 5, 3, 3, { fill: C.accent });
      lines.forEach((l, i) => { this.page.text(MARGIN + 14, this.y + size + i * (size + 4), l, { size }); });
      this.y += lines.length * (size + 4) + 3;
    }
    this.y += 4;
  }

  // Indicateurs : [{ label, value, sub, tone: 'accent'|'orange'|'green'|'red'|undefined }] sur une ligne
  tiles(items) {
    const gap = 8, w = (WIDTH - gap * (items.length - 1)) / items.length, h = 70;
    this.ensure(h + 8);
    items.forEach((x, i) => {
      const bx = MARGIN + i * (w + gap), p = this.page;
      p.rect(bx, this.y, w, h, { fill: C.tile });
      p.rect(bx, this.y, 3, h, { fill: { orange: C.orange, green: C.green, red: C.red }[x.tone] || C.accent });
      p.text(bx + 12, this.y + 16, x.label, { size: 8.5, color: C.soft });
      p.text(bx + 12, this.y + 38, x.value, { size: 16, bold: true });
      wrap(x.sub || '', 8.5, false, w - 20).slice(0, 2).forEach((l, k) => p.text(bx + 12, this.y + 53 + k * 10, l, { size: 8.5, color: C.soft }));
    });
    this.y += h + 12;
  }

  // Tableau : cols = [{ h, w (part de la largeur), align }], rows = [[...]] ; en-tête répété à chaque page, texte coupé au besoin
  table(cols, rows, { size = 8.5, rowH = 16 } = {}) {
    const total = cols.reduce((a, c) => a + c.w, 0), widths = cols.map((c) => (c.w / total) * WIDTH);
    const fit = (t, w, bold) => couper(String(t ?? ''), w - 8, size, bold);
    const head = () => {
      this.ensure(rowH * 2);
      this.page.rect(MARGIN, this.y, WIDTH, rowH + 2, { fill: C.band });
      let x = MARGIN;
      cols.forEach((c, i) => {
        const tx = c.align === 'right' ? x + widths[i] - 4 : x + 4;
        this.page.text(tx, this.y + rowH - 4, fit(c.h, widths[i], true), { size, bold: true, color: '#FFFFFF', align: c.align === 'right' ? 'right' : 'left' });
        x += widths[i];
      });
      this.y += rowH + 2;
    };
    this.ensure(rowH * 4);
    head();
    rows.forEach((r, n) => {
      if (this.y + rowH > BOTTOM) { this.newPage(); head(); }
      if (n % 2) this.page.rect(MARGIN, this.y, WIDTH, rowH, { fill: C.tile });
      let x = MARGIN;
      cols.forEach((c, i) => {
        const v = r[i], bold = Boolean(r.bold);
        const tx = c.align === 'right' ? x + widths[i] - 4 : x + 4;
        this.page.text(tx, this.y + rowH - 5, fit(v ?? '', widths[i], bold), { size, bold, align: c.align === 'right' ? 'right' : 'left' });
        x += widths[i];
      });
      this.y += rowH;
    });
    this.page.line(MARGIN, this.y, MARGIN + WIDTH, this.y, { color: C.line });
    this.y += 12;
  }

  /**
   * Graphique en barres ou en courbes sur une même zone.
   * spec = { title, unit, cats: [libellés], series: [{ name, color, kind: 'bar'|'line', values: [nombre|null], dash? }],
   *          height?, decimals? } ; une série « bar » plus basse se dessine par-dessus la précédente (part d'un total).
   */
  chart(spec) {
    const h = spec.height || 170, titleH = 22, legendH = 16;
    this.ensure(h + titleH + legendH + 24);
    const p = this.page, left = 44, right = 10, x0 = MARGIN + left, x1 = MARGIN + WIDTH - right;
    p.text(MARGIN, this.y + 12, spec.title, { size: 10.5, bold: true });
    let lx = MARGIN + WIDTH;
    for (const s of [...spec.series].reverse()) {
      const w = textWidth(s.name, 8.5) + 22;
      lx -= w;
      if (s.kind === 'line') p.line(lx, this.y + 9, lx + 14, this.y + 9, { color: s.color, width: 2, dash: s.dash });
      else p.rect(lx, this.y + 4, 14, 8, { fill: s.color });
      p.text(lx + 18, this.y + 12, s.name, { size: 8.5, color: C.soft });
    }
    const top = this.y + titleH + 6, bottom = top + h - 20, plotH = bottom - top;
    const all = spec.series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
    const top0 = Math.max(0, ...all), steps = 4;
    const yMax = spec.integer && top0 <= 40 ? Math.max(4, Math.ceil(top0 / 4) * 4) : niceMax(top0 * 1.04); // effectifs : graduations entières
    p.text(MARGIN, top - 4, spec.unit, { size: 8, color: C.soft });
    for (let i = 0; i <= steps; i++) {
      const v = (yMax / steps) * i, y = bottom - (plotH * i) / steps;
      p.line(x0, y, x1, y, { color: C.line, width: i ? 0.5 : 1 });
      p.text(x0 - 5, y + 3, nf(v, Number.isInteger(yMax / steps) ? 0 : 1), { size: 7.5, color: C.soft, align: 'right' });
    }
    const n = spec.cats.length, slot = (x1 - x0) / Math.max(1, n), cx = (i) => x0 + slot * (i + 0.5);
    const yOf = (v) => bottom - (plotH * v) / yMax;
    for (const s of spec.series.filter((x) => x.kind === 'bar')) {
      const bw = Math.min(20, slot * 0.7);
      s.values.forEach((v, i) => { if (Number.isFinite(v) && v > 0) p.rect(cx(i) - bw / 2, yOf(v), bw, bottom - yOf(v), { fill: s.color }); });
    }
    for (const s of spec.series.filter((x) => x.kind === 'line')) {
      p.polyline(s.values.map((v, i) => (Number.isFinite(v) ? [cx(i), yOf(v)] : null)), { color: s.color, width: 1.6 });
      if (slot > 12) s.values.forEach((v, i) => { if (Number.isFinite(v)) p.dot(cx(i), yOf(v), 1.6, s.color); });
    }
    const widest = Math.max(...spec.cats.map((c) => textWidth(String(c), 7.5)), 8);
    const every = Math.max(1, Math.ceil((widest + 4) / slot));
    spec.cats.forEach((c, i) => { if (i % every === 0) p.text(cx(i), bottom + 11, c, { size: 7.5, color: C.soft, align: 'center' }); });
    if (spec.xLabel) p.text(x1, bottom + 20, spec.xLabel, { size: 7.5, color: C.soft, align: 'right' });
    if (!all.length) p.text((x0 + x1) / 2, (top + bottom) / 2, 'Aucune mesure sur la période', { size: 9, color: C.soft, align: 'center' });
    this.y += titleH + h + 12;
  }

  // Barres horizontales classées : items = [{ label, value, part? }] (part : portion colorée en orange, comprise dans value)
  hbars({ title, unit, items, color = C.accent, partName = '', valueName = '' }) {
    const rowH = 18, labelW = 150, h = items.length * rowH + 30;
    this.ensure(h + 6);
    const p = this.page, x0 = MARGIN + labelW, x1 = MARGIN + WIDTH - 70;
    p.text(MARGIN, this.y + 12, title, { size: 10.5, bold: true });
    let lx = MARGIN + WIDTH;
    for (const [name, col] of [[partName, C.orange], [valueName, color]]) {
      if (!name) continue;
      lx -= textWidth(name, 8.5) + 22;
      p.rect(lx, this.y + 4, 14, 8, { fill: col });
      p.text(lx + 18, this.y + 12, name, { size: 8.5, color: C.soft });
    }
    const max = Math.max(...items.map((i) => i.value), 1);
    items.forEach((it, i) => {
      const y = this.y + 26 + i * rowH, w = ((x1 - x0) * it.value) / max;
      p.text(MARGIN, y + 11, wrap(it.label, 9, false, labelW - 8)[0], { size: 9 });
      if (it.value > 0) p.rect(x0, y + 2, Math.max(1, w), rowH - 6, { fill: color });
      if (it.part > 0) p.rect(x0, y + 2, Math.max(1, ((x1 - x0) * it.part) / max), rowH - 6, { fill: C.orange });
      p.text(x0 + Math.max(1, w) + 5, y + 11, `${nf(it.value, 1)} ${unit}`, { size: 8.5, color: C.soft });
    });
    this.y += h;
  }

  build() {
    // Nom de site très long : c'est lui qui est coupé, jamais le nom du rapport qui le suit
    const gauche = (place) => {
      const [site, ...suite] = this.footerLeft.split(' · '), fin = suite.length ? ` · ${suite.join(' · ')}` : '';
      return couper(site, Math.max(40, place - textWidth(fin, 8)), 8) + fin;
    };
    const edited = new Date(this.editedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
    return this.pdf.build({ footer: (page, n, total) => {
      page.line(MARGIN, A4.h - 38, A4.w - MARGIN, A4.h - 38, { color: C.line });
      const droite = `Page ${n} sur ${total}  ·  édité le ${edited}`;
      page.text(MARGIN, A4.h - 25, gauche(WIDTH - textWidth(droite, 8) - 16), { size: 8, color: C.soft });
      page.text(A4.w - MARGIN, A4.h - 25, droite, { size: 8, color: C.soft, align: 'right' });
    } });
  }
}

module.exports = { Mise, C, MARGIN, WIDTH, nf, niceMax, logoEditeur };
