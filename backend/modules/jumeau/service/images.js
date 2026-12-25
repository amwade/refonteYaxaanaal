'use strict';
// Images du jumeau numérique (photos, textures d'un scan) : dimensions, et copie sans métadonnées. Une photo de téléphone porte
// la position GPS de la maison, le modèle de l'appareil et parfois une seconde image cachée après la fin de la première.

const invalid = (message) => Object.assign(new Error(message), { status: 400 });
const ascii = (buf, at, n) => buf.toString('latin1', at, at + n);

// Orientation (1 à 8) d'un bloc Exif ; 1 si elle manque ou ne se lit pas
function exifOrientation(seg) {
  try {
    const t = seg.subarray(6), le = ascii(t, 0, 2) === 'II', u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    const ifd = u32(4), n = u16(ifd);
    for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 1; } }
  } catch { /* bloc abîmé : pas d'orientation */ }
  return 1;
}
// Bloc Exif réduit à l'orientation : la photo reste droite à l'écran, rien d'autre n'est gardé
function orientationOnly(v) {
  const tiff = Buffer.from([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0); head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

// → { mime, width, height, orientation, data } ; data : image recopiée sans Exif, XMP, IPTC, commentaire ni octets après la fin
function cleanJpeg(buf, { keepOrientation = false } = {}) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw invalid('Image JPEG invalide');
  const kept = [buf.subarray(0, 2)];
  let i = 2, width = 0, height = 0, orientation = 1, scans = 0, ended = false;
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw invalid('Image JPEG abîmée');
    while (buf[i + 1] === 0xff) i++; // octets de remplissage permis avant un marqueur
    const m = buf[i + 1];
    if (m === undefined) break;
    if (m === 0xd9) { kept.push(Buffer.from([0xff, 0xd9])); ended = true; break; }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (i + 4 > buf.length) break;
    const len = buf.readUInt16BE(i + 2), end = i + 2 + len;
    if (len < 2 || end > buf.length) throw invalid('Image JPEG abîmée');
    const seg = buf.subarray(i + 4, end), app = m >= 0xe0 && m <= 0xef;
    if (m === 0xe1 && ascii(seg, 0, 6) === 'Exif\0\0') orientation = exifOrientation(seg);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      if (seg.length < 6) throw invalid('Image JPEG abîmée');
      height = seg.readUInt16BE(1); width = seg.readUInt16BE(3);
    }
    const useful = !app ? m !== 0xfe : (m === 0xe0 && ascii(seg, 0, 5) === 'JFIF\0') || (m === 0xe2 && ascii(seg, 0, 12) === 'ICC_PROFILE\0') || (m === 0xee && ascii(seg, 0, 5) === 'Adobe');
    if (useful) kept.push(buf.subarray(i, end));
    i = end;
    if (m === 0xda) { // données de l'image, jusqu'au prochain marqueur
      scans++;
      const from = i;
      while (i < buf.length && !(buf[i] === 0xff && buf[i + 1] !== 0 && !(buf[i + 1] >= 0xd0 && buf[i + 1] <= 0xd7))) i++;
      kept.push(buf.subarray(from, i));
    }
  }
  if (!width || !height || !scans || !ended) throw invalid('Image JPEG incomplète');
  if (keepOrientation && orientation > 1) kept.splice(1, 0, orientationOnly(orientation));
  return { mime: 'image/jpeg', width, height, orientation, data: Buffer.concat(kept) };
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_KEPT = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs']);
function cleanPng(buf) {
  if (buf.length < 45 || !buf.subarray(0, 8).equals(PNG) || ascii(buf, 12, 4) !== 'IHDR') throw invalid('Image PNG invalide');
  const kept = [PNG], width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  let i = 8, data = 0, ended = false;
  while (i + 12 <= buf.length) {
    const end = i + 12 + buf.readUInt32BE(i), type = ascii(buf, i + 4, 4);
    if (end > buf.length) throw invalid('Image PNG abîmée');
    if (type === 'IDAT') data++;
    if (PNG_KEPT.has(type)) kept.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') { ended = true; break; }
  }
  if (!width || !height || !data || !ended) throw invalid('Image PNG incomplète');
  return { mime: 'image/png', width, height, orientation: 1, data: Buffer.concat(kept) };
}
const kindOf = (buf) => (buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg' : buf.subarray(0, 8).equals(PNG) ? 'image/png' : null);
function cleanImage(buf, options) {
  const kind = kindOf(buf);
  if (!kind) throw invalid('Image JPEG ou PNG attendue');
  return kind === 'image/jpeg' ? cleanJpeg(buf, options) : cleanPng(buf);
}

module.exports = { cleanImage, cleanJpeg, cleanPng, kindOf };
