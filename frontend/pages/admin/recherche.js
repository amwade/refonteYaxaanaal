// Recherche sur le réseau dans les fenêtres « Ajouter un module », « Ajouter une centrale d'alarme » et « Ajouter un terminal ».
// La passerelle interroge le réseau sans aucun identifiant ; une ligne choisie remplit l'adresse (et la marque d'un terminal).
// Les « autres réseaux » sont communs aux trois fenêtres (config.deviceNetworks), distincts de ceux des caméras.
'use strict';
const DSC = {
  saved: null, // autres réseaux enregistrés (texte), connus après la première recherche
  kinds: {
    add: {
      url: '/devices/discover', icon: 'power', one: 'module', many: 'modules', fem: false,
      title: 'Modules trouvés sur le réseau', seconds: 'une dizaine de secondes',
      intro: "Le réseau de la passerelle est toujours parcouru (1 024 adresses au plus autour d'elle)."
    },
    alarm: {
      url: '/alarms/discover', icon: 'shield', one: 'centrale', many: 'centrales', fem: true,
      title: "Centrales d'alarme trouvées sur le réseau", seconds: 'environ 4 secondes',
      intro: 'Sur le réseau de la passerelle, les centrales répondent seules à la recherche.'
    },
    'acc-term': {
      url: '/access/terminals/discover', icon: 'reader', one: 'terminal', many: 'terminaux', fem: false,
      title: 'Terminaux trouvés sur le réseau', seconds: 'environ 4 secondes',
      intro: 'Sur le réseau de la passerelle, les terminaux Hikvision et Dahua répondent seuls à la recherche.'
    }
  },
  st: {} // par fenêtre : { busy, res, sel, netsDirty }
};
const DSC_VIA = { Hikvision: 'la recherche Hikvision', Dahua: 'la recherche Dahua', 'analyse des adresses': "l'analyse des adresses" };
const dscForm = (k) => document.getElementById(`m-${k}`);
const dscEl = (k, part) => document.getElementById(`dsc-${k}-${part}`);
const dscUsable = (c) => c.onLan && !c.known && c.supported !== false && c.activated !== false;
const dscPlural = (k, n) => { const K = DSC.kinds[k]; return `${nf(n)} ${n > 1 ? K.many : K.one} trouvé${K.fem ? 'e' : ''}${n > 1 ? 's' : ''}`; };

