'use strict';
// Règles commerciales de la console : formules, clients et abonnements, factures, règlements, tickets, passerelles raccordées.
// Chaque action rend { message, … }. Le message est montré à l'écran et inscrit au journal d'audit avec son auteur ; le
// journal y ajoute le détail (« journal ») : ce qui a changé, avec les valeurs d'avant et d'après.
const { erreur, jour, dateFr, montant, champs, texte, entier, date, courriel, parmi } = require('../commun');

const ETATS = ['Actif', 'Essai', 'Suspendu'];
const MODES = ['Virement', 'Mobile Money', 'Carte', 'Espèces'];
const SUITE = { Ouvert: 'En cours', 'En cours': 'Résolu', Résolu: 'Ouvert' }; // état suivant d'un ticket
const PASSERELLES = 50; // par client
const reference = (n) => `FAC-${String(n).padStart(4, '0')}`;
const prete = (f) => f.price !== null && f.sites !== null && f.devices !== null;
const etatFacture = (f, aujourdhui) => (f.paid ? 'Payée' : f.due < aujourdhui ? 'En retard' : 'En attente');
const trouver = (liste, champ, valeur, message) => {
  const x = liste.find((e) => e[champ] === valeur);
  if (!x) throw erreur(404, message);
  return x;
};
const clientDe = (d, id) => trouver(d.clients, 'id', id, 'Client inconnu.');
const formuleDe = (d, id) => trouver(d.formules, 'id', id, 'Formule inconnue.');
const decrire = (f) => `${montant(f.price)} par mois, sites ${f.sites}, équipements ${f.devices}`;
const somme = (liste, f) => liste.reduce((n, x) => n + f(x), 0);

class Gestion {
  constructor({ registre, usage, audit, horloge = Date.now }) { Object.assign(this, { registre, usage, audit, horloge }); }

  agir(auteur, action) {
    const { journal, ...r } = this.registre.modifier((d) => action(d, jour(this.horloge())));
    this.audit.ajouter([r.message, journal].filter(Boolean).join(' · '), auteur);
    return r;
  }
  parc(d, id) { return this.usage.totaux(d.passerelles.filter((p) => p.client === id).map((p) => this.usage.vue(p))); }

  // ---------- Lecture ----------
  // Tout ce que montrent les écrans, sauf le journal d'audit (lu par pages)
  etat() {
    const d = this.registre.donnees, today = jour(this.horloge());
    const clients = d.clients.map((c) => this.vueClient(d, c)), factures = d.factures.map((f) => this.vueFacture(f, today));
    const actifs = d.clients.filter((c) => c.status === 'Actif'), dues = factures.filter((f) => !f.paid);
    return {
      today, clients, invoices: factures,
      plans: d.formules.map((f) => ({ ...f, ready: prete(f), clients: d.clients.filter((c) => c.plan === f.id).length })),
      tickets: d.tickets.map((t) => this.vueTicket(t)),
      summary: {
        clients: clients.length, active: actifs.length, mrr: somme(actifs, (c) => formuleDe(d, c.plan).price),
        due: somme(dues, (f) => f.amount), late: dues.filter((f) => f.state === 'En retard').length, received: somme(factures.filter((f) => f.paid), (f) => f.amount),
        online: somme(clients, (c) => c.online), offline: somme(clients, (c) => c.offline), tickets: d.tickets.filter((t) => t.state !== 'Résolu').length,
        byPlan: d.formules.map((f) => ({ id: f.id, name: f.name, active: actifs.filter((c) => c.plan === f.id).length }))
      }
    };
  }
  client(id) { return this.vueClient(this.registre.donnees, clientDe(this.registre.donnees, id)); }
  vueClient(d, c) {
    const gateways = d.passerelles.filter((p) => p.client === c.id).map((p) => this.usage.vue(p));
    return { id: c.id, name: c.name, email: c.email, plan: c.plan, status: c.status, renew: c.renew, ...this.usage.totaux(gateways), gateways };
  }
  vueFacture(f, today = jour(this.horloge())) {
    return { ref: reference(f.num), client: f.client, plan: f.plan, amount: f.amount, issued: f.issued, due: f.due, paid: f.paid, method: f.method, state: etatFacture(f, today) };
  }
  vueTicket(t) { return { num: t.num, client: t.client, title: t.title, state: t.state, next: SUITE[t.state] }; }
  abonnements() {
    const d = this.registre.donnees;
    return d.clients.map((c) => { const f = formuleDe(d, c.plan); return { client: c.id, name: c.name, plan: c.plan, price: f.price, status: c.status, renew: c.renew }; });
  }
  infrastructure() {
    const d = this.registre.donnees;
    return d.clients.map((c) => {
      const v = this.vueClient(d, c), quota = formuleDe(d, c.plan).devices;
      return { client: c.id, name: c.name, online: v.online, offline: v.offline, sites: v.sites, devices: v.devices, quota, usedPct: Math.round((100 * v.devices) / quota), gateways: v.gateways };
    });
  }

