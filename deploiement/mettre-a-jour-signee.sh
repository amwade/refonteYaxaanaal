#!/usr/bin/env bash
# Mise à jour de la passerelle par version signée (YAX_MAJ=signee ; appelé par mettre-a-jour.sh).
# La CI publie à chaque version de la branche production une release du dépôt privé : yaxaanaal.tar.gz (pages déjà compilées),
# manifeste.json (version, commit, taille, SHA-256) et manifeste.json.sig (Ed25519). La passerelle ne garde que la clé publique.
# Refus, sans rien changer : signature absente ou invalide, archive modifiée ou tronquée, version plus ancienne que celle en place,
# archive aux chemins douteux, syntaxe du serveur en erreur. Même règle de fenêtre, de relance et de retour arrière que mettre-a-jour.sh.
#   mettre-a-jour-signee.sh               règle normale
#   mettre-a-jour-signee.sh --maintenant  applique aussi une version du serveur hors de la fenêtre (ferme les sessions)
# Variables : YAX_CODE (/opt/yaxaanaal) · YAX_DEPOT (propriétaire/dépôt, obligatoire) · YAX_JETON (/etc/yaxaanaal/jeton-lecture :
#   jeton en lecture seule des contenus du dépôt) · YAX_CLE_PUBLIQUE (/etc/yaxaanaal/cle-publique.pem) · YAX_API (https://api.github.com)
#   YAX_FENETRE (21-6) · YAX_CONFIG · YAX_SANTE · YAX_DELAI_SANTE (30) · YAX_RELANCE · YAX_NODE · YAX_HEURE (essais)
# État dans $YAX_CODE/.yax : version, commit, attente, refusee, ancien/ (code précédent, pour le retour arrière).
set -u

