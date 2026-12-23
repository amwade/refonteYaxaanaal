// Message court en bas de l'écran (toast de la maquette)
import { reactive } from 'vue';

export const message = reactive({ texte: '', visible: false });
let efface = null;
export function toast(texte) {
  message.texte = texte; message.visible = true;
  clearTimeout(efface);
  efface = setTimeout(() => (message.visible = false), Math.max(2800, Math.min(9000, texte.length * 60)));
}
