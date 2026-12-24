// Orientation et zoom tant qu'un bouton (ou une touche) est tenu : un ordre toutes les 400 ms, jamais deux à la fois, puis l'arrêt au
// relâchement, à la perte du focus, à la fermeture de la fenêtre ou à la première erreur. Sans nouvel ordre, la passerelle arrête seule.
import { onMounted, onScopeDispose, ref } from 'vue';
import { enc, post } from '../../etat/api.js';

const SENS = { haut: [0, 1, 0], bas: [0, -1, 0], gauche: [-1, 0, 0], droite: [1, 0, 0], avant: [0, 0, 1], arriere: [0, 0, -1] };
const TOUCHES = { ArrowUp: 'haut', ArrowDown: 'bas', ArrowLeft: 'gauche', ArrowRight: 'droite', '+': 'avant', '-': 'arriere' };

export function useMouvement(id, capacites, erreur) {
  const tenu = ref(''), vitesse = ref(0.5);
  let ordre = null, envoi = false;
  async function envoyer(corps) {
    try { await post(`/cameras/${enc(id)}/ptz`, corps); } catch (e) { erreur.value = e.message; lacher(); }
  }
  function lacher() {
    if (!tenu.value) return;
    clearInterval(ordre); ordre = null; tenu.value = '';
    envoyer({ pan: 0, tilt: 0, zoom: 0 });
  }
  function tenir(sens) {
    if (tenu.value === sens) return;
    lacher();
    tenu.value = sens; erreur.value = '';
    const [pan, tilt, zoom] = SENS[sens].map((x) => x * Number(vitesse.value));
    const dire = async () => { if (envoi) return; envoi = true; await envoyer({ pan, tilt, zoom }); envoi = false; };
    dire();
    ordre = setInterval(dire, 400);
  }
  function touche(e) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const sens = ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.sens) || TOUCHES[e.key], c = capacites();
    if (!sens || !c?.driver || (['avant', 'arriere'].includes(sens) ? !c.zoom : !c.pan)) return;
    e.preventDefault();
    if (e.type === 'keydown') tenir(sens); else lacher();
  }
  const ecoutes = [[document, 'keydown', touche], [document, 'keyup', touche], [window, 'pointerup', lacher], [window, 'pointercancel', lacher], [window, 'blur', lacher]];
  onMounted(() => ecoutes.forEach(([c, t, f]) => c.addEventListener(t, f)));
  onScopeDispose(() => { ecoutes.forEach(([c, t, f]) => c.removeEventListener(t, f)); lacher(); });
  return { tenu, vitesse, tenir };
}
