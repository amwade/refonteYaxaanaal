// Sauvegarde chiffrée et restauration (page Sauvegarde, administrateur)
import { reactive } from 'vue';
import { nf } from '../../commun/outils.js';
import { api } from '../api.js';

export const BK = reactive({ v: null, staged: null, err: '', charge: 0 });

// Mots simples, sans accent, pour proposer une phrase (6 mots tirés au hasard par le navigateur : environ 48 bits)
const BK_WORDS = [...new Set(`abeille abricot acajou agneau aigle aimant alouette amande ananas ancre anneau arbre argent arome atelier aurore autruche
avion bagage baleine balcon bambou banane baobab barque bassin bateau berger bijou biscuit blason boussole bouton branche brebis brioche brique
buisson cabane cacao cactus cadeau cahier caillou camion canard canot caramel carotte cartable castor cerise chameau chapeau charbon chateau
chemin cheval chevre citron clairon clocher coquille corbeau corde coton couleur coussin crayon criquet cuivre cygne dauphin desert diamant
domino dragon dune ecureuil epice escargot etoile falaise farine faucon fenetre feuille figue flamme fleuve flute foret fourmi fraise fromage
fusee galet gazelle girafe glacier gomme goyave grenade grenier guitare hamac herbe hibou hirondelle horizon jardin jasmin jonquille kayak
koala lagune lampe lanterne lapin laurier lavande lezard lilas lion loutre lucarne lune macaron mangue manteau marmite marteau melon menthe
meunier miel miroir moineau montagne moulin mouton muguet musique navire neige noisette nuage oasis ocean oignon olive orage orange orchidee
oreiller ortie ours outil palmier panier papaye papillon parapluie pastel pelican perle phare piano pigeon piment pinceau pirogue plage plume
poivre pomme pont potager poule prairie puits radis raisin renard requin riviere robinet rocher roseau ruche sable sabot safran salade sapin
sardine savane serpent sirop soleil sorbet source sucre tambour tamis tapis tasse theiere tigre tomate tortue toucan tourbillon train trefle
tresor tulipe vague vallee vanille velo verger violon voilier volcan wagon zebre cobra palais cascade fontaine rubis saphir ivoire jade
emeraude topaze mimosa hibiscus karite bissap fonio kora djembe balafon griot calebasse boubou pagne tabouret natte mortier pilon canari
sorgho arachide manioc gombo tamarin`.split(/\s+/))];
export function bkSuggest(n = 6) {
  const out = [], buf = new Uint32Array(1), max = Math.floor(0x100000000 / BK_WORDS.length) * BK_WORDS.length;
  while (out.length < n) { crypto.getRandomValues(buf); if (buf[0] < max) out.push(BK_WORDS[buf[0] % BK_WORDS.length]); }
  return out.join(' ');
}

export const bkSize = (n) => (n < 1048576 ? `${nf(Math.max(1, Math.round(n / 1024)))} ko` : `${nf(n / 1048576, 1)} Mo`);
export const bkWhen = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// Résumé d'une sauvegarde avant restauration : chiffres seulement
export function bkSummary(s) {
  const n = (v, one, many) => `${nf(v)} ${v > 1 ? many : one}`;
  return [
    ['Sauvegarde', `${bkWhen(s.createdAt)} (${s.reason === 'auto' ? 'automatique' : 'manuelle'})`],
    ['Site', s.site],
    ['Domotique et énergie', n(s.devices, 'équipement', 'équipements')],
    ['Vidéo, alarme, accès', `${n(s.cameras, 'caméra', 'caméras')}, ${n(s.alarms, 'centrale', 'centrales')}, ${n(s.terminals, 'terminal', 'terminaux')}`],
    ["Contrôle d'accès", n(s.people, 'personne', 'personnes')],
    ['Comptes du back-office', n(s.accounts, 'compte', 'comptes')],
    ['Scénarios, envoi des alertes', `${n(s.scenarios, 'scénario', 'scénarios')}, ${n(s.recipients, 'destinataire', 'destinataires')}`],
    ['Certificat HTTPS', s.https ? 'autorité locale comprise (les postes qui l\'ont installée restent reconnus)' : 'non compris (refait au démarrage)'],
    ['Contenu', `${n(s.files, 'fichier', 'fichiers')}, ${bkSize(s.bytes)} · clé n° ${s.keyId || '?'}`]
  ];
}
export async function loadBk() {
  try { BK.v = await api('/backup'); BK.err = ''; }
  catch (e) { if (e.status !== 401) BK.err = e.message; }
}
