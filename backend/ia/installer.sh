#!/usr/bin/env bash
# Installe le moteur de reconnaissance (personnes, animaux, véhicules, plaques) sur l'ordinateur de la passerelle.
#   bash backend/ia/installer.sh
# Demande Internet (environ 100 Mo) et Python 3.9 ou plus. Rien n'est installé hors du dossier backend/ia.
set -euo pipefail
cd "$(dirname "$0")"

PY="${YAX_PYTHON:-python3}"
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' || { echo "Python 3.9 ou plus est nécessaire."; exit 1; }

echo "1/2 Bibliothèques Python (dans backend/ia/.venv)"
[ -x .venv/bin/python ] || "$PY" -m venv .venv
.venv/bin/python -m pip install --quiet --disable-pip-version-check --retries 10 --timeout 60 -r requirements.txt

echo "2/2 Modèles (dans backend/ia/modeles)"
mkdir -p modeles
empreinte() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
# fichier, empreinte SHA-256 attendue, adresse
prendre() {
  local f="modeles/$1" attendu="$2" url="$3" essai
  if [ -f "$f" ] && [ "$(empreinte "$f")" = "$attendu" ]; then echo "   $1 : déjà là"; return; fi
  echo "   $1 : téléchargement"
  for essai in 1 2 3 4 5 6 7 8; do
    curl -fL -C - --progress-bar --speed-limit 1000 --speed-time 120 -o "$f.part" "$url" && break
    echo "   interrompu, reprise ($essai)"
  done
  if [ "$(empreinte "$f.part")" != "$attendu" ]; then
    rm -f "$f.part"
    echo "   $1 : empreinte différente de celle attendue, fichier effacé. Relancez l'installation."; exit 1
  fi
  mv "$f.part" "$f"
}
G=https://github.com
prendre yolox_s.onnx c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063 "$G/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx"
prendre plaques_detection.onnx 888397b96d761c89db40bc9c305838e8652660f5e282c2cadebbe8d2951a77a8 "$G/ankandrew/open-image-models/releases/download/assets/yolo-v9-t-384-license-plates-end2end.onnx"
prendre plaques_lecture.onnx 384bbbd2cea3ef54761d3df70822ef3a349ee1a112aeafddbe0e3ba06bc6e47b "$G/ankandrew/fast-plate-ocr/releases/download/arg-plates/cct_s_v2_global.onnx"
prendre plaques_config.yaml 0335c74a305173bb6f393efed0fde03cadeaa0b649ed8e19f431016d8232d0a6 "$G/ankandrew/fast-plate-ocr/releases/download/arg-plates/cct_s_v2_global_plate_config.yaml"
echo "Moteur installé. Relancez la passerelle, puis activez la reconnaissance dans Vidéosurveillance."
