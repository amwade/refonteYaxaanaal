// Second site de la passerelle et compte limité à ce site, pour les essais d'API. retirer() remet le banc en l'état.
import { B, call } from '../api/outils.mjs';

const alea = () => Math.random().toString(36).slice(2, 8);

export async function siteLimite(admin, { role = 'manager', appareils = [] } = {}) {
  const nom = `Annexe ${alea()}`, site = (await call(admin, 'POST', '/local-sites', { name: nom, hours: 'same' })).body?.added;
  if (!site) throw new Error('second site non créé');
  if (appareils.length) await call(admin, 'POST', `/local-sites/${site}/attach`, { ids: appareils });
  const compte = { username: `limite.${alea()}`, name: 'Compte limité', password: `Banc-${alea()}-${alea()}-A1` };
  await call(admin, 'POST', '/auth/accounts', { ...compte, role });
  await call(admin, 'POST', `/auth/accounts/${compte.username}/sites`, { sites: [`local:${site}`] });
  const r = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B }, body: JSON.stringify({ username: compte.username, password: compte.password }) });
  if (!r.ok) throw new Error(`connexion du compte limité refusée (${r.status})`);
  return { site, nom, username: compte.username, cookie: r.headers.get('set-cookie').split(';')[0],
    async retirer() {
      await call(admin, 'DELETE', `/auth/accounts/${compte.username}`);
      if (appareils.length) await call(admin, 'POST', '/local-sites/principal/attach', { ids: appareils });
      return (await call(admin, 'DELETE', `/local-sites/${site}`)).status === 200;
    } };
}
