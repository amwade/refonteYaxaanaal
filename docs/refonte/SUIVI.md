# Refonte de l'interface : suivi d'avancement

Dépôt : github.com/amwade/refonteYaxaanaal. Branches : `main` (version avant refonte, tag `v1.0.0-avant-refonte`), `develop`, `refonte/frontend-v8` (travaux). Pas de fusion dans `main` sans validation.
Références : `Yaxaanaal_V8/` (maquettes `reference/index.html` et `console.html`, `Ecrans_API_Vue.csv`, `Contrats_HTTP.csv`), `PROMPT_CLAUDE_CODE-2.md`, `BACKEND_INVENTORY.md`.

## Arbitrages à connaître
- **Conflit de charte.** `CLAUDE.md` fixe la charte « C+ sobre » (accent #2BC4E0, échelle de texte 12 à 32 px). Les maquettes V8 définissent trois habillages (Connect Home, Nexus, Control Center). Pour la refonte, les maquettes l'emportent ; la charte C+ reste l'habillage actuel tant que la refonte n'est pas activée. À mettre à jour dans `CLAUDE.md` à la validation.
- **Activation réversible.** `?v8=1` (garde le choix sur le poste), `?v8=0` revient à l'ancienne interface. Sans activation, aucun changement visible (les essais de comparaison restent à 0 différence).
- **Hors périmètre opérationnel** : solaire, interventions, facturation SaaS et multi-tenant (marqués « projet » dans le menu, sans service).

## Lots
| Lot | Contenu | État |
|---|---|---|
| 0 | Dépôt, tag, branches, base de comparaison (`npm test` du front) | Fait. Publication de `develop` et `refonte/frontend-v8` : en attente (envoi refusé par le contrôle d'accès, voir bilan) |
| 1 | Habillage (3 interfaces), activation réversible, menu V8 rattaché aux pages existantes | Codé, à vérifier à l'écran |
| 2 | Coque : en-tête, profil, site, mobile (375/768/1440) | À faire |
| 3 | Tableau de bord, sites, pièces, équipements, capteurs, horaires | À faire |
| 4 | Énergie (compteur, Woyofal, délestage, groupe, anomalies, factures) | À faire |
| 5 | Sécurité (vidéo, alarme, accès, pointage), scénarios, alertes | À faire |
| 6 | Rapports, administration, système | À faire |
| 7 | Proposition séparée : console Super Admin SaaS | À faire |

## Lot 1 : détail
- `frontend/src/commun/habillage.js` : activation, choix de l'interface (`localStorage` `yax.v8`, `yax.ui`, aucun secret).
- `frontend/src/admin/refonte-v8.css` : variables des trois habillages (valeurs lues dans `reference/index.html`), actif sous `html[data-v8="1"]`.
- `frontend/src/admin/coquille/menu-v8.js` + `Menu.vue` : dix entrées du studio, sous-menus rattachés aux pages existantes (les entrées sans service sont marquées « projet »). Les sous-entrées qui sont des onglets d'une page ne sont pas encore reliées à l'onglet (à faire au lot 3).
- Retour arrière : `?v8=0`, ou retirer l'import dans `admin/main.js`.
- **Non vérifié** : rendu à l'écran, contrastes AA des trois habillages, 375/768/1440 px, interface de supervision (`/`) non touchée.
