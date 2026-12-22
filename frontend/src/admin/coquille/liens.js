// Pages du menu : [page, rôle exigé, libellé, dans la barre du téléphone, dessin de l'icône]
export const LIENS = [
  ["overview", null, "Vue d'ensemble", true, '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'],
  ["sites", null, "Sites", false, '<path d="M3 21h18M5 21V8l5-3v16M10 21V3l9 4v14M14 9h2M14 13h2M14 17h2M7 12h1M7 16h1"/>'],
  ["devices", null, "Domotique et énergie", true, '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'],
  ["cameras", null, "Vidéosurveillance", true, '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/>'],
  ["alarm", null, "Alarme", true, '<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>'],
  ["access", null, "Contrôle d'accès", true, '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>'],
  ["scenarios", "manage", "Scénarios", false, '<rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M6.5 9v4a2 2 0 0 0 2 2H14"/>'],
  ["reports", "manage", "Rapports et exports", false, '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/>'],
  ["settings", "manage", "Paramètres du site", false, '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'],
  ["notifications", "admin", "Envoi des alertes", false, '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'],
  ["accounts", "admin", "Comptes", false, '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>'],
  ["backup", "admin", "Sauvegarde", false, '<rect x="2" y="3" width="20" height="5" rx="1.5"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>'],
];
