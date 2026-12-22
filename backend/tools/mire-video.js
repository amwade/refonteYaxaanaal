// Mire vidéo des simulateurs : image de test (scène, barre qui se déplace, heure) et encodeur H.264 minimal.
// Sert à tester la vidéo en continu sans caméra ni ffmpeg.
//
// L'encodeur produit du H.264 « Constrained Baseline » valide, sans compression réelle : chaque macrobloc
// modifié est envoyé tel quel (I_PCM) et les macroblocs inchangés sont recopiés de l'image précédente
// (P_Skip). Une image clé (IDR) complète par seconde. Débit élevé, mais suffisant sur le réseau local.

'use strict';

const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

// Image RGB (W × H × 3) de la scène à l'instant t (ms). Coordonnées de dessin sur une base 640 × 360.
function scene(W, H, t) {
  const px = new Uint8Array(W * H * 3), sx = W / 640, sy = H / 360;
  const rect = (x, y, w, h, [r, g, b]) => {
    const x0 = Math.max(0, Math.round(x * sx)), x1 = Math.min(W, Math.round((x + w) * sx));
    const y0 = Math.max(0, Math.round(y * sy)), y1 = Math.min(H, Math.round((y + h) * sy));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * W + i) * 3; px[o] = r; px[o + 1] = g; px[o + 2] = b; }
  };
  rect(0, 0, 640, 200, [24, 38, 58]); rect(0, 200, 640, 160, [44, 50, 58]);         // mur et sol
  rect(70, 70, 150, 130, [58, 74, 96]); rect(95, 95, 40, 60, [210, 190, 120]);      // porte éclairée
  rect(380, 110, 190, 90, [36, 52, 74]);
  const bars = [[230, 230, 230], [230, 230, 60], [60, 230, 230], [60, 230, 60], [230, 60, 230], [230, 60, 60], [60, 60, 230]];
  bars.forEach((c, i) => rect(400 + i * 22, 20, 22, 36, c));                         // mire
  rect(((t / 1000) % 10) / 10 * 628, 220, 12, 120, [43, 196, 224]);                  // barre en mouvement
  const d = new Date(t), hms = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  rect(14, 296, 222, 50, [7, 16, 28]);
  let x = 26;
  const c = [231, 237, 245];
  for (const ch of hms) {
    if (ch === ':') { rect(x + 2, 309, 5, 5, c); rect(x + 2, 328, 5, 5, c); x += 14; continue; }
    const S = SEG[ch], w = 18, h = 30, k = 4, y = 304;
    if (S.includes('a')) rect(x, y, w, k, c);
    if (S.includes('b')) rect(x + w - k, y, k, h / 2, c);
    if (S.includes('c')) rect(x + w - k, y + h / 2, k, h / 2, c);
    if (S.includes('d')) rect(x, y + h - k, w, k, c);
    if (S.includes('e')) rect(x, y + h / 2, k, h / 2, c);
    if (S.includes('f')) rect(x, y, k, h / 2, c);
    if (S.includes('g')) rect(x, y + h / 2 - k / 2, w, k, c);
    x += w + 8;
  }
  return px;
}

// RGB → YUV 4:2:0 (BT.601, plage limitée 16–235)
function toYuv(px, W, H) {
  const Y = new Uint8Array(W * H), U = new Uint8Array((W / 2) * (H / 2)), V = new Uint8Array((W / 2) * (H / 2));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 3;
    Y[j * W + i] = Math.round(16 + (65.481 * px[o] + 128.553 * px[o + 1] + 24.966 * px[o + 2]) / 255);
  }
  for (let j = 0; j < H / 2; j++) for (let i = 0; i < W / 2; i++) {
    let r = 0, g = 0, b = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const o = ((2 * j + dy) * W + 2 * i + dx) * 3; r += px[o]; g += px[o + 1]; b += px[o + 2]; }
    r /= 4; g /= 4; b /= 4;
    U[j * (W / 2) + i] = Math.round(128 + (-37.797 * r - 74.203 * g + 112 * b) / 255);
    V[j * (W / 2) + i] = Math.round(128 + (112 * r - 93.786 * g - 18.214 * b) / 255);
  }
  return { Y, U, V };
}

