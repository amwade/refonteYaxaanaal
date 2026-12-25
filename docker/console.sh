#!/usr/bin/env bash
# Depuis le Mac : installe ou met à jour la console de l'éditeur sur le serveur, à côté de la plateforme sans la toucher.
#   bash docker/console.sh <adresse du serveur> <nom.duckdns.org>    installer ou mettre à jour
#   bash docker/console.sh <adresse du serveur> --retour             revenir à la version d'avant
# Le mot de passe SSH est demandé une fois par ssh. Ce qui se passe est aussi écrit dans ~/yaxaanaal-console.log.
# Essais : YAX_SSH (commande ssh complète), YAX_SUDO, YAX_JOURNAL.
set -euo pipefail

principal() {
  local sudo=${YAX_SUDO:-} nouveau=/opt/yaxaanaal-console-nouveau
  local -a ssh
  if [ -n "${YAX_SSH:-}" ]; then read -ra ssh <<<"$YAX_SSH"
  else ssh=(ssh -o ControlMaster=auto -o "ControlPath=/tmp/yax-%C" -o ControlPersist=15m "root@$ADRESSE"); fi

  if [ "$NOM" = --retour ]; then
    "${ssh[@]}" "$sudo bash /opt/yaxaanaal-console/docker/console-serveur.sh retour"
    return
  fi
  git diff --quiet HEAD || { echo "Des changements ne sont pas enregistrés : seul un enregistrement part sur le serveur."; return 1; }
  echo "Envoi de la version $(git log -1 --format='%h (%s)')"
  "${ssh[@]}" "$sudo rm -rf $nouveau && $sudo mkdir -p $nouveau"
  git archive --format=tar.gz HEAD -- .dockerignore backend frontend docker | "${ssh[@]}" "$sudo tar -xzf - -C $nouveau"
  "${ssh[@]}" "$sudo bash $nouveau/docker/console-serveur.sh installer $NOM"
  echo
  # Depuis l'extérieur : un pare-feu de l'hébergeur ne se voit pas depuis le serveur
  curl -fs -o /dev/null --max-time 15 "https://$NOM:9443/connexion" \
    || echo "ATTENTION : la console ne répond pas depuis ce Mac. Ouvrez le port 9443 chez l'hébergeur du serveur, s'il a son propre pare-feu."
  echo "Premier compte : gardez ouvert le tunnel  ssh -L 4000:127.0.0.1:4000 root@$ADRESSE  puis ouvrez http://127.0.0.1:4000"
  echo "Ensuite, la console : https://$NOM:9443/"
}

ADRESSE=${1:?adresse du serveur}
NOM=${2:?nom du certificat, par exemple monnom.duckdns.org, ou --retour}
[[ $NOM == --retour || $NOM =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Nom invalide : $NOM"; exit 1; }
cd "$(dirname "$0")/.."
principal 2>&1 | tee "${YAX_JOURNAL:-$HOME/yaxaanaal-console.log}"
