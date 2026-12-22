// Onglet ouvert d'une page du back-office : gardé sur le poste (une clé par page), premier onglet si la valeur est inconnue
import { ref } from 'vue';

export function useOnglets(cle, liste) {
  let lu = null;
  try { lu = localStorage.getItem(cle); } catch { /* stockage refusé */ }
  const onglet = ref(liste.some(([k]) => k === lu) ? lu : liste[0][0]);
  function choisir(k) {
    if (!liste.some(([x]) => x === k)) return;
    onglet.value = k;
    try { localStorage.setItem(cle, k); } catch { /* le choix ne sera pas gardé */ }
  }
  // Un autre écran peut demander un onglet (lien « Rapports du compteur ») : événement `yax-onglet` { cle, k }
  if (typeof window !== 'undefined') window.addEventListener('yax-onglet', (e) => { if (e.detail?.cle === cle) choisir(e.detail.k); });
  return { onglet, choisir };
}
