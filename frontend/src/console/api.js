// Demandes à la console. Un refus du serveur garde son message ; une session finie ramène à la page de connexion.
export async function api(methode, chemin, corps, { rester = false } = {}) {
  let r, j = null;
  try {
    r = await fetch(`/api${chemin}`, { method: methode, headers: corps === undefined ? {} : { 'Content-Type': 'application/json' }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    j = await r.json().catch(() => null);
  } catch {
    throw Object.assign(new Error('Console injoignable : rien n’a été confirmé. Vérifiez la connexion, puis réessayez.'), { injoignable: true });
  }
  if (r.ok && j) return j;
  if (r.status === 401 && !rester) location.replace('/connexion?expire=1');
  throw Object.assign(new Error(j?.error || `Réponse inattendue du serveur (${r.status}).`), { status: r.status, injoignable: r.status >= 502 });
}
