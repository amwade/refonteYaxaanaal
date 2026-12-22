#!/usr/bin/env bash
# Certificat Let's Encrypt de la version 2 pour un sous-domaine DuckDNS (root, sur le serveur).
#   bash /opt/yaxaanaal-v2/docker/https.sh <nom>.duckdns.org <adresse du serveur>
# Validation par le DNS : les ports 80 et 443 (version 1) ne sont pas touchés. Le jeton DuckDNS est demandé sans
# s'afficher et gardé dans /opt/yaxaanaal-v2-secrets/duckdns. Les sous-commandes dns-poser, dns-effacer et deployer sont
# appelées par certbot, à partir de la copie de ce script gardée hors du dossier du code.
set -euo pipefail

SECRETS=/opt/yaxaanaal-v2-secrets
JETON="$SECRETS/duckdns"
COPIE=/usr/local/lib/yaxaanaal-v2/https.sh
CERT=yaxaanaal-v2

# Le jeton passe par un fichier, pour ne pas apparaître dans la liste des processus
duckdns() { # <nom complet> <paramètre…>
  local nom=${1%.duckdns.org} args=() p reponse; shift
  for p in "$@"; do args+=(--data-urlencode "$p"); done
  reponse=$(curl -fsS -G --max-time 30 --data-urlencode "domains=$nom" --data-urlencode "token@$JETON" "${args[@]}" https://www.duckdns.org/update) || return 1
  [ "$reponse" = OK ] || { echo "DuckDNS refuse : vérifiez le nom et le jeton." >&2; return 1; }
}

# Copie le certificat dans les données de la passerelle (utilisateur 1000 du conteneur), qui le relit toutes les 10 min
deployer() { # <dossier du certificat>
  local tls
  tls="$(docker volume inspect -f '{{.Mountpoint}}' yaxaanaal-v2_donnees)/data/tls"
  install -d -o 1000 -g 1000 -m 0700 "$tls"
  install -o 1000 -g 1000 -m 0600 "$1/privkey.pem" "$tls/custom.key.tmp"
  install -o 1000 -g 1000 -m 0644 "$1/fullchain.pem" "$tls/custom.crt.tmp"
  mv "$tls/custom.key.tmp" "$tls/custom.key"
  mv "$tls/custom.crt.tmp" "$tls/custom.crt"
}

case "${1:-}" in
  dns-poser) duckdns "$CERTBOT_DOMAIN" "txt=$CERTBOT_VALIDATION"; sleep 60; exit ;;
  dns-effacer) duckdns "$CERTBOT_DOMAIN" "txt=efface" "clear=true"; exit ;;
  deployer) deployer "${RENEWED_LINEAGE:?}"; exit ;;
esac

NOM=${1:-} ADRESSE=${2:-}
[ "$(id -u)" = 0 ] || { echo "À lancer en root."; exit 1; }
echo "$NOM" | grep -Eq '^[a-z0-9-]+\.duckdns\.org$' || { echo "Indiquez le nom complet, par exemple monnom.duckdns.org."; exit 1; }
echo "$ADRESSE" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' || { echo "Indiquez ensuite l'adresse IPv4 du serveur."; exit 1; }
docker volume inspect yaxaanaal-v2_donnees >/dev/null 2>&1 || { echo "Installez d'abord la version 2 (docker/installer.sh)."; exit 1; }

install -d -m 0700 "$SECRETS"
if [ ! -s "$JETON" ]; then
  printf 'Jeton DuckDNS (collez-le, il ne s’affiche pas), puis Entrée : '
  read -rs saisie; echo
  [ -n "$saisie" ] || { echo "Aucun jeton saisi."; exit 1; }
  (umask 077; printf '%s' "$saisie" > "$JETON")
fi

echo "== Adresse de $NOM"
duckdns "$NOM" "ip=$ADRESSE" || { rm -f "$JETON"; exit 1; }

if ! command -v certbot >/dev/null; then
  echo "== Installation de certbot"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot >/dev/null
fi
install -D -m 0700 "$0" "$COPIE"

echo "== Demande du certificat (une à deux minutes)"
certbot certonly --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring \
  --cert-name "$CERT" -d "$NOM" --manual --preferred-challenges dns \
  --manual-auth-hook "$COPIE dns-poser" --manual-cleanup-hook "$COPIE dns-effacer" --deploy-hook "$COPIE deployer"

deployer "/etc/letsencrypt/live/$CERT"
docker compose -f /opt/yaxaanaal-v2/docker/compose.yml restart passerelle >/dev/null

echo "== Contrôle"
for _ in $(seq 1 30); do
  curl -fs -o /dev/null --max-time 5 --resolve "$NOM:8443:127.0.0.1" "https://$NOM:8443/connexion" && ok=1 && break; sleep 2
done
[ -n "${ok:-}" ] || { echo "Le certificat n'est pas servi. Journal : docker compose -f /opt/yaxaanaal-v2/docker/compose.yml logs --tail 40 passerelle"; exit 1; }
echo "En service : https://$NOM:8443/  (renouvellement automatique par certbot.timer)"
