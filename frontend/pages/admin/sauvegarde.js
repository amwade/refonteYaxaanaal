// Back-office : sauvegarde chiffrée et restauration (page Sauvegarde, administrateur).
// Chargé après common.js et avant admin.js (qui appelle loadBk et onBkClick).
'use strict';

const BK = { v: null, staged: null, key: '' };

// Mots simples, sans accent, pour proposer une phrase (6 mots tirés au hasard par le navigateur : environ 48 bits)
const BK_WORDS = [...new Set(`abeille abricot acajou agneau aigle aimant alouette amande ananas ancre anneau arbre argent arome atelier aurore autruche
avion bagage baleine balcon bambou banane baobab barque bassin bateau berger bijou biscuit blason boussole bouton branche brebis brioche brique
buisson cabane cacao cactus cadeau cahier caillou camion canard canot caramel carotte cartable castor cerise chameau chapeau charbon chateau
chemin cheval chevre citron clairon clocher coquille corbeau corde coton couleur coussin crayon criquet cuivre cygne dauphin desert diamant
domino dragon dune ecureuil epice escargot etoile falaise farine faucon fenetre feuille figue flamme fleuve flute foret fourmi fraise fromage
fusee galet gazelle girafe glacier gomme goyave grenade grenier guitare hamac herbe hibou hirondelle horizon jardin jasmin jonquille kayak
koala lagune lampe lanterne lapin laurier lavande lezard lilas lion loutre lucarne lune macaron mangue manteau marmite marteau melon menthe
meunier miel miroir moineau montagne moulin mouton muguet musique navire neige noisette nuage oasis ocean oignon olive orage orange orchidee
oreiller ortie ours outil palmier panier papaye papillon parapluie pastel pelican perle phare piano pigeon piment pinceau pirogue plage plume
poivre pomme pont potager poule prairie puits radis raisin renard requin riviere robinet rocher roseau ruche sable sabot safran salade sapin
sardine savane serpent sirop soleil sorbet source sucre tambour tamis tapis tasse theiere tigre tomate tortue toucan tourbillon train trefle
tresor tulipe vague vallee vanille velo verger violon voilier volcan wagon zebre cobra palais cascade fontaine rubis saphir ivoire jade
emeraude topaze mimosa hibiscus karite bissap fonio kora djembe balafon griot calebasse boubou pagne tabouret natte mortier pilon canari
sorgho arachide manioc gombo tamarin`.split(/\s+/))];
function bkSuggest(n = 6) {
  const out = [], buf = new Uint32Array(1), max = Math.floor(0x100000000 / BK_WORDS.length) * BK_WORDS.length;
  while (out.length < n) { crypto.getRandomValues(buf); if (buf[0] < max) out.push(BK_WORDS[buf[0] % BK_WORDS.length]); }
  return out.join(' ');
}

