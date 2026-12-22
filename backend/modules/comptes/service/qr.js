// Code QR (ISO/IEC 18004) sans dépendance, pour l'activation de la double authentification : mode octets, correction de
// niveau M (15 % du code peut être abîmé), version la plus petite qui contient le texte (1 à 40), masque choisi par la
// règle de pénalité de la norme. D'après l'algorithme de référence de Project Nayuki (licence MIT).
'use strict';

// Par niveau (L, M, Q, H) puis par version (index 0 inutilisé)
const ECC_PER_BLOCK = {
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28]
};
const NUM_BLOCKS = {
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49]
};
const FORMAT_BITS = { M: 0 };
const PENALTY = { N1: 3, N2: 3, N3: 40, N4: 10 };

const bit = (x, i) => ((x >>> i) & 1) !== 0;

function rawModules(ver) {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}
const dataCodewords = (ver, ecl) => Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ecl][ver] * NUM_BLOCKS[ecl][ver];

// ---------- Reed-Solomon sur GF(2^8), polynôme 0x11D ----------
function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
}
function rsDivisor(degree) {
  const r = new Array(degree - 1).fill(0);
  r.push(1);
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    root = gfMul(root, 0x02);
  }
  return r;
}
function rsRemainder(data, div) {
  const r = div.map(() => 0);
  for (const b of data) {
    const factor = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => { r[i] ^= gfMul(c, factor); });
  }
  return r;
}

class Matrix {
  constructor(ver, ecl) {
    this.ver = ver; this.ecl = ecl; this.size = ver * 4 + 17;
    this.m = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
    this.fn = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
  }
  setFn(x, y, dark) { this.m[y][x] = dark; this.fn[y][x] = true; }
  alignPositions() {
    if (this.ver === 1) return [];
    const n = Math.floor(this.ver / 7) + 2;
    const step = Math.floor((this.ver * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    const r = [6];
    for (let pos = this.size - 7; r.length < n; pos -= step) r.splice(1, 0, pos);
    return r;
  }
  finder(x, y) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < this.size && yy >= 0 && yy < this.size) this.setFn(xx, yy, d !== 2 && d !== 4);
    }
  }
  alignment(x, y) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) this.setFn(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  formatBits(mask) {
    const data = (FORMAT_BITS[this.ecl] << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412, s = this.size;
    for (let i = 0; i <= 5; i++) this.setFn(8, i, bit(bits, i));
    this.setFn(8, 7, bit(bits, 6)); this.setFn(8, 8, bit(bits, 7)); this.setFn(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) this.setFn(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) this.setFn(s - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) this.setFn(8, s - 15 + i, bit(bits, i));
    this.setFn(8, s - 8, true); // toujours foncé
  }
  versionBits() {
    if (this.ver < 7) return;
    let rem = this.ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (this.ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const a = this.size - 11 + (i % 3), b = Math.floor(i / 3), c = bit(bits, i);
      this.setFn(a, b, c); this.setFn(b, a, c);
    }
  }
  functionPatterns() {
    for (let i = 0; i < this.size; i++) { this.setFn(6, i, i % 2 === 0); this.setFn(i, 6, i % 2 === 0); }
    this.finder(3, 3); this.finder(this.size - 4, 3); this.finder(3, this.size - 4);
    const pos = this.alignPositions(), n = pos.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (!((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0))) this.alignment(pos[i], pos[j]);
    }
    this.formatBits(0);
    this.versionBits();
  }
  codewords(data) {
    let i = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < this.size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j, up = ((right + 1) & 2) === 0, y = up ? this.size - 1 - vert : vert;
          if (!this.fn[y][x] && i < data.length * 8) { this.m[y][x] = bit(data[i >>> 3], 7 - (i & 7)); i++; }
        }
      }
    }
  }
  applyMask(mask) {
    for (let y = 0; y < this.size; y++) for (let x = 0; x < this.size; x++) {
      let inv;
      switch (mask) {
        case 0: inv = (x + y) % 2 === 0; break;
        case 1: inv = y % 2 === 0; break;
        case 2: inv = x % 3 === 0; break;
        case 3: inv = (x + y) % 3 === 0; break;
        case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break;
        case 6: inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        default: inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      }
      if (!this.fn[y][x] && inv) this.m[y][x] = !this.m[y][x];
    }
  }
  // Pénalité de la norme : longues suites, blocs 2×2, motifs semblables aux repères, équilibre clair/foncé
  penalty() {
    const s = this.size;
    let r = 0;
    const addHistory = (len, h) => { if (h[0] === 0) len += s; h.pop(); h.unshift(len); };
    const countPatterns = (h) => {
      const n = h[1], core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
      return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
    };
    const terminate = (color, len, h) => { if (color) { addHistory(len, h); len = 0; } len += s; addHistory(len, h); return countPatterns(h); };
    for (const get of [(a, b) => this.m[a][b], (a, b) => this.m[b][a]]) {
      for (let a = 0; a < s; a++) {
        let color = false, run = 0;
        const h = [0, 0, 0, 0, 0, 0, 0];
        for (let b = 0; b < s; b++) {
          if (get(a, b) === color) {
            run++;
            if (run === 5) r += PENALTY.N1; else if (run > 5) r++;
          } else {
            addHistory(run, h);
            if (!color) r += countPatterns(h) * PENALTY.N3;
            color = get(a, b); run = 1;
          }
        }
        r += terminate(color, run, h) * PENALTY.N3;
      }
    }
    for (let y = 0; y < s - 1; y++) for (let x = 0; x < s - 1; x++) {
      const c = this.m[y][x];
      if (c === this.m[y][x + 1] && c === this.m[y + 1][x] && c === this.m[y + 1][x + 1]) r += PENALTY.N2;
    }
    let dark = 0;
    for (const row of this.m) for (const c of row) if (c) dark++;
    const total = s * s;
    r += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * PENALTY.N4;
    return r;
  }
}

