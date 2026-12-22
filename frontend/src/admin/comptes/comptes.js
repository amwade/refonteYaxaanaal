// Comptes du back-office : liste (administrateur), « Mon compte », déconnexion
import { reactive } from 'vue';
import { toast } from '../../commun/session.js';
import { api, post, sessionLost } from '../api.js';
import { openModal } from '../ui.js';

export const CPT = reactive({ accounts: [], roles: [], siteNames: [], policy: null, mailReady: false, me: null, codes: null, apresCodes: null });
export const cptDate = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const cptUntil = (ts) => new Date(ts).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export async function loadAccounts() {
  try {
    const r = await api('/auth/accounts');
    Object.assign(CPT, { accounts: r.accounts, roles: r.roles, siteNames: r.sites || [], policy: r.policy, mailReady: r.mail });
  } catch (e) { if (e.status !== 401) toast(e.message); }
}
export async function openMe() {
  try { CPT.me = (await api('/auth/me')).user; } catch (e) { toast(e.message); return; }
  openModal('me');
}
export function montrerCodes(codes, apres) {
  CPT.codes = codes; CPT.apresCodes = apres;
  openModal('2fa-codes');
}
export async function logout() {
  await post('/auth/logout').catch(() => {});
  sessionLost.done = true;
  location.href = '/connexion?sortie=1';
}
