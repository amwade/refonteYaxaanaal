// Tient la place du moteur de reconnaissance dans les essais (sans modèles) : l'« image » envoyée par la caméra simulée est
// FF D8 FF suivi d'un JSON { objets, plaques } qui décrit la scène. Même protocole que ia/moteur.py.
const vues = new Map();
let reste = Buffer.alloc(0), demande = null;
const dire = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
dire({ pret: true });
process.stdin.on('data', (d) => {
  reste = Buffer.concat([reste, d]);
  for (;;) {
    if (!demande) {
      const i = reste.indexOf('\n');
      if (i < 0) return;
      demande = JSON.parse(reste.subarray(0, i).toString());
      reste = reste.subarray(i + 1);
    }
    if (reste.length < demande.taille) return;
    const image = reste.subarray(0, demande.taille), { id, cam, forcer } = demande;
    reste = reste.subarray(demande.taille);
    demande = null;
    const texte = image.subarray(3).toString();
    if (vues.get(cam) === texte && !forcer) { dire({ id, inchangee: true, ms: 1 }); continue; }
    vues.set(cam, texte);
    let scene;
    try { scene = JSON.parse(texte); } catch { dire({ id, erreur: 'image illisible' }); continue; }
    const objets = scene.objets || [], plaques = scene.plaques || [];
    dire({ id, objets, plaques, ms: 5, ...((objets.length || plaques.length) && { vignette: image.toString('base64') }) });
  }
});