// Écriture bit à bit (tampon initialisé à zéro : seuls les bits à 1 sont posés)
class Bits {
  constructor(size = 4096) { this.buf = Buffer.alloc(size); this.pos = 0; }
  ensure(n) {
    const need = (this.pos >> 3) + n + 8;
    if (need > this.buf.length) { const b = Buffer.alloc(Math.max(need, this.buf.length * 2)); this.buf.copy(b); this.buf = b; }
  }
  u(n, v) { this.ensure(5); for (let i = n - 1; i >= 0; i--) { if ((v >>> i) & 1) this.buf[this.pos >> 3] |= 0x80 >> (this.pos & 7); this.pos++; } }
  ue(v) { const x = v + 1, len = 32 - Math.clz32(x); this.u(len - 1, 0); this.u(len, x); }
  se(v) { this.ue(v <= 0 ? -2 * v : 2 * v - 1); }
  align() { this.pos = (this.pos + 7) & ~7; }
  bytes(src) { this.ensure(src.length); this.buf.set(src, this.pos >> 3); this.pos += src.length * 8; } // position alignée
  trailing() { this.u(1, 1); this.align(); }
  data() { return this.buf.subarray(0, this.pos >> 3); }
}

// Unité NAL : en-tête + octets d'échappement (00 00 0x → 00 00 03 0x)
function nal(type, refIdc, rbsp) {
  const out = Buffer.alloc(rbsp.length + (rbsp.length >> 1) + 2);
  out[0] = (refIdc << 5) | type;
  let o = 1, zeros = 0;
  for (let i = 0; i < rbsp.length; i++) {
    const b = rbsp[i];
    if (zeros >= 2 && b <= 3) { out[o++] = 3; zeros = 0; }
    out[o++] = b;
    zeros = b === 0 ? zeros + 1 : 0;
  }
  return out.subarray(0, o);
}

class H264Encoder {
  constructor(W, H, fps = 10) {
    if (W % 16 || H % 16) throw new Error('Largeur et hauteur multiples de 16');
    Object.assign(this, { W, H, fps, mbw: W / 16, mbh: H / 16 });
    this.prev = null;
    this.frameNum = 0;
    this.idrId = 0;
    this.sps = this.makeSps();
    this.pps = this.makePps();
  }

  // profile-level-id pour le SDP : Constrained Baseline (42), contraintes E0, niveau 3.1 (1F)
  get profileLevelId() { return '42e01f'; }

  makeSps() {
    const b = new Bits(64);
    b.u(8, 66); b.u(8, 0xe0); b.u(8, 31); b.ue(0);           // profil, contraintes, niveau, id
    b.ue(0);                                                  // log2_max_frame_num − 4 → frame_num sur 4 bits
    b.ue(2);                                                  // pic_order_cnt_type 2 : ordre d'affichage = ordre de décodage
    b.ue(1); b.u(1, 0);                                       // 1 image de référence, pas de trou
    b.ue(this.mbw - 1); b.ue(this.mbh - 1);
    b.u(1, 1); b.u(1, 1); b.u(1, 0);                          // images entières, direct_8x8, pas de recadrage
    b.u(1, 1);                                                // VUI
    b.u(1, 0); b.u(1, 0); b.u(1, 0); b.u(1, 0);
    b.u(1, 1); b.u(32, 1); b.u(32, 2 * this.fps); b.u(1, 1);  // cadence fixe
    b.u(1, 0); b.u(1, 0); b.u(1, 0);
    b.u(1, 1); b.u(1, 1); b.ue(0); b.ue(0); b.ue(16); b.ue(16); b.ue(0); b.ue(1); // pas de réordonnancement : pas de retard
    b.trailing();
    return nal(7, 3, b.data());
  }

  makePps() {
    const b = new Bits(32);
    b.ue(0); b.ue(0); b.u(1, 0); b.u(1, 0); b.ue(0); b.ue(0); b.ue(0); b.u(1, 0); b.u(2, 0);
    b.se(0); b.se(0); b.se(0);
    b.u(1, 1); b.u(1, 0); b.u(1, 0);                          // filtre de déblocage réglable (désactivé dans les tranches)
    b.trailing();
    return nal(8, 3, b.data());
  }

