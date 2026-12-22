// Client HTTP Digest des terminaux d'accès (Hikvision ISAPI, Dahua CGI), sans dépendance.
// Chaque requête obtient d'abord le défi Digest du terminal, puis fait UN seul essai avec le mot de passe :
// après un refus, plus aucun essai pendant 5 min (beaucoup de terminaux verrouillent le compte après 3 à 5 erreurs).
'use strict';
const { parseChallenge, authHeader, netReason, text } = require('../../video/adapter/camera');
const { viaFetch } = require('../../../core/via');

const PAUSE_MS = 5 * 60000;
const hm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

class DigestClient {
  // strict : Digest seulement (un défi Basic enverrait le mot de passe presque en clair) et redirections non suivies ; réservé à l'outil de diagnostic.
  constructor({ host, port = null, username = 'admin', password = '', via = '', timeoutMs = 8000, strict = false }) {
    this.via = via;
    this.strict = strict;
    this.base = `http://${host}${port && port !== 80 ? `:${port}` : ''}`;
    this.username = username;
    this.password = password;
    this.timeoutMs = timeoutMs;
    this.blockedUntil = 0;
    this.lockReason = '';
  }

  get paused() { return Date.now() < this.blockedUntil; }
  // Nouvelle adresse du même terminal (DHCP) : la pause après un refus de mot de passe reste en place
  setAddress(host, port = null) { this.base = `http://${host}${port && port !== 80 ? `:${port}` : ''}`; }
  pausedError() {
    return Object.assign(new Error(`${this.lockReason || 'Mot de passe refusé par le terminal'} : plus aucun essai jusqu'à ${hm(this.blockedUntil)} pour ne pas bloquer le compte`),
      { status: 423, auth: true });
  }

  // body : chaîne, Buffer ou FormData (renvoyable deux fois : défi puis essai)
  async request(method, path, { body, headers = {}, timeoutMs } = {}) {
    if (this.paused) throw this.pausedError();
    const url = this.base + path;
    const once = async (extra) => {
      try {
        const res = await viaFetch(this.via, url, { method, headers: { ...headers, ...extra }, body, signal: AbortSignal.timeout(timeoutMs || this.timeoutMs), ...(this.strict ? { redirect: 'manual' } : {}) });
        return { status: res.status, type: res.headers.get('content-type') || '', headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
      } catch (e) {
        throw Object.assign(new Error(netReason(e)), { network: true });
      }
    };
    let r = await once({});
    if (r.status !== 401) return r;
    const ch = parseChallenge(r.headers.get('www-authenticate'));
    if (!ch) return r;
    if (this.strict && ch.scheme !== 'Digest') throw Object.assign(new Error("L'appareil demande une authentification sans chiffrement (Basic) : mot de passe non envoyé"), { insecure: true });
    r = await once({ Authorization: authHeader(ch, { method, uri: path, username: this.username, password: this.password }) });
    if (r.status === 401) {
      // Hikvision précise l'état du compte : <lockStatus>locked</lockStatus><unlockTime>secondes</unlockTime>
      const xml = r.buffer.toString('utf8');
      const locked = /lock/i.test(text(xml, 'lockStatus') || '') && !/unlock/i.test(text(xml, 'lockStatus') || '');
      const unlockS = Number(text(xml, 'unlockTime')) || 0;
      this.lockReason = locked ? 'Compte verrouillé par le terminal après trop de mots de passe erronés' : 'Mot de passe refusé par le terminal';
      this.blockedUntil = Date.now() + Math.max(PAUSE_MS, unlockS * 1000);
      throw this.pausedError();
    }
    return r;
  }
}

module.exports = { DigestClient };
