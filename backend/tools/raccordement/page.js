// Page de l'outil de raccordement (tools/raccordement.js) : liste des modules du réseau, fenêtres « Raccorder » et
// « Rétablir l'ancien réglage », étapes suivies pendant l'opération. Outils communs : public/common.js.
'use strict';
const R = { mods: [], essai: false, busy: false, done: false, back: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const when = (ts) => `${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${hhmm(ts)}`;
const DOT = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/></svg>';
const STEP = { attente: [DOT, 'à venir'], encours: [ic('clock'), 'en cours'], fait: [ic('ok'), 'fait'], echec: [ic('x'), 'échec'], saute: [DOT, 'non nécessaire'] };
const FORM = { raccorder: 'm-rc', retablir: 'm-rt' };

function lost() { $('#rc-lost').hidden = false; $('#rc-st').textContent = ''; $('#rc-scan').disabled = true; }
function status(text, bad = false) { const p = $('#rc-st'); p.textContent = text; p.classList.toggle('bad', bad); }

// ---------- Liste des modules ----------
function rowState(m) {
  if (!m.supported) return ['', 'Non pris en charge : module de première génération'];
  const missing = m.found ? '' : ' · pas trouvé lors de la dernière recherche (adresse enregistrée)';
  if (m.kept?.linkedAt) return ['ok', `Raccordé par cet outil le ${when(m.kept.linkedAt)}${m.kept.name ? `, équipement « ${m.kept.name} »` : ''}${missing}`];
  if (m.kept) return ['warn', `Raccordement commencé le ${when(m.kept.startedAt)}, connexion non confirmée${missing}`];
  return ['', m.authEnabled ? 'Mot de passe activé' : 'Sans mot de passe'];
}
function rowActs(m) {
  if (!m.supported) return '';
  const a = esc(m.address);
  if (!m.kept) return `<button type="button" class="btn-primary" data-act="raccorder" data-addr="${a}">Raccorder</button>`;
  return `<button type="button" class="btn-ghost" data-act="raccorder" data-addr="${a}">Raccorder de nouveau</button>` +
    `<button type="button" class="btn-ghost" data-act="retablir" data-addr="${a}">Rétablir l'ancien réglage</button>`;
}
function paint(e) {
  R.mods = e.modules; R.essai = e.essai;
  $('#rc-scan').disabled = e.scanning;
  const found = e.modules.filter((m) => m.found).length;
  if (e.scanning) status('Recherche des modules sur ce réseau…');
  else if (e.scanError) status(e.scanError, true);
  else if (!e.scannedAt) status('');
  else if (!found) status("Aucun module trouvé sur ce réseau. Vérifiez que ce PC est branché au réseau du site, ou saisissez l'adresse d'un module.");
  else status(`${found} ${plural(found, 'module trouvé', 'modules trouvés')}, recherche de ${hhmm(e.scannedAt)}${e.essai ? ' (mode essai : simulateurs de ce PC)' : ''}.`);
  $('#rc-list').innerHTML = e.modules.map((m) => {
    const [cls, st] = rowState(m);
    return `<li class="rc-row"><div><span class="rc-name">${esc(m.label)}</span><span class="rc-addr">${esc(m.address)}</span>` +
      `<span class="rc-state ${cls}">${esc(st)}</span></div><div class="rc-acts">${rowActs(m)}</div></li>`;
  }).join('');
}
async function load() {
  try {
    const e = await api('/etat');
    paint(e);
    if (e.scanning) setTimeout(load, 1000);
  } catch (err) { if (err.status === 401) lost(); else status(err.message, true); }
}
$('#rc-scan').addEventListener('click', async () => {
  $('#rc-scan').disabled = true; status('Recherche des modules sur ce réseau…');
  try { paint(await post('/recherche')); } catch (err) { if (err.status === 401) lost(); else status(err.message, true); $('#rc-scan').disabled = false; }
});
$('#rc-add').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target, er = $('#rc-add-err'), btn = $('button', f);
  er.hidden = true; btn.disabled = true;
  try { paint(await post('/modules', { address: f.address.value })); f.reset(); }
  catch (err) { if (err.status === 401) lost(); else { er.textContent = err.message; er.hidden = false; } }
  finally { btn.disabled = false; }
});
$('#rc-list').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const m = R.mods.find((x) => x.address === b.dataset.addr); if (!m) return;
  R.back = { act: b.dataset.act, addr: m.address };
  open(b.dataset.act, m);
});