CODE=${YAX_CODE:-/opt/yaxaanaal}
DEPOT=${YAX_DEPOT:-}
JETON=${YAX_JETON:-/etc/yaxaanaal/jeton-lecture}
CLE=${YAX_CLE_PUBLIQUE:-/etc/yaxaanaal/cle-publique.pem}
API=${YAX_API:-https://api.github.com}
FENETRE=${YAX_FENETRE:-21-6}
DELAI=${YAX_DELAI_SANTE:-30}
RELANCE=${YAX_RELANCE:-sudo -n systemctl restart yaxaanaal.service}
NODE=${YAX_NODE:-$(command -v node || echo /usr/bin/node)}
SIGN="$(cd "$(dirname "$0")" && pwd)/signature.js"
FORCER=0
[ "${1:-}" = "--maintenant" ] && FORCER=1
PROTEGES=".yax .git node_modules config.json data bin"

log() { echo "$*"; }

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
  if [ "$debut" -le "$fin" ]; then [ "$h" -ge "$debut" ] && [ "$h" -lt "$fin" ]; else [ "$h" -ge "$debut" ] || [ "$h" -lt "$fin" ]; fi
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

sante() {
  local debut=$SECONDS
  while [ $((SECONDS - debut)) -lt "$DELAI" ]; do
    if curl -fsS -o /dev/null --max-time 3 "$1" 2>/dev/null; then echo $((SECONDS - debut)); return 0; fi
    sleep 1
  done
  return 1
}

# Téléchargement avec le jeton passé par l'entrée standard de curl (jamais dans la ligne de commande)
telecharger() { # url, sortie, type
  printf 'header = "Authorization: Bearer %s"\n' "$(tr -d '\r\n' < "$JETON")" | curl -fsSL --max-time 180 -K - -H "Accept: $3" -o "$2" "$1" 2>/dev/null
}

protege() { local p; for p in $PROTEGES; do [ "$1" = "$p" ] && return 0; done; return 1; }
entrees() { find "$1" -mindepth 1 -maxdepth 1 -exec basename {} \; ; }

# Le code en place passe dans .yax/ancien, la version vérifiée prend sa place
echanger() { # dossier de la nouvelle version
  local e
  rm -rf "$CODE/.yax/ancien"; mkdir -p "$CODE/.yax/ancien"
  for e in $(entrees "$CODE"); do protege "$e" || mv "$CODE/$e" "$CODE/.yax/ancien/"; done
  for e in $(entrees "$1"); do protege "$e" || mv "$1/$e" "$CODE/"; done
}
revenir() {
  local e
  for e in $(entrees "$CODE"); do protege "$e" || rm -rf "${CODE:?}/$e"; done
  for e in $(entrees "$CODE/.yax/ancien"); do mv "$CODE/.yax/ancien/$e" "$CODE/"; done
}

refuser() { # raison
  echo "$tag" > "$CODE/.yax/refusee"
  log "Version $tag refusée : $1. La passerelle reste sur la version $actuelle."
}

main() {
  cd "$CODE" 2>/dev/null || { log "Dossier du code introuvable : $CODE"; exit 1; }
  if [ "${1:-}" = "--interface" ]; then log "Pages déjà compilées dans l'archive signée : rien à faire."; exit 0; fi
  [ -n "$DEPOT" ] || { log "YAX_DEPOT (propriétaire/dépôt) non réglé."; exit 1; }
  [ -r "$JETON" ] || { log "Jeton de lecture introuvable ou illisible : $JETON"; exit 1; }
  [ -r "$CLE" ] || { log "Clé publique de signature introuvable ou illisible : $CLE"; exit 1; }
  mkdir -p "$CODE/.yax"
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$CODE/.yax/maj.lock"
    flock -n 9 || { log "Une mise à jour est déjà en cours."; exit 0; }
  fi
  tmp=$(mktemp -d "$CODE/.yax/tmp.XXXXXX") || exit 1
  trap 'rm -rf "$tmp"' EXIT

  actuelle=$(cat "$CODE/.yax/version" 2>/dev/null || echo 0)
  telecharger "$API/repos/$DEPOT/releases/latest" "$tmp/release.json" "application/vnd.github+json" || { log "Dépôt injoignable : nouvel essai au prochain passage."; exit 0; }
  local ids
  ids=$("$NODE" -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), id = (n) => (r.assets || []).find((a) => a.name === n)?.id;
    const [m, s, a] = [id("manifeste.json"), id("manifeste.json.sig"), id("yaxaanaal.tar.gz")];
    if (r.tag_name && m && s && a) console.log([r.tag_name, m, s, a].join(" "));' "$tmp/release.json" 2>/dev/null)
  tag=${ids%% *}
  [ -n "$ids" ] || { log "Dernière release incomplète (manifeste, signature ou archive manquant) : ignorée."; exit 0; }
  # shellcheck disable=SC2086
  set -- $ids
  telecharger "$API/repos/$DEPOT/releases/assets/$2" "$tmp/manifeste.json" "application/octet-stream" \
    && telecharger "$API/repos/$DEPOT/releases/assets/$3" "$tmp/manifeste.json.sig" "application/octet-stream" || { log "Manifeste injoignable : nouvel essai au prochain passage."; exit 0; }

  local res version commit
  if ! res=$("$NODE" "$SIGN" manifeste --fichier "$tmp/manifeste.json" --signature "$tmp/manifeste.json.sig" --cle "$CLE" 2>&1); then
    [ "$FORCER" = 0 ] && [ "$(cat "$CODE/.yax/refusee" 2>/dev/null)" = "$tag" ] && exit 1
    refuser "$res"; exit 1
  fi
  version=${res%%	*}; commit=${res#*	}
  [ "$version" = "$actuelle" ] && exit 0
  if [ "$version" -lt "$actuelle" ]; then
    [ "$FORCER" = 0 ] && [ "$(cat "$CODE/.yax/refusee" 2>/dev/null)" = "$tag" ] && exit 1
    refuser "version $version plus ancienne que la version en place ($actuelle)"; exit 1
  fi
  [ "$FORCER" = 0 ] && [ "$(cat "$CODE/.yax/refusee" 2>/dev/null)" = "$tag" ] && exit 0

  telecharger "$API/repos/$DEPOT/releases/assets/$4" "$tmp/yaxaanaal.tar.gz" "application/octet-stream" || { log "Archive injoignable : nouvel essai au prochain passage."; exit 0; }
  if ! res=$("$NODE" "$SIGN" archive --archive "$tmp/yaxaanaal.tar.gz" --fichier "$tmp/manifeste.json" 2>&1); then refuser "$res"; exit 1; fi
  if tar -tzf "$tmp/yaxaanaal.tar.gz" | grep -qE '(^/|(^|/)\.\.(/|$))'; then refuser "archive aux chemins douteux"; exit 1; fi
  mkdir "$tmp/neuf" && tar -xzf "$tmp/yaxaanaal.tar.gz" -C "$tmp/neuf" || { refuser "archive illisible"; exit 1; }
  [ -f "$tmp/neuf/server.js" ] && [ -f "$tmp/neuf/frontend/dist/index.html" ] && [ -f "$tmp/neuf/frontend/dist/admin/index.html" ] || { refuser "archive sans serveur ou sans pages compilées"; exit 1; }

  local f
  for f in "$tmp/neuf/server.js" "$tmp/neuf/backend/server.js" $(find "$tmp/neuf/backend/core" "$tmp/neuf/backend/modules" -name '*.js' 2>/dev/null); do
    [ -f "$f" ] && ! "$NODE" --check "$f" 2>/dev/null && { refuser "erreur de syntaxe dans ${f#"$tmp"/neuf/}"; exit 1; }
  done

  local serveur=0 p
  for p in server.js backend/server.js backend/package.json backend/core backend/modules; do
    diff -rq "$CODE/$p" "$tmp/neuf/$p" >/dev/null 2>&1 || serveur=1
  done
  if [ "$serveur" = 1 ] && ! dans_fenetre; then
    if [ "$(cat "$CODE/.yax/attente" 2>/dev/null)" != "$tag" ]; then
      echo "$tag" > "$CODE/.yax/attente"
      log "Version $tag vérifiée et en attente : elle change le serveur, appliquée $(fenetre_texte) (ou mettre-a-jour.sh --maintenant)."
    fi
    exit 0
  fi
  rm -f "$CODE/.yax/attente"

  echanger "$tmp/neuf"
  if [ "$serveur" = 1 ]; then
    local url t; url=$(adresse_sante)
    if ! $RELANCE; then
      revenir; refuser "relance impossible ($RELANCE) ; vérifier la règle sudo"; exit 1
    fi
    if ! t=$(sante "$url"); then
      revenir; echo "$tag" > "$CODE/.yax/refusee"
      if $RELANCE && sante "$url" >/dev/null; then log "Version $tag sans réponse $DELAI s après la relance : retour à la version $actuelle, en service."
      else log "Version $tag sans réponse après la relance ; retour à la version $actuelle, qui ne répond pas non plus : voir journalctl -u yaxaanaal."; fi
      exit 1
    fi
    log "Version $tag ($version, commit $commit) en service : serveur relancé, réponse en $t s."
  else
    log "Version $tag ($version, commit $commit) en place sans redémarrage (pages, outils ou documentation)."
  fi
  echo "$version" > "$CODE/.yax/version"; echo "$commit" > "$CODE/.yax/commit"; rm -f "$CODE/.yax/refusee"
  exit 0
}

tag=""; actuelle=0; tmp=""
main "$@"
