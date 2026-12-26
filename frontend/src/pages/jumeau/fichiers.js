// Fichiers donnés par l'utilisateur : premiers contrôles sur le poste (le serveur les refait tous)
import { nf } from '../../commun/outils.js';

export const MAX_GLB = 40 * 1024 * 1024;
export const MAX_PAQUET = 64 * 1000 * 1000;
export const SOUTENU = 'Une pièce vient d’un paquet préparé par votre installateur (.yaxjumeau.json) ou d’un scan exporté en un seul fichier GLB, 40 Mo au plus.';
export const mo = (octets) => octets < 104858 ? `${nf(Math.max(1, octets / 1024), 0)} ko` : `${nf(octets / 1048576, octets < 10485760 ? 1 : 0)} Mo`;

export async function verifierGlb(f) {
  if (!f) throw new Error('Choisissez le fichier GLB du scan');
  if (f.size > MAX_GLB) throw new Error(`Fichier trop volumineux : ${mo(f.size)}, 40 Mo au plus`);
  const tete = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  if (String.fromCharCode(...tete) !== 'glTF') throw new Error("Ce fichier n'est pas un GLB : exportez le scan en un seul fichier .glb");
}
// Octets d'un champ en base64 d'un paquet (aperçu avant import)
export function octets(texte) { const s = atob(texte), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o.buffer; }
// Référence du scan proposée d'après le nom du fichier (« 260101-0900 »)
export const reference = (nom) => { const t = String(nom || '').replace(/\.glb$/i, ''); return (t.match(/\d{6}-\d{4}/)?.[0] || t).slice(0, 60); };
