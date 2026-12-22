// Agrégation des mesures en tranches de N minutes (5 par défaut) et persistance JSONL.
// Chaque tranche contient : puissance moyenne / max, énergie consommée (Wh, calculée à partir
// du compteur aenergy.total du Shelly), tension, courant et température moyens.

const depot = require('../../../core/repository/stockage');
const fs = require('fs');
const path = require('path');

class MeasurementStore {
  constructor({ dataDir, bucketMinutes = 5, retentionDays = 30 }) {
    this.dataDir = dataDir;
    this.bucketMs = bucketMinutes * 60 * 1000;
    this.retentionMs = retentionDays * 24 * 3600 * 1000;
    this.series = new Map();   // deviceId -> tranches terminées
    this.current = new Map();  // deviceId -> tranche en cours
    fs.mkdirSync(dataDir, { recursive: true });
  }

  file(deviceId) { return path.join(this.dataDir, `${deviceId}.jsonl`); }

  load(deviceId) {
    if (this.series.has(deviceId)) return;
    const list = [];
    const f = this.file(deviceId);
    if (depot.existe(f)) {
      const minTs = Date.now() - this.retentionMs;
      for (const line of depot.lire(f, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const b = JSON.parse(line); if (b.ts >= minTs) list.push(b); } catch { /* ligne corrompue ignorée */ }
      }
    }
    this.series.set(deviceId, list);
  }

  addSample(deviceId, s) {
    // s = { ts, apower, voltage, current, tempC, energyTotalWh }
    this.load(deviceId);
    const start = Math.floor(s.ts / this.bucketMs) * this.bucketMs;
    let cur = this.current.get(deviceId);
    if (cur && cur.ts !== start) {
      this.finalize(deviceId, cur, s.energyTotalWh);
      cur = null;
    }
    if (!cur) {
      cur = { ts: start, n: 0, sumP: 0, maxP: 0, sumV: 0, nV: 0, sumI: 0, nI: 0, sumT: 0, nT: 0,
        eStart: s.energyTotalWh, eLast: s.energyTotalWh };
      this.current.set(deviceId, cur);
    }
    cur.n += 1;
    cur.sumP += s.apower || 0;
    cur.maxP = Math.max(cur.maxP, s.apower || 0);
    if (s.voltage != null) { cur.sumV += s.voltage; cur.nV += 1; }
    if (s.current != null) { cur.sumI += s.current; cur.nI += 1; }
    if (s.tempC != null) { cur.sumT += s.tempC; cur.nT += 1; }
    if (s.energyTotalWh != null) cur.eLast = s.energyTotalWh;
  }

  summarize(cur, eEnd, partial) {
    const avgP = cur.n ? cur.sumP / cur.n : 0;
    let energyWh = null;
    if (cur.eStart != null && eEnd != null && eEnd >= cur.eStart) energyWh = eEnd - cur.eStart;
    // Compteur remis à zéro (redémarrage) : estimation à partir de la puissance moyenne
    if (energyWh == null) energyWh = avgP * (this.bucketMs / 3600000);
    const r = (x, d = 2) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
    return {
      ts: cur.ts,
      avgPower: r(avgP, 1),
      maxPower: r(cur.maxP, 1),
      energyWh: r(energyWh, 3),
      voltage: cur.nV ? r(cur.sumV / cur.nV, 1) : null,
      current: cur.nI ? r(cur.sumI / cur.nI, 3) : null,
      tempC: cur.nT ? r(cur.sumT / cur.nT, 1) : null,
      samples: cur.n,
      ...(partial ? { partial: true } : {})
    };
  }

  finalize(deviceId, cur, nextEnergyWh) {
    // L'énergie d'une tranche = compteur au début de la tranche suivante - compteur au début de celle-ci
    const eEnd = nextEnergyWh != null ? nextEnergyWh : cur.eLast;
    const b = this.summarize(cur, eEnd, false);
    this.series.get(deviceId).push(b);
    depot.ajouter(this.file(deviceId), JSON.stringify(b) + '\n');
    this.prune(deviceId);
  }

  prune(deviceId) {
    const list = this.series.get(deviceId);
    const minTs = Date.now() - this.retentionMs;
    while (list.length && list[0].ts < minTs) list.shift();
  }

  history(deviceId, sinceTs) {
    this.load(deviceId);
    const out = this.series.get(deviceId).filter((b) => b.ts >= sinceTs);
    const cur = this.current.get(deviceId);
    if (cur && cur.ts >= sinceTs) out.push(this.summarize(cur, cur.eLast, true));
    return out;
  }

  energySince(deviceId, sinceTs) {
    return this.history(deviceId, sinceTs).reduce((a, b) => a + (b.energyWh || 0), 0);
  }

  remove(deviceId) {
    this.series.delete(deviceId);
    this.current.delete(deviceId);
  }
}

module.exports = { MeasurementStore };
