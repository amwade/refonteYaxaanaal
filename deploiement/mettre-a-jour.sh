#!/usr/bin/env bash
# Mise à jour continue de la passerelle Yaxaanaal depuis la branche production du dépôt.
# Lancé toutes les 5 min par yaxaanaal-maj.timer (compte yaxaanaal), ou à la main :
#   deploiement/mettre-a-jour.sh                règle normale
#   deploiement/mettre-a-jour.sh --maintenant   applique aussi une version du serveur hors de la fenêtre (ferme les sessions)
#   deploiement/mettre-a-jour.sh --interface    compile seulement l'interface de la version en place (installation)
# Règle :
# - aucune nouvelle version : rien ;
# - pages, outils, essais ou documentation seulement : appliqué tout de suite, sans redémarrage (pages lues sur le disque) ;
# - serveur (server.js, backend/server.js, backend/core/, backend/modules/, backend/package.json) : appliqué dans la fenêtre YAX_FENETRE, car le redémarrage ferme les sessions ;
#   syntaxe vérifiée avant, passerelle relancée puis contrôlée ; sans réponse, retour à la version précédente.
#   Tant qu'une version du serveur attend, rien d'autre n'est appliqué (pas de nouvelles pages sur un ancien serveur).
#   Une version refusée n'est pas réessayée : en publier une nouvelle (ou --maintenant pour réessayer).
# - interface : frontend/ est compilé sur la passerelle (npm ci, vite build) vers frontend/dist, qui n'est pas dans le dépôt ;
#   en cas d'échec, la compilation précédente reste en place et n'est pas retentée avant une nouvelle version (ou --maintenant).
# Jamais de fusion : la version en place doit être un ancêtre de production, sinon arrêt, à régler à la main.
# Variables : YAX_CODE (/opt/yaxaanaal) · YAX_BRANCHE (production) · YAX_FENETRE (21-6 : de 21 h à 6 h ; toujours ; jamais)
#   YAX_CONFIG (lu pour le port) · YAX_SANTE (adresse contrôlée) · YAX_DELAI_SANTE (30 s) · YAX_RELANCE (commande de relance)
#   YAX_MAJ (git par défaut ; signee : mises à jour signées, voir mettre-a-jour-signee.sh)
#   YAX_NODE (node) · YAX_NPM (npm à côté de node) · YAX_HEURE (heure simulée, essais seulement)
set -u

CODE=${YAX_CODE:-/opt/yaxaanaal}
BRANCHE=${YAX_BRANCHE:-production}
FENETRE=${YAX_FENETRE:-21-6}
DELAI=${YAX_DELAI_SANTE:-30}
RELANCE=${YAX_RELANCE:-sudo -n systemctl restart yaxaanaal.service}
NODE=${YAX_NODE:-$(command -v node || echo /usr/bin/node)}
# Version signée (releases du dépôt privé, clé publique sur la passerelle) : script à part, voir mettre-a-jour-signee.sh
if [ "${YAX_MAJ:-git}" = signee ]; then exec "$(cd "$(dirname "$0")" && pwd)/mettre-a-jour-signee.sh" "$@"; fi
FORCER=0
[ "${1:-}" = "--maintenant" ] && FORCER=1
INTERFACE=0
[ "${1:-}" = "--interface" ] && INTERFACE=1

log() { echo "$*"; }
court() { git rev-parse --short "$1"; }

dans_fenetre() {
  [ "$FORCER" = 1 ] && return 0
  case "$FENETRE" in
    toujours) return 0 ;;
    jamais) return 1 ;;
    [0-9]*-[0-9]*) ;;
    *) log "YAX_FENETRE invalide : « $FENETRE » (exemple : 21-6, toujours, jamais)."; return 1 ;;
  esac
  local debut=$((10#${FENETRE%-*})) fin=$((10#${FENETRE#*-})) h
  h=${YAX_HEURE:-$(date +%H)}
  h=$((10#$h))
  if [ "$debut" -le "$fin" ]; then
    [ "$h" -ge "$debut" ] && [ "$h" -lt "$fin" ]
  else
    [ "$h" -ge "$debut" ] || [ "$h" -lt "$fin" ]
  fi
}

fenetre_texte() {
  case "$FENETRE" in
    toujours) echo "au prochain passage" ;;
    jamais) echo "seulement à la main" ;;
    *) echo "entre $((10#${FENETRE%-*})) h et $((10#${FENETRE#*-})) h" ;;
  esac
}

adresse_sante() {
  if [ -n "${YAX_SANTE:-}" ]; then echo "$YAX_SANTE"; return; fi
  local port=3000
  if [ -n "${YAX_CONFIG:-}" ] && [ -f "$YAX_CONFIG" ]; then
    port=$("$NODE" -e 'try { const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(Number(c.port) || 3000); } catch { console.log(3000); }' "$YAX_CONFIG")
  fi
  echo "http://127.0.0.1:$port/api/config"
}

# Attend une réponse de la passerelle pendant DELAI secondes ; écrit le temps mis
sante() {
  local debut=$SECONDS
  while [ $((SECONDS - debut)) -lt "$DELAI" ]; do
    if curl -fsS -o /dev/null --max-time 3 "$1" 2>/dev/null; then echo $((SECONDS - debut)); return 0; fi
    sleep 1
  done
  return 1
}

