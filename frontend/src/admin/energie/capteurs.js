// Capteurs Bluetooth relayés par les modules : textes propres au back-office.
import { cap1, dur, nf, senLim } from '../../commun/outils.js';
import { S } from '../etat.js';

export const senPlace = (s) => [s.building, s.room].filter(Boolean).join(' › ');
export const senMatches = (s) => !S.search || `${s.name} ${s.building} ${s.room} ${s.kindLabel} ${s.module || ''}`.toLowerCase().includes(S.search);
// Force du signal reçu par le module
export const senSignal = (r) => (r == null ? null : `signal ${nf(r)} dBm (${r >= -70 ? 'bon' : r >= -85 ? 'moyen' : 'faible'})`);
export const senLimits = (s) => {
  if (s.kind === 'motion' && s.values?.temperature == null) return null;
  if (s.tempMin == null && s.tempMax == null) return 'aucun seuil de température';
  return `alerte ${[s.tempMin != null && `sous ${senLim(s.tempMin)}`, s.tempMax != null && `au-dessus de ${senLim(s.tempMax)}`].filter(Boolean).join(' et ')}`;
};
// Explication de ce qui ne va pas (le back-office peut nommer le module)
export function senHelp(s) {
  const mod = s.module ? `le module ${s.module}` : 'le module';
  if (s.state === 'missing') return ['warn', `${cap1(mod)} ne relaie plus ce capteur. Associez-le de nouveau depuis l'interface web du module, ou retirez-le.`];
  if (s.state === 'removed') return ['warn', "Le module qui relayait ce capteur a été retiré de la plateforme. Associez le capteur à un autre module, retirez-le d'ici, puis ajoutez-le de nouveau."];
  if (s.state === 'module') return ['bad', `${cap1(mod)} est injoignable : les mesures ne sont plus lues.`];
  if (s.state === 'error') return ['bad', s.error || 'Lecture impossible'];
  if (s.state === 'silent') return ['warn', `Aucune mesure reçue depuis ${dur(s.silentMin)} au moins. Pile vide, ou capteur trop loin de ${mod}.`];
  return null;
}
