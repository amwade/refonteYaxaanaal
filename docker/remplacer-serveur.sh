#!/usr/bin/env bash
# Sur le serveur (root), appelé par docker/remplacer.sh. La version 1 (ports 80 et 443) n'est pas touchée.
#   remplacer-serveur.sh remplacer <dossier du code attendu en service> [--quand-meme]
#   remplacer-serveur.sh retour
# Ordre : contrôles et construction pendant que l'ancienne version tourne, puis arrêt, copie des trois volumes,
# échange du code, démarrage et contrôle. Si la nouvelle version ne répond pas, l'ancienne est remise d'elle-même.
# Les volumes (base, fichiers, données) restent les mêmes : rien n'est importé ni effacé.
set -Eeuo pipefail # -E : le retour automatique vaut aussi pour un échec à l'intérieur d'une fonction

CODE=/opt/yaxaanaal-v2
NOUVEAU=/opt/yaxaanaal-v2-nouveau
GARDE=/root/yaxaanaal-sauvegardes
IMAGE=yaxaanaal-v2
DATE=$(date +%Y%m%d%H%M%S)

dire() { echo "== $*"; }
dc() { docker compose -f "$CODE/docker/compose.yml" "$@"; }
reglage() { sed -n "s/^$1=//p" "$CODE/docker/.env" 2>/dev/null | tail -1; }
volume() { docker volume inspect -f '{{.Mountpoint}}' "${IMAGE}_$1"; }

# Adresses ouvertes sans session quels que soient les réglages : /api/config répond 401 quand la supervision exige une connexion
en_service() {
  local http https
  http=$(reglage PORT_HTTP); https=$(reglage PORT_HTTPS)
  for _ in $(seq 1 60); do
    if curl -fs -o /dev/null --max-time 3 "http://127.0.0.1:${http:-8080}/api/auth/me" \
      && curl -fsk -o /dev/null --max-time 3 "https://127.0.0.1:${https:-8443}/connexion"; then
      sleep 20 # une passerelle qui tombe juste après avoir répondu est relancée par Docker : on revérifie
      curl -fs -o /dev/null --max-time 5 "http://127.0.0.1:${http:-8080}/api/auth/me" && return 0
    fi
    sleep 2
  done
  return 1
}