  // ---------- Formules ----------
  configurer(id, corps, auteur) {
    const { price, sites, devices } = champs(corps, ['price', 'sites', 'devices']);
    const neuve = { price: entier(price, 'Tarif mensuel'), sites: entier(sites, 'Sites inclus'), devices: entier(devices, 'Équipements inclus') };
    return this.agir(auteur, (d) => {
      const f = formuleDe(d, id);
      // Seule une baisse est refusée : un client déjà au-dessus de son quota ne doit pas empêcher de changer le prix
      const depasse = d.clients.filter((c) => c.plan === id).find((c) => {
        const p = this.parc(d, c.id);
        return (neuve.sites < f.sites && p.sites > neuve.sites) || (neuve.devices < f.devices && p.devices > neuve.devices);
      });
      if (depasse) throw erreur(409, `Un client dépasse ces quotas : ${depasse.name}.`);
      const avant = prete(f) ? `${decrire(f)} → ` : '';
      Object.assign(f, neuve);
      return { message: `Offre mise à jour · ${f.name}`, journal: avant + decrire(f), plan: { ...f, ready: true } };
    });
  }

  // ---------- Clients et abonnements ----------
  verifierClient(d, c, v) {
    if (v.name !== undefined) v.name = texte(v.name, 'Indiquez un nom.');
    if (v.email !== undefined) v.email = courriel(v.email);
    if (v.status !== undefined) parmi(v.status, ETATS, 'Abonnement : Actif, Essai ou Suspendu.');
    if (v.renew !== undefined) date(v.renew, 'Prochaine échéance');
    // Quotas contrôlés quand la formule change : un client au-dessus de son quota reste modifiable, et peut être suspendu
    if (v.plan !== undefined && v.plan !== c?.plan) {
      const f = formuleDe(d, v.plan), p = c ? this.parc(d, c.id) : { sites: 0, devices: 0 };
      if (!prete(f)) throw erreur(409, `La formule ${f.name} n’est pas configurée : fixez son prix et ses quotas dans Offres et quotas.`);
      if (p.sites > f.sites || p.devices > f.devices) throw erreur(409, 'Les usages dépassent les quotas de cette offre.');
    }
    return v;
  }
  creerClient(corps, auteur) {
    const v = { email: '', ...champs(corps, ['name', 'email', 'plan', 'status', 'renew']) };
    for (const [k, message] of [['name', 'Indiquez un nom.'], ['plan', 'Choisissez une formule.'], ['status', 'Choisissez un abonnement.'], ['renew', 'Indiquez la prochaine échéance.']]) if (v[k] === undefined) throw erreur(400, message);
    return this.agir(auteur, (d) => {
      const { name, email, plan, status, renew } = this.verifierClient(d, null, v);
      const c = { id: `c${++d.seq.client}`, name, email, plan, status, renew, createdAt: this.horloge() };
      d.clients.push(c);
      return { message: `Client créé · ${c.name} · ${c.status}`, journal: `formule ${formuleDe(d, plan).name}, échéance ${dateFr(renew)}`, client: this.vueClient(d, c) };
    });
  }
  // « permis » : la fiche du client accepte tous les champs, la route des abonnements seulement les siens
  modifierClient(id, corps, auteur, permis = ['name', 'email', 'plan', 'status', 'renew']) {
    const v = { ...champs(corps, permis) };
    if (!Object.keys(v).length) throw erreur(400, 'Aucun changement demandé.');
    return this.agir(auteur, (d) => {
      const c = clientDe(d, id), avant = { ...c };
      Object.assign(c, this.verifierClient(d, c, v));
      const change = (k, nom, dire = (x) => x) => (c[k] === avant[k] ? '' : `${nom} ${dire(avant[k])} → ${dire(c[k])}`);
      const journal = [change('name', 'nom'), c.email === avant.email ? '' : 'e-mail', change('plan', 'formule', (x) => formuleDe(d, x).name), change('status', 'abonnement'), change('renew', 'échéance', dateFr)];
      return { message: `Compte modifié · ${c.name} · ${c.status}`, journal: journal.filter(Boolean).join(', '), client: this.vueClient(d, c) };
    });
  }

