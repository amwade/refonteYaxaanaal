// Yaxaanaal — page de connexion au back-office : connexion (avec double authentification), premier compte (PC de la
// passerelle, ou poste du réseau local avec le code de mise en service), mot de passe oublié, restauration au premier
// démarrage, activation de la double authentification quand elle est exigée des administrateurs.
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const FORMS = ['#f-login', '#f-2fa', '#f-forgot', '#f-reset', '#f-enroll', '#f-codes', '#f-setup', '#f-remote', '#f-restore'];
let ME = null, TICKET = '', AFTER_CODES = null;

async function call(path, body) {
  const res = await fetch(`/api/auth/${path}`, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined
  });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(b.error || `Erreur ${res.status}`), { status: res.status });
  return b;
}
function show(id) {
  for (const f of FORMS) $(f).hidden = f !== id;
  const first = $$(`${id} input`).find((i) => !i.closest('[hidden]') && !i.value && i.type !== 'checkbox');
  if (first) setTimeout(() => first.focus(), 30);
}
function note(text, warn = false) {
  const n = $('#note'); n.textContent = text; n.hidden = !text; n.classList.toggle('warn', warn);
}
// Code de mise en service refusé : message sous le champ du code (en haut d'un long formulaire), sinon en bas
const isCodeErr = (form, err) => /mise en service/i.test(err.message) && form.code && !form.code.closest('label').hidden;
function fail(form, err) {
  const near = isCodeErr(form, err);
  const er = $(near ? '.code-err' : '.form-err:not(.code-err)', form);
  er.textContent = err.message; er.hidden = false;
  if (near) form.code.select();
  return near;
}
const clearErr = (form) => { for (const p of $$('.form-err', form)) p.hidden = true; };
// run : renvoie true pour rester sur la page (étape suivante) ; sinon direction le back-office (ou la supervision)
async function submit(form, run) {
  const btn = $('.btn-primary', form), label = btn.textContent;
  clearErr(form); btn.disabled = true; btn.textContent = 'Vérification…';
  try {
    if (!(await run(Object.fromEntries(new FormData(form))))) location.replace(BACK);
  } catch (err) {
    // Code de mise en service refusé : le reste du formulaire est gardé
    if (fail(form, err)) return;
    const pw = form.password || form.code; if (pw) { pw.value = ''; pw.focus(); }
    if (form.password2) form.password2.value = '';
  } finally { btn.disabled = false; btn.textContent = label; }
}
const CODE_MODE = () => ME?.firstRun === 'code';

$$('[data-to-login]').forEach((b) => b.addEventListener('click', () => { TICKET = ''; note(''); show('#f-login'); }));

// ---------- Connexion, puis code de double authentification ----------
$('#show-pw').addEventListener('change', (e) => { $('#f-login').password.type = e.target.checked ? 'text' : 'password'; });
$('#f-login').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, async (d) => {
    const r = await call('login', { username: d.username.trim(), password: d.password });
    if (r.need2fa) { TICKET = r.ticket; e.target.password.value = ''; $('#f-2fa').reset(); show('#f-2fa'); return true; }
    if (r.user.mustEnroll) { await startEnroll(); return true; }
    return false;
  });
});
$('#f-2fa').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, async (d) => {
    try { await call('login2', { ticket: TICKET, code: d.code.trim() }); } catch (err) {
      if (err.status === 401) { TICKET = ''; show('#f-login'); note(err.message, true); return true; }
      throw err;
    }
    return false;
  });
});

// ---------- Premier compte ----------
$('#f-setup').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.password.value !== f.password2.value) { fail(f, new Error('Les deux mots de passe ne sont pas identiques')); f.password2.focus(); return; }
  submit(f, (d) => call('setup', { name: d.name.trim(), username: d.username.trim().toLowerCase(), password: d.password, email: d.email.trim(), ...(CODE_MODE() ? { code: d.code } : {}) }).then(() => false));
});

