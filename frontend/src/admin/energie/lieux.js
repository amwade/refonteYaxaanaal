// Sous-titres des groupes : nombre d'équipements affichés (recherche) ; bâtiment ou site : en marche, hors ligne, puissance.
import { nf, plural } from '../../commun/outils.js';
import { devMatches, linkWaiting } from './commun.js';

export const visibles = (list) => list.filter(devMatches);
export function resume(list) {
  const on = list.filter((d) => d.online && d.status?.output).length, wait = list.filter(linkWaiting).length;
  const down = list.filter((d) => !d.online).length - wait;
  const w = list.reduce((a, d) => a + (d.online ? d.status?.apower || 0 : 0), 0);
  // tout hors ligne : ni « 0 en marche » ni « 0 W », rien n'est mesuré
  const up = list.length - down - wait;
  return [`${list.length} ${plural(list.length, 'équipement')}`, up && `${on} en marche`, down && `${down} hors ligne`, wait && `${wait} en attente de raccordement`, up && `${nf(w, w < 100 ? 1 : 0)} W`].filter(Boolean).join(' · ');
}
