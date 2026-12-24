// Règles d'automatisation (scénarios de la passerelle) : ce que chaque déclencheur demande, conseils, modèles et phrase « SI … ALORS … »
import { cap1 } from '../../commun/outils.js';

export const ALARME = new Set(['armed', 'disarmed', 'intrusion']);
export const PORTES = new Set(['forced', 'last-passage']);
export const DUREE = new Set(['last-passage', 'offhours-on']); // toujours hors horaires, depuis 5 à 240 minutes
// Mesures à seuil : unité, bornes, sorte de capteur qui les fournit
const MESURES = {
  temp: { unite: '°C', min: -20, max: 80, pas: 0.5, exemple: 30, capteur: 'climate', tous: 'Tous les capteurs de température', aucun: 'de température' },
  hum: { unite: '%', min: 0, max: 100, pas: 1, exemple: 70, capteur: 'climate', tous: "Tous les capteurs d'humidité", aucun: "d'humidité" },
  lux: { unite: 'lux', min: 0, max: 100000, pas: 1, exemple: 300, capteur: 'motion', tous: 'Tous les capteurs de luminosité', aucun: 'de luminosité (un détecteur de mouvement la mesure)' }
};
export const SEUIL = Object.fromEntries(Object.entries(MESURES).flatMap(([k, m]) => [[`${k}-high`, { ...m, haut: true }], [`${k}-low`, { ...m, haut: false }]]));
export const CAPTEUR = { motion: 'motion', still: 'motion', ...Object.fromEntries(Object.entries(SEUIL).map(([k, m]) => [k, m.capteur])) };
export const IMAGES = new Set(['armed', 'disarmed', 'intrusion', 'forced', 'motion', ...Object.keys(SEUIL)]);

export const CONSEIL = {
  armed: "Dès que la partition est armée : clavier, télécommande, badge, application ou espace client. « Toutes les partitions » : quand la dernière l'est.",
  disarmed: "Dès que la partition est désarmée. « Toutes les partitions » : quand la dernière l'est.",
  intrusion: 'Dès que la centrale passe en alarme.',
  forced: "Dès qu'un terminal signale une porte forcée.",
  'last-passage': "Hors horaires d'occupation, quand plus personne n'est passé depuis cette durée (passage accepté, bouton de sortie ou ouverture à distance). Les terminaux ne disent pas si l'on entre ou sort : une personne restée à l'intérieur peut rallumer à l'interrupteur mural.",
  'offhours-on': "Hors horaires d'occupation, chaque équipement surveillé qui consomme depuis cette durée est éteint. S'il est rallumé, il est de nouveau éteint après la même durée.",
  motion: "À chaque mouvement vu par le capteur, au plus une fois par minute. Un capteur muet, retiré ou dont le module est injoignable ne déclenche rien.",
  still: "Quand le capteur n'a plus vu de mouvement depuis cette durée, comptée depuis la fin d'un mouvement vue par la plateforme. Une seule fois par période sans mouvement.",
  'temp-high': 'Quand la température passe au-dessus du seuil (depuis la durée choisie, 0 : tout de suite). Une fois par dépassement ; la règle se réarme quand elle repasse 0,5 °C en dessous.',
  'temp-low': 'Quand la température passe sous le seuil (depuis la durée choisie, 0 : tout de suite). Une fois par passage ; la règle se réarme quand elle repasse 0,5 °C au-dessus.',
  'hum-high': "Quand l'humidité passe au-dessus du seuil (depuis la durée choisie, 0 : tout de suite). Une fois par dépassement ; la règle se réarme quand elle repasse 2 points en dessous.",
  'hum-low': "Quand l'humidité passe sous le seuil (depuis la durée choisie, 0 : tout de suite). Une fois par passage ; la règle se réarme quand elle repasse 2 points au-dessus.",
  'lux-high': 'Quand la luminosité mesurée par un détecteur de mouvement passe au-dessus du seuil. Une fois par dépassement ; la règle se réarme quand elle repasse de 10 % du seuil (5 lux au moins) en dessous.',
  'lux-low': 'Quand la luminosité mesurée par un détecteur de mouvement passe sous le seuil. Une fois par passage ; la règle se réarme quand elle repasse de 10 % du seuil (5 lux au moins) au-dessus.',
  time: "À cette heure, une fois par jour choisi. Une heure déjà passée au moment de l'enregistrement n'est pas rattrapée."
};

// Modèles : tout reste modifiable avant l'enregistrement. besoin : sorte de capteur sans laquelle le modèle n'est pas proposé.
export const MODELES = {
  armed: { titre: 'Alarme armée : tout éteindre', name: 'Fermeture : alarme armée', when: { kind: 'armed', alarm: '', subsystem: 'all', mode: 'away' }, then: { switch: 'off', types: ['ac', 'light'] } },
  last: { titre: 'Dernier départ : tout éteindre', name: 'Dernier départ', when: { kind: 'last-passage', minutes: 15 }, then: { switch: 'off', types: ['ac', 'light'] } },
  ac: { titre: 'Climatiseur oublié', name: 'Climatiseur oublié', when: { kind: 'offhours-on', minutes: 15 }, then: { switch: 'off', types: ['ac'] } },
  intrusion: { titre: 'Intrusion : lumière et images', name: 'Intrusion : lumière et images', when: { kind: 'intrusion', alarm: '', subsystem: '' }, then: { switch: 'on', types: ['light'], cameras: [] } },
  forced: { titre: 'Porte forcée : images', name: 'Porte forcée : images', when: { kind: 'forced' }, then: { switch: '', cameras: [] } },
  still: { titre: 'Pièce vide : éteindre', name: 'Pièce vide : éteindre', besoin: 'motion', when: { kind: 'still', sensor: '', minutes: 15 }, then: { switch: 'off', types: ['ac', 'light'] } },
  hot: { titre: 'Température haute : images', name: 'Température haute : images', besoin: 'climate', when: { kind: 'temp-high', sensor: '', threshold: 30, minutes: 5 }, then: { switch: '', cameras: [] } },
  humid: { titre: 'Humidité haute : ventilation', name: 'Humidité haute : ventilation', besoin: 'climate', when: { kind: 'hum-high', sensor: '', threshold: 70, minutes: 10 }, then: { switch: 'on', types: [] } }
};
export const modelesPour = (capteurs) => Object.entries(MODELES).filter(([, m]) => !m.besoin || capteurs.some((c) => c.kind === m.besoin)).map(([id, m]) => [id, m.titre]);

// « Quand l'alarme est armée · Maison : éteindre l'éclairage (3). » → ["L'alarme est armée, Maison", "Éteindre l'éclairage (3)"]
export function siAlors(phrase) {
  const m = /^(.*?) : ((?:l'éteindre|éteindre|allumer|envoyer l'image) .*?)\.?$/s.exec(phrase || '');
  if (!m) return [phrase || '', ''];
  return [cap1(m[1].replace(/^Quand /, '').replace(/^En cas d'/, '').replaceAll(' · ', ', ')), cap1(m[2])];
}
