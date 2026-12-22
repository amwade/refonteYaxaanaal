// Lecture avec la vue réduite de la supervision : ni nom de personne, ni adresse.
export async function lireSupervision(path) {
  const r = await fetch(`/api/${path}${path.includes('?') ? '&' : '?'}vue=supervision`, { credentials: 'same-origin' });
  if (r.status === 401) { location.href = '/connexion?retour=supervision'; throw new Error('Connexion requise'); }
  if (!r.ok) throw new Error(`Erreur ${r.status}`);
  return r.json();
}
