// Échanges avec la passerelle, pour la supervision (/) et l'espace client (/admin/).
// La supervision demande toujours la vue réduite (ni nom, ni auteur, ni adresse), même quand le poste a une session ouverte.
import { toast } from '../ui/message.js';

export const SUPERVISION = document.documentElement.dataset.app !== 'admin';
export const EN_LIGNE = document.documentElement.hasAttribute('data-hosted'); // passerelle sur un serveur loué : pas de réseau local
export const enc = encodeURIComponent;

// Session expirée (401) : la suite dépend de l'application (session.js)
const perte = { faire: null };
export const siSessionPerdue = (f) => { perte.faire = f; };

const erreur = (statut, corps) => Object.assign(new Error(corps?.error || `Erreur ${statut}`), { status: statut, reason: corps?.reason, conflict: Boolean(corps?.conflict), restricted: Boolean(corps?.restricted) });

export async function api(chemin, opts = {}) {
  if (SUPERVISION && (!opts.method || opts.method === 'GET')) chemin += `${chemin.includes('?') ? '&' : '?'}vue=supervision`;
  let res;
  try { res = await fetch(`/api${chemin}`, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts }); }
  catch (e) { throw Object.assign(new Error(e?.name === 'TimeoutError' ? SANS_REPONSE : 'La passerelle ne répond pas'), { status: 0 }); }
  if (res.status === 401) perte.faire?.();
  const corps = await res.json().catch(() => null);
  if (!res.ok) throw erreur(res.status, corps);
  if (corps === null) throw new Error('Réponse incomplète de la passerelle'); // coupée en route : jamais prise pour des données
  return corps;
}
// Fichier lu en mémoire (modèle 3D) ; signal : abandonné dès que l'écran change
export async function lireOctets(chemin, signal) {
  let res;
  try { res = await fetch(`/api${chemin}`, { credentials: 'same-origin', signal }); } catch (e) { if (e.name === 'AbortError') throw e; throw Object.assign(new Error('La passerelle ne répond pas'), { status: 0 }); }
  if (res.status === 401) perte.faire?.();
  if (!res.ok) throw erreur(res.status, await res.json().catch(() => null));
  return res.arrayBuffer();
}
// Commande d'un appareil : attente bornée, jamais renvoyée. Sans réponse, elle a pu partir : l'écran le dit et relit l'état.
const SANS_REPONSE = 'Pas de confirmation reçue. La commande a pu être exécutée : vérifiez l’état avant de recommencer';
export const commander = (chemin, corps) => api(chemin, { method: 'POST', body: JSON.stringify(corps ?? {}), signal: AbortSignal.timeout?.(25000) });
export const post = (chemin, corps) => api(chemin, { method: 'POST', body: JSON.stringify(corps ?? {}) });
export const del = (chemin, corps) => api(chemin, { method: 'DELETE', body: corps === undefined ? undefined : JSON.stringify(corps) });

// Fichier d'une réponse, enregistré sous le nom donné par la passerelle
export async function enregistrer(res, defaut) {
  const nom = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || defaut;
  const href = URL.createObjectURL(await res.blob()), a = document.createElement('a');
  a.href = href; a.download = nom; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
  return nom;
}
// Téléchargement ; corps : envoi en POST (exports du contrôle d'accès et du pointage)
export async function telecharger(chemin, { corps, defaut = 'yaxaanaal-export' } = {}) {
  const res = await fetch(`/api${chemin}`, { credentials: 'same-origin', ...(corps !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }) });
  if (res.status === 401) perte.faire?.();
  if (!res.ok) throw erreur(res.status, await res.json().catch(() => null));
  toast(`Fichier téléchargé : ${await enregistrer(res, defaut)}`);
}
// Copie dans le presse-papiers ; rend le texte à afficher sur le bouton
export async function copier(texte, fait = 'Copié') {
  try { await navigator.clipboard.writeText(texte); return fait; } catch { return 'Copie impossible : recopiez à la main'; }
}
