// Session du poste sur la supervision : droits du compte, lectures en vue réduite, message en bas de l'écran.
import { reactive } from 'vue';

export const session = reactive({ control: false, me: null, known: false });
export const can = (cap) => Boolean(session.me?.can?.[cap]);
export function setRole(user) {
  if (user?.role) document.documentElement.dataset.role = user.role; else delete document.documentElement.dataset.role;
}

// La supervision demande toujours sa vue réduite (ni nom, ni auteur), même quand le poste a une session ouverte
export async function api(path, opts = {}) {
  if (!opts.method || opts.method === 'GET') path += `${path.includes('?') ? '&' : '?'}vue=supervision`;
  const res = await fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `Erreur ${res.status}`), { status: res.status, reason: body.reason });
  return body;
}
export const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });

export const message = reactive({ texte: '', visible: false });
let efface = null;
export function toast(texte) {
  message.texte = texte; message.visible = true;
  clearTimeout(efface); efface = setTimeout(() => (message.visible = false), 4000);
}

// Une action de l'utilisateur prolonge la session, au plus une fois par minute ; le rafraîchissement automatique, non
export function suivreActivite() {
  let dernier = Date.now();
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => {
    if (!session.control || Date.now() - dernier < 60000) return;
    dernier = Date.now();
    post('/auth/touch').catch(() => {});
  }, { capture: true, passive: true }));
}
