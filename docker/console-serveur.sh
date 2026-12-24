#!/usr/bin/env bash
# Sur le serveur (root) : console de l'éditeur en conteneur, à côté de la plateforme sans la toucher. Appelé par docker/console.sh.
#   console-serveur.sh installer <nom du certificat>   installer ou mettre à jour
#   console-serveur.sh retour                          revenir à la version d'avant (données gardées)
#   console-serveur.sh sauvegarder                     copie des données (lancé chaque jour)
#   console-serveur.sh certificat                      reprendre le certificat renouvelé et relancer (lancé par certbot)
# Le certificat est celui de la plateforme (docker/https.sh) : même nom, autre port.
set -Eeuo pipefail # -E : le retour automatique vaut aussi pour un échec à l'intérieur d'une fonction

CODE=/opt/yaxaanaal-console
NOUVEAU=/opt/yaxaanaal-console-nouveau
TLS=/opt/yaxaanaal-console-tls
GARDE=/root/yaxaanaal-console-sauvegardes
IMAGE=yaxaanaal-console
VOLUME=yaxaanaal-console_donnees
CERTS=/etc/letsencrypt/live/yaxaanaal-v2
CROCHET=/etc/letsencrypt/renewal-hooks/deploy/yaxaanaal-console.sh
QUOTIDIEN=/etc/cron.daily/yaxaanaal-console
PORT_LOCAL=4000 PORT_CONSOLE=9443 # les mêmes que docker/console.yml

dire() { echo "== $*"; }
dc() { docker compose -f "$CODE/docker/console.yml" "$@"; }
donnees() { docker volume inspect -f '{{.Mountpoint}}' "$VOLUME"; }
tourne() { [ -f "$CODE/docker/console.yml" ] && dc ps --status running --services 2>/dev/null | grep -qx console; }

en_service() {
  for _ in $(seq 1 30); do
    if curl -fs -o /dev/null --max-time 3 "http://127.0.0.1:$PORT_LOCAL/api/auth/me" \
      && curl -fsk -o /dev/null --max-time 3 "https://127.0.0.1:$PORT_CONSOLE/connexion"; then
      sleep 10 # un programme qui tombe juste après avoir répondu est relancé par Docker : on revérifie
      curl -fs -o /dev/null --max-time 5 "http://127.0.0.1:$PORT_LOCAL/api/auth/me" && return 0
    fi
    sleep 2
  done
  return 1
}

# La console tourne sans droits (utilisateur 1000) : elle lit une copie, pas le dossier de certbot
copier_certificat() {
  install -d -o 1000 -g 1000 -m 0700 "$TLS"
  install -o 1000 -g 1000 -m 0600 "$CERTS/privkey.pem" "$TLS/privkey.pem"
  install -o 1000 -g 1000 -m 0644 "$CERTS/fullchain.pem" "$TLS/fullchain.pem"
}

# Données de la console (comptes, clients, factures), 30 dernières copies. tar répond 1 si le journal s'allonge pendant la copie.
sauvegarder() {
  docker volume inspect "$VOLUME" >/dev/null 2>&1 || return 0
  install -d -m 0700 "$GARDE"
  local f code=0
  f="$GARDE/console-$(date +%Y%m%d%H%M%S).tar.gz"
  (umask 077; tar -C "$(donnees)" -czf "$f" .) || code=$?
  [ "$code" -le 1 ] || { echo "La sauvegarde a échoué."; return 1; }
  tar -tzf "$f" >/dev/null
  echo "   sauvegarde : $f"
  ls -1t "$GARDE"/console-*.tar.gz | tail -n +31 | while read -r vieille; do rm -f -- "$vieille"; done
}

remettre() {
  dire "Remise en service de la version d'avant"
  dc stop || true
  if [ -d "$CODE-avant" ]; then
    rm -rf -- "/opt/yaxaanaal-console-echec"
    [ ! -d "$CODE" ] || mv "$CODE" "/opt/yaxaanaal-console-echec"
    mv "$CODE-avant" "$CODE"
  fi
  docker tag "$IMAGE:avant" "$IMAGE:latest"
  dc up -d --no-build --force-recreate
  if en_service; then dire "La version d'avant répond de nouveau."
  else dire "La version d'avant ne répond pas. Journal :"; dc logs --tail 40 console; fi
}

