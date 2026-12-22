'use strict';
// Stockage S3 (MinIO ici) : PUT, GET, DELETE en adresse « chemin », signature AWS version 4, sans dépendance.
const crypto = require('crypto');
const http = require('http');
const https = require('https');

const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const hmac = (k, x) => crypto.createHmac('sha256', k).update(x).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

class S3 {
  constructor({ endpoint, bucket, region = 'us-east-1', accessKey, secretKey }) {
    Object.assign(this, { url: new URL(endpoint), bucket, region, accessKey, secretKey });
  }
  requete(method, key = '', body = Buffer.alloc(0)) {
    const chemin = `/${this.bucket}${key ? `/${key.split('/').map(enc).join('/')}` : ''}`;
    const date = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), jour = date.slice(0, 8);
    const headers = { host: this.url.host, 'x-amz-content-sha256': sha(body), 'x-amz-date': date };
    const signes = Object.keys(headers).sort();
    const canon = [method, chemin, '', ...signes.map((h) => `${h}:${headers[h]}`), '', signes.join(';'), headers['x-amz-content-sha256']].join('\n');
    const portee = `${jour}/${this.region}/s3/aws4_request`;
    const cle = hmac(hmac(hmac(hmac(`AWS4${this.secretKey}`, jour), this.region), 's3'), 'aws4_request');
    const signature = hmac(cle, ['AWS4-HMAC-SHA256', date, portee, sha(canon)].join('\n')).toString('hex');
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${portee}, SignedHeaders=${signes.join(';')}, Signature=${signature}`;
    headers['content-length'] = body.length;
    return new Promise((ok, ko) => {
      const lib = this.url.protocol === 'https:' ? https : http;
      const req = lib.request({ hostname: this.url.hostname, port: this.url.port, method, path: chemin, headers, timeout: 15000 }, (res) => {
        const morceaux = [];
        res.on('data', (c) => morceaux.push(c));
        res.on('end', () => ok({ code: res.statusCode, corps: Buffer.concat(morceaux) }));
      });
      req.on('timeout', () => req.destroy(new Error('Stockage S3 : délai dépassé')));
      req.on('error', ko);
      req.end(body);
    });
  }
  async exiger(method, key, body, admis = [200, 204]) {
    const r = await this.requete(method, key, body);
    if (!admis.includes(r.code)) throw new Error(`Stockage S3 : ${method} refusé (${r.code})`);
    return r.corps;
  }
  creerCompartiment() { return this.exiger('PUT', '', undefined, [200, 409]); }
  ecrire(key, data) { return this.exiger('PUT', key, data); }
  lire(key) { return this.exiger('GET', key); }
  supprimer(key) { return this.exiger('DELETE', key, undefined, [200, 204, 404]); }
}

module.exports = { S3 };
