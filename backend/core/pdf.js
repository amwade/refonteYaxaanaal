'use strict';
// Générateur de PDF sans dépendance : pages A4, texte (Helvetica, accents du français), traits, rectangles, courbes,
// images JPEG et PNG. Les coordonnées sont en points depuis le coin haut gauche de la page (y vers le bas).
const zlib = require('zlib');

const A4 = { w: 595.28, h: 841.89 };

// Largeurs des caractères (millièmes d'em), Helvetica et Helvetica-Bold, ASCII 32 à 126
const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

// Lettres accentuées : même largeur que la lettre de base
const BASE = { 'àáâãäå': 'a', 'ç': 'c', 'èéêë': 'e', 'ìíîï': 'i', 'ñ': 'n', 'òóôõö': 'o', 'ùúûü': 'u', 'ýÿ': 'y',
  'ÀÁÂÃÄÅ': 'A', 'Ç': 'C', 'ÈÉÊË': 'E', 'ÌÍÎÏ': 'I', 'Ñ': 'N', 'ÒÓÔÕÖ': 'O', 'ÙÚÛÜ': 'U', 'Ý': 'Y' };
const CP1252 = { '€': 0x80, '‚': 0x82, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, 'œ': 0x9c, 'Œ': 0x8c, '−': 0x2d, '≈': 0x7e, '→': 0x2d, '≥': 0x3e, '≤': 0x3c, ' ': 0xa0, ' ': 0xa0 };

// Texte → octets WinAnsi (? pour ce qui n'existe pas)
function encode(str) {
  const out = [];
  for (const ch of String(str)) {
    const c = ch.codePointAt(0);
    if (CP1252[ch] != null) out.push(CP1252[ch]);
    else if ((c >= 32 && c < 127) || (c >= 0xa1 && c <= 0xff)) out.push(c);
    else out.push(c === 9 || c === 10 ? 32 : 63);
  }
  return Buffer.from(out);
}

function charWidth(code, bold) {
  const t = bold ? W_BOLD : W_REG;
  if (code >= 32 && code < 127) return t[code - 32];
  if (code === 0xa0) return 278;
  if (code === 0x85) return 1000;
  if (code === 0x80 || code === 0x96) return 556;
  if (code === 0x97) return 1000;
  if (code === 0x95) return 350;
  if (code === 0x92 || code === 0x91) return bold ? 278 : 222;
  if (code === 0x93 || code === 0x94) return bold ? 500 : 333;
  if (code === 0x9c) return bold ? 944 : 944;
  if (code === 0xb7) return 278;
  if (code === 0xb0) return 400;
  if (code === 0xab || code === 0xbb) return 556;
  const s = String.fromCharCode(code);
  for (const [set, base] of Object.entries(BASE)) if (set.includes(s)) return t[base.charCodeAt(0) - 32];
  return 556;
}

function textWidth(str, size, bold = false) {
  let w = 0;
  for (const code of encode(str)) w += charWidth(code, bold);
  return (w * size) / 1000;
}

// Coupe un texte en lignes qui tiennent dans maxW (mots, sinon caractères pour un mot trop long)
function wrap(str, size, bold, maxW) {
  const lines = [];
  for (const para of String(str).split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (textWidth(next, size, bold) <= maxW) { cur = next; continue; }
      if (cur) lines.push(cur);
      cur = word;
      while (textWidth(cur, size, bold) > maxW && cur.length > 1) {
        let n = cur.length - 1;
        while (n > 1 && textWidth(cur.slice(0, n), size, bold) > maxW) n--;
        lines.push(cur.slice(0, n));
        cur = cur.slice(n);
      }
    }
    lines.push(cur);
  }
  return lines;
}

const num = (x) => (Math.round(x * 100) / 100).toString();
function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) throw new Error(`Couleur invalide : ${hex}`);
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => num(x / 255)).join(' ');
}

// ---------- Images ----------
function readJpeg(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('JPEG invalide');
  let p = 2;
  while (p + 9 < buf.length) {
    if (buf[p] !== 0xff) { p++; continue; }
    const mk = buf[p + 1];
    if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) {
      if (mk !== 0xc0 && mk !== 0xc1) throw new Error('JPEG progressif non pris en charge : enregistrez-le en JPEG standard');
      const comps = buf[p + 9];
      if (![1, 3].includes(comps)) throw new Error('JPEG en couleurs CMJN non pris en charge');
      return { width: buf.readUInt16BE(p + 7), height: buf.readUInt16BE(p + 5), kind: 'jpeg', comps, data: buf };
    }
    p += 2 + buf.readUInt16BE(p + 2);
  }
  throw new Error('JPEG invalide');
}