  // ---------- Factures et règlements ----------
  // Une mensualité, au prix du jour : montant et nom de la formule ne changent plus ensuite.
  facturer(corps, auteur) {
    const { client, due } = champs(corps, ['client', 'due']);
    date(due, 'Échéance');
    return this.agir(auteur, (d, today) => {
      const c = clientDe(d, client), f = formuleDe(d, c.plan);
      if (c.status !== 'Actif') throw erreur(409, 'Cet abonnement est en essai ou suspendu.');
      if (due < today) throw erreur(400, 'Échéance antérieure à la date d’émission.');
      if (d.factures.some((x) => x.client === c.id && x.issued === today)) throw erreur(409, 'Une facture a déjà été créée aujourd’hui pour ce client.');
      const x = { num: ++d.seq.facture, client: c.id, plan: f.name, amount: f.price, issued: today, due, paid: null, method: null };
      d.factures.push(x);
      return { message: `${reference(x.num)} créée · ${c.name}`, journal: `${f.name}, ${montant(x.amount)}, échéance ${dateFr(due)}`, invoice: this.vueFacture(x) };
    });
  }
  facture(ref) {
    const x = this.registre.donnees.factures.find((f) => reference(f.num) === ref);
    if (!x) throw erreur(404, 'Facture inconnue.');
    return this.vueFacture(x);
  }
  // Règlement constaté par l'éditeur, saisi à la main : aucun service de paiement n'est appelé
  regler(corps, auteur) {
    const { invoice, method } = champs(corps, ['invoice', 'method']);
    parmi(method, MODES, 'Mode de règlement : Virement, Mobile Money, Carte ou Espèces.');
    return this.agir(auteur, (d, today) => {
      const x = d.factures.find((f) => reference(f.num) === invoice);
      if (!x) throw erreur(404, 'Facture inconnue.');
      if (x.paid) throw erreur(409, 'Le paiement de cette facture est déjà enregistré.');
      Object.assign(x, { paid: today, method });
      return { message: `${reference(x.num)} réglée · ${montant(x.amount)}`, journal: method, invoice: this.vueFacture(x) };
    });
  }
  // Les plus récents d'abord
  paiements() {
    const payees = this.registre.donnees.factures.filter((f) => f.paid).sort((a, b) => b.paid.localeCompare(a.paid)).map((f) => this.vueFacture(f));
    return { payments: payees, total: somme(payees, (f) => f.amount) };
  }

  // ---------- Tickets ----------
  ouvrirTicket(corps, auteur) {
    const { client, title } = champs(corps, ['client', 'title']), objet = texte(title, 'Indiquez un objet.');
    return this.agir(auteur, (d) => {
      const c = clientDe(d, client), t = { num: ++d.seq.ticket, client: c.id, title: objet, state: 'Ouvert', createdAt: this.horloge() };
      d.tickets.push(t);
      return { message: `Ticket #${t.num} ouvert`, journal: `${c.name} : ${objet}`, ticket: this.vueTicket(t) };
    });
  }
  // L'état voulu est donné par l'écran : deux clics, ou deux personnes, n'avancent pas le ticket de deux étapes
  avancerTicket(num, corps, auteur) {
    const { state } = champs(corps, ['state']);
    parmi(state, Object.keys(SUITE), 'État : Ouvert, En cours ou Résolu.');
    return this.agir(auteur, (d) => {
      const t = trouver(d.tickets, 'num', Number(num), 'Ticket inconnu.');
      if (SUITE[t.state] !== state) throw erreur(409, `Ce ticket est « ${t.state} » : il ne peut passer qu’à « ${SUITE[t.state]} ».`);
      t.state = state;
      return { message: `Ticket #${t.num} · ${t.state}`, ticket: this.vueTicket(t) };
    });
  }

  // ---------- Passerelles d'un client ----------
  // La clé n'est rendue qu'ici, une seule fois
  raccorder(id, corps, auteur) {
    const nom = texte(champs(corps, ['name']).name, 'Indiquez le nom de la passerelle.', 60);
    const { cle, hash } = this.usage.creerCle();
    return this.agir(auteur, (d) => {
      const c = clientDe(d, id), siennes = d.passerelles.filter((p) => p.client === c.id);
      if (siennes.length >= PASSERELLES) throw erreur(409, `${PASSERELLES} passerelles au plus par client.`);
      if (siennes.some((p) => p.name.toLowerCase() === nom.toLowerCase())) throw erreur(409, `Ce client a déjà une passerelle « ${nom} ».`);
      const p = { id: `p${++d.seq.passerelle}`, client: c.id, name: nom, keyHash: hash, createdAt: this.horloge() };
      d.passerelles.push(p);
      return { message: `Clé d’usage créée · ${c.name} · ${p.name}`, gateway: this.usage.vue(p), key: cle };
    });
  }
  retirerPasserelle(id, pid, auteur) {
    const r = this.agir(auteur, (d) => {
      const c = clientDe(d, id), p = d.passerelles.find((x) => x.id === pid && x.client === c.id);
      if (!p) throw erreur(404, 'Passerelle inconnue.');
      d.passerelles = d.passerelles.filter((x) => x !== p);
      return { message: `Passerelle retirée · ${c.name} · ${p.name}` };
    });
    this.usage.oublier(pid);
    return r;
  }
}

module.exports = { Gestion, ETATS, MODES, SUITE, reference };
