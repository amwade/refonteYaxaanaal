"""Moteur de reconnaissance de Yaxaanaal : reçoit des images sur l'entrée standard, répond une ligne JSON par image.

Il ne connaît ni les caméras ni leurs mots de passe et n'ouvre aucune connexion : la passerelle lui passe les images.
Demande : une ligne JSON {"id", "cam", "taille", "plaques", "forcer"} suivie de « taille » octets (JPEG ou PNG).
Réponse : {"id", "inchangee"} ou {"id", "objets": [...], "plaques": [...], "vignette": "<JPEG en base64>", "ms"}.
Modèles : YOLOX-s (Apache 2.0), détecteur de plaques et lecture de caractères d'ankandrew (MIT), lancés par ONNX Runtime.
"""
import base64
import io
import json
import os
import re
import sys
import time

import numpy as np
import onnxruntime as ort
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
MODELES = os.path.join(ICI, "modeles")
# Classes du jeu COCO retenues : genre affiché et nom. Les chèvres n'y sont pas : elles sortent en « mouton ».
CLASSES = {
    0: ("personne", "personne"),
    1: ("vehicule", "vélo"), 2: ("vehicule", "voiture"), 3: ("vehicule", "moto"), 5: ("vehicule", "bus"), 7: ("vehicule", "camion"),
    14: ("animal", "oiseau"), 15: ("animal", "chat"), 16: ("animal", "chien"), 17: ("animal", "cheval"),
    18: ("animal", "mouton ou chèvre"), 19: ("animal", "vache"),
}
SEUILS = {"personne": 0.5, "vehicule": 0.45, "animal": 0.45}
SEUIL_PLAQUE = 0.45


def session(nom):
    options = ort.SessionOptions()
    options.intra_op_num_threads = max(1, (os.cpu_count() or 4) // 2)
    options.log_severity_level = 3
    return ort.InferenceSession(os.path.join(MODELES, nom), sess_options=options, providers=["CPUExecutionProvider"])


def lire_config_plaques():
    """Fichier YAML à plat du modèle de lecture (pas de bibliothèque YAML pour quelques lignes)."""
    out = {}
    with open(os.path.join(MODELES, "plaques_config.yaml"), encoding="utf-8") as f:
        for ligne in f:
            m = re.match(r"^(\w+):\s*(.*?)\s*(?:#.*)?$", ligne)
            if m and m.group(2):
                out[m.group(1)] = m.group(2).strip("'\"")
    return out


def bande(image, taille, fond):
    """Image ramenée dans un carré sans la déformer ; renvoie aussi l'échelle et le décalage."""
    r = min(taille / image.width, taille / image.height)
    w, h = max(1, round(image.width * r)), max(1, round(image.height * r))
    carre = Image.new("RGB", (taille, taille), (fond, fond, fond))
    carre.paste(image.resize((w, h), Image.BILINEAR), (0, 0))
    return carre, r


def recouvrement(a, b):
    x1, y1 = np.maximum(a[0], b[:, 0]), np.maximum(a[1], b[:, 1])
    x2, y2 = np.minimum(a[2], b[:, 2]), np.minimum(a[3], b[:, 3])
    commun = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    return commun / ((a[2] - a[0]) * (a[3] - a[1]) + (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1]) - commun + 1e-9)


def sans_doublons(boites, scores, limite=0.45):
    ordre, gardes = scores.argsort()[::-1], []
    while ordre.size:
        i = ordre[0]
        gardes.append(i)
        ordre = ordre[1:][recouvrement(boites[i], boites[ordre[1:]]) < limite]
    return gardes


