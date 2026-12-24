'use strict';
// Table des routes : [méthode, chemin, action, options]. Toute route exige une session de la console, sauf « libre » (page de
// connexion) et « cle » (relevé d'une passerelle, reconnu par sa clé). L'action reçoit { corps, p, query, by, session, poste }
// et rend le corps de la réponse ; « c.cookie » pose un cookie.
const { champs } = require('../commun');

module.exports = ({ gestion, audit, comptes, usage }) => {
  const ouvrir = (c, r) => { c.cookie = r.cookie; return r.need2fa ? { need2fa: true, ticket: r.ticket } : { ok: true }; };
  const entrer = (c) => [c.poste.ip, c.poste.nom, c.poste.secure];
  const moi = (c) => ({
    configured: comptes.configured, firstRun: !comptes.configured && c.poste.local, lockedUntil: comptes.lockOf(c.poste.ip),
    user: c.session ? comptes.fiche(comptes.publicAccount(comptes.find(c.session.username))) : null
  });
  const fait = (message) => ({ message });
  const nombre = (v) => (/^\d{1,9}$/.test(v || '') ? Number(v) : undefined);

  return [
    // ---------- Connexion et compte personnel ----------
    ['GET', '/api/auth/me', moi, { libre: true }],
    ['POST', '/api/auth/setup', async (c) => ouvrir(c, await comptes.premier(champs(c.corps, ['name', 'username', 'password']), c.poste)), { libre: true }],
    ['POST', '/api/auth/login', async (c) => ouvrir(c, await comptes.login(champs(c.corps, ['username', 'password']), ...entrer(c))), { libre: true }],
    ['POST', '/api/auth/login2', async (c) => ouvrir(c, await comptes.login2(champs(c.corps, ['ticket', 'code']), ...entrer(c))), { libre: true }],
    ['POST', '/api/auth/logout', (c) => { c.cookie = comptes.close(c.session, c.poste.secure); return { ok: true }; }, { libre: true }],
    ['POST', '/api/auth/touch', () => ({ ok: true })],
    ['POST', '/api/auth/password', async (c) => { await comptes.changeOwn(c.session, champs(c.corps, ['current', 'password']), c.by.name); return fait('Mot de passe changé'); }],
    ['POST', '/api/auth/2fa/start', (c) => comptes.startEnroll(c.session, champs(c.corps, ['current']))],
    ['POST', '/api/auth/2fa/enable', (c) => ({ ...fait('Double authentification activée'), ...comptes.enableTotp(c.session, champs(c.corps, ['code']), c.by.name) })],
    ['POST', '/api/auth/2fa/disable', async (c) => { await comptes.disableTotp(c.session, champs(c.corps, ['current', 'code']), c.by.name); return fait('Double authentification désactivée'); }],
    ['POST', '/api/auth/2fa/codes', (c) => comptes.renewBackupCodes(c.session, champs(c.corps, ['current']), c.by.name)],

    // ---------- Comptes de la console ----------
    ['GET', '/api/comptes', () => ({ accounts: comptes.liste() })],
    ['POST', '/api/comptes', async (c) => { const account = await comptes.ajouter(champs(c.corps, ['name', 'username', 'password']), c.by); return { ...fait(`Compte de la console créé · ${account.name}`), account }; }, { statut: 201 }],
    ['DELETE', '/api/comptes/:u', (c) => { comptes.remove(c.p.u, c.by); return fait('Compte de la console supprimé'); }],
    ['POST', '/api/comptes/:u/mot-de-passe', async (c) => { await comptes.resetPassword(c.p.u, champs(c.corps, ['password']).password, c.by); return fait('Mot de passe réinitialisé'); }],
    ['DELETE', '/api/comptes/:u/2fa', (c) => { comptes.resetTotp(c.p.u, c.by); return fait('Double authentification retirée'); }],

    // ---------- Gestion ----------
    ['GET', '/api/etat', () => gestion.etat()],
    ['GET', '/api/clients', () => ({ clients: gestion.etat().clients })],
    ['POST', '/api/clients', (c) => gestion.creerClient(c.corps, c.by.name), { statut: 201 }],
    ['GET', '/api/clients/:id', (c) => ({ client: gestion.client(c.p.id) })],
    ['POST', '/api/clients/:id', (c) => gestion.modifierClient(c.p.id, c.corps, c.by.name)],
    ['POST', '/api/clients/:id/passerelles', (c) => gestion.raccorder(c.p.id, c.corps, c.by.name), { statut: 201 }],
    ['DELETE', '/api/clients/:id/passerelles/:pid', (c) => gestion.retirerPasserelle(c.p.id, c.p.pid, c.by.name)],
    ['GET', '/api/formules', () => ({ plans: gestion.etat().plans })],
    ['POST', '/api/formules/:id', (c) => gestion.configurer(c.p.id, c.corps, c.by.name)],
    ['GET', '/api/abonnements', () => ({ subscriptions: gestion.abonnements() })],
    ['POST', '/api/abonnements/:id', (c) => gestion.modifierClient(c.p.id, c.corps, c.by.name, ['plan', 'status', 'renew'])],
    ['GET', '/api/factures', () => ({ invoices: gestion.etat().invoices })],
    ['POST', '/api/factures', (c) => gestion.facturer(c.corps, c.by.name), { statut: 201 }],
    ['GET', '/api/factures/:ref', (c) => ({ invoice: gestion.facture(c.p.ref) })],
    ['GET', '/api/paiements', () => gestion.paiements()],
    ['POST', '/api/paiements', (c) => gestion.regler(c.corps, c.by.name), { statut: 201 }],
    ['GET', '/api/tickets', () => ({ tickets: gestion.etat().tickets })],
    ['POST', '/api/tickets', (c) => gestion.ouvrirTicket(c.corps, c.by.name), { statut: 201 }],
    ['POST', '/api/tickets/:num', (c) => gestion.avancerTicket(c.p.num, c.corps, c.by.name)],
    ['GET', '/api/infrastructure', () => ({ clients: gestion.infrastructure() })],
    ['GET', '/api/audit', (c) => audit.page(nombre(c.query.get('avant')), nombre(c.query.get('limite')))],

    // ---------- Relevé d'une passerelle ----------
    ['POST', '/api/usage', (c) => usage.recevoir(c.cle, c.corps, c.poste.ip), { cle: true, limite: 2048 }]
  ];
};
