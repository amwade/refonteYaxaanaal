// Affichage 3D possible sur ce poste ? Demandé une fois ; le contexte d'essai est rendu tout de suite (leur nombre est limité par page).
let reponse = null;
export function webgl() {
  if (reponse === null) {
    try { const c = document.createElement('canvas').getContext('webgl2'); reponse = Boolean(c); c?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { reponse = false; }
  }
  return reponse;
}