// ---------- Fenêtres ----------
const authFields = (f, m) => $$('[data-auth]', f).forEach((el) => { el.hidden = (el.dataset.auth === 'on') !== m.authEnabled; });
function open(kind, m) {
  const f = $(`#${FORM[kind]}`);
  f.reset(); f.dataset.addr = m.address; R.done = false;
  $('.form-err', f).hidden = true;
  $('.rc-steps', f).hidden = true; $('.rc-steps', f).innerHTML = '';
  $('.rc-done', f).hidden = true;
  $('.rc-fields', f).hidden = false;
  [...f.elements].forEach((el) => { el.disabled = false; });
  $('[data-close]', f).hidden = false;
  $('.btn-primary', f).textContent = kind === 'raccorder' ? 'Raccorder' : 'Rétablir';
  if (kind === 'raccorder') {
    $('#m-rc-sub').textContent = `${m.label} · ${m.address}`;
    authFields(f, m);
    $('#m-rc-replace').hidden = true;
  } else $('#m-rt-sub').textContent = `${m.label} · ${m.address}`;
  $('#modal-bg').hidden = false;
  $$('.modal').forEach((x) => { x.hidden = x !== f; });
  setTimeout(() => $('textarea, input:not([type=checkbox])', f)?.focus(), 30);
}
function close() {
  if (R.busy) return;
  $('#modal-bg').hidden = true;
  $$('.modal').forEach((f) => f.reset()); // mots de passe et code effacés
  const b = R.back && $$('[data-act]').find((x) => x.dataset.act === R.back.act && x.dataset.addr === R.back.addr);
  (b || $('#rc-scan')).focus();
}
document.addEventListener('click', (ev) => { if (ev.target.closest('[data-close]')) close(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('#modal-bg').hidden) close(); });

function paintSteps(f, j) {
  const ol = $('.rc-steps', f), html = j.steps.map((s) => {
    const [icon, said] = STEP[s.state] || STEP.attente;
    return `<li data-st="${s.state}">${icon}<span>${esc(s.label)}${s.state === 'saute' ? ' (non nécessaire)' : ''}</span>${s.state === 'saute' ? '' : `<span class="rc-sr">, ${said}</span>`}</li>`;
  }).join('');
  if (ol.innerHTML !== html) ol.innerHTML = html;
  ol.hidden = false;
}
async function run(kind, body) {
  const f = $(`#${FORM[kind]}`), btn = $('.btn-primary', f), er = $('.form-err', f);
  er.hidden = true;
  let j;
  try { j = (await post(`/${kind}`, body)).job; } catch (err) { if (err.status === 401) return lost(); er.textContent = err.message; er.hidden = false; return; }
  R.busy = true;
  [...f.elements].forEach((el) => { el.disabled = true; });
  $('.rc-fields', f).hidden = true; // étapes visibles sans défiler ; champs rendus en cas d'échec
  btn.textContent = kind === 'raccorder' ? 'Raccordement…' : 'Rétablissement…';
  paintSteps(f, j);
  while (!j.done) {
    await sleep(700);
    try { j = (await api('/travail')).job || j; } catch (err) { if (err.status === 401) { R.busy = false; lost(); return; } }
    paintSteps(f, j);
  }
  R.busy = false;
  [...f.elements].forEach((el) => { el.disabled = false; });
  if (j.ok) {
    R.done = true;
    $('.rc-fields', f).hidden = true;
    const d = $('.rc-done', f);
    d.textContent = kind === 'raccorder'
      ? `Module raccordé.${j.result?.name ? ` L'équipement « ${j.result.name} » est en ligne dans le back-office.` : ''}`
      : "Ancien réglage rétabli. Le module n'est plus raccordé à la plateforme.";
    d.hidden = false;
    $('[data-close]', f).hidden = true;
    btn.textContent = 'Terminé';
    for (const name of ['password', 'newPassword', 'newPassword2', 'code']) if (f[name]) f[name].value = '';
    toast(kind === 'raccorder' ? 'Module raccordé' : 'Ancien réglage rétabli');
    btn.focus();
  } else {
    $('.rc-fields', f).hidden = false;
    er.textContent = j.error; er.hidden = false;
    if (j.needReplace && kind === 'raccorder') $('#m-rc-replace').hidden = false;
    btn.textContent = 'Réessayer';
  }
  await load();
  if (j.ok || kind !== 'raccorder' || $('#modal-bg').hidden) return;
  // Mot de passe défini avant l'échec : le module le demande maintenant, la fenêtre montre sa case et le reprend
  const m = R.mods.find((x) => x.address === f.dataset.addr);
  if (!m) return;
  authFields(f, m);
  if (m.authEnabled && f.newPassword.value) {
    f.password.value = f.newPassword.value;
    f.newPassword.value = ''; f.newPassword2.value = '';
  }
}
$('#m-rc').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target, er = $('.form-err', f);
  if (R.done) return close();
  if (R.busy) return;
  const m = R.mods.find((x) => x.address === f.dataset.addr);
  const fail = (t) => { er.textContent = t; er.hidden = false; };
  if (!f.code.value.trim()) return fail('Collez le code de raccordement copié depuis le back-office');
  const body = { address: f.dataset.addr, code: f.code.value, replace: f.replace.checked };
  if (m && !m.authEnabled) {
    if (f.newPassword.value.length < 8) return fail('Mot de passe trop court : 8 caractères au moins');
    if (f.newPassword.value !== f.newPassword2.value) return fail('Les deux mots de passe saisis sont différents');
    Object.assign(body, { newPassword: f.newPassword.value, newPassword2: f.newPassword2.value });
  } else {
    if (!f.password.value) return fail('Saisissez le mot de passe du module');
    body.password = f.password.value;
  }
  run('raccorder', body);
});
$('#m-rt').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target;
  if (R.done) return close();
  if (R.busy) return;
  if (!f.password.value) { $('.form-err', f).textContent = 'Saisissez le mot de passe du module'; $('.form-err', f).hidden = false; return; }
  run('retablir', { address: f.dataset.addr, password: f.password.value });
});

load();