# Nombre d'enregistrements par table : des nombres seulement, jamais de contenu
inventaire() {
  dc exec -T base psql -U yaxaanaal_app -d yaxaanaal -At -F' ' -c "select table_schema||'.'||table_name,
    (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
    from information_schema.tables where table_schema not in ('pg_catalog','information_schema') order by 1"
}

comparer() { # <avant> <après> : tables qui ont moins d'enregistrements qu'avant
  awk 'NR==FNR { avant[$1]=$2; next } { apres[$1]=$2 }
       END { n=0; t=0; for (k in avant) { t+=avant[k]; if (apres[k]+0 < avant[k]) { print "   ATTENTION " k " : " avant[k] " avant, " apres[k]+0 " après"; n++ } }
             print "   " t " enregistrements avant ; tables qui en ont perdu : " n }' "$1" "$2"
}

remettre() { # <date de la version d'avant>
  dire "Remise en service de la version d'avant"
  if [ -d "$CODE-avant-$1" ]; then
    [ ! -d "$CODE" ] || mv "$CODE" "$CODE-echec-$DATE"
    mv "$CODE-avant-$1" "$CODE"
  fi
  docker tag "$IMAGE:avant-$1" "$IMAGE:latest"
  dc up -d --no-build
  if en_service; then dire "La version d'avant répond de nouveau."
  else dire "La version d'avant ne répond pas. Journal :"; dc logs --tail 40 passerelle; fi
}

remplacer() {
  local reference=$1 force=${2:-} ecarts="" p secrets besoin libre copie

  # La liaison SSH peut tomber au milieu : le remplacement va au bout, et ce qu'il dit reste sur le serveur
  install -d -m 0700 "$GARDE"
  exec > >(tee --output-error=warn-nopipe -a "$GARDE/$DATE.log") 2>&1
  trap '' HUP PIPE

  dire "Contrôles"
  [ -f "$CODE/docker/compose.yml" ] || { echo "Pas de version 2 installée dans $CODE."; exit 1; }
  dc ps --status running --services | grep -qx passerelle || { echo "La passerelle de la version 2 ne tourne pas : rien n'est changé."; exit 1; }
  for p in server.js Dockerfile backend/server.js backend/core backend/modules backend/tools docker/compose.yml docker/demarrer-conteneur.js frontend/src frontend/pages; do
    [ -e "$reference/$p" ] || [ -e "$CODE/$p" ] || continue # absent des deux côtés : frontend/pages depuis la refonte
    ecarts+=$(diff -rq -x node_modules "$reference/$p" "$CODE/$p" 2>&1 || true)$'\n'
  done
  ecarts=$(printf '%s' "$ecarts" | sed '/^$/d')
  if [ -n "$ecarts" ]; then
    echo "Le code en service diffère de celui attendu :"
    printf '%s\n' "$ecarts" | head -30
    [ "$force" = --quand-meme ] || { echo "Rien n'est changé."; exit 3; }
  else
    echo "   le code en service est bien celui attendu"
  fi
  besoin=$(du -sbc "$(volume base)" "$(volume fichiers)" "$(volume donnees)" | tail -1 | cut -f1)
  libre=$(df -B1 --output=avail /opt | tail -1 | tr -d ' ')
  echo "   données : $((besoin / 1048576)) Mo · place libre : $((libre / 1048576)) Mo"
  [ "$libre" -gt $((besoin * 2 + 3 * 1073741824)) ] || { echo "Pas assez de place pour la sauvegarde et la construction : rien n'est changé."; exit 1; }

  dire "Construction de la nouvelle image (l'ancienne version continue de tourner)"
  cp "$CODE/docker/.env" "$NOUVEAU/docker/.env"
  docker tag "$IMAGE:latest" "$IMAGE:avant-$DATE"
  if ! docker compose -f "$NOUVEAU/docker/compose.yml" build passerelle; then
    docker tag "$IMAGE:avant-$DATE" "$IMAGE:latest"
    echo "La construction a échoué : rien n'est changé."; exit 1
  fi

  dire "Arrêt et sauvegarde"
  copie="$GARDE/$DATE"
  install -d -m 0700 "$copie"
  trap 'trap - ERR INT TERM; remettre "$DATE"; exit 1' ERR INT TERM
  dc stop passerelle
  inventaire > "$copie/inventaire-avant.txt"
  dc stop
  for p in base fichiers donnees; do
    tar -C "$(volume $p)" -czf "$copie/$p.tar.gz" .
    tar -tzf "$copie/$p.tar.gz" >/dev/null
    echo "   $p : $(du -h "$copie/$p.tar.gz" | cut -f1)"
  done
  secrets=$(reglage SECRETS); secrets=${secrets:-/opt/yaxaanaal-v2-secrets}
  cp -a "$secrets" "$copie/secrets"

  dire "Démarrage de la nouvelle version"
  mv "$CODE" "$CODE-avant-$DATE"
  mv "$NOUVEAU" "$CODE"
  dc up -d --no-build
  if ! en_service; then
    echo "La nouvelle version ne répond pas. Journal :"; dc logs --tail 40 passerelle
    trap - ERR INT TERM; remettre "$DATE"; exit 1
  fi
  trap - ERR INT TERM

  dire "Données"
  inventaire > "$copie/inventaire-apres.txt"
  comparer "$copie/inventaire-avant.txt" "$copie/inventaire-apres.txt"
  dc logs passerelle 2>&1 | grep -ciE "illisible|non enregistré" | sed 's/^/   lignes du journal signalant une donnée illisible : /' || true

  dire "Nouvelle version en service"
  echo "   sauvegarde sur le serveur : $copie"
  echo "   revenir en arrière, depuis le Mac : bash docker/remplacer.sh <adresse> --retour"
}

retour() {
  local avant
  avant=$(ls -d "$CODE"-avant-* 2>/dev/null | sort | tail -1) || true
  [ -n "$avant" ] || { echo "Aucune version d'avant gardée."; exit 1; }
  dc stop
  remettre "${avant##*-avant-}"
}

case "${1:-}" in
  remplacer) remplacer "${2:?dossier du code attendu}" "${3:-}" ;;
  retour) retour ;;
  *) echo "Usage : remplacer-serveur.sh remplacer <référence> [--quand-meme] | retour"; exit 1 ;;
esac
exit
