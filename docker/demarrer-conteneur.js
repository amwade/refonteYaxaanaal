// Premier démarrage du conteneur : crée la configuration d'un serveur en ligne et le réglage de la base, puis lance la passerelle.
'use strict';
const fs = require('fs');
const path = require('path');

const config = process.env.YAX_CONFIG;
const stockage = path.join(path.dirname(config), 'stockage.json');
const adresse = process.env.YAX_ADRESSE || '';
const port = Number(process.env.PORT), https = Number(process.env.HTTPS_PORT);

if (!fs.existsSync(config)) {
  const c = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'backend', 'config.exemple.json'), 'utf8'));
  Object.assign(c, { hosted: true, port, dataDir: 'data', https: { ...c.https, port: https, addresses: adresse ? [adresse] : [] } });
  fs.writeFileSync(config, JSON.stringify(c, null, 2), { mode: 0o600 });
}
if (!fs.existsSync(stockage)) {
  fs.writeFileSync(stockage, JSON.stringify({
    postgres: { host: '127.0.0.1', port: Number(process.env.YAX_PG_PORT), database: 'yaxaanaal', user: 'yaxaanaal_app', passwordFile: '/run/secrets/postgres' },
    s3: { endpoint: `http://127.0.0.1:${process.env.YAX_S3_PORT}`, bucket: 'yaxaanaal', accessKeyFile: '/run/secrets/minio_utilisateur', secretKeyFile: '/run/secrets/minio_motdepasse' },
  }, null, 2), { mode: 0o600 });
}
require('../server.js');