function dscTitle(k, c) {
  if (k === 'add') return c.deviceName ? `${c.label} · ${c.deviceName}` : c.label;
  return [c.brand, c.model].filter(Boolean).join(' ') || (k === 'alarm' ? 'Centrale' : 'Terminal');
}
function dscNotes(k, c) {
  const notes = [], fem = DSC.kinds[k].fem;
  if (c.known?.moved) {
    notes.push(['warn', `Déjà ajouté${fem ? 'e' : ''} sous l'adresse ${c.known.moved} (${c.known.name}) : son adresse a changé, sans doute attribuée de nouveau par le routeur. « Mettre à jour l'adresse » lui donne la nouvelle, sans rien changer d'autre (nom, réglages, historique). Une adresse réservée dans le routeur évite ce cas.`]);
    const err = DSC.st[k].moveErr;
    if (err && err.address === c.address) notes.push(['warn', err.text]);
  }
  else if (c.known) notes.push(['ok', `Déjà ajouté${fem ? 'e' : ''} : ${c.known.name}`]);
  else if (c.supported === false) notes.push(['warn', 'Ancienne génération (Gen1) : non prise en charge. Seuls les modules Gen2, Gen3 et Gen4 peuvent être ajoutés.']);
  else if (!c.onLan) notes.push(['warn', c.hint]);
  if (c.activated === false) notes.push(['warn', `${fem ? 'Centrale non activée' : 'Terminal non activé'} : créez d'abord son mot de passe sur sa page web (ou avec l'outil du fabricant), puis recherchez de nouveau.`]);
  if (!dscUsable(c)) return notes;
  if (k === 'add') {
    if (c.authEnabled) notes.push(['info', 'Mot de passe activé sur ce module : saisissez-le ci-dessous.']);
    if (c.meterOnly) notes.push(['info', 'Mesure seule, sans relais : ni commande ni minuterie.']);
  } else if (c.zk) {
    notes.push(['info', 'ZKTeco probable (port 4370 ouvert) : ce terminal ne se connecte pas par son adresse, il appelle la passerelle. Choisissez-le, puis réglez son serveur ADMS comme indiqué ci-dessous.']);
  } else if (!c.sure) {
    notes.push(['info', `Modèle non lu sans connexion : vérifiez qu'il s'agit bien d'${fem ? 'une centrale' : 'un terminal'} (une caméra ou un enregistreur de la même marque répond de la même façon).`]);
  }
  return notes;
}
function dscItem(k, c, i) {
  const s = DSC.st[k], usable = dscUsable(c), sel = s.sel === c.address;
  const relays = k === 'add' && c.supported ? (c.meterOnly ? 'mesure seule' : c.relays ? `${nf(c.relays)} relais` : '') : '';
  const via = c.via.map((v) => DSC_VIA[v] || v).join(', ');
  const facts = [c.address, relays, c.mac && `MAC ${c.mac}`, c.firmware && `version ${c.firmware}`, `trouvé${DSC.kinds[k].fem ? 'e' : ''} par ${via}`].filter(Boolean);
  const name = dscTitle(k, c);
  return `<div class="scan-it${usable ? '' : ' off'}${sel ? ' sel' : ''}" data-dsc-row="${i}">
    <span class="dev-ic">${ic(DSC.kinds[k].icon)}</span>
    <div class="grow">
      <div class="dev-n">${esc(name)}</div>
      <div class="dev-m num">${esc(facts.join(' · '))}</div>
      ${dscNotes(k, c).map(([t, x]) => `<div class="dev-note ${t === 'info' ? '' : t}">${ic(t === 'ok' ? 'ok' : t === 'warn' ? 'warn' : 'info')}<span>${esc(x)}</span></div>`).join('')}
    </div>
    ${usable ? `<button type="button" class="btn-ghost sm" data-dsc-pick="${i}" aria-pressed="${sel}">${sel ? `${ic('ok')}Choisi` : 'Choisir'}<span class="sr"> ${esc(name)} ${esc(c.address)}</span></button>`
      : c.known?.moved && c.onLan ? `<button type="button" class="btn-ghost sm" data-dsc-move="${i}"${s.moving ? ' disabled' : ''}>${s.moving === c.address ? 'Mise à jour…' : "Mettre à jour l'adresse"}<span class="sr"> de ${esc(c.known.name)} : ${esc(c.address)}</span></button>` : ''}
  </div>`;
}
function dscPaint(k) {
  const K = DSC.kinds[k], s = DSC.st[k], st = dscEl(k, 'st'), list = dscEl(k, 'list'), btn = dscEl(k, 'btn');
  btn.disabled = s.busy;
  btn.textContent = s.busy ? 'Recherche…' : 'Rechercher de nouveau';
  if (s.busy) {
    const nets = dscEl(k, 'nets').value.trim();
    st.textContent = `Recherche des ${K.many} sur le réseau de la passerelle${nets ? ` et dans ${nets}… (jusqu'à une quinzaine de secondes)` : `… (${K.seconds})`}`;
    list.innerHTML = ''; return;
  }
  const r = s.res;
  if (!r) { st.textContent = ''; list.innerHTML = ''; return; }
  if (r.error) { st.textContent = r.error; list.innerHTML = ''; return; }
  const n = r.items.length, parts = [];
  const local = r.swept.filter((x) => x.local), other = r.swept.filter((x) => !x.local);
  if (r.networks.length) parts.push(`réseau de la passerelle : ${r.networks.join(' ; ')}`);
  if (local.length) parts.push(`adresses analysées : ${local.map((x) => x.text).join(', ')}`);
  if (other.length) parts.push(`${other.map((x) => x.text).join(', ')} : ${nf(other.reduce((a, x) => a + x.count, 0))} adresses analysées`);
  if (r.ignored) parts.push(`${nf(r.ignored)} autre${r.ignored > 1 ? 's' : ''} appareil${r.ignored > 1 ? 's' : ''} de sécurité ignoré${r.ignored > 1 ? 's' : ''} (caméras, enregistreurs…)`);
  st.textContent = `${n ? dscPlural(k, n) : `Aucun${K.fem ? 'e' : ''} ${K.one} n'a répondu`}${parts.length ? ` · ${parts.join(' · ')}` : ''}${n ? '' : '.'}`;
  const focused = document.activeElement?.dataset?.dscPick;
  list.innerHTML = n ? r.items.map((c, i) => dscItem(k, c, i)).join('') : `<p class="hint">${esc(dscEmptyHint(k, r))}</p>`;
  if (focused !== undefined) list.querySelector(`[data-dsc-pick="${focused}"]`)?.focus();
}
function dscEmptyHint(k, r) {
  const big = r.swept.some((x) => x.local && x.partial)
    ? " Le réseau de la passerelle dépasse 1 024 adresses : seules celles proches d'elle sont analysées une à une ; indiquez les autres plages ci-dessus si besoin." : '';
  if (k === 'add') return `Un module peut ne pas répondre s'il est éteint, sur un autre réseau Wi-Fi, ou si son réseau n'est pas relié à celui de la passerelle.${big} Saisissez sinon son adresse IP ci-dessous.`;
  return `${k === 'alarm' ? 'Une centrale' : 'Un terminal'} peut ne pas répondre s'il est éteint ou si son réseau n'est pas relié à celui de la passerelle (indiquez alors ce réseau ci-dessus). Saisissez sinon son adresse IP ci-dessous.`;
}
// Choisir une ligne : adresse (et marque d'un terminal) remplies, puis le champ suivant utile prend la main
function dscPick(k, i) {
  const s = DSC.st[k], c = s.res?.items?.[i], f = dscForm(k);
  if (!c || !dscUsable(c)) return;
  s.sel = s.sel === c.address ? null : c.address;
  if (!s.sel) { if (f.host.value.trim() === c.address) f.host.value = ''; dscPaint(k); return; }
  let next = null;
  if (k === 'acc-term') {
    const brand = c.zk ? 'zkteco' : ['hikvision', 'dahua'].includes(c.brandId) ? c.brandId : 'auto';
    if (f.brand.value !== brand) { f.brand.value = brand; f.brand.dispatchEvent(new Event('change', { bubbles: true })); }
    if (!c.zk) { f.host.value = c.address; next = f.password; }
  } else {
    f.host.value = c.address;
    if (k === 'add') {
      if (c.deviceName && !f.name.value.trim()) f.name.value = c.deviceName;
      next = c.authEnabled ? f.password : f.name.value.trim() ? null : f.name;
    } else next = f.password;
  }
  dscPaint(k);
  if (next && !next.disabled) next.focus(); // amené à l'écran : la liste peut être longue
}
async function dscRun(k) {
  const K = DSC.kinds[k], s = DSC.st[k];
  if (!s || s.busy) return;
  s.busy = true; s.res = null; dscPaint(k);
  try {
    const nets = dscEl(k, 'nets').value.trim();
    s.res = await post(K.url, s.netsDirty ? { networks: nets } : {});
    s.netsDirty = false;
    DSC.saved = s.res.savedNetworks || '';
    for (const kk of Object.keys(DSC.kinds)) {
      if (!DSC.st[kk].netsDirty) dscEl(kk, 'nets').value = DSC.saved;
      dscEl(kk, 'sum').textContent = DSC.saved ? ` : ${DSC.saved}` : '';
    }
    // D'abord ce qu'on peut ajouter, puis les appareils dont l'adresse a changé, les probables, ce qui est à régler,
    // enfin ce qui est déjà ajouté
    const rank = (c) => (c.known?.moved ? 1 : c.known ? 4 : !dscUsable(c) ? 3 : c.sure === false ? 2 : 0);
    s.res.items.sort((a, b) => rank(a) - rank(b));
    if (s.sel && !s.res.items.some((c) => c.address === s.sel && dscUsable(c))) s.sel = null;
  } catch (err) { s.res = { error: err.status === 400 || err.status === 403 ? err.message : `Recherche impossible : ${err.message}` }; }
  finally { s.busy = false; dscPaint(k); }
}
// Appareil déjà ajouté retrouvé à une autre adresse : le serveur vérifie qu'il s'agit bien de lui (dernière recherche, même MAC ou
// même numéro de série) puis change son adresse ; la liste est ensuite relue
const DSC_MOVE = { add: (id) => `/devices/${enc(id)}/address`, alarm: (id) => `/alarms/${enc(id)}/address`, 'acc-term': (id) => `/access/terminals/${enc(id)}/address` };
async function dscMove(k, i) {
  const s = DSC.st[k], c = s.res?.items?.[i];
  if (!c?.known?.moved || s.moving || s.busy) return;
  s.moving = c.address; s.moveErr = null; dscPaint(k);
  try {
    await post(DSC_MOVE[k](c.known.id), { address: c.address });
    toast(`${c.known.name} : nouvelle adresse ${c.address} enregistrée`);
    if (k === 'acc-term') { ACC.keys = {}; accLoad(); } else refresh(true);
    s.moving = null;
    await dscRun(k);
  } catch (err) { s.moveErr = { address: c.address, text: err.message }; }
  finally { s.moving = null; dscPaint(k); }
}
// Appelé à l'ouverture de la fenêtre (après f.reset()) : nouvelle recherche, rien de choisi
function dscOpen(k) {
  const s = DSC.st[k];
  if (!s) return;
  s.sel = null; s.netsDirty = false; s.moveErr = null;
  if (DSC.saved !== null) dscEl(k, 'nets').value = DSC.saved;
  dscRun(k);
}
// Section insérée en tête de chaque fenêtre, sous sa phrase d'introduction
for (const [k, K] of Object.entries(DSC.kinds)) {
  const f = dscForm(k);
  if (!f) continue;
  DSC.st[k] = { busy: false, res: null, sel: null, netsDirty: false, moving: null, moveErr: null };
  const sec = document.createElement('section');
  sec.className = 'scan';
  sec.setAttribute('aria-labelledby', `dsc-${k}-t`);
  sec.innerHTML = `<div class="scan-h"><b id="dsc-${k}-t">${esc(K.title)}</b>
      <button type="button" class="btn-ghost sm" id="dsc-${k}-btn">Rechercher de nouveau</button></div>
    <details class="scan-more"><summary>Autres réseaux (VLAN)<span class="num" id="dsc-${k}-sum"></span></summary>
      <label class="scan-nets">Réseaux analysés adresse par adresse
        <input id="dsc-${k}-nets" data-nofocus placeholder="ex. 10.10.20.0/24" autocomplete="off" spellcheck="false" aria-describedby="dsc-${k}-h"></label>
      <p class="hint" id="dsc-${k}-h">${esc(K.intro)} Ajoutez ici les réseaux des appareils s'ils sont ailleurs (séparés par une virgule, 1 024 adresses au plus chacun) : ils sont retenus pour les prochaines recherches de modules, de centrales et de terminaux. Entrée ou « Rechercher de nouveau » lance la recherche.</p>
    </details>
    <p class="scan-st muted small" id="dsc-${k}-st" role="status"></p>
    <div class="scan-list" id="dsc-${k}-list"></div>`;
  const intro = f.querySelector(':scope > p.muted.small');
  (intro || f.querySelector('h3')).after(sec);
  dscEl(k, 'btn').addEventListener('click', () => dscRun(k));
  const nets = dscEl(k, 'nets');
  nets.addEventListener('input', () => { DSC.st[k].netsDirty = true; });
  nets.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); dscRun(k); } });
  // Un clic sur la ligne la choisit (ou la retire), comme le bouton
  dscEl(k, 'list').addEventListener('click', (e) => {
    const mv = e.target.closest('[data-dsc-move]');
    if (mv) { dscMove(k, Number(mv.dataset.dscMove)); return; }
    const row = e.target.closest('[data-dsc-row]');
    if (row && !row.classList.contains('off')) dscPick(k, Number(row.dataset.dscRow));
  });
  // Adresse modifiée à la main : la ligne choisie ne l'est plus
  f.host.addEventListener('input', () => { const s = DSC.st[k]; if (s.sel && f.host.value.trim() !== s.sel) { s.sel = null; dscPaint(k); } });
}
