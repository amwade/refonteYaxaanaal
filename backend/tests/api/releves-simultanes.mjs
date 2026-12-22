// Relevés qui se chevauchent : une commande de relais passée pendant le relevé régulier du même module (toutes les 10 s)
// ne doit donner qu'une ligne au journal, avec son auteur. Défaut vu le 11 déc. 2026 lors de l'essai réel du lot 4 :
// « allumé » écrit deux fois, la seconde sans auteur (les deux relevés lisaient l'ancien état avant leur réponse).
// Le simulateur de la lampe répond lentement (/sim/slow) pour que le relevé régulier soit encore en cours au moment de la
// commande. Le banc est remis en l'état (délai nul, relais comme au départ).
import { SIM, attendre, call, check, fin, login } from './outils.mjs';

const A = await login('admin');
const O = await login('operator');
const ID = 'lampe-hall', LENT = 2500;
const slow = async (q = '') => (await fetch(`${SIM.lampe}/sim/slow${q}`)).json();
const device = async () => (await call(A, 'GET', `/devices/${ID}`)).body;

// Commande passée pendant un relevé régulier en cours ; renvoie les lignes on/off du journal écrites depuis
async function pendantUnReleve(on) {
  const t = Date.now();
  while (Date.now() - t < 13000 && (await slow()).pending < 1) await attendre(50);
  const enCours = (await slow()).pending >= 1;
  const t0 = Date.now() - 1000;
  const r = await call(O, 'POST', `/devices/${ID}/switch`, { on });
  await attendre(LENT + 1500); // le relevé régulier et celui de la commande sont rentrés
  const lignes = (await call(A, 'GET', '/events?limit=60')).body.filter((e) => e.deviceId === ID && (e.kind === 'on' || e.kind === 'off') && e.ts >= t0);
  return { enCours, r, lignes };
}

const lampeOn = (await device()).status?.output === true;
try {
  await slow(`?ms=${LENT}`);
  check('simulateur : relevés servis lentement', (await slow()).ms === LENT);

  for (const on of [!lampeOn, lampeOn]) {
    const { enCours, r, lignes } = await pendantUnReleve(on);
    const mot = on ? 'allumage' : 'arrêt';
    check(`${mot} : relevé régulier en cours au moment de la commande`, enCours);
    check(`${mot} : commande acceptée, état rendu à jour`, r.status === 200 && r.body?.status?.output === on, r.body?.error || r.body?.status);
    check(`${mot} : une seule ligne au journal`, lignes.length === 1, lignes.map((e) => `${e.text} | ${e.detail} | ${e.by || 'sans auteur'}`));
    check(`${mot} : la ligne porte l'auteur de la commande`, lignes.length >= 1 && lignes.every((e) => /^Opérateur du banc · /.test(e.by || '')), lignes.map((e) => e.by));
    check(`${mot} : état relevé ensuite inchangé`, (await device()).status?.output === on);
  }
} finally {
  await slow('?ms=0');
  if ((await device()).status?.output !== lampeOn) await call(O, 'POST', `/devices/${ID}/switch`, { on: lampeOn });
}
check("banc remis en l'état (délai nul, relais comme au départ)", (await slow()).ms === 0 && (await device()).status?.output === lampeOn);
fin();
