#!/usr/bin/env bash
# Depuis le Mac : remplace la version 2 en ligne par le dernier enregistrement du dépôt, en gardant ses données.
#   bash docker/remplacer.sh <adresse du serveur>             remplacer
#   bash docker/remplacer.sh <adresse du serveur> --retour    revenir à la version d'avant
# Le mot de passe SSH est demandé une fois par ssh. Ce qui se passe est aussi écrit dans ~/yaxaanaal-deploiement.log.
# Le serveur doit tourner avec le code attendu : YAX_REFERENCE (commit ou repère, d'avant la refonte par défaut), lu dans
# YAX_REFERENCE_DEPOT (ce dépôt par défaut ; un autre dépôt est seulement lu).
# Essais : YAX_SSH (commande ssh complète), YAX_SUDO, YAX_JOURNAL.
set -euo pipefail

principal() {
  local reference=${YAX_REFERENCE:-v1.0.0-avant-refonte} depot=${YAX_REFERENCE_DEPOT:-.} sudo=${YAX_SUDO:-} serveur=/opt/yaxaanaal-v2-nouveau
  local -a ssh
  if [ -n "${YAX_SSH:-}" ]; then read -ra ssh <<<"$YAX_SSH"
  else ssh=(ssh -o ControlMaster=auto -o "ControlPath=/tmp/yax-%C" -o ControlPersist=15m "root@$ADRESSE"); fi

  if [ "$ACTION" = --retour ]; then
    "${ssh[@]}" "$sudo bash /opt/yaxaanaal-v2/docker/remplacer-serveur.sh retour"
    return
  fi
  git -C "$depot" rev-parse -q --verify "$reference^{commit}" >/dev/null || { echo "Repère $reference absent de $depot."; return 1; }
  git diff --quiet HEAD || { echo "Des changements ne sont pas enregistrés : seul un enregistrement part sur le serveur."; return 1; }
  echo "Envoi de la version $(git log -1 --format='%h (%s)')"
  "${ssh[@]}" "$sudo rm -rf $serveur /tmp/yax-reference && $sudo mkdir -p $serveur /tmp/yax-reference"
  git archive --format=tar.gz HEAD -- .dockerignore Dockerfile server.js backend frontend docker | "${ssh[@]}" "$sudo tar -xzf - -C $serveur"
  # Seuls les dossiers que le code attendu contient : frontend/pages n'existe plus depuis la refonte
  local -a chemins=()
  local p
  for p in server.js Dockerfile backend docker frontend/src frontend/pages; do
    if git -C "$depot" cat-file -e "$reference:$p" 2>/dev/null; then chemins+=("$p"); fi
  done
  git -C "$depot" archive --format=tar.gz "$reference" -- "${chemins[@]}" | "${ssh[@]}" "$sudo tar -xzf - -C /tmp/yax-reference"
  "${ssh[@]}" "$sudo bash $serveur/docker/remplacer-serveur.sh remplacer /tmp/yax-reference ${ACTION}"
}

ADRESSE=${1:?adresse du serveur}
ACTION=${2:-}
case "$ACTION" in ''|--retour|--quand-meme) ;; *) echo "Option inconnue : $ACTION"; exit 1 ;; esac
cd "$(dirname "$0")/.."
principal 2>&1 | tee "${YAX_JOURNAL:-$HOME/yaxaanaal-deploiement.log}"
