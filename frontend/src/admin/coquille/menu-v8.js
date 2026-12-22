// Menu de la refonte V8 (Yaxaanaal_V8/reference) rattaché aux pages qui existent : [id, libellé, page du back-office, rôle exigé, sous-entrées].
// Une sous-entrée sans page (Solaire, Interventions) est marquée « projet » et n'ouvre rien : aucun service ne l'appuie encore.
export const MENU_V8 = [
  ['dashboard', 'Tableau de bord', 'overview', null, []],
  ['rooms', 'Sites et espaces', 'sites', null, [['Espaces et pièces', 'devices'], ['Sites et bâtiments', 'sites']]],
  ['devices', 'Domotique', 'devices', null, [['Équipements', 'devices'], ['Capteurs', 'devices'], ['Horaires et plannings', 'devices']]],
  ['energy', 'Énergie', 'devices', null, [['Vue d’ensemble', 'devices'], ['Compteur principal', 'devices'], ['Senelec et Woyofal', 'settings', 'manage'], ['Rapprochement des factures', 'reports', 'manage'], ['Solaire', null]]],
  ['automations', 'Automatisations', 'scenarios', 'manage', [['Scénarios et règles', 'scenarios']]],
  ['security', 'Sécurité', 'cameras', null, [['Vidéosurveillance', 'cameras'], ['Alarme intrusion', 'alarm'], ['Contrôle d’accès', 'access']]],
  ['notifications', 'Alertes', 'notifications', 'admin', [['Destinataires', 'notifications']]],
  ['reports', 'Rapports', 'reports', 'manage', [['Rapports et exports', 'reports']]],
  ['maintenance', 'Maintenance', 'settings', 'manage', [['Inventaire et diagnostics', 'settings'], ['Interventions', null]]],
  ['settings', 'Administration', 'settings', 'manage', [['Passerelles et intégrations', 'settings'], ['Utilisateurs et rôles', 'accounts', 'admin'], ['Système et sauvegardes', 'backup', 'admin']]]
];
// Dessin de l'icône : repris de la liste actuelle, une icône par page
export const ICONE_V8 = { dashboard: 'overview', rooms: 'sites', devices: 'devices', energy: 'devices', automations: 'scenarios', security: 'cameras', notifications: 'notifications', reports: 'reports', maintenance: 'settings', settings: 'accounts' };
