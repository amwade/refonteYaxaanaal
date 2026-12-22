#!/bin/bash
# Vraie passerelle Yaxaanaal (ports 3000 et 3443) : état, et arrêt seulement après vérification du processus.
# Le démarrage se fait en tâche de fond suivie (voir SKILL.md), pas par ce script.
#
# Usage : bash passerelle.sh etat | arreter
# Variables : YAX_PROJET (dossier de la passerelle, trouvé sinon tout seul) · PASSERELLE_PORTS (défaut « 3000 3443 »)
set -u
PORTS=(${PASSERELLE_PORTS:-3000 3443})

ok_dir() { [ -f "$1/server.js" ] && { [ -f "$1/backend/modules/energie/adapter/shelly.js" ] || [ -f "$1/modules/energie/adapter/shelly.js" ] || [ -f "$1/lib/shelly.js" ]; }; }
find_project() {
  if [ -n "${YAX_PROJET:-}" ]; then ok_dir "$YAX_PROJET" && { (cd "$YAX_PROJET" && pwd -P); return; }; echo "YAX_PROJET ne contient pas la passerelle" >&2; exit 1; fi
  local start d
  for start in "$(cd "$(dirname "$0")" && pwd -P)" "$(pwd -P)"; do
    d="$start"
    while :; do
      ok_dir "$d" && { echo "$d"; return; }
      ok_dir "$d/yaxaanaal-shelly" && { echo "$d/yaxaanaal-shelly"; return; }
      [ "$d" = "/" ] && break
      d="$(dirname "$d")"
    done
  done
  echo "Passerelle introuvable : lancez depuis son dossier ou donnez YAX_PROJET" >&2; exit 1
}
PROJET="$(find_project)"

pid_on() { lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -1; }
cwd_of() { lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1; }

# 0 = la vraie passerelle de ce dossier ; sinon la raison du refus sur la sortie standard
check_pid() {
  local pid="$1" cmd cwd
  cmd="$(ps -o command= -p "$pid" 2>/dev/null)"
  case "$cmd" in *node*server.js*) ;; *) echo "pas « node server.js » : $cmd"; return 1;; esac
  cwd="$(cwd_of "$pid")"
  local ici; ici="$(cd "$cwd" 2>/dev/null && pwd -P)"
  [ "$ici" = "$PROJET" ] || [ "$ici" = "$PROJET/backend" ] || { echo "lancé depuis un autre dossier : $cwd"; return 1; }
  if ps eww -o command= -p "$pid" 2>/dev/null | grep -q "YAX_CONFIG="; then echo "passerelle de banc (YAX_CONFIG)"; return 1; fi
  return 0
}

etat() {
  echo "Dossier : $PROJET"
  local p pid why
  for p in "${PORTS[@]}"; do
    pid="$(pid_on "$p")"
    if [ -z "$pid" ]; then echo "port $p : libre (passerelle arrêtée ?)"; continue; fi
    if why="$(check_pid "$pid")"; then echo "port $p : passerelle PID $pid (vérifiée)"; else echo "port $p : PID $pid — $why"; fi
  done
  local http="${PORTS[0]}"
  if [ -n "$(pid_on "$http")" ]; then
    echo "supervision : HTTP $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$http/")"
    echo "comptes : $(curl -s "http://127.0.0.1:$http/api/auth/me" | sed -n 's/.*"configured":\([a-z]*\).*/\1/p' | sed 's/true/créés/;s/false/aucun (premier compte à créer sur ce PC)/')"
  fi
  pgrep -fl "bin/go2rtc" >/dev/null 2>&1 && echo "go2rtc : en marche" || echo "go2rtc : arrêté (normal sans caméra)"
}

arreter() {
  local pid why kids k i p
  pid="$(pid_on "${PORTS[0]}")"
  [ -z "$pid" ] && { echo "Aucune passerelle sur le port ${PORTS[0]} : rien à arrêter."; return 0; }
  if ! why="$(check_pid "$pid")"; then echo "Refus : PID $pid n'est pas la vraie passerelle ($why). Rien n'a été arrêté." >&2; return 1; fi
  kids="$(pgrep -P "$pid" 2>/dev/null)"
  kill -TERM "$pid"
  for i in $(seq 1 30); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.5
  done
  kill -0 "$pid" 2>/dev/null && { echo "La passerelle (PID $pid) ne s'est pas arrêtée en 15 s." >&2; return 1; }
  for k in $kids; do
    if kill -0 "$k" 2>/dev/null && ps -o command= -p "$k" | grep -q go2rtc; then kill -TERM "$k"; echo "go2rtc resté seul arrêté (PID $k)"; fi
  done
  for p in "${PORTS[@]}"; do
    for i in $(seq 1 20); do [ -z "$(pid_on "$p")" ] && break; sleep 0.5; done
    [ -n "$(pid_on "$p")" ] && { echo "Port $p encore occupé par PID $(pid_on "$p")" >&2; return 1; }
  done
  echo "Passerelle arrêtée (PID $pid), ports ${PORTS[*]} libres. Démarrage : cd \"$PROJET\" && ~/.local/node/bin/node server.js (en tâche de fond)."
}

case "${1:-}" in
  etat) etat ;;
  arreter) arreter ;;
  *) echo "Usage : bash $0 etat | arreter" >&2; exit 1 ;;
esac
