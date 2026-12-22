'use strict';
// Liaison avec le moteur de reconnaissance (ia/moteur.py), un programme à part, facultatif comme go2rtc.
// Il reçoit des images et rend ce qu'il y voit ; il ne connaît ni les caméras ni leurs mots de passe.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const MODELES = ['yolox_s.onnx', 'plaques_detection.onnx', 'plaques_lecture.onnx', 'plaques_config.yaml'];
const DELAI_DEPART_MS = 60000, DELAI_IMAGE_MS = 20000, PAUSE_PANNE_MS = 60000;

class Moteur {
  // essai : script Node qui tient la place du moteur (essais, sans modèles)
  constructor({ dossier, essai = null }) {
    this.dossier = dossier;
    this.essai = essai;
    this.proc = null;
    this.attentes = new Map();
    this.n = 0;
    this.erreur = null;
    this.pannes = 0;
    this.pauseJusqua = 0;
  }

  get python() { return path.join(this.dossier, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'); }
  get installe() {
    return Boolean(this.essai) || (fs.existsSync(this.python) && MODELES.every((f) => fs.existsSync(path.join(this.dossier, 'modeles', f))));
  }

  demarrer() {
    if (this.pret) return this.pret;
    if (Date.now() < this.pauseJusqua) return Promise.reject(new Error(this.erreur || 'moteur arrêté'));
    const [cmd, args] = this.essai ? [process.execPath, [this.essai]] : [this.python, ['-I', path.join(this.dossier, 'moteur.py')]];
    const proc = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: process.env.HOME } });
    this.proc = proc;
    let reste = '', derniere = '';
    this.pret = new Promise((ok, non) => {
      const delai = setTimeout(() => { proc.kill(); non(new Error('le moteur ne répond pas au démarrage')); }, DELAI_DEPART_MS);
      const finir = (raison) => {
        clearTimeout(delai);
        if (this.proc !== proc) return;
        this.proc = null; this.pret = null;
        this.erreur = raison;
        // Trois pannes de suite : une minute de pause, pour ne pas le relancer en boucle
        if (++this.pannes >= 3) this.pauseJusqua = Date.now() + PAUSE_PANNE_MS;
        for (const a of this.attentes.values()) { clearTimeout(a.delai); a.non(new Error(raison)); }
        this.attentes.clear();
        non(new Error(raison));
      };
      proc.on('error', (e) => finir(`le moteur ne démarre pas (${e.message})`));
      proc.on('exit', () => finir(`le moteur s'est arrêté${derniere ? ` : ${derniere}` : ''}`));
      proc.stdin.on('error', () => {});
      proc.stderr.on('data', (d) => { derniere = String(d).trim().split('\n').pop().slice(0, 200); });
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (d) => {
        reste += d;
        for (let i = reste.indexOf('\n'); i >= 0; i = reste.indexOf('\n')) {
          const ligne = reste.slice(0, i);
          reste = reste.slice(i + 1);
          let m;
          try { m = JSON.parse(ligne); } catch { continue; }
          if (m.pret) { clearTimeout(delai); ok(); continue; }
          const a = this.attentes.get(m.id);
          if (!a) continue;
          this.attentes.delete(m.id);
          clearTimeout(a.delai);
          if (m.erreur) a.non(new Error(m.erreur)); else { this.pannes = 0; this.erreur = null; a.ok(m); }
        }
      });
    });
    return this.pret;
  }

  async analyser(cam, image, { plaques = false, forcer = false } = {}) {
    await this.demarrer();
    const proc = this.proc;
    if (!proc) throw new Error(this.erreur || 'moteur arrêté');
    const id = ++this.n;
    return new Promise((ok, non) => {
      const delai = setTimeout(() => { this.attentes.delete(id); proc.kill(); non(new Error('image non traitée à temps')); }, DELAI_IMAGE_MS);
      this.attentes.set(id, { ok, non, delai });
      proc.stdin.write(`${JSON.stringify({ id, cam, taille: image.length, plaques, forcer })}\n`);
      proc.stdin.write(image);
    });
  }

  arreter() { this.proc?.kill(); }
}

module.exports = { Moteur };