const bkSize = (n) => (n < 1048576 ? `${nf(Math.max(1, Math.round(n / 1024)))} ko` : `${nf(n / 1048576, 1)} Mo`);
const bkWhen = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// Résumé d'une sauvegarde avant restauration : chiffres seulement
function bkSummary(s) {
  const n = (v, one, many) => `${nf(v)} ${v > 1 ? many : one}`;
  return [
    ['Sauvegarde', `${bkWhen(s.createdAt)} (${s.reason === 'auto' ? 'automatique' : 'manuelle'})`],
    ['Site', s.site],
    ['Domotique et énergie', n(s.devices, 'équipement', 'équipements')],
    ['Vidéo, alarme, accès', `${n(s.cameras, 'caméra', 'caméras')}, ${n(s.alarms, 'centrale', 'centrales')}, ${n(s.terminals, 'terminal', 'terminaux')}`],
    ["Contrôle d'accès", n(s.people, 'personne', 'personnes')],
    ['Comptes du back-office', n(s.accounts, 'compte', 'comptes')],
    ['Scénarios, envoi des alertes', `${n(s.scenarios, 'scénario', 'scénarios')}, ${n(s.recipients, 'destinataire', 'destinataires')}`],
    ['Certificat HTTPS', s.https ? 'autorité locale comprise (les postes qui l\'ont installée restent reconnus)' : 'non compris (refait au démarrage)'],
    ['Contenu', `${n(s.files, 'fichier', 'fichiers')}, ${bkSize(s.bytes)} · clé n° ${s.keyId || '?'}`]
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
}

async function loadBk() {
  try { BK.v = await api('/backup'); renderBk(); }
  catch (e) { if (e.status !== 401) { $('#bk-err').textContent = e.message; $('#bk-err').hidden = false; } }
}
function renderBk() {
  const v = BK.v; if (!v) return;
  $('#bk-err').hidden = true;
  const k = v.key, a = v.auto;
  $('#bk-key-state').innerHTML = k
    ? `Phrase de sauvegarde choisie le ${esc(bkWhen(k.createdAt))} · clé n° <b class="num">${esc(k.keyId)}</b>${v.lastManual ? ` · dernier téléchargement le ${esc(bkWhen(v.lastManual.at))}` : ''}`
    : "<b>Aucune phrase de sauvegarde pour l'instant.</b> Choisissez-la d'abord : elle protège toutes les sauvegardes.";
  $('#bk-key-btn').textContent = k ? 'Changer la phrase' : 'Choisir la phrase';
  $('#bk-check-btn').hidden = !k;
  $('#bk-download').disabled = !k;
  if (v.restored) {
    const r = v.restored;
    $('#bk-restored').textContent = r.error ? `Dernière restauration refusée le ${bkWhen(r.at)} : ${r.error} (rien n'a été changé).`
      : `Sauvegarde du ${bkWhen(r.from)} restaurée le ${bkWhen(r.at)}. Les données d'avant sont gardées sur la passerelle dans data/${r.safety}.`;
  }
  $('#bk-restored').hidden = !v.restored;

  // Sauvegardes automatiques
  const f = $('#bk-auto'), sw = $('#bk-enabled');
  sw.setAttribute('aria-checked', String(a.enabled)); sw.disabled = !k;
  const key = JSON.stringify([a.frequency, a.hour, a.keep, a.dir]);
  if (BK.key !== key) {
    BK.key = key;
    if (!f.hour.options.length) f.hour.innerHTML = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${String(h).padStart(2, '0')} h</option>`).join('');
    f.frequency.value = a.frequency; f.hour.value = String(a.hour); f.keep.value = a.keep; f.dir.value = a.dir;
    f.dir.placeholder = a.defaultDir;
  }
  const last = v.lastAuto;
  const parts = [!k ? "Choisissez d'abord la phrase de sauvegarde." : a.enabled ? `${a.describe[0].toUpperCase()}${a.describe.slice(1)}, ${a.keep} gardées. Prochaine : ${bkWhen(a.next)}.` : 'Désactivées.'];
  if (last) parts.push(last.ok ? `Dernière : ${bkWhen(last.at)} (${bkSize(last.size)}${last.sent?.recipients ? `, envoyée à ${last.sent.sent} destinataire${last.sent.sent > 1 ? 's' : ''} sur ${last.sent.recipients}${last.sent.tooBig ? `, ${last.sent.tooBig} trop volumineuse pour le canal` : ''}` : ''}).`
    : `Dernière tentative en échec le ${bkWhen(last.at)} : ${last.error}`);
  $('#bk-auto-sub').textContent = parts.join(' ');
  $('#bk-auto-sub').classList.toggle('warn-text', Boolean(last && !last.ok && a.enabled));
  $('#bk-recip').textContent = v.recipients ? `${v.recipients} destinataire${v.recipients > 1 ? 's' : ''} actuellement` : 'aucun actuellement';
  $('#bk-run').disabled = !k || v.running;
  $('#bk-files').innerHTML = v.files.length ? `<h3 class="small muted">Dans le dossier ${esc(a.effectiveDir)}</h3><ul class="bk-files">${v.files.map((x) =>
    `<li><span class="grow"><span class="num">${esc(x.name)}</span><small>${esc(bkWhen(x.at))} · ${esc(bkSize(x.size))}${x.auto ? '' : ' · manuelle'}</small></span>
      <button type="button" class="btn-ghost sm" data-bk-file="${esc(x.name)}">Télécharger</button></li>`).join('')}</ul>` : '';
}

// Champs du formulaire des sauvegardes automatiques
const bkAutoBody = (f, enabled) => ({ enabled, frequency: f.frequency.value, hour: Number(f.hour.value), keep: Number(f.keep.value), dir: f.dir.value.trim() });
$('#bk-auto').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    BK.v = await post('/backup/auto', bkAutoBody(f, BK.v?.auto.enabled === true)); BK.key = ''; renderBk(); toast('Sauvegardes automatiques enregistrées');
  });
});
$('#bk-enabled').addEventListener('click', async (e) => {
  const sw = e.currentTarget, on = sw.getAttribute('aria-checked') !== 'true', er = $('.form-err', $('#bk-auto'));
  sw.disabled = true; er.hidden = true;
  try { BK.v = await post('/backup/auto', bkAutoBody($('#bk-auto'), on)); BK.key = ''; renderBk(); toast(on ? `Sauvegardes automatiques activées : ${BK.v.auto.describe}` : 'Sauvegardes automatiques désactivées'); }
  catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { sw.disabled = !BK.v?.key; }
});

// Téléchargement d'une sauvegarde faite à la demande (POST : action inscrite au journal)
async function bkDownload(btn) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Préparation…';
  try {
    const res = await fetch(`${API}/backup/download`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (res.status === 401) { sessionLost(); return; }
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'yaxaanaal.yaxsave';
    const href = URL.createObjectURL(await res.blob()), a = document.createElement('a');
    a.href = href; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
    toast(`Sauvegarde téléchargée : ${name}. Rangez-la hors de ce PC (clé USB, autre ordinateur).`);
    loadBk();
  } catch (err) { $('#bk-err').textContent = err.message; $('#bk-err').hidden = false; }
  finally { btn.textContent = label; btn.disabled = !BK.v?.key; }
}

// Phrase : choix (ou remplacement), vérification
function openBkKey() {
  const f = $('#m-bkkey'); f.reset();
  const has = Boolean(BK.v?.key);
  $('#m-bkkey-t').textContent = has ? 'Changer la phrase de sauvegarde' : 'Choisir la phrase de sauvegarde';
  $('#m-bkkey-warn').hidden = !has;
  $('.btn-primary', f).textContent = has ? 'Remplacer la phrase' : 'Enregistrer la phrase';
  for (const i of [f.phrase, f.phrase2]) i.type = 'password';
  for (const i of [f.phrase, f.phrase2]) i.minLength = BK.v?.minPhrase || 12;
  openModal('bkkey');
}
$('#bk-show').addEventListener('change', (e) => { const f = $('#m-bkkey'); for (const i of [f.phrase, f.phrase2]) i.type = e.target.checked ? 'text' : 'password'; });
$('#bk-suggest').addEventListener('click', () => {
  const f = $('#m-bkkey'), p = bkSuggest();
  f.phrase.value = p; f.phrase2.value = ''; $('#bk-show').checked = true;
  for (const i of [f.phrase, f.phrase2]) i.type = 'text';
  f.phrase2.focus();
  toast('Phrase proposée : recopiez-la sur papier, puis tapez-la dans « Confirmer la phrase ».');
});
$('#m-bkkey').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Chiffrement…', async () => {
    if (f.phrase.value !== f.phrase2.value) throw new Error('Les deux phrases ne sont pas identiques');
    const replace = Boolean(BK.v?.key);
    BK.v = await post('/backup/key', { passphrase: f.phrase.value, replace });
    f.reset(); closeModal(); renderBk();
    toast(replace ? `Nouvelle phrase enregistrée (clé n° ${BK.v.key.keyId})` : `Phrase enregistrée (clé n° ${BK.v.key.keyId}) : téléchargez une première sauvegarde.`);
  });
});
$('#m-bkcheck').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Vérification…', async () => {
    try { await post('/backup/key/check', { passphrase: f.phrase.value }); }
    catch (err) { f.phrase.select(); throw err; }
    f.reset(); closeModal(); toast('Phrase correcte : elle ouvre les sauvegardes de cette clé.');
  });
});

// Restauration : 1. vérifier le fichier avec la phrase ; 2. confirmer ; 3. attendre le redémarrage
$('#bk-restore').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Vérification…', async () => {
    const file = f.file.files[0];
    if (!file) throw new Error('Choisissez le fichier de sauvegarde (.yaxsave)');
    const res = await fetch(`${API}/backup/inspect`, { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': encodeURIComponent(f.phrase.value) }, body: file });
    if (res.status === 401) { sessionLost(); return; }
    const b = await res.json().catch(() => ({}));
    if (!res.ok) { if (res.status === 403) f.phrase.select(); throw new Error(b.error || `Erreur ${res.status}`); }
    BK.staged = b;
    f.phrase.value = '';
    $('#bk-sum').innerHTML = bkSummary(b.summary);
    const m = $('#m-bkrestore');
    $('.modal-a', m).hidden = false; $('#m-bkrestore-wait').hidden = true; $('#m-bkrestore-info').hidden = false;
    openModal('bkrestore');
  });
});
$('#m-bkrestore').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Restauration…', async () => {
    if (!BK.staged) throw new Error('Choisissez de nouveau le fichier');
    const r = await post('/backup/restore', { token: BK.staged.token });
    BK.staged = null;
    $('.modal-a', f).hidden = true; $('#m-bkrestore-info').hidden = true;
    const w = $('#m-bkrestore-wait'); w.hidden = false;
    w.textContent = 'Sauvegarde déposée. La passerelle redémarre pour la poser : cette page se rouvrira sur la connexion dans quelques secondes.';
    bkWaitRestart(w, r.supervised);
  });
});
// Attente du redémarrage : la session (en mémoire) disparaît avec l'ancien processus
function bkWaitRestart(w, supervised) {
  const start = Date.now();
  const tick = async () => {
    try {
      const res = await fetch(`${API}/auth/me`, { credentials: 'same-origin', cache: 'no-store' });
      const me = await res.json();
      if (res.ok && !me.user) { location.href = '/connexion?restauree=1'; return; }
    } catch { /* passerelle en cours de redémarrage */ }
    if (Date.now() - start > 60000) {
      w.textContent = supervised ? 'La passerelle tarde à redémarrer. Vérifiez son service (systemd ou pm2) sur le PC de la passerelle.'
        : 'La passerelle tarde à redémarrer. Sur le PC de la passerelle, relancez-la : node server.js';
    }
    setTimeout(tick, 1500);
  };
  setTimeout(tick, 1500);
}

// Clics de la page (appelé par la chaîne d'onClick d'admin.js)
async function onBkClick(t) {
  if (t.closest('#bk-download')) { bkDownload(t.closest('#bk-download')); return true; }
  if (t.closest('#bk-key-btn')) { openBkKey(); return true; }
  if (t.closest('#bk-check-btn')) { $('#m-bkcheck').reset(); openModal('bkcheck'); return true; }
  const run = t.closest('#bk-run');
  if (run) {
    const er = $('.form-err', $('#bk-auto')), label = run.textContent;
    run.disabled = true; run.textContent = 'Sauvegarde…'; er.hidden = true;
    try {
      BK.v = await post('/backup/run'); renderBk();
      const r = BK.v.result;
      toast(`Sauvegarde faite : ${r.file}${r.sent?.recipients ? ` · envoyée à ${r.sent.sent} destinataire${r.sent.sent > 1 ? 's' : ''}` : ''}`);
    } catch (err) { er.textContent = err.message; er.hidden = false; loadBk(); }
    finally { run.textContent = label; run.disabled = !BK.v?.key; }
    return true;
  }
  const fl = t.closest('[data-bk-file]');
  if (fl) {
    fl.disabled = true;
    try { await download(`${API}/backup/files/${encodeURIComponent(fl.dataset.bkFile)}`); } catch (err) { toast(err.message); }
    finally { fl.disabled = false; }
    return true;
  }
  return false;
}
