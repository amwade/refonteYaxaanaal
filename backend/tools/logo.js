#!/usr/bin/env node
// Génère toutes les tailles du logo à partir de l'icône carrée fournie (fond bleu, coins arrondis, au moins 512 px) :
//   node tools/logo.js chemin/vers/logo.webp
// Lecture de l'image par « sips » (macOS : webp, png, jpeg…), tout le reste en Node sans dépendance :
// réduction par moyenne de surface, coins rendus transparents, PNG et favicon.ico écrits dans public/.
// Sorties :
//   public/img/logo-{160,320,480}.png   icône complète (page de connexion, affichée en 160 px)
//   public/img/mark-{40,80,120}.png     emblème seul, maison et bouclier (en-tête du menu, affiché en 40 px)
//   public/img/apple-touch-icon.png     180 px, plein cadre (le téléphone arrondit lui-même)
//   public/img/favicon-32.png           emblème en 32 px (onglet du navigateur)
//   public/favicon.ico                  emblème en 16, 32 et 48 px (demandé d'office par les navigateurs)
//   public/img/icon-{192,512}.png       icône complète de l'application installable ; maskable-512.png : emblème en zone sûre
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const SRC = process.argv[2];
if (!SRC) { console.error('Usage : node tools/logo.js <image>'); process.exit(1); }
const PUB = path.join(__dirname, '..', '..', 'frontend', 'public');

// Repères mesurés sur l'icône de référence (1 254 px), exprimés en fraction du côté
const R_ICON = 242 / 1254;                 // rayon des coins de l'icône
const EMBLEM = { x0: 100 / 1254, x1: 1160 / 1254, top: 50 / 1254, bottom: 735 / 1254, cy: 402 / 1254 };
const R_MARK = 0.22;                       // rayon des coins de l'emblème seul

// --- Lecture (sips → BMP 24/32 bits) ---------------------------------------------------------------------------
function readImage(file) {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yax-logo-')), 'src.bmp');
  execFileSync('sips', ['-s', 'format', 'bmp', file, '--out', tmp], { stdio: 'ignore' });
  const b = fs.readFileSync(tmp);
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  const off = b.readUInt32LE(10), w = b.readInt32LE(18), h = b.readInt32LE(22), bpp = b.readUInt16LE(28);
  if (bpp !== 24 && bpp !== 32) throw new Error(`BMP ${bpp} bits non pris en charge`);
  const H = Math.abs(h), row = Math.ceil((w * bpp) / 32) * 4, data = new Float32Array(w * H * 3);
  for (let y = 0; y < H; y++) {
    const r = off + (h > 0 ? H - 1 - y : y) * row;
    for (let x = 0; x < w; x++) {
      const i = r + (x * bpp) / 8, o = (y * w + x) * 3;
      data[o] = b[i + 2]; data[o + 1] = b[i + 1]; data[o + 2] = b[i];
    }
  }
  return { w, h: H, data };
}

// Point (px, py) dans un carré arrondi de côté s, rayon r, rentré de « inset »
function inRounded(px, py, s, r, inset) {
  const lo = inset, hi = s - inset, rr = r - inset;
  if (px < lo || py < lo || px > hi || py > hi) return false;
  const cx = px < lo + rr ? lo + rr : px > hi - rr ? hi - rr : px;
  const cy = py < lo + rr ? lo + rr : py > hi - rr ? hi - rr : py;
  return (px - cx) ** 2 + (py - cy) ** 2 <= rr * rr;
}

// Coins blancs de l'icône source → couleur du fond, pour ne pas laisser de liseré clair une fois réduite
function fillCorners(img, fill) {
  const s = img.w, r = R_ICON * s, inset = 3 * s / 1254;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (inRounded(x + 0.5, y + 0.5, s, r, inset)) continue;
    const o = (y * img.w + x) * 3;
    img.data[o] = fill[0]; img.data[o + 1] = fill[1]; img.data[o + 2] = fill[2];
  }
}

// Moyenne de surface du rectangle source [sx, sx+sw] × [sy, sy+sh] vers n × n ; « clampY » prolonge les lignes
// extrêmes (fond uni) quand le cadre dépasse la zone utile
function resize(img, sx, sy, sw, sh, n, clampY = [0, img.h - 1]) {
  const out = new Float32Array(n * n * 3), fx = sw / n, fy = sh / n;
  const at = (x, y) => (Math.min(clampY[1], Math.max(clampY[0], y)) * img.w + Math.min(img.w - 1, Math.max(0, x))) * 3;
  for (let oy = 0; oy < n; oy++) {
    const y0 = sy + oy * fy, y1 = y0 + fy;
    for (let ox = 0; ox < n; ox++) {
      const x0 = sx + ox * fx, x1 = x0 + fx;
      let r = 0, g = 0, b = 0, wt = 0;
      for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
          const w = wy * (Math.min(x + 1, x1) - Math.max(x, x0)), i = at(x, y);
          r += img.data[i] * w; g += img.data[i + 1] * w; b += img.data[i + 2] * w; wt += w;
        }
      }
      const o = (oy * n + ox) * 3;
      out[o] = r / wt; out[o + 1] = g / wt; out[o + 2] = b / wt;
    }
  }
  return out;
}

// RGB → RGBA, transparence hors du carré arrondi (couverture sur 4 × 4 points par pixel), ou opaque
function toRgba(rgb, n, radius) {
  const px = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 16;
    if (radius) {
      a = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (inRounded(x + (i + 0.5) / 4, y + (j + 0.5) / 4, n, radius * n, 0)) a++;
    }
    const o = (y * n + x) * 3, p = (y * n + x) * 4;
    px[p] = Math.round(rgb[o]); px[p + 1] = Math.round(rgb[o + 1]); px[p + 2] = Math.round(rgb[o + 2]);
    px[p + 3] = Math.round((a / 16) * 255);
  }
  return px;
}