// ---------- Mot de passe oublié : code envoyé par e-mail ----------
$('#to-forgot').addEventListener('click', () => { $('#f-forgot').reset(); $('#f-forgot').login.value = $('#f-login').username.value.trim(); show('#f-forgot'); });
$('#to-reset').addEventListener('click', () => {
  $('#f-reset').reset(); $('#f-reset').login.value = $('#f-forgot').login.value.trim();
  $('#reset-sub').textContent = 'Saisissez le code reçu par e-mail et choisissez un nouveau mot de passe.';
  show('#f-reset');
});
$('#f-forgot').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, async (d) => {
    await call('forgot', { login: d.login.trim() });
    $('#f-reset').reset(); $('#f-reset').login.value = d.login.trim();
    $('#reset-sub').textContent = "Si un compte correspond et qu'il a une adresse e-mail, le code vient d'y être envoyé (pensez aux courriers indésirables). Il est valable 30 minutes.";
    show('#f-reset');
    return true;
  });
});
$('#f-reset').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.password.value !== f.password2.value) { fail(f, new Error('Les deux mots de passe ne sont pas identiques')); f.password2.focus(); return; }
  submit(f, async (d) => {
    const r = await call('reset', { login: d.login.trim(), code: d.code, password: d.password });
    $('#f-login').reset(); $('#f-login').username.value = d.login.includes('@') ? '' : d.login.trim();
    show('#f-login');
    note(r.totp ? "Mot de passe changé. Connectez-vous avec le nouveau mot de passe, puis le code de l'application." : 'Mot de passe changé. Connectez-vous avec le nouveau mot de passe.');
    return true;
  });
});

// ---------- Activation de la double authentification (exigée des administrateurs) ----------
async function startEnroll() {
  const r = await call('2fa/start', {});
  $('#f-enroll').reset();
  $('#enroll-qr').innerHTML = r.qr; // SVG produit par la passerelle (lib/qr.js)
  $('#enroll-key').textContent = r.secret;
  $('#enroll-open').href = r.uri;
  show('#f-enroll');
}
$('#f-enroll').addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target, async (d) => {
    const r = await call('2fa/enable', { code: d.code.replace(/\s/g, '') });
    showCodes(r.codes, () => location.replace(BACK));
    return true;
  });
});
$('#enroll-out').addEventListener('click', async () => { try { await call('logout', {}); } catch { /* déjà fermée */ } location.replace('/connexion?sortie=1'); });
function showCodes(codes, then) {
  AFTER_CODES = then;
  $('#codes-list').innerHTML = codes.map((c) => `<li>${c.replace(/[<&>]/g, '')}</li>`).join('');
  $('#codes-noted').checked = false; $('#codes-done').disabled = true;
  show('#f-codes');
}
$('#codes-noted').addEventListener('change', (e) => { $('#codes-done').disabled = !e.target.checked; });
$('#codes-copy').addEventListener('click', async () => {
  const text = $$('#codes-list li').map((li) => li.textContent).join('\n');
  try { await navigator.clipboard.writeText(text); $('#codes-copy').textContent = 'Codes copiés'; } catch { $('#codes-copy').textContent = 'Copie impossible : notez-les à la main'; }
});
$('#codes-done').addEventListener('click', () => AFTER_CODES?.());