function eccAndInterleave(data, ver, ecl) {
  const nBlocks = NUM_BLOCKS[ecl][ver], eccLen = ECC_PER_BLOCK[ecl][ver], raw = Math.floor(rawModules(ver) / 8);
  const nShort = nBlocks - (raw % nBlocks), shortLen = Math.floor(raw / nBlocks), div = rsDivisor(eccLen);
  const blocks = [];
  for (let i = 0, k = 0; i < nBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, div);
    if (i < nShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const out = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= nShort) out.push(b[i]); });
  }
  return out;
}

// Matrice de modules (true = foncé) pour un texte UTF-8
function encode(text, ecl = 'M') {
  const bytes = [...Buffer.from(String(text), 'utf8')];
  let ver = 1;
  for (; ver <= 40; ver++) {
    const countBits = ver < 10 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 <= dataCodewords(ver, ecl) * 8 && bytes.length < 2 ** countBits) break;
  }
  if (ver > 40) throw new Error('Texte trop long pour un code QR');
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); // mode octets
  put(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const cap = dataCodewords(ver, ecl) * 8;
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  const q = new Matrix(ver, ecl);
  q.functionPatterns();
  q.codewords(eccAndInterleave(data, ver, ecl));
  let best = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    q.applyMask(mask); q.formatBits(mask);
    const score = q.penalty();
    if (score < bestScore) { best = mask; bestScore = score; }
    q.applyMask(mask); // annule
  }
  q.applyMask(best); q.formatBits(best);
  return { version: ver, size: q.size, modules: q.m, mask: best };
}

// Image SVG (marge de 4 modules exigée par la norme) ; couleurs données par la page (fill="currentColor" sur un fond clair)
function toSvg(text, { border = 4, title = '' } = {}) {
  const { size, modules } = encode(text);
  const full = size + border * 2;
  let d = '';
  modules.forEach((row, y) => {
    for (let x = 0; x < size; x++) {
      if (!row[x]) continue;
      let w = 1;
      while (x + w < size && row[x + w]) w++;
      d += `M${x + border} ${y + border}h${w}v1h-${w}z`;
      x += w - 1;
    }
  });
  const t = title ? `<title>${String(title).replace(/[<&>]/g, '')}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" role="img">${t}<path fill="currentColor" d="${d}"/></svg>`;
}

module.exports = { encode, toSvg };