installer() {
  local nom=$1 p mise_a_jour="" libre

  # La liaison SSH peut tomber au milieu : l'installation va au bout, et ce qu'elle dit reste sur le serveur
  install -d -m 0700 "$GARDE"
  exec > >(tee --output-error=warn-nopipe -a "$GARDE/installation.log") 2>&1
  trap '' HUP PIPE

  dire "Contrôles"
  docker compose version >/dev/null 2>&1 || { echo "Docker absent : installez d'abord la plateforme (docker/installer.sh). Rien n'est changé."; exit 1; }
  [ -s "$CERTS/fullchain.pem" ] && [ -s "$CERTS/privkey.pem" ] || { echo "Pas de certificat : lancez d'abord docker/https.sh sur ce serveur. Rien n'est changé."; exit 1; }
  openssl x509 -noout -checkhost "$nom" -in "$CERTS/fullchain.pem" | grep -q "does match" || { echo "Le certificat du serveur n'est pas au nom de $nom. Rien n'est changé."; exit 1; }
  if tourne; then mise_a_jour=1
  else
    for p in $PORT_LOCAL $PORT_CONSOLE; do
      [ -z "$(ss -ltnH "sport = :$p")" ] || { echo "Le port $p est déjà pris par un autre programme. Rien n'est changé."; exit 1; }
    done
  fi
  libre=$(df -B1 --output=avail /opt | tail -1 | tr -d ' ')
  echo "   place libre : $((libre / 1048576)) Mo"
  [ "$libre" -gt $((3 * 1073741824)) ] || { echo "Moins de 3 Go libres : rien n'est changé."; exit 1; }

  dire "Construction de l'image (la plateforme continue de tourner)"
  copier_certificat
  if docker image inspect "$IMAGE:latest" >/dev/null 2>&1; then docker tag "$IMAGE:latest" "$IMAGE:avant"; fi
  if ! docker compose -f "$NOUVEAU/docker/console.yml" build console; then
    echo "La construction a échoué : rien n'est changé."; exit 1
  fi

  dire "Sauvegarde et démarrage"
  sauvegarder
  if [ -n "$mise_a_jour" ]; then
    trap 'trap - ERR INT TERM; remettre; exit 1' ERR INT TERM
    dc stop
    rm -rf -- "/opt/yaxaanaal-console-avant"
    mv "$CODE" "$CODE-avant"
  else
    rm -rf -- "/opt/yaxaanaal-console"
  fi
  mv "$NOUVEAU" "$CODE"
  dc up -d --no-build --force-recreate
  if ! en_service; then
    echo "La console ne répond pas. Journal :"; dc logs --tail 40 console
    trap - ERR INT TERM
    if [ -n "$mise_a_jour" ]; then remettre; else dc down; echo "Console arrêtée. La plateforme n'est pas touchée."; fi
    exit 1
  fi
  trap - ERR INT TERM

  dire "Renouvellement du certificat et sauvegarde quotidienne"
  install -d "$(dirname "$CROCHET")"
  cat > "$CROCHET" <<'FIN'
#!/bin/sh
[ "$(basename "${RENEWED_LINEAGE:-}")" = yaxaanaal-v2 ] || exit 0
exec bash /opt/yaxaanaal-console/docker/console-serveur.sh certificat
FIN
  chmod 0755 "$CROCHET"
  if [ -d "$(dirname "$QUOTIDIEN")" ]; then
    printf '#!/bin/sh\nexec bash /opt/yaxaanaal-console/docker/console-serveur.sh sauvegarder >/dev/null\n' > "$QUOTIDIEN"
    chmod 0755 "$QUOTIDIEN"
  else
    echo "ATTENTION : pas de tâches quotidiennes sur ce serveur, aucune sauvegarde automatique."
  fi
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow "$PORT_CONSOLE/tcp" >/dev/null; fi

  curl -fs -o /dev/null --max-time 5 --resolve "$nom:$PORT_CONSOLE:127.0.0.1" "https://$nom:$PORT_CONSOLE/connexion" \
    || echo "ATTENTION : le certificat servi n'est pas reconnu. Les plateformes des clients refuseraient la console."

  dire "Console en service : https://$nom:$PORT_CONSOLE/"
  [ -s "$(donnees)/comptes.json" ] || echo "   aucun compte pour l'instant : créez le premier par le tunnel indiqué ci-dessous"
}

retour() {
  [ -d "$CODE-avant" ] || { echo "Aucune version d'avant gardée."; exit 1; }
  sauvegarder
  remettre
}

certificat() {
  copier_certificat
  if tourne; then dc restart console >/dev/null; fi
}

case "${1:-}" in
  installer) installer "${2:?nom du certificat}" ;;
  retour) retour ;;
  sauvegarder) sauvegarder ;;
  certificat) certificat ;;
  *) echo "Usage : console-serveur.sh installer <nom> | retour | sauvegarder | certificat"; exit 1 ;;
esac
exit
