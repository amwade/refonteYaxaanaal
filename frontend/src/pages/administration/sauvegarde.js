// Sauvegarde chiffrée : tailles, dates, résumé avant restauration, proposition d'une phrase
import { nf, plural } from '../../commun/outils.js';

export const taille = (n) => (n < 1048576 ? `${nf(Math.max(1, Math.round(n / 1024)))} ko` : `${nf(n / 1048576, 1)} Mo`);
export const quandLe = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export function resume(s) {
  const n = (v, un, des) => `${nf(v)} ${plural(v, un, des)}`;
  return [
    ['Sauvegarde', `${quandLe(s.createdAt)} (${s.reason === 'auto' ? 'automatique' : 'manuelle'})`], ['Site', s.site], ['Domotique et énergie', n(s.devices, 'équipement')],
    ['Vidéo, alarme, accès', `${n(s.cameras, 'caméra')}, ${n(s.alarms, 'centrale')}, ${n(s.terminals, 'terminal', 'terminaux')}`], ["Contrôle d'accès", n(s.people, 'personne')], ["Comptes de l'espace client", n(s.accounts, 'compte')],
    ['Scénarios, destinataires', `${n(s.scenarios, 'scénario')}, ${n(s.recipients, 'destinataire')}`],
    ['Certificat HTTPS', s.https ? "Autorité locale comprise : les postes qui l'ont installée restent reconnus" : 'Non compris, refait au démarrage'], ['Contenu', `${n(s.files, 'fichier')}, ${taille(s.bytes)} · clé n° ${s.keyId || 'inconnue'}`]];
}

// Mots simples, sans accent, pour proposer une phrase (6 mots tirés au hasard par le navigateur : environ 48 bits)
const MOTS = [...new Set(`abeille abricot acajou agneau aigle aimant alouette amande ananas ancre anneau arbre argent arome atelier aurore autruche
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
export function proposer(n = 6) {
  const out = [], buf = new Uint32Array(1), max = Math.floor(0x100000000 / MOTS.length) * MOTS.length;
  while (out.length < n) { crypto.getRandomValues(buf); if (buf[0] < max) out.push(MOTS[buf[0] % MOTS.length]); }
  return out.join(' ');
}