// --- PNG (RGBA 8 bits, filtre choisi ligne par ligne) -----------------------------------------------------------
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const v of buf) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(px, n) {
  const stride = n * 4, raw = Buffer.alloc((stride + 1) * n);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < n; y++) {
    let best = null, bestSum = Infinity, bestF = 0;
    for (let f = 0; f < 5; f++) {
      const line = Buffer.alloc(stride);
      for (let i = 0; i < stride; i++) {
        const cur = px[y * stride + i], a = i >= 4 ? px[y * stride + i - 4] : 0;
        const b = y ? px[(y - 1) * stride + i] : 0, c = y && i >= 4 ? px[(y - 1) * stride + i - 4] : 0;
        line[i] = (cur - [0, a, b, (a + b) >> 1, paeth(a, b, c)][f]) & 255;
      }
      const sum = line.reduce((s, v) => s + (v < 128 ? v : 256 - v), 0);
      if (sum < bestSum) { best = line; bestSum = sum; bestF = f; }
    }
    raw[y * (stride + 1)] = bestF; best.copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// favicon.ico contenant des PNG (accepté par tous les navigateurs actuels)
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ n, data }, k) => {
    const e = 6 + 16 * k;
    head[e] = n >= 256 ? 0 : n; head[e + 1] = n >= 256 ? 0 : n; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12); offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

// --- Génération ---------------------------------------------------------------------------------------------------
const img = readImage(SRC);
if (img.w !== img.h || img.w < 512) throw new Error(`Icône carrée d'au moins 512 px attendue (reçu ${img.w} × ${img.h})`);
const s = img.w;
const sample = (fx, fy) => { const o = (Math.round(fy * s) * s + Math.round(fx * s)) * 3; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
fillCorners(img, sample(0.5, 0.995));     // bleu du bas de l'icône, sous les libellés

fs.mkdirSync(path.join(PUB, 'img'), { recursive: true });
const write = (rel, buf) => { fs.writeFileSync(path.join(PUB, rel), buf); console.log(`${rel.padEnd(28)} ${(buf.length / 1024).toFixed(1).replace('.', ',')} ko`); };

// Icône complète, coins transparents
for (const n of [160, 320, 480]) write(`img/logo-${n}.png`, png(toRgba(resize(img, 0, 0, s, s, n), n, R_ICON), n));
// Icône plein cadre pour l'écran d'accueil d'un téléphone (coins remplis de bleu, arrondis par le système)
write('img/apple-touch-icon.png', png(toRgba(resize(img, 0, 0, s, s, 180), 180, 0), 180));
// Application installable (manifest.webmanifest) : icône complète 192 et 512 px coins arrondis (« any »)
for (const n of [192, 512]) write(`img/icon-${n}.png`, png(toRgba(resize(img, 0, 0, s, s, n), n, R_ICON), n));

// Emblème seul : cadre carré centré sur la maison et le bouclier, le fond uni prolongé en haut et en bas
const ex0 = EMBLEM.x0 * s, side = (EMBLEM.x1 - EMBLEM.x0) * s, ey0 = EMBLEM.cy * s - side / 2;
const clampY = [Math.round(EMBLEM.top * s), Math.round(EMBLEM.bottom * s)];
const mark = (n) => png(toRgba(resize(img, ex0, ey0, side, side, n, clampY), n, R_MARK), n);
for (const n of [40, 80, 120]) write(`img/mark-${n}.png`, mark(n));
write('img/favicon-32.png', mark(32));
// Icône « maskable » (Android la découpe en cercle ou en carré arrondi) : emblème seul à 64 % du côté, dans la zone sûre,
// fondu en cercle dans un fond uni (couleur moyenne du bord de l'emblème) : ni coutures ni bandes jusqu'aux bords
function maskable(n, share = 0.64) {
  const inner = Math.round(n * share), em = resize(img, ex0, ey0, side, side, inner, clampY), off = Math.round((n - inner) / 2);
  const bg = [0, 0, 0]; let k = 0;
  for (let y = 0; y < inner; y++) for (let x = 0; x < inner; x++) {
    if (y > 1 && y < inner - 2 && x > 1 && x < inner - 2) continue;
    const o = (y * inner + x) * 3; bg[0] += em[o]; bg[1] += em[o + 1]; bg[2] += em[o + 2]; k++;
  }
  const out = new Float32Array(n * n * 3);
  for (let i = 0; i < n * n; i++) { out[i * 3] = bg[0] / k; out[i * 3 + 1] = bg[1] / k; out[i * 3 + 2] = bg[2] / k; }
  for (let y = 0; y < inner; y++) for (let x = 0; x < inner; x++) {
    const d = Math.hypot(x + 0.5 - inner / 2, y + 0.5 - inner / 2) / (inner / 2), t = Math.min(1, Math.max(0, (1 - d) / 0.25));
    const a = t * t * (3 - 2 * t), o = (y * inner + x) * 3, p = ((y + off) * n + x + off) * 3;
    for (let c = 0; c < 3; c++) out[p + c] = a * em[o + c] + (1 - a) * out[p + c];
  }
  return png(toRgba(out, n, 0), n);
}
write('img/maskable-512.png', maskable(512));
write('favicon.ico', ico([16, 32, 48].map((n) => ({ n, data: mark(n) }))));
