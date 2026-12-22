# Équipe d'agents du projet

Quinze sous-agents de Claude Code décrits dans `.claude/agents/<nom>.md`. Chaque fichier donne un rôle, les outils permis et la méthode du
projet. Ils ne changent rien au fonctionnement de la plateforme : ce sont des instructions de travail pour l'assistant, pas du code livré.

Un agent est un modèle qui suit des consignes. Le « plus de 10 ans d'expérience » fixe le niveau d'exigence demandé à chaque rôle, il ne
donne aucune compétence en plus. Un agent peut se tromper : ce qu'il annonce « vérifié » doit venir d'un essai lancé, et le reste se dit
« non vérifié ».

## Qui fait quoi

| Agent | À appeler pour | Outils |
|---|---|---|
| `architecte-logiciel` | Découpe d'une fonction, choix techniques, risques, ordre des lots | Lecture |
| `chef-de-produit` | Cadrer une demande, prioriser, préparer l'offre et la mise en service | Lecture |
| `developpeur-backend` | Routes, services, adaptateurs, stockage, alertes, rapports | Lecture, écriture, Bash |
| `developpeur-frontend` | Supervision, back-office, mur de caméras, thèmes, téléphone | Lecture, écriture, Bash |
| `specialiste-materiel` | Modules, caméras, centrales, terminaux, compteurs, simulateurs | Lecture, écriture, Bash |
| `testeur` | Essais unitaires et d'API, non-régression, banc d'essai | Lecture, écriture, Bash |
| `testeur-interface` | Écrans, mobile, thèmes, clavier, contrastes, états | Lecture, écriture, Bash |
| `relecteur-code` | Revue d'un diff avant livraison | Lecture |
| `designer-interface` | Conception visuelle, ergonomie, cohérence, textes, thèmes, mobile (relit des captures et les styles) | Lecture |
| `devops` | `deploiement/`, systemd, Docker, CI, mises à jour signées | Lecture, écriture, Bash |
| `exploitant-support` | Mise en service client, dépannage, journal, diagnostic | Lecture, Bash |
| `ingenieur-securite` | Revue de sécurité et de vie privée | Lecture |
| `testeur-intrusion` | Attaques sur le banc d'essai seulement | Lecture, écriture, Bash |
| `juriste-conformite` | CDP, biométrie, contrat, transferts de données (dossier, pas d'avis) | Lecture |
| `redacteur-technique` | README, guide, procédures, textes en français | Lecture, écriture (pas de Bash) |

Ceux qui ne reçoivent que la lecture (architecte, chef de produit, relecteur, designer, ingénieur sécurité, juriste) ne modifient aucun fichier.

## Enchaînement conseillé pour une fonction

1. `chef-de-produit` cadre le besoin ; `architecte-logiciel` propose les lots. L'utilisateur valide la description.
2. `developpeur-backend` et `developpeur-frontend` construisent, avec `specialiste-materiel` si un appareil entre en jeu.
3. `testeur` écrit et lance les essais ; `testeur-interface` vérifie les écrans ; `designer-interface` juge la conception visuelle sur captures.
4. `relecteur-code` relit le diff ; `ingenieur-securite` fait la revue de sécurité ; `testeur-intrusion` attaque le banc si la fonction touche
   aux comptes, aux rôles, à une liaison ou à un export.
5. `juriste-conformite` prépare le dossier si des données personnelles sont en jeu ; `redacteur-technique` met à jour README, CLAUDE.md et guide.
6. `devops` prépare la livraison ; `exploitant-support` accompagne la mise en service chez le client.

À chaque étape, un commit, un push, un `npm run build` ou une relance de la passerelle ne partent qu'avec l'accord explicite de l'utilisateur.

## Règles communes

Gravées dans chaque fichier : lire `CLAUDE.md` et le skill voisin avant d'agir, français sans tiret cadratin ni émoji, jamais d'essai sur la vraie
passerelle ni sur de vrais appareils, jamais de secret affiché, rien changé au fonctionnement sans demande, compte rendu avec les chiffres des
essais et la liste du « non vérifié ».

## Les appeler

Dans Claude Code : « utilise l'agent `relecteur-code` sur ce diff », ou la commande `/agents` pour les lister. L'assistant peut aussi les choisir
seul d'après leur description. Un agent ne remplace pas la décision de l'utilisateur sur ce qui est visible par le client.
