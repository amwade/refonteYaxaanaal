#!/usr/bin/env bash
# Installation de Yaxaanaal sur un serveur loué : formule « modules raccordés par Internet » (lot 5, 11 déc. 2026).
# Serveur Debian 12 ou Ubuntu 24.04 neuf, adresse IPv4 publique. Copié depuis le PC de développement puis lancé en root :
#   scp deploiement/installer-serveur.sh <compte>@<adresse>:
#   ssh <compte>@<adresse>
#   sudo bash installer-serveur.sh --depot git@github.com:<compte>/<dépôt>.git --adresse <adresse IP publique du serveur>
# Le script se relance sans risque : chaque étape regarde ce qui est déjà fait.
# Étapes : vérifications · paquets · fuseau Africa/Dakar · Node.js (version 20 ou plus gardée, sinon dernière version 24
# de nodejs.org, empreinte SHA-256 vérifiée) · compte yaxaanaal et dossiers · clé de déploiement à coller dans GitHub
# (lecture seule) · empreinte de GitHub vérifiée · code de la branche production · configuration (serveur en ligne, ports
# 80 et 443, adresse publique dans le certificat) · services systemd et sudo limité à la relance · pare-feu (SSH, 80, 443)
# · contrôle et résumé à renvoyer.
# Aucun mot de passe n'est demandé ni écrit. Le premier compte se crée ensuite depuis un poste, par un tunnel SSH
# (seul le serveur lui-même est « local » sur un serveur en ligne).
# YAX_INSTALL_FONCTIONS=1 : définit les fonctions sans rien lancer (essais : tests/unite/installer-serveur.mjs).
set -u

COMPTE=yaxaanaal
CODE=/opt/yaxaanaal
DONNEES=/var/lib/yaxaanaal
FOYER=/home/yaxaanaal
NODE_MIN=20
NODE_SOURCE=https://nodejs.org/dist/latest-v24.x
# Empreinte de la clé ed25519 de github.com, publiée par GitHub (docs.github.com, « GitHub's SSH key fingerprints »)
GITHUB_ED25519=${YAX_GITHUB_ED25519:-SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU}

dire() { echo "$*"; }
etape() { echo; echo "== $*"; }
stop() { echo "Arrêt : $*" >&2; exit 1; }

# git@github.com:<compte>/<dépôt>(.git) seulement : la clé de GitHub est vérifiée par son empreinte publiée
depot_valide() {
  echo "$1" | grep -Eq '^git@github\.com:[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.][A-Za-z0-9_.-]*$'
}