function unfilter(raw, w, h, bpp) {
  const stride = w * bpp, out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0, b = y ? out[dst - stride + x] : 0, c = x >= bpp && y ? out[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      else if (f > 4) throw new Error('PNG invalide');
      out[dst + x] = v & 255;
    }
  }
  return out;
}

function readPng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG invalide');
  let p = 8, hdr = null, plte = null, trns = null;
  const idat = [];
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') hdr = { w: body.readUInt32BE(0), h: body.readUInt32BE(4), depth: body[8], ct: body[9], interlace: body[12] };
    else if (type === 'PLTE') plte = body;
    else if (type === 'tRNS') trns = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (!hdr || !idat.length) throw new Error('PNG invalide');
  if (hdr.interlace) throw new Error('PNG entrelacé non pris en charge');
  const { w, h, depth, ct } = hdr, data = Buffer.concat(idat);
  if (ct === 3 && plte) {
    if (trns) return paletteWithAlpha(hdr, plte, trns, data);
    return { width: w, height: h, kind: 'png', cs: ['Indexed', '/DeviceRGB', plte.length / 3 - 1, plte], bits: depth, colors: 1, data };
  }
  if (depth !== 8) throw new Error('PNG de 8 bits par couleur seulement');
  if (ct === 0 || ct === 2) return { width: w, height: h, kind: 'png', cs: ct === 0 ? 'DeviceGray' : 'DeviceRGB', bits: 8, colors: ct === 0 ? 1 : 3, data };
  if (ct === 4 || ct === 6) {
    const bpp = ct === 4 ? 2 : 4, raw = unfilter(zlib.inflateSync(data), w, h, bpp), cc = bpp - 1;
    const color = Buffer.alloc(w * h * cc), alpha = Buffer.alloc(w * h);
    for (let i = 0; i < w * h; i++) { for (let k = 0; k < cc; k++) color[i * cc + k] = raw[i * bpp + k]; alpha[i] = raw[i * bpp + cc]; }
    return { width: w, height: h, kind: 'raw', cs: cc === 1 ? 'DeviceGray' : 'DeviceRGB', data: zlib.deflateSync(color), alpha: zlib.deflateSync(alpha) };
  }
  throw new Error('Type de PNG non pris en charge');
}

function paletteWithAlpha(hdr, plte, trns, data) {
  const { w, h, depth } = hdr;
  if (depth !== 8) throw new Error('PNG à palette de 8 bits seulement');
  const raw = unfilter(zlib.inflateSync(data), w, h, 1), color = Buffer.alloc(w * h * 3), alpha = Buffer.alloc(w * h);
  for (let i = 0; i < w * h; i++) {
    const k = raw[i];
    color[i * 3] = plte[k * 3]; color[i * 3 + 1] = plte[k * 3 + 1]; color[i * 3 + 2] = plte[k * 3 + 2];
    alpha[i] = k < trns.length ? trns[k] : 255;
  }
  return { width: w, height: h, kind: 'raw', cs: 'DeviceRGB', data: zlib.deflateSync(color), alpha: zlib.deflateSync(alpha) };
}

// Image JPEG ou PNG lue une fois, utilisable sur plusieurs pages
function loadImage(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return readJpeg(buf);
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return readPng(buf);
  throw new Error('Image : JPEG ou PNG seulement');
}