# Compile frontend/ si frontend/dist ne correspond pas à la version en place. Construit à côté puis remplace d'un coup.
compiler() {
  local voulu npm trace
  [ -f frontend/package.json ] || return 0
  voulu=$(git rev-parse HEAD:frontend) || return 1
  [ "$(cat frontend/dist/.version 2>/dev/null)" = "$voulu" ] && return 0
  [ "$FORCER" = 0 ] && [ "$INTERFACE" = 0 ] && [ "$(cat "$gitdir/yax-interface-refusee" 2>/dev/null)" = "$voulu" ] && return 1
  npm=${YAX_NPM:-$(dirname "$(readlink -f "$NODE")")/npm}
  trace="$gitdir/yax-interface.log"
  if (
    cd frontend &&
    export PATH="$(dirname "$npm"):$PATH" npm_config_cache="$gitdir/npm-cache" &&
    rm -rf dist-neuf &&
    "$npm" ci --no-audit --no-fund &&
    "$npm" run build:vers --silent
  ) > "$trace" 2>&1 && [ -f frontend/dist-neuf/index.html ] && [ -f frontend/dist-neuf/admin/index.html ]; then
    echo "$voulu" > frontend/dist-neuf/.version
    rm -rf frontend/dist && mv frontend/dist-neuf frontend/dist
    rm -f "$gitdir/yax-interface-refusee"
    log "Interface compilée."
  else
    rm -rf frontend/dist-neuf
    echo "$voulu" > "$gitdir/yax-interface-refusee"
    log "Compilation de l'interface en échec (détail : $trace). Les pages précédentes restent en place."
    return 1
  fi
}

main() {
  cd "$CODE" 2>/dev/null || { log "Dossier du code introuvable : $CODE"; exit 1; }
  local gitdir
  gitdir=$(git rev-parse --absolute-git-dir 2>/dev/null) || { log "$CODE n'est pas un dépôt git."; exit 1; }
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$gitdir/yax-maj.lock"
    flock -n 9 || { log "Une mise à jour est déjà en cours."; exit 0; }
  fi
  if [ "$INTERFACE" = 1 ]; then compiler; exit $?; fi
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    log "Fichiers du code modifiés sur la passerelle (git status) : mise à jour suspendue. Annuler ces modifications ou les publier par le dépôt."
    exit 1
  fi
  if ! git fetch --quiet origin "$BRANCHE"; then
    log "Dépôt injoignable : nouvel essai au prochain passage."
    exit 0
  fi

  local avant apres
  avant=$(git rev-parse HEAD)
  apres=$(git rev-parse "origin/$BRANCHE")
  if [ "$avant" = "$apres" ]; then compiler; exit 0; fi
  if [ "$FORCER" = 0 ] && [ "$(cat "$gitdir/yax-refusee" 2>/dev/null)" = "$apres" ]; then exit 0; fi
  if ! git merge-base --is-ancestor "$avant" "$apres"; then
    log "La branche $BRANCHE ne prolonge pas la version en place ($(court "$avant")) : historique réécrit. Mise à jour refusée, à régler à la main."
    exit 1
  fi

  local fichiers serveur nb
  fichiers=$(git diff --name-only "$avant" "$apres")
  nb=$(printf '%s\n' "$fichiers" | grep -c .)
  serveur=$(printf '%s\n' "$fichiers" | grep -E '^(server\.js|backend/(server\.js|package\.json|core/|modules/))' || true)

  if [ -z "$serveur" ]; then
    if ! git merge --ff-only --quiet "$apres"; then
      log "Version $(court "$apres") non appliquée : git merge a échoué (fichier non suivi en conflit ?)."
      exit 1
    fi
    compiler
    log "Version $(court "$apres") en place sans redémarrage ($nb fichier(s) : pages, outils ou documentation)."
    exit 0
  fi

  if ! dans_fenetre; then
    if [ "$(cat "$gitdir/yax-attente" 2>/dev/null)" != "$apres" ]; then
      echo "$apres" > "$gitdir/yax-attente"
      log "Version $(court "$apres") en attente : elle change le serveur ($(echo $serveur)), appliquée $(fenetre_texte) (ou mettre-a-jour.sh --maintenant)."
    fi
    exit 0
  fi
  rm -f "$gitdir/yax-attente"

  if ! git merge --ff-only --quiet "$apres"; then
    log "Version $(court "$apres") non appliquée : git merge a échoué (fichier non suivi en conflit ?)."
    exit 1
  fi
  # Syntaxe du serveur avant toute relance : une erreur ne coupe pas la passerelle
  local f
  for f in $(git ls-files 'server.js' 'backend/server.js' 'backend/core/*.js' 'backend/modules/*.js'); do
    if ! "$NODE" --check "$f" 2>/dev/null; then
      git reset --hard --quiet "$avant"
      echo "$apres" > "$gitdir/yax-refusee"
      log "Version $(court "$apres") refusée : erreur de syntaxe dans $f. La passerelle reste sur $(court "$avant"), sans redémarrage."
      exit 1
    fi
  done

  compiler
  local url t
  url=$(adresse_sante)
  if ! $RELANCE; then
    git reset --hard --quiet "$avant"
    compiler
    log "Relance impossible ($RELANCE) : version $(court "$apres") non appliquée, la passerelle reste sur $(court "$avant"). Vérifier la règle sudo (deploiement/sudoers-yaxaanaal)."
    exit 1
  fi
  if t=$(sante "$url"); then
    log "Version $(court "$apres") en service : serveur relancé, réponse en $t s ($nb fichier(s))."
    exit 0
  fi

  git reset --hard --quiet "$avant"
  echo "$apres" > "$gitdir/yax-refusee"
  compiler
  if $RELANCE && t=$(sante "$url"); then
    log "Version $(court "$apres") sans réponse $DELAI s après la relance : retour à $(court "$avant"), en service."
  else
    log "Version $(court "$apres") sans réponse après la relance ; retour à $(court "$avant"), qui ne répond pas non plus : voir journalctl -u yaxaanaal."
  fi
  exit 1
}

main "$@"
