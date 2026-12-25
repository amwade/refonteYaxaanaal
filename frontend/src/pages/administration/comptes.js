// Comptes : ce que l'écran en dit, et les règles vérifiées avant l'envoi (le serveur les vérifie de nouveau)
export const jourHeure = (ts) => (ts ? new Date(ts).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais');
export const jusque = (ts) => new Date(ts).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const qui = (a) => `${a.name} (${a.username}) · ${a.roleLabel.toLowerCase()}`;
// [rôle, périmètre, permissions] dans l'ordre de la maquette
export const ROLES = [
  { id: 'admin', nom: 'Administrateur', perimetre: 'Tous les sites', texte: "Administration : comptes, ajout et retrait d'appareils, destinataires des alertes, accès à distance, sauvegarde, maintenance, et tout ce que font les autres rôles" },
  { id: 'manager', nom: 'Gestionnaire', perimetre: 'Sites affectés', texte: "Supervision et gestion : réglages du site, horaires, plannings, scénarios, personnes du contrôle d'accès, rapports et exports, en plus des commandes" },
  { id: 'operator', nom: 'Opérateur', perimetre: 'Sites affectés', texte: 'Pilotage limité : consultation, alertes et commandes (allumer, éteindre, minuterie, alarme avec son code, ouverture des portes)' }
];
export const MODULES_INTERNET = [['video', 'Vidéosurveillance'], ['alarme', 'Alarme'], ['acces', "Contrôle d'accès"], ['interieurs', 'Plans et photos des pièces']];
export function verifierMotDePasse(a, b) {
  if (a.length < 8) throw new Error('Mot de passe trop court : 8 caractères au moins');
  if (a !== b) throw new Error('Les deux mots de passe ne sont pas identiques');
}
