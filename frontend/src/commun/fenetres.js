// Fenêtres au premier plan : une seule ouverte à la fois.
import { reactive } from 'vue';

export const fenetre = reactive({ nom: null });
const apres = [];
export const aLaFermeture = (f) => apres.push(f);
export function openModal(nom) {
  fenetre.nom = nom;
  setTimeout(() => document.querySelector(`#m-${nom} [data-close]`)?.focus(), 30);
}
export function closeModal() {
  fenetre.nom = null;
  apres.forEach((f) => f());
}

// Fenêtre plus haute que l'écran : .has-more tant qu'il reste du contenu sous ses boutons (trait au-dessus d'eux, style.css)
export function surveiller(bg) {
  if (!bg || !window.ResizeObserver) return;
  const more = (m) => m.classList.toggle('has-more', m.scrollHeight - m.scrollTop - m.clientHeight > 1);
  const ro = new ResizeObserver((es) => new Set(es.map((e) => e.target.closest('.modal'))).forEach((m) => m && more(m)));
  for (const m of bg.querySelectorAll('.modal')) {
    ro.observe(m); [...m.children].forEach((c) => ro.observe(c));
    m.addEventListener('scroll', () => more(m), { passive: true });
    new MutationObserver((ms) => ms.forEach((x) => x.addedNodes.forEach((n) => n.nodeType === 1 && ro.observe(n)))).observe(m, { childList: true });
  }
}