class Moteur:
    def __init__(self):
        self.objets = session("yolox_s.onnx")
        self.plaques = session("plaques_detection.onnx")
        self.lecture = session("plaques_lecture.onnx")
        self.cfg = lire_config_plaques()
        self.vues = {}  # caméra → (vignette grise, heure de la dernière analyse)
        grilles, pas = [], []
        for s in (8, 16, 32):
            n = 640 // s
            yv, xv = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
            grilles.append(np.stack((xv, yv), 2).reshape(-1, 2))
            pas.append(np.full((n * n, 1), s))
        self.grilles, self.pas = np.concatenate(grilles), np.concatenate(pas)

    def bouge(self, cam, image):
        """Scène inchangée depuis la dernière image analysée : inutile de la regarder de nouveau (au plus 60 s)."""
        petite = np.asarray(image.convert("L").resize((128, 72), Image.BILINEAR), dtype=np.int16)
        avant = self.vues.get(cam)
        if avant and time.time() - avant[1] < 60 and np.mean(np.abs(petite - avant[0]) > 22) < 0.004:
            return False
        self.vues[cam] = (petite, time.time())
        return True

    def detecter(self, image):
        carre, r = bande(image, 640, 114)
        x = np.asarray(carre, dtype=np.float32)[:, :, ::-1].transpose(2, 0, 1)[None]  # BGR, 0 à 255
        y = self.objets.run(None, {self.objets.get_inputs()[0].name: np.ascontiguousarray(x)})[0][0]
        xy = (y[:, :2] + self.grilles) * self.pas
        wh = np.exp(y[:, 2:4]) * self.pas
        boites = np.concatenate((xy - wh / 2, xy + wh / 2), 1) / r
        scores = y[:, 4:5] * y[:, 5:]
        out = []
        for classe, (genre, nom) in CLASSES.items():
            s = scores[:, classe]
            m = s >= SEUILS[genre]
            if not m.any():
                continue
            b, s = boites[m], s[m]
            for i in sans_doublons(b, s):
                out.append({"genre": genre, "nom": nom, "score": float(s[i]), "px": b[i]})
        # Un même véhicule sort parfois à la fois en « voiture » et « camion » : une seule fois, au meilleur score
        out.sort(key=lambda o: -o["score"])
        gardes = []
        for o in out:
            memes = [g for g in gardes if g["genre"] == o["genre"]]
            if not memes or recouvrement(o["px"], np.array([g["px"] for g in memes])).max() < 0.7:
                gardes.append(o)
        return gardes[:30]

    def lire(self, vignette):
        h, l = int(self.cfg["img_height"]), int(self.cfg["img_width"])
        gris = self.cfg.get("image_color_mode", "grayscale") == "grayscale"
        im = vignette.convert("L" if gris else "RGB").resize((l, h), Image.BILINEAR)
        x = np.asarray(im, dtype=np.uint8).reshape(1, h, l, 1 if gris else 3)
        entree = self.lecture.get_inputs()[0]
        if entree.type != "tensor(uint8)":
            x = x.astype(np.float32)
        sorties = self.lecture.run(None, {entree.name: x})
        alphabet, cases = self.cfg["alphabet"], int(self.cfg["max_plate_slots"])
        y = next(s for s in sorties if s.size == cases * len(alphabet)).reshape(cases, len(alphabet))
        if not np.allclose(y.sum(1), 1, atol=0.05):
            y = np.exp(y - y.max(1, keepdims=True))
            y /= y.sum(1, keepdims=True)
        vide = self.cfg.get("pad_char", "_")
        lettres = [(alphabet[i], float(y[k, i])) for k, i in enumerate(y.argmax(1)) if alphabet[i] != vide]
        texte = "".join(c for c, _ in lettres)
        return texte, float(np.mean([p for _, p in lettres])) if lettres else 0.0

    def plaques_de(self, image, zones):
        """Plaques cherchées dans chaque véhicule (agrandi), sinon dans toute l'image."""
        out = []
        for zone in zones[:4] or [(0, 0, image.width, image.height)]:
            x0, y0, x1, y1 = (int(max(0, zone[0])), int(max(0, zone[1])), int(min(image.width, zone[2])), int(min(image.height, zone[3])))
            if x1 - x0 < 40 or y1 - y0 < 40:
                continue
            morceau = image.crop((x0, y0, x1, y1))
            carre, r = bande(morceau, 384, 114)
            x = np.ascontiguousarray(np.asarray(carre, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0)
            for ligne in self.plaques.run(None, {self.plaques.get_inputs()[0].name: x})[0]:
                score = float(ligne[6])
                if score < SEUIL_PLAQUE:
                    continue
                px = np.array([ligne[1] / r + x0, ligne[2] / r + y0, ligne[3] / r + x0, ligne[4] / r + y0])
                if px[2] - px[0] < 24 or px[3] - px[1] < 8:
                    continue  # trop petite pour être lue
                texte, confiance = self.lire(image.crop(tuple(int(v) for v in px)))
                texte = re.sub(r"[^A-Z0-9]", "", texte.upper())
                if 4 <= len(texte) <= 10 and any(c.isdigit() for c in texte) and confiance >= 0.5:
                    if all(recouvrement(px, np.array([p["px"]]))[0] < 0.5 for p in out):
                        out.append({"texte": texte, "score": confiance, "px": px})
        return out

    def traiter(self, demande, octets):
        debut = time.time()
        image = Image.open(io.BytesIO(octets)).convert("RGB")
        if not self.bouge(demande.get("cam", ""), image) and not demande.get("forcer"):
            return {"inchangee": True, "ms": round((time.time() - debut) * 1000)}
        objets = self.detecter(image)
        plaques = self.plaques_de(image, [o["px"] for o in objets if o["genre"] == "vehicule"]) if demande.get("plaques") else []
        relatif = lambda p: [round(float(max(0, p[0])) / image.width, 4), round(float(max(0, p[1])) / image.height, 4),
                             round(float(min(image.width, p[2]) - max(0, p[0])) / image.width, 4), round(float(min(image.height, p[3]) - max(0, p[1])) / image.height, 4)]
        reponse = {"objets": [{"genre": o["genre"], "nom": o["nom"], "score": round(o["score"], 3), "boite": relatif(o["px"])} for o in objets],
                   "plaques": [{"texte": p["texte"], "score": round(p["score"], 3), "boite": relatif(p["px"])} for p in plaques]}
        if objets or plaques:
            image.thumbnail((1280, 1280), Image.BILINEAR)
            tampon = io.BytesIO()
            image.save(tampon, "JPEG", quality=78)
            reponse["vignette"] = base64.b64encode(tampon.getvalue()).decode()
        reponse["ms"] = round((time.time() - debut) * 1000)
        return reponse


def main():
    moteur = Moteur()
    entree, sortie = sys.stdin.buffer, sys.stdout
    sortie.write(json.dumps({"pret": True}) + "\n")
    sortie.flush()
    while True:
        ligne = entree.readline()
        if not ligne:
            return
        demande = json.loads(ligne)
        octets = entree.read(int(demande["taille"]))
        try:
            reponse = moteur.traiter(demande, octets)
        except Exception as e:  # une image illisible ne doit pas arrêter le moteur
            reponse = {"erreur": f"{type(e).__name__} : {e}"[:200]}
        reponse["id"] = demande["id"]
        sortie.write(json.dumps(reponse) + "\n")
        sortie.flush()


if __name__ == "__main__":
    main()