// ---------- Page ----------
class Page {
  constructor(doc) { this.doc = doc; this.ops = []; this.images = new Map(); this.w = A4.w; this.h = A4.h; }
  // Texte posé sur sa ligne de base (x, y). align : left | center | right (x = point d'ancrage)
  text(x, y, str, { size = 10, bold = false, color = '#0F1B2D', align = 'left' } = {}) {
    const s = String(str);
    if (!s) return;
    const w = textWidth(s, size, bold);
    const px = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const hex = encode(s).toString('hex');
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${rgb(color)} rg ${num(px)} ${num(this.h - y)} Td <${hex}> Tj ET`);
  }
  rect(x, y, w, h, { fill = null, stroke = null, lineWidth = 0.75 } = {}) {
    const ops = [];
    if (fill) ops.push(`${rgb(fill)} rg`);
    if (stroke) ops.push(`${rgb(stroke)} RG ${num(lineWidth)} w`);
    ops.push(`${num(x)} ${num(this.h - y - h)} ${num(w)} ${num(h)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
    if (fill || stroke) this.ops.push(ops.join(' '));
  }
  line(x1, y1, x2, y2, { color = '#DDE4ED', width = 0.75, dash = null } = {}) {
    this.ops.push(`${rgb(color)} RG ${num(width)} w ${dash ? `[${dash.join(' ')}] 0 d` : '[] 0 d'} ${num(x1)} ${num(this.h - y1)} m ${num(x2)} ${num(this.h - y2)} l S [] 0 d`);
  }
  // Ligne brisée ; les points null interrompent le tracé
  polyline(points, { color = '#09788F', width = 1.5 } = {}) {
    const ops = [`${rgb(color)} RG ${num(width)} w 1 j 1 J`];
    let open = false;
    for (const p of points) {
      if (!p) { if (open) ops.push('S'); open = false; continue; }
      ops.push(`${num(p[0])} ${num(this.h - p[1])} ${open ? 'l' : 'm'}`);
      open = true;
    }
    if (open) ops.push('S');
    this.ops.push(ops.join(' '));
  }
  // Pastille pleine (point d'une courbe)
  dot(x, y, r, color) {
    const k = 0.5523 * r, cx = x, cy = this.h - y;
    this.ops.push(`${rgb(color)} rg ${num(cx + r)} ${num(cy)} m ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c ${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c ${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c ${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c f`);
  }
  image(img, x, y, w, h) {
    const name = this.doc.imageName(img);
    this.images.set(name, img);
    this.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(this.h - y - h)} cm /${name} Do Q`);
  }
}

// ---------- Document ----------
class Pdf {
  constructor({ title = '', author = '', subject = '' } = {}) { Object.assign(this, { title, author, subject }); this.pages = []; this.imgs = new Map(); }
  addPage() { const p = new Page(this); this.pages.push(p); return p; }
  imageName(img) { if (!this.imgs.has(img)) this.imgs.set(img, `Im${this.imgs.size + 1}`); return this.imgs.get(img); }

  build({ footer = null } = {}) {
    const objs = []; // index = numéro - 1 ; chaque entrée = Buffer du contenu de l'objet
    const add = (body) => { objs.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1')); return objs.length; };
    const reserve = () => { objs.push(null); return objs.length; };
    const set = (n, body) => { objs[n - 1] = Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'); };
    const stream = (dict, data) => Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream', 'latin1')]);

    const catalog = reserve(), pagesRoot = reserve();
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    const imageObj = new Map();
    for (const [img, name] of this.imgs) {
      let smask = '';
      if (img.alpha) smask = ` /SMask ${add(stream(`/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, img.alpha))} 0 R`;
      let dict = `/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height}`;
      if (img.kind === 'jpeg') dict += ` /ColorSpace /${img.comps === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode`;
      else if (img.kind === 'raw') dict += ` /ColorSpace /${img.cs} /BitsPerComponent 8 /Filter /FlateDecode${smask}`;
      else {
        const cs = Array.isArray(img.cs) ? `[/Indexed ${img.cs[1]} ${img.cs[2]} <${img.cs[3].toString('hex')}>]` : `/${img.cs}`;
        dict += ` /ColorSpace ${cs} /BitsPerComponent ${img.bits} /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${img.colors} /BitsPerComponent ${img.bits} /Columns ${img.width} >>`;
      }
      imageObj.set(name, add(stream(dict, img.data)));
    }

    const kids = [];
    this.pages.forEach((page, i) => {
      if (footer) footer(page, i + 1, this.pages.length);
      const content = add(stream('/Filter /FlateDecode', zlib.deflateSync(Buffer.from(page.ops.join('\n'), 'latin1'))));
      const xo = [...page.images.keys()].map((n) => `/${n} ${imageObj.get(n)} 0 R`).join(' ');
      kids.push(add(`<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 ${A4.w} ${A4.h}] /Contents ${content} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xo ? ` /XObject << ${xo} >>` : ''} >> >>`));
    });
    set(pagesRoot, `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`);
    set(catalog, `<< /Type /Catalog /Pages ${pagesRoot} 0 R /Lang (fr-FR) >>`);
    const u16 = (s) => `<FEFF${Buffer.from(s, 'utf16le').swap16().toString('hex')}>`;
    const info = add(`<< /Title ${u16(this.title)} /Author ${u16(this.author)} /Subject ${u16(this.subject)} /Producer ${u16('Yaxaanaal')} >>`);

    const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    const offsets = [];
    let pos = parts[0].length;
    objs.forEach((body, i) => {
      offsets.push(pos);
      const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
      parts.push(chunk);
      pos += chunk.length;
    });
    const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
    parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${pos}\n%%EOF\n`, 'latin1'));
    return Buffer.concat(parts);
  }
}

module.exports = { Pdf, A4, textWidth, wrap, loadImage, encode };
