// Scénarios entre modules (« quand … alors … »), exécutés par la passerelle
import { reactive } from 'vue';
import { toast } from '../../commun/session.js';
import { api } from '../api.js';

export const SCN = reactive({ v: null });
export const SCN_ALARM = new Set(['armed', 'disarmed', 'intrusion']);
// Mesures à seuil (température, humidité, luminosité) : unité, bornes, sorte de capteur qui la fournit
const NIV = {
  temp: { unit: '°C', min: -20, max: 80, step: 0.5, ph: 30, need: 'climate', tous: 'Tous les capteurs de température', aucun: 'de température' },
  hum: { unit: '%', min: 0, max: 100, step: 1, ph: 70, need: 'climate', tous: "Tous les capteurs d'humidité", aucun: "d'humidité" },
  lux: { unit: 'lux', min: 0, max: 100000, step: 1, ph: 300, need: 'motion', tous: 'Tous les capteurs de luminosité', aucun: 'de luminosité (un détecteur de mouvement la mesure)' }
};
export const SCN_LEVEL = Object.fromEntries(Object.entries(NIV).flatMap(([p, n]) => [[`${p}-high`, { ...n, haut: true }], [`${p}-low`, { ...n, haut: false }]]));
export const SCN_PHOTO = new Set(['armed', 'disarmed', 'intrusion', 'forced', 'motion', ...Object.keys(SCN_LEVEL)]);
export const SCN_SENSOR = new Set(['motion', 'still', ...Object.keys(SCN_LEVEL)]);
// Sorte de capteur que lit chaque déclencheur
export const SCN_NEED = { motion: 'motion', still: 'motion', ...Object.fromEntries(Object.entries(SCN_LEVEL).map(([k, n]) => [k, n.need])) };
export const SCN_TIMED = new Set(['last-passage', 'offhours-on']);
export const SCN_ICON = { armed: 'shield', disarmed: 'shield', intrusion: 'warn', forced: 'door', 'last-passage': 'door', 'offhours-on': 'clock', motion: 'motion', still: 'clock', 'temp-high': 'thermo', 'temp-low': 'thermo', 'hum-high': 'thermo', 'hum-low': 'thermo', 'lux-high': 'motion', 'lux-low': 'motion' };
// Modèles proposés en tête de page (tout reste modifiable avant l'enregistrement)
export const SCN_PRESETS = {
  armed: { name: 'Fermeture : alarme armée', when: { kind: 'armed', alarm: '', subsystem: 'all', mode: 'away' }, then: { switch: 'off', types: ['ac', 'light'] } },
  last: { name: 'Dernier départ', when: { kind: 'last-passage', minutes: 15 }, then: { switch: 'off', types: ['ac', 'light'] } },
  ac: { name: 'Climatiseur oublié', when: { kind: 'offhours-on', minutes: 15 }, then: { switch: 'off', types: ['ac'] } },
  intrusion: { name: 'Intrusion : lumière et images', when: { kind: 'intrusion', alarm: '', subsystem: '' }, then: { switch: 'on', types: ['light'], cameras: [] } },
  forced: { name: 'Porte forcée : images', when: { kind: 'forced' }, then: { switch: '', cameras: [] } },
  still: { name: 'Pièce vide : éteindre', when: { kind: 'still', sensor: '', minutes: 15 }, then: { switch: 'off', types: ['ac', 'light'] } },
  humid: { name: 'Humidité haute : ventilation', when: { kind: 'hum-high', sensor: '', threshold: 70, minutes: 10 }, then: { switch: 'on', types: [] } },
  hot: { name: 'Température haute : images', when: { kind: 'temp-high', sensor: '', threshold: 30, minutes: 5 }, then: { switch: '', cameras: [] } }
};
export const SCN_HINT = {
  armed: "Dès que la partition est armée : clavier, télécommande, badge, application ou back-office. « Toutes les partitions » : quand la dernière l'est.",
  disarmed: "Dès que la partition est désarmée. « Toutes les partitions » : quand la dernière l'est.",
  intrusion: 'Dès que la centrale passe en alarme.',
  forced: "Dès qu'un terminal signale une porte forcée.",
  'last-passage': "Hors horaires d'occupation, quand plus personne n'est passé depuis cette durée (passage accepté, bouton de sortie ou ouverture à distance). Les terminaux ne disent pas si l'on entre ou sort : une personne restée à l'intérieur peut rallumer à l'interrupteur mural.",
  motion: "À chaque mouvement vu par le capteur. Un capteur muet, retiré ou dont le module est injoignable ne déclenche rien. Moins d'une fois par minute.",
  still: "Quand le capteur n'a plus vu de mouvement depuis cette durée (5 minutes au moins), comptée depuis la fin d'un mouvement vue par la plateforme. Une seule fois par période sans mouvement.",
  'temp-high': "Quand la température passe au-dessus du seuil (depuis la durée choisie, 0 : tout de suite). Une fois par dépassement ; le scénario se réarme quand elle repasse 0,5 °C en dessous.",
  'temp-low': "Quand la température passe sous le seuil (depuis la durée choisie, 0 : tout de suite). Une fois par passage ; le scénario se réarme quand elle repasse 0,5 °C au-dessus.",
  'hum-high': "Quand l'humidité passe au-dessus du seuil (depuis la durée choisie, 0 : tout de suite). Une fois par dépassement ; le scénario se réarme quand elle repasse 2 points en dessous.",
  'hum-low': "Quand l'humidité passe sous le seuil (depuis la durée choisie, 0 : tout de suite). Une fois par passage ; le scénario se réarme quand elle repasse 2 points au-dessus.",
  'lux-high': "Quand la luminosité mesurée par un détecteur de mouvement passe au-dessus du seuil. Une fois par dépassement ; réarmé quand elle repasse de 10 % du seuil (5 lux au moins) en dessous.",
  'lux-low': "Quand la luminosité mesurée par un détecteur de mouvement passe sous le seuil. Une fois par passage ; réarmé quand elle repasse de 10 % du seuil (5 lux au moins) au-dessus.",
  'offhours-on': "Hors horaires d'occupation, chaque équipement coché qui consomme depuis cette durée est éteint. S'il est rallumé, il est de nouveau éteint après la même durée."
};

export async function loadScn(force = false) {
  try { SCN.v = await api('/scenarios'); } catch (err) { if (force) toast(err.message); }
}
