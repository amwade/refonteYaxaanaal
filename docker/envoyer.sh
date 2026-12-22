#!/usr/bin/env bash
# Depuis le Mac : envoie le code au serveur et installe ou met à jour la version 2. Un seul mot de passe SSH demandé.
#   bash docker/envoyer.sh <adresse du serveur>
set -euo pipefail
ADRESSE=${1:?adresse du serveur}
cd "$(dirname "$0")/.."
SSH=(ssh -o ControlMaster=auto -o ControlPath=/tmp/yax-%C -o ControlPersist=10m "root@$ADRESSE")
"${SSH[@]}" 'rm -rf /opt/yaxaanaal-v2 && mkdir -p /opt/yaxaanaal-v2'
# Seuls les fichiers du dépôt partent : ni configuration, ni données, ni secrets
git ls-files -co --exclude-standard | COPYFILE_DISABLE=1 tar -cz -T - | "${SSH[@]}" 'tar -xz -C /opt/yaxaanaal-v2'
"${SSH[@]}" "bash /opt/yaxaanaal-v2/docker/installer.sh $ADRESSE"
