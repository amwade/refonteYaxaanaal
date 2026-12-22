#!/usr/bin/env bash
# Sur le boîtier de site (Raspberry Pi OS ou Debian) : installe Node.js s'il manque, enregistre le code du boîtier et
# fait démarrer le boîtier avec le système. Envoyé et lancé depuis le Mac par envoyer-boitier.sh.
#   bash installer-boitier.sh [--nouveau]     --nouveau : redemander un code (après « Nouveau code » dans le back-office)
set -euo pipefail

ICI=$(cd "$(dirname "$0")/.." && pwd)
SUDO=""; [ "$(id -u)" = 0 ] || SUDO=sudo
QUI=$(id -un)
FICHIER="$HOME/.yaxaanaal/boitier.json"
SERVICE=/etc/systemd/system/yaxaanaal-boitier.service

if ! command -v node >/dev/null; then
  echo "== Installation de Node.js"
  $SUDO apt-get update -qq
  $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nodejs >/dev/null
fi
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || { echo "Node.js 18 ou plus est nécessaire (ici $(node -v)) : mettez le système à jour."; exit 1; }

if [ ! -s "$FICHIER" ] || [ "${1:-}" = "--nouveau" ]; then
  read -r -p "Collez le code ou la commande du back-office, puis Entrée : " saisie
  case "$saisie" in *YAXB1-*) ;; *) echo "Code introuvable : il commence par YAXB1-."; exit 1 ;; esac
  node "$ICI/backend/tools/boitier.js" "YAXB1-${saisie##*YAXB1-}" --enregistrer
fi

echo "== Démarrage avec le système"
$SUDO tee "$SERVICE" >/dev/null <<UNITE
[Unit]
Description=Boîtier de site Yaxaanaal
Wants=network-online.target
After=network-online.target

[Service]
User=$QUI
ExecStart=$(command -v node) $ICI/backend/tools/boitier.js
Restart=on-failure
RestartSec=10
# code retiré ou remplacé : inutile de recommencer
RestartPreventExitStatus=3
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
UNITE
$SUDO systemctl daemon-reload
$SUDO systemctl enable --quiet yaxaanaal-boitier
$SUDO systemctl restart yaxaanaal-boitier
sleep 4
$SUDO systemctl is-active --quiet yaxaanaal-boitier || { echo "Le boîtier ne démarre pas :"; $SUDO journalctl -u yaxaanaal-boitier -n 10 --no-pager; exit 1; }
echo "Boîtier en service. Journal : journalctl -u yaxaanaal-boitier -n 20"
