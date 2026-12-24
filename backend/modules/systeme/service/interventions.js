'use strict';
// Interventions à prévoir ou faites sur un site (contrôle, remplacement, visite) : un carnet tenu par l'administrateur.
// Rien n'est envoyé ni commandé. Le site et l'appareil gardent leur dernier nom connu : le carnet reste lisible après un retrait.
const crypto = require('crypto');
const path = require('path');
const depot = require('../../../core/repository/stockage');
const { MAIN } = require('../../sites/service/sites-locaux');

const STATUSES = { todo: 'À planifier', planned: 'Planifiée', doing: 'En cours', done: 'Terminée', cancelled: 'Annulée' };
const MAX = 500, TITLE_MAX = 80, NOTE_MAX = 500;
const httpError = (status, message) => Object.assign(new Error(message), { status });
const isClosed = (status) => status === 'done' || status === 'cancelled';
const frDay = (date) => date.split('-').reverse().join('/');

function checkTitle(v) {
  const t = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().replace(/\s+/g, ' ') : '';
  if (!t || t.length > TITLE_MAX) throw httpError(400, `Titre requis (${TITLE_MAX} caractères au plus)`);
  return t;
}
// Jour réel du calendrier : « 2026-02-30 » est refusé au lieu de glisser en mars, « 0026-12-28 » (année tapée sur deux chiffres) aussi
function checkDate(v) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(typeof v === 'string' ? v : '') ? new Date(`${v}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v || d.getUTCFullYear() < 2000) throw httpError(400, 'Date invalide (AAAA-MM-JJ attendu)');
  return v;
}
function checkNote(v) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string') throw httpError(400, 'Note invalide');
  const n = v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();
  if (n.length > NOTE_MAX) throw httpError(400, `Note trop longue (${NOTE_MAX} caractères au plus)`);
  return n;
}
function checkStatus(v) {
  if (typeof v !== 'string' || !Object.hasOwn(STATUSES, v)) throw httpError(400, 'Statut inconnu');
  return v;
}
// À faire d'abord, la date la plus proche en tête ; puis terminées et annulées, la dernière close en tête
function order(a, b) {
  const ca = isClosed(a.status), cb = isClosed(b.status);
  if (ca !== cb) return ca ? 1 : -1;
  return ca ? b.closedAt - a.closedAt || b.createdAt - a.createdAt : a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
}

class Interventions {
  // sites : LocalSites ; device(id) → { name, site } ou null (équipement, compteur, capteur, caméra, centrale, terminal)
  constructor({ file, sites, device, logEvent, now = Date.now }) {
    Object.assign(this, { file, sites, device, logEvent, now });
    this.items = [];
    try { const s = JSON.parse(depot.lire(file, 'utf8')); if (Array.isArray(s.items)) this.items = s.items.filter((x) => x?.id && x.date); } catch { /* aucune intervention encore */ }
  }
  // Le fichier d'abord, la mémoire ensuite : un disque plein se dit à l'enregistrement, pas après la relance
  save(items) {
    try { depot.ecrire(this.file, JSON.stringify({ items }), { mode: 0o600 }); }
    catch { throw httpError(500, 'Enregistrement impossible : disque de la passerelle plein ou en lecture seule'); }
    this.items = items;
  }
  find(id) {
    const x = this.items.find((i) => i.id === id);
    if (!x) throw httpError(404, 'Intervention inconnue');
    return x;
  }
  deviceRef(id, site) {
    if (id === undefined || id === null || id === '') return { deviceId: null, deviceName: null };
    const d = this.device(String(id));
    if (!d) throw httpError(400, 'Équipement ou appareil inconnu');
    if (d.site !== site) throw httpError(400, "Équipement ou appareil d'un autre site");
    return { deviceId: String(id), deviceName: d.name };
  }
  // Noms suivis tant que le site et l'appareil existent, gardés tels quels ensuite
  refresh() {
    const items = this.items.map((x) => {
      const siteName = this.sites.has(x.site) ? this.sites.name(x.site) : x.siteName;
      const deviceName = x.deviceId ? this.device(x.deviceId)?.name ?? x.deviceName : null;
      return siteName === x.siteName && deviceName === x.deviceName ? x : { ...x, siteName, deviceName };
    });
    if (items.some((x, i) => x !== this.items[i])) try { this.save(items); } catch { this.items = items; }
  }

  add(b, { by = '', name = '' } = {}) {
    const now = this.now(), site = this.sites.check(b.site) || MAIN, status = checkStatus(b.status ?? 'todo');
    const x = { id: crypto.randomBytes(6).toString('hex'), title: checkTitle(b.title), date: checkDate(b.date), status, site, siteName: this.sites.name(site),
      ...this.deviceRef(b.deviceId, site), note: checkNote(b.note), createdAt: now, createdBy: name, doneAt: status === 'done' ? now : null, closedAt: isClosed(status) ? now : null };
    let items = this.items, old = null;
    if (items.length >= MAX) {
      old = items.filter((i) => isClosed(i.status)).sort(order).pop();
      if (!old) throw httpError(409, `${MAX} interventions à faire au plus : terminez-en ou retirez-en d'abord`);
      items = items.filter((i) => i !== old);
    }
    this.save([...items, x]);
    this.logEvent('interventions', 'admin', `Intervention ajoutée : ${x.title}`, [`prévue le ${frDay(x.date)}`, STATUSES[status], this.sites.multi && x.siteName, x.deviceName,
      old && `liste pleine, la plus ancienne close est retirée (${old.title})`].filter(Boolean).join(' · '), by);
    return x;
  }
  update(id, b, by = '') {
    const cur = this.find(id), next = { ...cur }, now = this.now();
    if (b.title !== undefined) next.title = checkTitle(b.title);
    if (b.date !== undefined) next.date = checkDate(b.date);
    if (b.note !== undefined) next.note = checkNote(b.note);
    // Même appareil renvoyé par le formulaire : rien à vérifier, il a pu être retiré ou changer de site depuis
    if (b.deviceId !== undefined && (b.deviceId || null) !== cur.deviceId) Object.assign(next, this.deviceRef(b.deviceId, cur.site));
    if (b.status !== undefined && checkStatus(b.status) !== cur.status) Object.assign(next, { status: b.status, doneAt: b.status === 'done' ? now : null, closedAt: isClosed(b.status) ? now : null });
    const changes = [next.title !== cur.title && `avant : ${cur.title}`, next.status !== cur.status && STATUSES[next.status], next.date !== cur.date && `prévue le ${frDay(next.date)}`,
      next.deviceId !== cur.deviceId && (next.deviceName || 'sans appareil'), next.note !== cur.note && 'note'].filter(Boolean);
    if (!changes.length) return cur;
    this.save(this.items.map((x) => (x === cur ? next : x)));
    this.logEvent('interventions', 'admin', `Intervention modifiée : ${next.title}`, changes.join(' · '), by);
    return next;
  }
  remove(id, by = '') {
    const x = this.find(id);
    this.save(this.items.filter((i) => i !== x));
    this.logEvent('interventions', 'admin', `Intervention retirée : ${x.title}`, `${STATUSES[x.status]} · prévue le ${frDay(x.date)}`, by);
  }

  // full : faux pour la vue de la supervision (sans l'auteur)
  view(x, full = true) {
    return { id: x.id, title: x.title, date: x.date, status: x.status, statusLabel: STATUSES[x.status] || x.status, site: x.site, siteName: x.siteName, deviceId: x.deviceId, deviceName: x.deviceName,
      note: x.note, createdAt: x.createdAt, ...(full && { createdBy: x.createdBy }), doneAt: x.doneAt };
  }
  // site : identifiant, ou null pour tous les sites
  list(site = null, full = true) {
    this.refresh();
    return { list: this.items.filter((x) => !site || x.site === site).sort(order).map((x) => this.view(x, full)), statuses: Object.entries(STATUSES).map(([id, label]) => ({ id, label })) };
  }
}

exports.Interventions = Interventions;
exports.MAX = MAX;

exports.demarrer = (app) => {
  app.interventions = new Interventions({ file: path.join(app.DATA_DIR, 'interventions.json'), sites: app.localSites, logEvent: app.logEvent,
    device: (id) => { const c = app.cfgOfId(id); return c ? { name: c.name, site: app.siteOfId(id) } : null; } });
};
