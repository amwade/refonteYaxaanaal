// Client RPC pour Shelly Gen2 / Gen3 / Gen4 (API "RPC over HTTP")
// - GET http://<ip>/rpc/<Méthode>?param=valeur
// - POST http://<ip>/rpc { id, method, params } (callPost) pour les paramètres longs (autorité déposée par l'outil de
//   raccordement)
// - Gère l'authentification "digest" SHA-256 si un mot de passe est défini sur l'appareil
//   (utilisateur toujours "admin", realm = identifiant de l'appareil).

const crypto = require('crypto');
const { outsideLanHint } = require('../../../core/reseau');
const { viaFetch } = require('../../../core/via');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function parseChallenge(header) {
  // WWW-Authenticate: Digest qop="auth", realm="shelly1pmg3-xxxx", nonce="650f39bc", algorithm=SHA-256
  const out = {};
  const re = /(\w+)=("([^"]*)"|[^,\s]+)/g;
  let m;
  while ((m = re.exec(header)) !== null) out[m[1]] = m[3] !== undefined ? m[3] : m[2];
  return out;
}

class ShellyClient {
  constructor({ host, password = '', timeoutMs = 5000, needPassword, via = null }) {
    this.via = via; // boîtier de site à travers lequel joindre le module
    this.host = host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    this.password = password || '';
    this.timeoutMs = timeoutMs;
    this.needPassword = needPassword || "Ce module a un mot de passe que la plateforme ne connaît pas : saisissez-le dans « Modifier »";
    this.challenge = null; // dernier challenge digest reçu
    this.nc = 0;
    this.reqId = 0;
  }

  buildAuthHeader(method, uri) {
    const { realm, nonce, qop = 'auth', algorithm = 'SHA-256' } = this.challenge;
    this.nc += 1;
    const nc = this.nc.toString(16).padStart(8, '0');
    const cnonce = crypto.randomBytes(8).toString('hex');
    const ha1 = sha256(`admin:${realm}:${this.password}`);
    const ha2 = sha256(`${method}:${uri}`);
    const response = sha256(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`);
    return `Digest username="admin", realm="${realm}", nonce="${nonce}", uri="${uri}", ` +
      `algorithm=${algorithm}, response="${response}", qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
  }

  async rawGet(uri, withAuth) { return this.rawRequest('GET', uri, withAuth); }

  async rawRequest(verb, uri, withAuth, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (withAuth && this.challenge) headers.Authorization = this.buildAuthHeader(verb, uri);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      return await viaFetch(this.via, `http://${this.host}${uri}`, { method: verb, headers, body, signal: ctrl.signal });
    } catch (e) {
      if (e.name === 'AbortError') throw new Error(`Pas de réponse de ${this.host} en ${Math.round(this.timeoutMs / 1000)} s`);
      const code = e.cause?.code || e.cause?.errors?.[0]?.code;
      const why = { ECONNREFUSED: 'connexion refusée', EHOSTUNREACH: 'hôte injoignable',
        ENETUNREACH: 'réseau injoignable', ETIMEDOUT: 'délai dépassé' }[code] || code || e.message;
      throw new Error(`${this.host} : ${why}`);
    } finally {
      clearTimeout(t);
    }
  }

  async call(method, params = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      qs.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    }
    const uri = `/rpc/${method}${qs.toString() ? '?' + qs.toString() : ''}`;
    const { res, body } = await this.send('GET', uri);
    if (!res.ok || (body.code && body.message && body.id === undefined)) {
      throw new Error(`${this.host} : erreur du module (${body.code || res.status})${body.message ? ` : ${body.message}` : ''}`);
    }
    return body;
  }

  // Même demande en POST /rpc (trame JSON-RPC) : réponse { id, src, result } ou { id, src, error }
  async callPost(method, params = {}) {
    const { res, body } = await this.send('POST', '/rpc', JSON.stringify({ id: ++this.reqId, method, params }));
    const e = body.error || (!res.ok ? { code: body.code || res.status, message: body.message } : null);
    if (e) throw Object.assign(new Error(`${this.host} : erreur du module (${e.code})${e.message ? ` : ${e.message}` : ''}`), { code: e.code });
    return body.result;
  }

  async send(verb, uri, data) {
    let res = await this.rawRequest(verb, uri, Boolean(this.challenge), data);
    // Les firmwares 2.x refusent ensuite toute demande répétée sans mot de passe par un texte simple, pas une page web
    if (res.status === 429) {
      throw Object.assign(new Error(this.password ? 'Le module reçoit trop de demandes et ne répond plus pour le moment' : this.needPassword), { busy: true, auth: !this.password });
    }
    if (res.status === 401) {
      if (!this.password) throw Object.assign(new Error(this.needPassword), { auth: true });
      const header = res.headers.get('www-authenticate') || '';
      this.challenge = parseChallenge(header);
      this.nc = 0;
      res = await this.rawRequest(verb, uri, true, data);
      if (res.status === 401) throw Object.assign(new Error('Mot de passe du module refusé (401)'), { auth: true });
    }
    // Une page web (HTML) au lieu de la réponse du module : autre appareil à cette adresse, ou routeur et portail
    // quand le PC de la passerelle a changé de réseau. Jamais le message brut de JSON.parse à l'écran.
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { /* pas la réponse d'un module */ }
    // Commande d'un variateur ou d'un volet : le module répond « null » quand il l'a acceptée (documentation du fabricant)
    if (body === null && res.ok && text.trim() === 'null' && /^\/rpc\/(Light|Cover)\./.test(uri)) return { res, body: {} };
    if (!body || typeof body !== 'object') throw this.notModule();
    return { res, body };
  }

  notModule() {
    const hint = outsideLanHint(this.host);
    return new Error(`${this.host} : une page web répond à la place du module. ` + (hint ||
      "Un autre appareil a sans doute pris cette adresse : vérifiez l'adresse du module (une adresse réservée dans le routeur évite ce cas)."));
  }

  getDeviceInfo() { return this.call('Shelly.GetDeviceInfo'); }
  getStatus() { return this.call('Shelly.GetStatus'); }
  setSwitch(id, on) { return this.call('Switch.Set', { id, on }); }
  toggle(id) { return this.call('Switch.Toggle', { id }); }
}

module.exports = { ShellyClient };
