// Recherche sur le réseau des fenêtres d'ajout (module, centrale, terminal) : textes et règles. La passerelle interroge sans aucun
// identifiant. Les « autres réseaux » sont communs aux trois fenêtres (config.deviceNetworks), distincts de ceux des caméras.
import { reactive } from 'vue';
import { nf } from '../commun/outils.js';

export const RESEAUX = reactive({ saved: null });
export const GENRES = {
    modules: {
      url: '/devices/discover', adresse: (id) => `/devices/${id}/address`, icon: 'plug', one: 'module', many: 'modules', fem: false,
      title: 'Modules trouvés sur le réseau', seconds: 'une dizaine de secondes',
      intro: "Le réseau de la passerelle est toujours parcouru (1 024 adresses au plus autour d'elle)."
    },
    alarm: {
      url: '/alarms/discover', adresse: (id) => `/alarms/${id}/address`, icon: 'shield', one: 'centrale', many: 'centrales', fem: true,
      title: "Centrales d'alarme trouvées sur le réseau", seconds: 'environ 4 secondes',
      intro: 'Sur le réseau de la passerelle, les centrales répondent seules à la recherche.'
    },
    access: {
      url: '/access/terminals/discover', adresse: (id) => `/access/terminals/${id}/address`, icon: 'lock', one: 'terminal', many: 'terminaux', fem: false,
      title: 'Terminaux trouvés sur le réseau', seconds: 'environ 4 secondes',
      intro: 'Sur le réseau de la passerelle, les terminaux Hikvision et Dahua répondent seuls à la recherche.'
    }
  };
export const DSC_VIA = { Hikvision: 'la recherche Hikvision', Dahua: 'la recherche Dahua', 'analyse des adresses': "l'analyse des adresses" };
export const dscUsable = (c) => c.onLan && !c.known && c.supported !== false && c.activated !== false;
export const dscPlural = (k, n) => { const K = GENRES[k]; return `${nf(n)} ${n > 1 ? K.many : K.one} trouvé${K.fem ? 'e' : ''}${n > 1 ? 's' : ''}`; };

export function dscTitle(k, c) {
  if (k === 'modules') return c.deviceName ? `${c.label} · ${c.deviceName}` : c.label;
  return [c.brand, c.model].filter(Boolean).join(' ') || (k === 'alarm' ? 'Centrale' : 'Terminal');
}
export function dscNotes(k, c, moveErr) {
  const notes = [], fem = GENRES[k].fem;
  if (c.known?.moved) {
    notes.push(['warn', `Déjà ajouté${fem ? 'e' : ''} sous l'adresse ${c.known.moved} (${c.known.name}) : son adresse a changé, sans doute attribuée de nouveau par le routeur. « Mettre à jour l'adresse » lui donne la nouvelle, sans rien changer d'autre (nom, réglages, historique). Une adresse réservée dans le routeur évite ce cas.`]);
    const err = moveErr;
    if (err && err.address === c.address) notes.push(['warn', err.text]);
  }
  else if (c.known) notes.push(['ok', `Déjà ajouté${fem ? 'e' : ''} : ${c.known.name}`]);
  else if (c.supported === false) notes.push(['warn', 'Ancienne génération (Gen1) : non prise en charge. Seuls les modules Gen2, Gen3 et Gen4 peuvent être ajoutés.']);
  else if (!c.onLan) notes.push(['warn', c.hint]);
  if (c.activated === false) notes.push(['warn', `${fem ? 'Centrale non activée' : 'Terminal non activé'} : créez d'abord son mot de passe sur sa page web (ou avec l'outil du fabricant), puis recherchez de nouveau.`]);
  if (!dscUsable(c)) return notes;
  if (k === 'modules') {
    if (c.authEnabled) notes.push(['info', 'Mot de passe activé sur ce module : saisissez-le ci-dessous.']);
    if (c.meterOnly) notes.push(['info', 'Mesure seule, sans relais : ni commande ni minuterie.']);
  } else if (c.zk) {
    notes.push(['info', 'ZKTeco probable (port 4370 ouvert) : ce terminal ne se connecte pas par son adresse, il appelle la passerelle. Choisissez-le, puis réglez son serveur ADMS comme indiqué ci-dessous.']);
  } else if (!c.sure) {
    notes.push(['info', `Modèle non lu sans connexion : vérifiez qu'il s'agit bien d'${fem ? 'une centrale' : 'un terminal'} (une caméra ou un enregistreur de la même marque répond de la même façon).`]);
  }
  return notes;
}
export function dscEmptyHint(k, r, boitier) {
  const lui = boitier ? 'celui du boîtier' : 'celui de la passerelle';
  const big = r.swept.some((x) => x.local && x.partial)
    ? (boitier ? ' Le réseau du site dépasse 1 024 adresses : seules celles proches du boîtier sont analysées.' : " Le réseau de la passerelle dépasse 1 024 adresses : seules celles proches d'elle sont analysées une à une ; indiquez les autres plages ci-dessus si besoin.") : '';
  if (k === 'modules') return `Un module peut ne pas répondre s'il est éteint, sur un autre réseau Wi-Fi, ou si son réseau n'est pas relié à ${lui}.${big} Saisissez sinon son adresse IP ci-dessous.`;
  return `${k === 'alarm' ? 'Une centrale' : 'Un terminal'} peut ne pas répondre ${boitier && k === 'alarm' ? 'si elle est éteinte' : "s'il est éteint"} ou si son réseau n'est pas relié à ${lui} (indiquez alors ce réseau ci-dessus). Saisissez sinon son adresse IP ci-dessous.`;
}