# Adresse IPv4 publique : ni privée, ni locale, ni partagée (100.64/10), ni multidiffusion
adresse_valide() {
  local ip=$1 a b c d
  echo "$ip" | grep -Eq '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' || return 1
  IFS=. read -r a b c d <<EOF
$ip
EOF
  for n in "$a" "$b" "$c" "$d"; do [ "$((10#$n))" -le 255 ] || return 1; done
  a=$((10#$a)); b=$((10#$b))
  [ "$a" -eq 0 ] || [ "$a" -eq 10 ] || [ "$a" -eq 127 ] || [ "$a" -ge 224 ] && return 1
  [ "$a" -eq 169 ] && [ "$b" -eq 254 ] && return 1
  [ "$a" -eq 172 ] && [ "$b" -ge 16 ] && [ "$b" -le 31 ] && return 1
  [ "$a" -eq 192 ] && [ "$b" -eq 168 ] && return 1
  [ "$a" -eq 100 ] && [ "$b" -ge 64 ] && [ "$b" -le 127 ] && return 1
  return 0
}

# Version principale de Node.js d'un programme, vide s'il ne répond pas
node_majeure() {
  "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null
}

# Ligne « empreinte  nom » de l'archive Linux pour l'architecture (x64, arm64) dans SHASUMS256.txt
node_archive() {
  grep -E "^[0-9a-f]{64}  node-v24\.[0-9]+\.[0-9]+-linux-$2\.tar\.xz$" "$1" | head -n 1 | grep .
}

# Clé ed25519 de github.com (sortie de ssh-keyscan) comparée à l'empreinte publiée
github_empreinte_ok() {
  local cle=$1 vue
  [ -n "$cle" ] || return 1
  vue=$(printf '%s\n' "$cle" | ssh-keygen -lf - 2>/dev/null | awk '{ print $2; exit }')
  [ -n "$vue" ] && [ "$vue" = "$GITHUB_ED25519" ]
}

# Configuration du serveur en ligne : créée depuis le modèle sans secret, ou complétée sans toucher au reste
# (appareils, comptes, réglages). Écrite d'un bloc, en 0600.
config_serveur() {
  local fichier=$1 modele=$2 adresse=$3 node=${4:-node}
  "$node" - "$fichier" "$modele" "$adresse" <<'JS'
const fs = require('fs');
const [file, example, address] = process.argv.slice(2);
let c, created = false;
if (fs.existsSync(file)) {
  try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`${file} illisible (${e.message}) : rien n'a été modifié.`); process.exit(1); }
} else {
  c = JSON.parse(fs.readFileSync(example, 'utf8')); created = true;
  if (c.siteName === 'Nom du site') c.siteName = 'Site principal';
}
c.hosted = true;
c.port = 80;
c.https = { ...(c.https || {}), enabled: true, port: 443, addresses: [address] };
const tmp = `${file}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(c, null, 2) + '\n', { mode: 0o600 });
fs.chmodSync(tmp, 0o600);
fs.renameSync(tmp, file);
console.log(created ? 'configuration créée' : 'configuration complétée (serveur en ligne, ports 80 et 443, adresse du certificat)');
JS
}

# Port du serveur SSH, à laisser ouvert dans le pare-feu
port_ssh() {
  local p
  p=$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2; exit }')
  echo "${p:-22}"
}

en_compte() { runuser -u "$COMPTE" -- env HOME="$FOYER" "$@"; }
# git par SSH sans question : clé de github.com déjà vérifiée et écrite dans known_hosts, rien d'autre accepté
GIT_SSH='ssh -o BatchMode=yes -o StrictHostKeyChecking=yes'

lire_arguments() {
  DEPOT='' ; ADRESSE='' ; BRANCHE=production
  while [ $# -gt 0 ]; do
    case "$1" in
      --depot|--adresse|--branche) [ $# -ge 2 ] || stop "valeur manquante après $1" ;;
    esac
    case "$1" in
      --depot) DEPOT=$2; shift 2 ;;
      --adresse) ADRESSE=$2; shift 2 ;;
      --branche) BRANCHE=$2; shift 2 ;;
      -h|--aide) sed -n '2,6p' "$0"; exit 0 ;;
      *) stop "option inconnue « $1 » (--depot, --adresse, --branche)" ;;
    esac
  done
  depot_valide "$DEPOT" || stop "--depot attendu sous la forme git@github.com:<compte>/<dépôt>.git"
  adresse_valide "$ADRESSE" || stop "--adresse attendue : l'adresse IPv4 publique du serveur (celle donnée par l'hébergeur), pas une adresse privée"
  echo "$BRANCHE" | grep -Eq '^[A-Za-z0-9._/-]+$' || stop "--branche invalide"
}

verifier_machine() {
  [ "$(id -u)" = 0 ] || stop "lancez le script en root (sudo bash installer-serveur.sh …)"
  command -v systemctl >/dev/null || stop "systemd introuvable"
  local id=''
  [ -r /etc/os-release ] && id=$(. /etc/os-release; echo "${ID:-}")
  case "$id" in debian|ubuntu) ;; *) stop "système « ${id:-inconnu} » : Debian 12 ou Ubuntu 24.04 attendu" ;; esac
  case "$(uname -m)" in
    x86_64) ARCH=x64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) stop "processeur $(uname -m) non pris en charge (x86_64 ou arm64)" ;;
  esac
  dire "$id $(. /etc/os-release; echo "${VERSION_ID:-}"), processeur $ARCH"
}

installer_paquets() {
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq || stop "apt-get update a échoué"
  apt-get install -y -qq git curl xz-utils ca-certificates openssh-client ufw sudo >/dev/null || stop "installation des paquets impossible"
  dire "git, curl, xz-utils, ufw, sudo : installés"
}

installer_node() {
  local maj tmp ligne somme nom dossier
  if [ -x /usr/bin/node ]; then
    maj=$(node_majeure /usr/bin/node)
    [ -n "$maj" ] && [ "$maj" -ge "$NODE_MIN" ] && { dire "Node.js $(/usr/bin/node -v) déjà installé : gardé"; return; }
    stop "Node.js $(/usr/bin/node -v 2>/dev/null) trop ancien (version $NODE_MIN ou plus) : retirez-le (apt remove nodejs) puis relancez"
  fi
  tmp=$(mktemp -d)
  curl -fsSL --proto '=https' --tlsv1.2 "$NODE_SOURCE/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt" || stop "liste des versions de Node.js injoignable"
  ligne=$(node_archive "$tmp/SHASUMS256.txt" "$ARCH") || stop "aucune archive Node.js 24 pour $ARCH dans la liste"
  somme=${ligne%% *}; nom=${ligne##* }
  curl -fsSL --proto '=https' --tlsv1.2 "$NODE_SOURCE/$nom" -o "$tmp/$nom" || stop "téléchargement de $nom impossible"
  echo "$somme  $tmp/$nom" | sha256sum -c --status || stop "empreinte de $nom différente de la liste : archive refusée"
  dossier=/opt/nodejs/${nom%.tar.xz}
  install -d /opt/nodejs
  tar -xJf "$tmp/$nom" -C /opt/nodejs || stop "archive de Node.js illisible"
  chown -R root:root "$dossier"
  ln -sfn "$dossier" /opt/nodejs/courant
  ln -sf /opt/nodejs/courant/bin/node /usr/bin/node
  rm -rf "$tmp"
  dire "Node.js $(/usr/bin/node -v) installé dans $dossier (empreinte SHA-256 vérifiée)"
}

preparer_compte() {
  id "$COMPTE" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$FOYER" --shell /usr/sbin/nologin "$COMPTE" || stop "création du compte $COMPTE impossible"
  install -d -o "$COMPTE" -g "$COMPTE" -m 0700 "$DONNEES"
  install -d -o "$COMPTE" -g "$COMPTE" "$CODE"
  install -d -o "$COMPTE" -g "$COMPTE" -m 0700 "$FOYER/.ssh"
  [ -f "$FOYER/.ssh/id_ed25519" ] || en_compte ssh-keygen -q -t ed25519 -N "" -f "$FOYER/.ssh/id_ed25519" -C "serveur yaxaanaal" || stop "création de la clé de déploiement impossible"
  local cle
  cle=$(ssh-keyscan -t ed25519 github.com 2>/dev/null | grep -v '^#' | head -n 1)
  github_empreinte_ok "$cle" || stop "la clé de github.com ne correspond pas à l'empreinte publiée par GitHub : rien n'a été téléchargé (réseau intercepté ?)"
  printf '%s\n' "$cle" > "$FOYER/.ssh/known_hosts"
  chown "$COMPTE:$COMPTE" "$FOYER/.ssh/known_hosts"; chmod 0644 "$FOYER/.ssh/known_hosts"
  dire "compte $COMPTE, dossiers $CODE et $DONNEES, clé de github.com vérifiée"
}

# Attend que la clé de déploiement soit acceptée par GitHub (lecture seule)
attendre_cle() {
  local essai=0 sortie
  while :; do
    if sortie=$(en_compte GIT_SSH_COMMAND="$GIT_SSH" git ls-remote --heads "$DEPOT" "$BRANCHE" 2>/dev/null); then
      [ -n "$sortie" ] && return 0
      stop "le dépôt répond mais n'a pas de branche « $BRANCHE » : créez-la et envoyez-y le code, puis relancez"
    fi
    essai=$((essai + 1))
    if [ "$essai" -eq 1 ]; then
      dire "Clé de déploiement du serveur, à coller dans GitHub : dépôt → Settings → Deploy keys → Add deploy key,"
      dire "titre « serveur », SANS cocher « Allow write access » :"
      echo; cat "$FOYER/.ssh/id_ed25519.pub"; echo
    fi
    [ -t 0 ] && [ "$essai" -le 5 ] || stop "dépôt inaccessible avec cette clé : ajoutez-la sur GitHub, puis relancez le script"
    printf 'Appuyez sur Entrée une fois la clé ajoutée… '
    read -r _
  done
}

recuperer_code() {
  if [ -d "$CODE/.git" ]; then
    dire "code déjà en place : $(en_compte git -C "$CODE" log -1 --format='%h du %cs') (les mises à jour suivent seules)"
    return
  fi
  attendre_cle
  en_compte GIT_SSH_COMMAND="$GIT_SSH" git clone -q -b "$BRANCHE" "$DEPOT" "$CODE" || stop "git clone a échoué"
  dire "code récupéré : $(en_compte git -C "$CODE" log -1 --format='%h du %cs')"
}

# Pages compilées sur le serveur (elles ne sont pas dans le dépôt) ; les mises à jour les tiennent ensuite à jour
compiler_interface() {
  en_compte env YAX_CODE="$CODE" YAX_NODE=/usr/bin/node "$CODE/deploiement/mettre-a-jour.sh" --interface || stop "compilation de l'interface impossible (détail : $CODE/.git/yax-interface.log)"
}

configurer() {
  [ -f "$CODE/backend/config.exemple.json" ] || stop "$CODE/backend/config.exemple.json absent : ce n'est pas le dépôt de Yaxaanaal"
  config_serveur "$DONNEES/config.json" "$CODE/backend/config.exemple.json" "$ADRESSE" /usr/bin/node || stop "configuration impossible"
  chown "$COMPTE:$COMPTE" "$DONNEES/config.json"
}

installer_services() {
  local d=$CODE/deploiement
  install -m 0644 "$d/yaxaanaal.service" "$d/yaxaanaal-maj.service" "$d/yaxaanaal-maj.timer" /etc/systemd/system/
  install -m 0440 "$d/sudoers-yaxaanaal" /etc/sudoers.d/yaxaanaal
  visudo -cf /etc/sudoers.d/yaxaanaal >/dev/null || { rm -f /etc/sudoers.d/yaxaanaal; stop "règle sudo refusée par visudo : retirée"; }
  systemctl daemon-reload
  systemctl enable -q yaxaanaal.service yaxaanaal-maj.timer
  systemctl restart yaxaanaal.service
  systemctl start yaxaanaal-maj.timer
  dire "services yaxaanaal et yaxaanaal-maj.timer en place (relance de la passerelle : seul droit sudo du compte)"
}

pare_feu() {
  local ssh
  ssh=$(port_ssh)
  ufw allow "$ssh/tcp" >/dev/null && ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null || stop "règles du pare-feu refusées"
  ufw --force enable >/dev/null || stop "pare-feu non activé"
  dire "pare-feu : ouverts $ssh (SSH), 80 et 443 ; le reste fermé en entrée"
}

controler() {
  local i ok=0 empreinte noms
  for i in $(seq 1 30); do
    curl -fsS -o /dev/null --max-time 3 http://127.0.0.1/api/config 2>/dev/null && { ok=1; break; }
    sleep 1
  done
  [ "$ok" = 1 ] || { journalctl -u yaxaanaal -n 20 --no-pager | grep -viE 'code|jeton|token|mot de passe'; stop "la passerelle ne répond pas sur le port 80"; }
  curl -fsSk -o /dev/null --max-time 5 https://127.0.0.1/certificat/info.json || stop "la passerelle ne répond pas en HTTPS sur le port 443"
  empreinte=$(/usr/bin/node -e 'const c=new (require("crypto").X509Certificate)(require("fs").readFileSync(process.argv[1]));console.log(c.fingerprint256)' "$DONNEES/data/tls/ca.crt" 2>/dev/null)
  noms=$(/usr/bin/node -e 'const c=new (require("crypto").X509Certificate)(require("fs").readFileSync(process.argv[1]));console.log(c.subjectAltName)' "$DONNEES/data/tls/server.crt" 2>/dev/null)
  echo
  echo "=== Résumé à renvoyer (aucun secret) ==="
  echo "Système      : $(. /etc/os-release; echo "$PRETTY_NAME"), $(uname -m)"
  echo "Node.js      : $(/usr/bin/node -v)"
  echo "Code         : $(en_compte git -C "$CODE" log -1 --format='%h du %cs'), branche $BRANCHE"
  echo "Passerelle   : $(systemctl is-active yaxaanaal.service), HTTP 80 et HTTPS 443 répondent"
  echo "Mise à jour  : $(systemctl is-active yaxaanaal-maj.timer)"
  echo "Heure        : $(TZ=Africa/Dakar date '+%d/%m/%Y %H:%M') à Dakar"
  echo "Pare-feu     : $(ufw status | head -n 1)"
  echo "Certificat   : $noms"
  echo "Autorité     : $empreinte"
  echo "========================================"
  echo
  echo "Suite :"
  echo "1. Pare-feu de l'hébergeur (s'il en a un) : ouvrir aussi 80 et 443."
  echo "2. Premier compte, depuis le Mac : ssh -L 3080:localhost:80 <compte>@$ADRESSE"
  echo "   puis, tunnel ouvert, http://localhost:3080/connexion → créer le compte administrateur."
  echo "3. Autorité sur chaque téléphone et PC : http://$ADRESSE/certificat (vérifier que l'empreinte affichée est celle ci-dessus)."
  echo "4. Back-office : https://$ADRESSE/admin/"
}

main() {
  lire_arguments "$@"
  etape "Vérifications"; verifier_machine
  etape "Paquets"; installer_paquets
  etape "Fuseau horaire"; timedatectl set-timezone Africa/Dakar 2>/dev/null && dire "Africa/Dakar" || dire "fuseau du système inchangé (la passerelle prend Africa/Dakar par son service)"
  etape "Node.js"; installer_node
  etape "Compte et clé de déploiement"; preparer_compte
  etape "Code"; recuperer_code
  etape "Interface"; compiler_interface
  etape "Configuration"; configurer
  etape "Services"; installer_services
  etape "Pare-feu"; pare_feu
  etape "Contrôle"; controler
}

[ "${YAX_INSTALL_FONCTIONS:-}" = 1 ] || main "$@"
