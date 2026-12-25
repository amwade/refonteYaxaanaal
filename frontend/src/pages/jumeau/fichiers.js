// Fichiers donnés par l'utilisateur : premiers contrôles sur le poste (le serveur les refait tous), photos redressées et réduites avant l'envoi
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

const enBase64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => ko(new Error('Photo illisible')); r.readAsDataURL(blob); });
async function reduire(image, cote, qualite) {
  const k = Math.min(1, cote / Math.max(image.width, image.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(image.width * k)); c.height = Math.max(1, Math.round(image.height * k));
  c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', qualite));
  c.width = c.height = 0; // mémoire rendue tout de suite (téléphones)
  if (!blob) throw new Error('Photo impossible à convertir sur ce poste');
  return enBase64(blob);
}
// Photo redessinée : l'orientation de l'appareil est appliquée, et rien des métadonnées (lieu, date, appareil) ne part vers la passerelle
export async function preparerPhoto(f) {
  let image;
  try { image = await createImageBitmap(f, { imageOrientation: 'from-image' }); }
  catch { throw new Error(/hei[cf]/i.test(`${f.type} ${f.name}`) ? `${f.name} : ce navigateur ne lit pas les photos HEIC. Ouvrez cette page dans Safari, ou convertissez la photo en JPEG.` : `${f.name} : image illisible`); }
  try { return { image: await reduire(image, 2048, 0.85), thumb: await reduire(image, 480, 0.78) }; } finally { image.close?.(); }
}
