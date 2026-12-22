// État partagé entre les formulaires de la page de connexion
import { nextTick, reactive } from 'vue';

export const etat = reactive({ vue: '', note: '', alerte: false, me: null });

// Venue de la supervision (connexion exigée depuis ce poste) : retour à la supervision après la connexion
export const retour = () => (new URLSearchParams(location.search).get('retour') === 'supervision' ? '/' : '/admin/');
export const parCode = () => etat.me?.firstRun === 'code';

export async function appel(route, corps) {
  const res = await fetch(`/api/auth/${route}`, {
    method: corps ? 'POST' : 'GET', credentials: 'same-origin',
    headers: corps ? { 'Content-Type': 'application/json' } : {}, body: corps ? JSON.stringify(corps) : undefined
  });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(b.error || `Erreur ${res.status}`), { status: res.status });
  return b;
}
export function montrer(vue) {
  etat.vue = vue;
  nextTick(() => {
    const premier = [...document.querySelectorAll(`#f-${vue} input`)].find((i) => !i.closest('[hidden]') && !i.value && i.type !== 'checkbox');
    if (premier) setTimeout(() => premier.focus(), 30);
  });
}
export function noter(texte, alerte = false) { etat.note = texte; etat.alerte = alerte; }