  mbChanged(f, mx, my) {
    const p = this.prev, W = this.W, w2 = W / 2;
    for (let r = 0; r < 16; r++) { const o = (my * 16 + r) * W + mx * 16; for (let i = 0; i < 16; i++) if (f.Y[o + i] !== p.Y[o + i]) return true; }
    for (let r = 0; r < 8; r++) {
      const o = (my * 8 + r) * w2 + mx * 8;
      for (let i = 0; i < 8; i++) if (f.U[o + i] !== p.U[o + i] || f.V[o + i] !== p.V[o + i]) return true;
    }
    return false;
  }

  pcm(b, f, mx, my) {
    const W = this.W, w2 = W / 2;
    b.align();
    for (let r = 0; r < 16; r++) { const o = (my * 16 + r) * W + mx * 16; b.bytes(f.Y.subarray(o, o + 16)); }
    for (let r = 0; r < 8; r++) { const o = (my * 8 + r) * w2 + mx * 8; b.bytes(f.U.subarray(o, o + 8)); }
    for (let r = 0; r < 8; r++) { const o = (my * 8 + r) * w2 + mx * 8; b.bytes(f.V.subarray(o, o + 8)); }
  }

  // Encode une image YUV ; renvoie { nals, key }. idr : forcer une image clé.
  encode(f, idr = false) {
    idr = idr || !this.prev;
    const total = this.mbw * this.mbh;
    const b = new Bits(idr ? total * 390 + 64 : 4096);
    if (idr) this.frameNum = 0;
    b.ue(0); b.ue(idr ? 7 : 5); b.ue(0); b.u(4, this.frameNum);
    if (idr) { b.ue(this.idrId); this.idrId ^= 1; } else { b.u(1, 0); b.u(1, 0); }
    if (idr) { b.u(1, 0); b.u(1, 0); } else b.u(1, 0);       // marquage des références : fenêtre glissante
    b.se(0); b.ue(1);                                         // QP inchangé, déblocage désactivé
    if (idr) {
      for (let my = 0; my < this.mbh; my++) for (let mx = 0; mx < this.mbw; mx++) { b.ue(25); this.pcm(b, f, mx, my); }
    } else {
      let last = -1;
      for (let m = 0; m < total; m++) {
        const mx = m % this.mbw, my = (m - mx) / this.mbw;
        if (!this.mbChanged(f, mx, my)) continue;
        b.ue(m - last - 1); b.ue(30); this.pcm(b, f, mx, my); // macroblocs sautés, puis I_PCM (type 25 + 5 en tranche P)
        last = m;
      }
      if (total - last - 1 > 0) b.ue(total - last - 1);
    }
    b.trailing();
    this.prev = f;
    this.frameNum = (this.frameNum + 1) % 16;
    const slice = nal(idr ? 5 : 1, 3, b.data());
    return { nals: idr ? [this.sps, this.pps, slice] : [slice], key: idr };
  }
}

// Paquets RTP (RFC 6184 : NAL simple, ou fragments FU-A au-delà de `mtu` octets)
function rtpPackets(nals, { seq, ts, ssrc, pt = 96, mtu = 1400 }) {
  const out = [];
  const packet = (payload, marker) => {
    const h = Buffer.alloc(12);
    h[0] = 0x80; h[1] = (marker ? 0x80 : 0) | pt;
    h.writeUInt16BE(seq & 0xffff, 2); h.writeUInt32BE(ts >>> 0, 4); h.writeUInt32BE(ssrc >>> 0, 8);
    seq = (seq + 1) & 0xffff;
    out.push(Buffer.concat([h, payload]));
  };
  nals.forEach((n, k) => {
    const lastNal = k === nals.length - 1;
    if (n.length <= mtu) { packet(n, lastNal); return; }
    const ind = (n[0] & 0xe0) | 28, type = n[0] & 0x1f;
    for (let o = 1; o < n.length; o += mtu) {
      const end = o + mtu >= n.length;
      const fu = Buffer.from([ind, (o === 1 ? 0x80 : 0) | (end ? 0x40 : 0) | type]);
      packet(Buffer.concat([fu, n.subarray(o, Math.min(o + mtu, n.length))]), end && lastNal);
    }
  });
  return { packets: out, seq };
}

module.exports = { scene, toYuv, H264Encoder, rtpPackets };
