// Modules simulés lancés par un essai d'API (tools/mock-shelly.js), arrêtés avant la fin de l'essai.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const enfants = [];

const arrete = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) return r(); p.once('exit', r); p.kill(); });
export const adresse = (port) => `127.0.0.1:${port}`;

// Relance fn jusqu'à une valeur vraie ; null après le délai
export async function jusqua(fn, ms = 15000) {
  const limite = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > limite) return null; await attendre(300); }
}

// Lance un simulateur et attend qu'il réponde
export async function simuler(port, profil, env = {}) {
  const p = spawn(process.execPath, ['tools/mock-shelly.js', String(port), env.MOCK_MDP || '', profil], { cwd: RACINE, env: { ...process.env, ...env }, stdio: 'ignore' });
  enfants.push(p);
  const pret = await jusqua(() => fetch(`http://${adresse(port)}/shelly`).then((r) => r.ok, () => false), 8000);
  if (!pret) throw new Error(`simulateur ${profil} sans réponse sur le port ${port}`);
  return { port, arreter: () => arrete(p), sim: async (chemin) => (await fetch(`http://${adresse(port)}/sim/${chemin}`)).json() };
}
export const arreterTout = () => Promise.all(enfants.map(arrete));
