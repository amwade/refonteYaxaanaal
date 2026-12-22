// Échanges du back-office avec la passerelle : une session expirée (401) renvoie vers la page de connexion.
import { toast } from '../commun/session.js';

export const API = '/api';
export const enc = encodeURIComponent;

export function sessionLost() {
  if (sessionLost.done) return;
  sessionLost.done = true;
  location.href = '/connexion?expire=1';
}
export async function api(path, opts = {}) {
  const res = await fetch(API + path, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts });
  if (res.status === 401) sessionLost();
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(body?.error || `Erreur ${res.status}`), { status: res.status, reason: body?.reason });
  if (body === null) throw new Error('Réponse incomplète de la passerelle'); // coupée en route : jamais prise pour des données
  return body;
}
export const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
export const del = (path, body) => api(path, { method: 'DELETE', body: body === undefined ? undefined : JSON.stringify(body) });

// Enregistre le fichier d'une réponse sous le nom donné par la passerelle
export async function saveFile(res, defaut) {
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || defaut;
  const href = URL.createObjectURL(await res.blob()), a = document.createElement('a');
  a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
  return name;
}
export async function download(url) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (res.status === 401) { sessionLost(); return; }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
  toast(`Fichier téléchargé : ${await saveFile(res, 'yaxaanaal-export')}`);
}
// Copie dans le presse-papiers ; renvoie le libellé à afficher sur le bouton
export async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); return done; } catch { return 'Copie impossible : recopiez à la main'; }
}
