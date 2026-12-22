// Menu : déplié (256 px), replié (colonne d'icônes) ou téléphone (barre du bas et bouton « Menu »). Le site, le lien vers
// la supervision, l'état de la passerelle, le compte et le thème n'existent qu'une fois : placeChrome() range chaque bloc
// dans la case (.slot) qui convient à l'écran. Replié ou déplié : même choix que la supervision (yax.menu de theme.js).
import { nextTick, reactive } from 'vue';

const narrow = matchMedia('(max-width: 860px)');
export const menu = reactive({ etroit: narrow.matches, rail: false, deplie: false, compte: false, feuille: false, bulle: null });
export const isRail = () => !narrow.matches && window.yaxMenu?.current() !== 'open';

// [bloc, menu déplié, menu replié, téléphone]
const CHROME = [['site-w', 's-site', 't-site', 'mm-site'], ['to-front', 's-front', 't-front', 'mm-front'], ['gw', 's-gw', 's-gw', 'mm-gw'],
  ['me-w', 's-me', 'p-me', 'mm-me'], ['side-theme', 's-theme', 's-theme', 'mm-theme']];
export function placeChrome() {
  const k = narrow.matches ? 3 : isRail() ? 2 : 1;
  for (const row of CHROME) {
    const el = document.getElementById(row[0]), dest = document.getElementById(row[k]);
    if (el && dest && el.parentElement !== dest) dest.appendChild(el);
  }
  menu.etroit = narrow.matches;
  menu.rail = isRail();
  menu.deplie = window.yaxMenu?.current() === 'open';
  if (!narrow.matches) closeSheet(false);
  if (!isRail()) closeMePop(false);
  hideTip();
}
export function basculerMenu() { window.yaxMenu?.toggle(); placeChrome(); }

// Info-bulle du menu replié : position fixe, car la colonne défile sur un écran bas
export function showTip(el) {
  if (!isRail() || !el?.dataset.tip || (el.id === 'me-btn' && menu.compte)) { hideTip(); return; }
  const r = el.getBoundingClientRect();
  menu.bulle = { texte: el.dataset.tip, top: `${Math.round(r.top + r.height / 2)}px`, left: `${Math.round(r.right + 12)}px` };
}
export function hideTip() { menu.bulle = null; }

export function openMePop() {
  const p = document.getElementById('me-pop'), r = document.getElementById('me-btn').getBoundingClientRect();
  hideTip();
  menu.compte = true;
  p.style.left = `${Math.round(r.right + 12)}px`; p.style.bottom = `${Math.max(12, Math.round(innerHeight - r.bottom))}px`;
  nextTick(() => p.querySelector('button')?.focus());
}
export function closeMePop(focus = true) {
  if (!menu.compte) return;
  menu.compte = false;
  // après la fermeture à l'écran : sinon l'info-bulle du bouton est refusée (fenêtre encore visible)
  if (focus) nextTick(() => document.getElementById('me-btn').focus());
}

export function openSheet() {
  menu.feuille = true;
  document.documentElement.classList.add('mm-on');
  nextTick(() => document.getElementById('mm-close').focus());
}
export function closeSheet(focus = true) {
  if (!menu.feuille) return;
  menu.feuille = false;
  document.documentElement.classList.remove('mm-on');
  if (focus) document.getElementById('mm-open').focus();
}

export function installer() {
  document.addEventListener('yax-menu', placeChrome);
  narrow.addEventListener('change', placeChrome);
  document.addEventListener('click', (e) => { if (menu.compte && !e.target.closest('#me-pop, #me-btn')) closeMePop(false); });
  // Échap : la liste des sites ouverte se ferme d'abord, puis le menu, puis la fenêtre du compte
  window.addEventListener('keydown', (e) => {
    const liste = document.getElementById('site-menu');
    if (e.key !== 'Escape' || (liste && !liste.hidden)) return;
    if (menu.feuille) closeSheet();
    else if (menu.compte) closeMePop();
  }, true);
  placeChrome();
}
