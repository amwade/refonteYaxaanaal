// Parcours des pages de connexion et du certificat, rejoués sur la page construite et comparés au relevé fait sur l'ancienne page
// (seules-attendu.json) : mêmes demandes, mêmes redirections, mêmes étapes, mêmes champs.
const me = (o = {}) => [200, { configured: true, reset: true, lan: true, user: null, ...o }];
const ok = [200, { ok: true }];
const erreur = (code, texte) => [code, { error: texte }];
const api = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v[0]) || v[0] === 'coupé' ? v : [v]]));
const identite = ['saisir', '#f-login', { username: ' awa ', password: 'secret-essai' }];
const compte = { name: ' Awa Ndiaye ', username: ' Awa.N ', password: 'motdepasse1', password2: 'motdepasse1', email: ' awa@exemple.sn ' };

export const CONNEXION = {
  'connexion réussie': { api: api({ 'api/auth/me': me(), 'api/auth/login': [200, { user: {} }] }), gestes: [identite, ['envoyer', '#f-login']] },
  'retour à la supervision': { search: '?retour=supervision', api: api({ 'api/auth/me': me({ lan: false }), 'api/auth/login': [200, { user: {} }] }), gestes: [identite, ['envoyer', '#f-login']] },
  'mot de passe refusé': { api: api({ 'api/auth/me': me(), 'api/auth/login': erreur(401, 'Identifiant ou mot de passe incorrect') }), gestes: [identite, ['envoyer', '#f-login']] },
  'sans messagerie, poste bloqué': { api: api({ 'api/auth/me': me({ reset: false, lockedUntil: 1797000000000 }) }) },
  'session expirée': { search: '?expire=1', api: api({ 'api/auth/me': me() }) },
  déconnecté: { search: '?sortie=1', api: api({ 'api/auth/me': me() }) },
  'sauvegarde restaurée': { search: '?restauree=1', api: api({ 'api/auth/me': me() }) },
  'déjà connecté': { api: api({ 'api/auth/me': me({ user: { name: 'A' } }) }) },
  'passerelle injoignable': { api: {} },
  'double authentification : code refusé puis accepté': { api: api({ 'api/auth/me': me(), 'api/auth/login': [200, { need2fa: true, ticket: 'T1' }], 'api/auth/login2': [erreur(403, 'Code incorrect'), [200, { user: {} }]] }),
    gestes: [identite, ['envoyer', '#f-login'], ['saisir', '#f-2fa', { code: ' 123456 ' }], ['envoyer', '#f-2fa'], ['saisir', '#f-2fa', { code: '654321' }], ['envoyer', '#f-2fa']] },
  'double authentification : ticket expiré': { api: api({ 'api/auth/me': me(), 'api/auth/login': [200, { need2fa: true, ticket: 'T1' }], 'api/auth/login2': erreur(401, 'Recommencez la connexion') }),
    gestes: [identite, ['envoyer', '#f-login'], ['saisir', '#f-2fa', { code: '123456' }], ['envoyer', '#f-2fa']] },
  'double authentification : revenir': { api: api({ 'api/auth/me': me(), 'api/auth/login': [200, { need2fa: true, ticket: 'T1' }] }), gestes: [identite, ['envoyer', '#f-login'], ['cliquer', '#f-2fa [data-to-login]']] },
  'activation imposée et codes de secours': { api: api({ 'api/auth/me': me(), 'api/auth/login': [200, { user: { mustEnroll: true } }],
    'api/auth/2fa/start': [200, { qr: '<svg viewBox="0 0 1 1"><path d="M0 0h1v1H0z"></path></svg>', secret: 'ABCD EFGH', uri: 'otpauth://totp/x' }], 'api/auth/2fa/enable': [200, { codes: ['AAAAA-BBBBB', 'CCCCC-DDDDD'] }] }),
    gestes: [identite, ['envoyer', '#f-login'], ['saisir', '#f-enroll', { code: '123 456' }], ['envoyer', '#f-enroll'], ['cliquer', '#codes-copy'], ['cliquer', '#codes-noted'], ['cliquer', '#codes-done']] },
  'activation : se déconnecter': { api: api({ 'api/auth/me': me({ user: { mustEnroll: true } }), 'api/auth/2fa/start': [200, { qr: '', secret: 'ABCD', uri: 'otpauth://totp/x' }], 'api/auth/logout': ok }), gestes: [['cliquer', '#enroll-out']] },
  'mot de passe oublié jusqu’au nouveau': { api: api({ 'api/auth/me': me(), 'api/auth/forgot': ok, 'api/auth/reset': [erreur(403, 'Code incorrect'), [200, { totp: true }]] }),
    gestes: [['saisir', '#f-login', { username: 'awa' }], ['cliquer', '#to-forgot'], ['envoyer', '#f-forgot'],
      ['saisir', '#f-reset', { code: 'ABCDE', password: 'nouveaumdp1', password2: 'différent1' }], ['envoyer', '#f-reset'],
      ['saisir', '#f-reset', { password2: 'nouveaumdp1' }], ['envoyer', '#f-reset'],
      ['saisir', '#f-reset', { code: 'FGHJK', password: 'nouveaumdp1', password2: 'nouveaumdp1' }], ['envoyer', '#f-reset']] },
  'code déjà reçu, adresse e-mail, retour': { api: api({ 'api/auth/me': me() }), gestes: [['cliquer', '#to-forgot'], ['saisir', '#f-forgot', { login: ' a@b.sn ' }], ['cliquer', '#to-reset'], ['cliquer', '#f-reset [data-to-login]']] },
  'premier compte sur le PC': { api: api({ 'api/auth/me': me({ configured: false, firstRun: 'local' }), 'api/auth/setup': ok }),
    gestes: [['saisir', '#f-setup', { ...compte, password2: 'autre-chose' }], ['envoyer', '#f-setup'], ['saisir', '#f-setup', compte], ['envoyer', '#f-setup']] },
  'premier compte avec code : code refusé, puis autre erreur': { api: api({ 'api/auth/me': me({ configured: false, firstRun: 'code' }), 'api/auth/setup': [erreur(403, 'Code de mise en service incorrect'), erreur(409, 'Adresse déjà utilisée')] }),
    gestes: [['saisir', '#f-setup', { ...compte, code: 'AAAA' }], ['envoyer', '#f-setup'], ['envoyer', '#f-setup']] },
  'aucun compte, poste extérieur': { port: '', api: api({ 'api/auth/me': me({ configured: false, firstRun: null }) }) },
  'restauration au premier démarrage': { api: api({ 'api/auth/me': [me({ configured: false, firstRun: 'code' }), me()],
    'api/backup/inspect': [erreur(403, 'Phrase incorrecte'), [200, { token: 'J1', summary: { createdAt: 1796000000000, reason: 'auto', site: 'Site <essai>', devices: 1, cameras: 2, alarms: 0, terminals: 1, people: 1200, accounts: 3 } }]], 'api/backup/restore': [202, { supervised: false }] }),
    gestes: [['saisir', '#f-setup', { code: 'ABCD-EFGH' }], ['cliquer', '#to-restore'], ['envoyer', '#f-restore'], ['fichier', '#f-restore [name=file]'], ['saisir', '#f-restore', { phrase: 'fausse' }], ['envoyer', '#f-restore'],
      ['saisir', '#f-restore', { phrase: 'phrase d’essai' }], ['envoyer', '#f-restore'], ['envoyer', '#f-restore'], ['attendre', 1700]] },
  'restauration : revenir au nouveau compte': { api: api({ 'api/auth/me': me({ configured: false, firstRun: 'local' }) }), gestes: [['cliquer', '#to-restore'], ['cliquer', '#to-setup']] }
};

const info = (o) => ({ 'certificat/info.json': [[200, o]] });
const autorite = { enabled: true, mode: 'local', port: 3443, ca: { name: 'Yaxaanaal - autorité locale', validTo: 2100000000000, fingerprint: 'AB:CD' } };
export const CERTIFICAT = {
  'autorité locale, en HTTP': { api: info(autorite) }, 'autorité locale, en HTTPS': { protocol: 'https:', api: info(autorite) },
  'certificat fourni': { api: info({ enabled: true, mode: 'custom', port: 3443 }) }, 'HTTPS coupé': { api: info({ enabled: false }) }, 'passerelle injoignable': { api: {} }
};
