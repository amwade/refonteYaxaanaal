#!/usr/bin/env bash
# Installe ou met à jour la version 2 sur le serveur (root, Ubuntu 24.04). La version 1 n'est pas touchée.
#   bash /opt/yaxaanaal-v2/docker/installer.sh <adresse publique du serveur>
set -euo pipefail

ADRESSE=${1:-}
[ "$(id -u)" = 0 ] || { echo "À lancer en root."; exit 1; }
echo "$ADRESSE" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' || { echo "Indiquez l'adresse IPv4 du serveur."; exit 1; }
ICI=$(cd "$(dirname "$0")" && pwd)
SECRETS=/opt/yaxaanaal-v2-secrets
PORT_HTTP=8080 PORT_HTTPS=8443

if ! docker compose version >/dev/null 2>&1; then
  echo "== Installation de Docker"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 docker-buildx >/dev/null
  systemctl enable --now docker
fi

# Mots de passe de la base et du stockage, tirés une seule fois. Dossier réservé à root.
install -d -m 0700 "$SECRETS"
secret() { [ -s "$SECRETS/$1" ] || { head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$2" > "$SECRETS/$1"; }; chmod 0644 "$SECRETS/$1"; }
secret postgres 40
secret minio_utilisateur 20
secret minio_motdepasse 40

printf 'ADRESSE=%s\nSECRETS=%s\nPORT_HTTP=%s\nPORT_HTTPS=%s\n' "$ADRESSE" "$SECRETS" "$PORT_HTTP" "$PORT_HTTPS" > "$ICI/.env"

echo "== Construction et démarrage (quelques minutes la première fois)"
docker compose -f "$ICI/compose.yml" up -d --build

echo "== Contrôle"
for _ in $(seq 1 60); do curl -fs -o /dev/null --max-time 3 "http://127.0.0.1:$PORT_HTTP/api/auth/me" && ok=1 && break; sleep 2; done
if [ -z "${ok:-}" ]; then
  echo "La version 2 ne répond pas. Journal :"; docker compose -f "$ICI/compose.yml" logs --tail 40; exit 1
fi
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow "$PORT_HTTP/tcp" >/dev/null; ufw allow "$PORT_HTTPS/tcp" >/dev/null
  ufw allow 8555 >/dev/null; fi # vidéo en direct (WebRTC) ; sans lui, elle passe par le port HTTPS

echo
echo "Version 2 en service : https://$ADRESSE:$PORT_HTTPS/"
echo "Autorité à installer : http://$ADRESSE:$PORT_HTTP/certificat"
echo "Premier compte, depuis le Mac : ssh -L 3081:localhost:$PORT_HTTP root@$ADRESSE  puis  http://localhost:3081/connexion"
