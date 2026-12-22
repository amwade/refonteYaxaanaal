// Contenu d'une sauvegarde, en chiffres
const nombre = (n) => Number(n).toLocaleString('fr-FR');
const date = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const n = (v, un, plusieurs) => `${nombre(v)} ${v > 1 ? plusieurs : un}`;

export const resume = (s) => [
  ['Sauvegarde', `${date(s.createdAt)} (${s.reason === 'auto' ? 'automatique' : 'manuelle'})`], ['Site', String(s.site ?? '')],
  ['Équipements', n(s.devices, 'équipement', 'équipements')],
  ['Vidéo, alarme, accès', `${n(s.cameras, 'caméra', 'caméras')}, ${n(s.alarms, 'centrale', 'centrales')}, ${n(s.terminals, 'terminal', 'terminaux')}`],
  ['Personnes', n(s.people, 'personne', 'personnes')], ['Comptes', n(s.accounts, 'compte', 'comptes')]
];
