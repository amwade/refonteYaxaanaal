// Ajout de caméras : recherche sans identifiants, puis ajout d'une caméra ou d'un groupe. Une caméra bloque vite un compte : les
// identifiants d'un groupe sont essayés sur une seule caméra, et rien d'autre n'est contacté si elle les refuse.
import { computed, reactive } from 'vue';
import { nf, plural } from '../../commun/outils.js';
import { enc, post } from '../../etat/api.js';
import { S } from '../../etat/donnees.js';

export const titreTrouvee = (c) => [c.brand, c.model].filter(Boolean).join(' ') || 'Caméra';
export const ajoutable = (c) => c.onLan && !c.known && c.activated !== false;
const accord = (n, mot) => `${nf(n)} ${plural(n, mot)}`;

// f : saisie de la fenêtre { via, host, username, password, name, room } ; site() : champ « site » de l'envoi
export function useAjout(f, site) {
  const e = reactive({ cherche: false, res: null, echec: '', reseaux: '', modifie: false, choisies: new Set(), etats: new Map(), encours: false, arret: false, bilan: null });
  const trouvees = computed(() => e.res?.cameras || []), utilisables = computed(() => trouvees.value.filter(ajoutable));
  const tout = computed(() => utilisables.value.length > 0 && utilisables.value.every((c) => e.choisies.has(c.address)));
  const seule = computed(() => (e.choisies.size === 1 ? trouvees.value.find((c) => c.address === [...e.choisies][0]) : null));
  const remplir = () => { if (e.choisies.size === 1) f.host = [...e.choisies][0]; };
  let tour = 0; // réponse arrivée après un changement de boîtier : ignorée

  const etat = computed(() => {
    const ailleurs = e.reseaux.trim();
    if (e.cherche) return f.via ? `Le boîtier cherche les caméras sur le réseau du site${ailleurs ? ` et dans ${ailleurs}` : ''}…` : ailleurs ? `Recherche des caméras sur le réseau de la passerelle et dans ${ailleurs}… (jusqu'à une quinzaine de secondes)` : 'Recherche des caméras sur le réseau (environ 4 secondes)…';
    const r = e.res;
    if (!r) return e.echec;
    const n = r.cameras.length, bouts = [r.networks?.length && `${f.via ? 'réseau du site' : 'réseau de la passerelle'} : ${r.networks.join(' ; ')}`, r.swept?.length && `${r.swept.map((x) => x.text).join(', ')} : ${nf(r.scanned)} ${plural(r.scanned, 'adresse analysée', 'adresses analysées')}`].filter(Boolean);
    return `${n ? `${nf(n)} ${plural(n, 'caméra trouvée', 'caméras trouvées')}` : "Aucune caméra n'a répondu"}${bouts.length ? ` · ${bouts.join(' · ')}` : ''}${n ? '' : '.'}`;
  });
  async function chercher() {
    if (e.cherche || e.encours) return;
    const n = ++tour, via = f.via, corps = e.modifie ? { networks: e.reseaux.trim() } : {};
    Object.assign(e, { cherche: true, res: null, echec: '', bilan: null }); e.etats.clear();
    try {
      const r = via ? await post(`/boxes/${enc(via)}/scan`, { kind: 'cameras', ...corps }) : await post('/cameras/discover', corps);
      if (n !== tour) return;
      // D'abord les caméras qu'on peut ajouter, puis celles à régler (autre réseau, non activée), enfin celles déjà ajoutées
      const rang = (c) => (c.known ? 2 : ajoutable(c) ? 0 : 1);
      r.cameras.sort((a, b) => rang(a) - rang(b));
      Object.assign(e, { res: r, modifie: false, reseaux: r.savedNetworks || '' });
      for (const a of [...e.choisies]) if (!utilisables.value.some((c) => c.address === a)) e.choisies.delete(a);
      remplir();
    } catch (err) { if (n === tour) e.echec = err.message; } finally { if (n === tour) e.cherche = false; }
  }
  // Autre boîtier : autre réseau, tout repart de zéro
  function repartir(lancer) {
    tour++; f.host = ''; e.choisies.clear(); e.etats.clear();
    Object.assign(e, { cherche: false, res: null, echec: '', reseaux: '', modifie: false, bilan: null });
    if (lancer) chercher();
  }
  function cocher(c, oui) {
    if (!ajoutable(c) || e.encours) return;
    if (oui) e.choisies.add(c.address); else e.choisies.delete(c.address);
    if (!e.choisies.size && f.host.trim() === c.address) f.host = '';
    remplir();
  }
  function toutCocher() {
    const vider = tout.value;
    e.choisies = new Set(vider ? [] : utilisables.value.map((c) => c.address));
    if (vider) f.host = '';
    remplir();
  }

  // Noms d'office : « Caméra 11 » pour une adresse en .11, sinon « Caméra 10.11 », sinon un numéro à la suite
  function nommeur() {
    const pris = new Set(S.tous.cameras.map((c) => c.name));
    return { rendre: (n) => pris.delete(n), prendre(c) {
      const o = String(c.ip || c.address).split(':')[0].split('.'), ip = o.length === 4;
      let nom = ip ? `Caméra ${o[3]}` : 'Caméra';
      if (ip && pris.has(nom)) nom = `Caméra ${o[2]}.${o[3]}`;
      for (let k = 2, base = nom; pris.has(nom); k++) nom = `${base} (${k})`;
      pris.add(nom);
      return nom;
    } };
  }
  function compter(total, fini) {
    const v = [...e.etats.values()], n = (s) => v.filter((x) => x.etat === s).length, ok = n('ok'), rate = n('echec'), deja = n('deja'), non = n('non');
    const bouts = [accord(ok, 'ajoutée'), rate && `${nf(rate)} en échec`, non && accord(non, 'non essayée'), deja && `${nf(deja)} déjà ${plural(deja, 'enregistrée')}`].filter(Boolean).join(' · ');
    e.bilan = { ok, reste: rate + non, attention: fini && rate + non > 0, texte: fini ? `${bouts}.${rate + non ? ' Les caméras non ajoutées restent cochées : corrigez le mot de passe ou la caméra, puis relancez.' : ''}` : `Ajout en cours : ${nf(ok + rate + non + deja)} sur ${nf(total)} · ${bouts}` };
    return e.bilan;
  }
  async function ajouterGroupe() {
    // Celles qui ont refusé un mot de passe depuis peu passent en dernier : le premier essai se fait sur une autre
    const liste = utilisables.value.filter((c) => e.choisies.has(c.address)).sort((a, b) => Number(Boolean(a.refusedAt)) - Number(Boolean(b.refusedAt)));
    if (!liste.length) return null;
    const commun = { username: f.username.trim() || 'admin', password: f.password, room: f.room.trim(), batch: true, ...site(), ...(f.via ? { via: f.via } : {}) }, noms = nommeur();
    Object.assign(e, { encours: true, arret: false, etats: new Map(liste.map((c) => [c.address, { etat: 'attente' }])) });
    const dire = (c, etat, texte = '') => { e.etats.set(c.address, { etat, texte }); compter(liste.length, false); };
    let acceptes = false, refus = null;
    async function une(c) {
      dire(c, 'cours');
      const name = noms.prendre(c);
      try {
        const r = await post('/cameras', { ...commun, host: c.address, name });
        acceptes = true; c.known = { id: r.id, name: r.name }; e.choisies.delete(c.address);
        dire(c, 'ok', `Ajoutée : ${r.name} · ${r.method === 'onvif' ? 'ONVIF' : 'RTSP'} · ${r.streams.length} flux`);
      } catch (err) {
        noms.rendre(name);
        if (err.status === 401) e.arret = true; // session expirée : la page part vers la connexion
        if (err.reason === 'duplicate') { c.known = { name: '' }; e.choisies.delete(c.address); dire(c, 'deja', err.message); return; }
        if (err.reason === 'auth') { c.refusedAt = Date.now(); refus ||= c; }
        dire(c, 'echec', err.message);
      }
    }
    const file = [...liste];
    while (file.length && !acceptes && !refus && !e.arret) await une(file.shift());
    if (acceptes) await Promise.all([0, 1, 2].map(async () => { while (file.length && !e.arret) await une(file.shift()); }));
    for (const c of file) e.etats.set(c.address, { etat: 'non', texte: !acceptes && refus ? `Non essayée : identifiants refusés par ${refus.address}, aucune autre caméra contactée` : 'Non essayée : ajout arrêté' });
    Object.assign(e, { encours: false, arret: false });
    remplir();
    return compter(liste.length, true);
  }
  return { e, trouvees, utilisables, tout, seule, etat, chercher, repartir, cocher, toutCocher, ajouterGroupe, arreter: () => { e.arret = true; } };
}
