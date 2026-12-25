// Session du poste, niveau (Supervision, Opérateur, Gestionnaire, Administrateur) et droits. Le serveur vérifie tout de son côté :
// ces valeurs ne servent qu'à ne pas montrer une commande qui serait refusée.
import { computed, reactive } from 'vue';
import { SUPERVISION, api, post, siSessionPerdue } from './api.js';
import { toast } from '../ui/message.js';

export const NIVEAUX = ['Supervision', 'Opérateur', 'Gestionnaire', 'Administrateur'];
export const session = reactive({ me: null, connue: false });

// Supervision : 0 sans session, 1 avec (alertes et journal ; aucune commande, vue toujours réduite). Espace client : selon le rôle.
export const niveau = computed(() => {
  if (!session.me) return 0;
  return SUPERVISION ? 1 : { operator: 1, manager: 2, admin: 3 }[session.me.role] || 1;
});
// Libellé du bouton de profil : sur la supervision, les droits sont ceux d'un opérateur au plus, mais le rôle affiché est celui du compte
export const libelleProfil = computed(() => NIVEAUX[session.me ? { operator: 1, manager: 2, admin: 3 }[session.me.role] || 1 : 0]);
export const droits = {
  get operer() { return niveau.value >= 1; },
  get commander() { return !SUPERVISION && niveau.value >= 1; }, // équipements, sorties et portes : jamais depuis la supervision
  get gerer() { return niveau.value >= 2; },
  get administrer() { return niveau.value >= 3; }
};
// Droit du compte, sans tenir compte de l'application (lien de la supervision vers l'espace client)
export const compteGere = computed(() => Boolean(session.me?.can?.manage));

const sites = computed(() => (Array.isArray(session.me?.sites) ? session.me.sites.map(String) : null));
// Compte limité à certains sites de cette passerelle ; compte réservé aux autres passerelles (page Sites seulement)
export const compteLimite = computed(() => Boolean(sites.value && !sites.value.includes('local') && sites.value.some((s) => s.startsWith('local:'))));
export const compteDistant = computed(() => Boolean(sites.value && !sites.value.includes('local') && !sites.value.some((s) => s.startsWith('local:'))));

const suites = new Set(); // appelées quand la session s'ouvre ou se ferme (données à relire, lectures à oublier)
export const auChangementDeSession = (f) => suites.add(f);
export function poserSession(me) {
  const avant = session.me?.username || null, apres = me?.username || null;
  session.me = me || null; session.connue = true;
  if (avant !== apres) suites.forEach((f) => f());
}

let partie = false;
export function quitterPour(adresse) { if (partie) return; partie = true; location.href = adresse; }
siSessionPerdue(() => {
  if (!session.connue) return;
  if (!SUPERVISION) quitterPour('/connexion?expire=1');
  else if (session.me) { poserSession(null); toast('Session expirée : reconnectez-vous pour voir les alertes.'); }
});

export async function lireSession() {
  const r = await api('/auth/me');
  poserSession(r.user);
  return r;
}
export async function seDeconnecter() {
  await post('/auth/logout').catch(() => {});
  if (!SUPERVISION) { quitterPour('/connexion?sortie=1'); return; }
  poserSession(null);
  toast('Déconnecté : la supervision est en lecture seule sur ce poste.');
}
// Une action de l'utilisateur prolonge la session, au plus une fois par minute ; la relecture automatique, non
export function suivreActivite() {
  let dernier = Date.now();
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => {
    if (!session.me || Date.now() - dernier < 60000) return;
    dernier = Date.now();
    post('/auth/touch').catch(() => {});
  }, { capture: true, passive: true }));
}