// ---------- Premier démarrage : restauration d'une sauvegarde (PC de la passerelle ou réseau local avec le code) ----------
const nfr = (n) => Number(n).toLocaleString('fr-FR');
const when = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let staged = null;
function summary(s) {
  const n = (v, one, many) => `${nfr(v)} ${v > 1 ? many : one}`;
  return [
    ['Sauvegarde', `${when(s.createdAt)} (${s.reason === 'auto' ? 'automatique' : 'manuelle'})`], ['Site', s.site],
    ['Équipements', n(s.devices, 'équipement', 'équipements')],
    ['Vidéo, alarme, accès', `${n(s.cameras, 'caméra', 'caméras')}, ${n(s.alarms, 'centrale', 'centrales')}, ${n(s.terminals, 'terminal', 'terminaux')}`],
    ['Personnes', n(s.people, 'personne', 'personnes')], ['Comptes', n(s.accounts, 'compte', 'comptes')]
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
}
$('#to-restore').addEventListener('click', () => {
  const code = $('#f-setup').code.value;
  staged = null; $('#f-restore').reset(); $('#f-restore').code.value = code;
  $('#restore-sum').hidden = true; $('#restore-btn').textContent = 'Vérifier la sauvegarde'; show('#f-restore');
});
$('#to-setup').addEventListener('click', () => { $('#f-setup').code.value = $('#f-restore').code.value; show('#f-setup'); });
$('#f-restore').file.addEventListener('change', () => { staged = null; $('#restore-sum').hidden = true; $('#restore-btn').textContent = 'Vérifier la sauvegarde'; });
$('#f-restore').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('#restore-btn');
  const codeHeader = CODE_MODE() ? { 'X-Yax-Code': encodeURIComponent(f.code.value) } : {};
  clearErr(f); btn.disabled = true; btn.textContent = staged ? 'Restauration…' : 'Vérification…';
  try {
    if (!staged) {
      const file = f.file.files[0];
      if (!file) throw new Error('Choisissez le fichier de sauvegarde (.yaxsave)');
      const res = await fetch('/api/backup/inspect', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Yax-Phrase': encodeURIComponent(f.phrase.value), ...codeHeader }, body: file });
      const b = await res.json().catch(() => ({}));
      if (!res.ok) { if (res.status === 403 && !/mise en service/.test(b.error || '')) f.phrase.select(); throw new Error(b.error || `Erreur ${res.status}`); }
      staged = b;
      $('#restore-sum').innerHTML = summary(b.summary); $('#restore-sum').hidden = false;
      btn.textContent = 'Restaurer et redémarrer';
      return;
    }
    const res = await fetch('/api/backup/restore', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: staged.token, ...(CODE_MODE() ? { code: f.code.value } : {}) }) });
    const b = await res.json().catch(() => ({}));
    if (!res.ok) { staged = null; $('#restore-sum').hidden = true; throw new Error(b.error || `Erreur ${res.status}`); }
    btn.hidden = true; $('#to-setup').hidden = true;
    const w = $('#restore-wait'); w.hidden = false;
    w.textContent = 'Sauvegarde déposée. La passerelle redémarre pour la poser : quelques secondes.';
    const start = Date.now();
    const tick = async () => {
      try { const me = await call('me'); if (me.configured) { location.replace('/connexion?restauree=1'); return; } } catch { /* redémarrage en cours */ }
      if (Date.now() - start > 60000) w.textContent = b.supervised ? 'La passerelle tarde à redémarrer : vérifiez son service (systemd ou pm2).' : 'La passerelle tarde à redémarrer : relancez-la sur ce PC (node server.js).';
      setTimeout(tick, 1500);
    };
    setTimeout(tick, 1500);
  } catch (err) {
    fail(f, err);
  } finally { btn.disabled = false; btn.textContent = staged ? 'Restaurer et redémarrer' : 'Vérifier la sauvegarde'; }
});

// Venue de la supervision (connexion exigée depuis ce poste) : retour à la supervision après la connexion
const BACK = new URLSearchParams(location.search).get('retour') === 'supervision' ? '/' : '/admin/';
(async () => {
  $('#port').textContent = location.port || '80';
  const q = new URLSearchParams(location.search);
  if (q.has('expire')) note('Session fermée après 30 minutes sans activité. Reconnectez-vous pour continuer.');
  if (q.has('sortie')) note('Vous êtes déconnecté du back-office.');
  if (q.has('restauree')) note('Sauvegarde restaurée et passerelle redémarrée. Connectez-vous avec un compte de la sauvegarde.');
  if (q.has('expire') || q.has('sortie') || q.has('restauree')) history.replaceState(null, '', '/connexion');
  try {
    ME = await call('me');
    if (ME.user?.mustEnroll) { await startEnroll(); return; }
    if (ME.user) { location.replace(BACK); return; }
    if (BACK === '/') note(ME.lan ? 'La supervision exige une connexion sur ce site.' : 'Depuis l\'extérieur du réseau local, la supervision exige une connexion.');
    if (ME.lockedUntil) note(`Trop d'essais erronés depuis ce poste : nouvel essai possible à ${hhmm(ME.lockedUntil)}.`, true);
    $('#to-forgot').hidden = !ME.reset; $('#forgot-hint').hidden = Boolean(ME.reset);
    for (const el of $$('.setup-code')) el.hidden = !CODE_MODE();
    for (const i of $$('.setup-code input')) i.required = CODE_MODE();
    show(ME.configured ? '#f-login' : ME.firstRun ? '#f-setup' : '#f-remote');
  } catch {
    note('Passerelle injoignable : vérifiez que node server.js tourne.', true);
  }
})();
