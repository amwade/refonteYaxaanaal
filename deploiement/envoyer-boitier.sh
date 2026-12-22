#!/usr/bin/env bash
# Depuis le Mac : envoie le programme au boîtier (Raspberry Pi) et l'installe. Un seul mot de passe SSH demandé.
#   bash deploiement/envoyer-boitier.sh <utilisateur>@<adresse du Raspberry> [--nouveau]
set -euo pipefail
CIBLE=${1:?utilisateur@adresse}
cd "$(dirname "$0")/.."
OPT=(-o ControlMaster=auto -o ControlPath=/tmp/yax-%C -o ControlPersist=5m)
# Seulement du code : ni configuration, ni données
COPYFILE_DISABLE=1 tar -cz backend/core backend/modules backend/tools deploiement/installer-boitier.sh \
  | ssh "${OPT[@]}" "$CIBLE" 'rm -rf ~/yaxaanaal-boitier && mkdir -p ~/yaxaanaal-boitier && tar -xz -C ~/yaxaanaal-boitier'
ssh -t "${OPT[@]}" "$CIBLE" "bash ~/yaxaanaal-boitier/deploiement/installer-boitier.sh ${2:-}"
