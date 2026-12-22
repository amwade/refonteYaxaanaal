// Back-office : Mon compte (adresse e-mail, mot de passe, double authentification), sécurité des comptes (double
// authentification exigée des administrateurs, réinitialisation par e-mail), accès support, fenêtre « Modifier » d'un compte.
// Chargé avant admin.js (openModal, closeModal, submitIn, loadAccounts, roleRadios, accArmed y sont définis).
'use strict';
const CPT = { me: null, step: 'pw', codesThen: null, acc: null };
const cptDate = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const cptUntil = (ts) => new Date(ts).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// ---------- Mon compte ----------
async function openMe() {
  try { CPT.me = (await api('/auth/me')).user; } catch (e) { toast(e.message); return; }
  const u = CPT.me;
  $('#m-me-sub').textContent = `${u.name} · identifiant ${u.username} · ${u.roleLabel.toLowerCase()}`;
  $('#me-email').textContent = u.support ? 'aucune (accès support)' : u.email || 'aucune';
  $('[data-me="email"]').hidden = u.support;
  $('#me-pw').textContent = u.support ? `accès support jusqu'au ${cptUntil(u.expiresAt)}` : u.passwordSetAt ? `défini le ${cptDate(u.passwordSetAt)}` : '';
  $('[data-me="password"]').hidden = u.support;
  const locked = S.policy?.require2faAdmins && u.role === 'admin';
  $('#me-2fa').textContent = u.totp ? `activée depuis le ${cptDate(u.totpSince)} · ${nf(u.backupLeft)} ${plural(u.backupLeft, 'code de secours restant', 'codes de secours restants')}` : 'non activée';
  $('#me-2fa-b').innerHTML = u.totp
    ? `<button type="button" class="btn-ghost sm" data-me="codes">Nouveaux codes de secours</button>${locked ? '' : '<button type="button" class="btn-ghost sm" data-me="off">Désactiver</button>'}`
    : '<button type="button" class="btn-ghost sm" data-me="on">Activer</button>';
  const hints = [];
  if (u.totp && u.backupLeft <= 3) hints.push('Il vous reste peu de codes de secours : créez-en de nouveaux.');
  if (u.totp && locked) hints.push('La double authentification est exigée des administrateurs : elle ne peut pas être désactivée.');
  if (!u.email && !u.support) hints.push('Sans adresse e-mail, un mot de passe oublié ne peut être réinitialisé que par un administrateur.');
  $('#me-hint').textContent = hints.join(' '); $('#me-hint').hidden = !hints.length;
  openModal('me');
}
function cptShowCodes(codes, then) {
  CPT.codesThen = then;
  $('#m-2fa-list').innerHTML = codes.map((c) => `<li>${esc(c)}</li>`).join('');
  $('#m-2fa-noted').checked = false; $('#m-2fa-done').disabled = true;
  $('#m-2fa-copy').textContent = 'Copier les codes';
  openModal('2fa-codes');
}
function cpt2faStep(step) {
  CPT.step = step;
  const f = $('#m-2fa');
  for (const el of $$('[data-step]', f)) el.hidden = el.dataset.step !== step;
  f.current.required = step === 'pw'; f.code.required = step === 'scan';
  $('.btn-primary', f).textContent = step === 'pw' ? 'Continuer' : 'Activer';
  setTimeout(() => (step === 'pw' ? f.current : f.code).focus(), 30);
}

$('#m-myemail').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    const a = await post('/auth/email', { email: f.email.value.trim(), current: f.current.value });
    toast(a.email ? 'Adresse e-mail enregistrée' : 'Adresse e-mail retirée');
    openMe();
  });
});
$('#m-2fa').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Vérification…', async () => {
    if (CPT.step === 'pw') {
      const r = await post('/auth/2fa/start', { current: f.current.value });
      f.current.value = '';
      $('#m-2fa-qr').innerHTML = r.qr; // SVG produit par la passerelle (lib/qr.js)
      $('#m-2fa-key').textContent = r.secret;
      $('#m-2fa-open').href = r.uri;
      cpt2faStep('scan');
      return;
    }
    try {
      const r = await post('/auth/2fa/enable', { code: f.code.value.replace(/\s/g, '') });
      cptShowCodes(r.codes, () => { toast('Double authentification activée. Vos sessions sur les autres postes sont fermées.'); openMe(); });
    } catch (err) { f.code.value = ''; f.code.focus(); throw err; }
  });
});
$('#m-2fa-off').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Vérification…', async () => {
    await post('/auth/2fa/disable', { current: f.current.value, code: f.code.value.trim() });
    toast('Double authentification désactivée');
    openMe();
  });
});
$('#m-2fa-new').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Création…', async () => {
    const r = await post('/auth/2fa/codes', { current: f.current.value });
    cptShowCodes(r.codes, openMe);
  });
});
$('#m-2fa-noted').addEventListener('change', (e) => { $('#m-2fa-done').disabled = !e.target.checked; });
// Les codes ne sont montrés qu'une fois : ni Échap ni un clic à côté ne ferment la fenêtre
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal-bg').hidden && !$('#m-2fa-codes').hidden) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

// ---------- Sécurité des comptes et accès support (page Comptes) ----------
function renderSecurity() {
  const p = S.policy || { require2faAdmins: false, adminsWithout: 0 };
  const meTotp = S.accounts.find((a) => a.username === S.me.user.username)?.totp;
  $('#cpt-mail').textContent = S.mailReady
    ? "Mot de passe oublié : un code de réinitialisation part à l'adresse e-mail du compte, par la messagerie réglée dans Envoi des alertes."
    : "Mot de passe oublié : la réinitialisation par e-mail sera en service une fois la messagerie réglée dans Envoi des alertes. D'ici là, un administrateur réinitialise le mot de passe.";
  const box = $('#cpt-req2fa');
  box.checked = p.require2faAdmins;
  box.disabled = Boolean(S.me.user.support);
  $('#cpt-req2fa-sub').textContent = p.require2faAdmins
    ? `Un administrateur sans double authentification doit l'activer à sa prochaine connexion.${p.adminsWithout ? ` ${nf(p.adminsWithout)} ${plural(p.adminsWithout, "administrateur ne l'a", "administrateurs ne l'ont")} pas encore.` : ''}`
    : meTotp ? "Chaque administrateur qui ne l'a pas devra l'activer à sa prochaine connexion." : "Activez-la d'abord sur votre propre compte (Mon compte).";
  const sup = S.accounts.find((a) => a.support);
  $('#cpt-sup-state').textContent = sup
    ? `Ouvert jusqu'au ${cptUntil(sup.expiresAt)} · ${sup.roleLabel.toLowerCase()} · ${sup.lastLogin ? `dernière connexion le ${new Date(sup.lastLogin).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'aucune connexion pour l\'instant'}${sup.sessions ? ` · ${nf(sup.sessions)} ${plural(sup.sessions, 'session ouverte', 'sessions ouvertes')}` : ''}`
    : 'Aucun accès support ouvert. Ouvrez-en un pour quelques jours quand le fournisseur doit intervenir sur la passerelle.';
  $('#cpt-sup-open').hidden = Boolean(sup);
  $('#cpt-sup-close').hidden = !sup;
  for (const b of [$('#cpt-sup-open'), $('#cpt-sup-close')]) b.disabled = Boolean(S.me.user.support);
}
$('#cpt-req2fa').addEventListener('change', async (e) => {
  const box = e.target, er = $('#cpt-err');
  er.hidden = true; box.disabled = true;
  try {
    S.policy = await post('/auth/policy', { require2faAdmins: box.checked });
    toast(S.policy.require2faAdmins ? 'Double authentification exigée des administrateurs' : "Double authentification n'est plus exigée des administrateurs");
  } catch (err) { box.checked = !box.checked; er.textContent = err.message; er.hidden = false; }
  finally { box.disabled = false; renderSecurity(); }
});
$('#m-support').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Ouverture…', async () => {
    if (!f.role.value) throw new Error('Choisissez son rôle');
    const r = await post('/auth/support', { days: Number(f.days.value), role: f.role.value });
    $('#m-support-until').textContent = `${r.account.roleLabel}, jusqu'au ${cptUntil(r.account.expiresAt)}. Transmettez l'identifiant et le mot de passe au fournisseur.`;
    $('#m-support-pw').textContent = r.password;
    $('#m-support-copy').textContent = 'Copier le mot de passe';
    openModal('support-pass');
    S.accKey = ''; await loadAccounts();
  });
});

// ---------- Modifier un compte (administrateur) ----------
function openAccEdit(username) {
  const a = S.accounts.find((x) => x.username === username); if (!a) return;
  CPT.acc = a.username;
  const f = $('#m-accedit');
  f.reset();
  $('#m-accedit-sub').textContent = `${a.name} (${a.username}) · ${a.roleLabel.toLowerCase()}`;
  f.email.value = a.email || '';
  for (const k of ['role', 'sites', 'reset', '2fa', 'del']) $(`[data-account-${k}]`, f).setAttribute(`data-account-${k}`, a.username);
  $('[data-account-sites]', f).hidden = !(S.siteNames?.length && a.role !== 'admin');
  $('[data-account-2fa]', f).hidden = !a.totp;
  openModal('accedit');
}
$('#m-accedit').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, u = CPT.acc;
  submitIn(f, 'Enregistrement…', async () => {
    const a = await post(`/auth/accounts/${enc(u)}/email`, { email: f.email.value.trim() });
    closeModal(); toast(`${a.name} : adresse e-mail ${a.email ? 'enregistrée' : 'retirée'}`);
    S.accKey = ''; await loadAccounts();
  });
});

async function copyText(btn, text, done) {
  try { await navigator.clipboard.writeText(text); btn.textContent = done; } catch { btn.textContent = 'Copie impossible : recopiez à la main'; }
}

// Clics (chaîne d'onClick d'admin.js) ; true si traité
async function onCptClick(t) {
  if (!$('#m-2fa-codes').hidden && !$('#modal-bg').hidden && t.id === 'modal-bg') return true;
  const me = t.closest('[data-me]');
  if (me) {
    const k = me.dataset.me;
    if (k === 'back') openMe();
    if (k === 'email') { const f = $('#m-myemail'); f.reset(); f.email.value = CPT.me?.email || ''; openModal('myemail'); }
    if (k === 'password') { $('#m-password').reset(); openModal('password'); }
    if (k === 'on') { $('#m-2fa').reset(); openModal('2fa'); cpt2faStep('pw'); }
    if (k === 'off') { $('#m-2fa-off').reset(); openModal('2fa-off'); }
    if (k === 'codes') { $('#m-2fa-new').reset(); openModal('2fa-new'); }
    return true;
  }
  if (t.closest('#m-2fa-done')) { const then = CPT.codesThen; CPT.codesThen = null; $('#m-2fa-list').innerHTML = ''; closeModal(); then?.(); return true; }
  if (t.closest('#m-2fa-copy')) { await copyText(t.closest('button'), $$('#m-2fa-list li').map((li) => li.textContent).join('\n'), 'Codes copiés'); return true; }
  if (t.closest('#m-support-copy')) { await copyText(t.closest('button'), $('#m-support-pw').textContent, 'Mot de passe copié'); return true; }
  const ed = t.closest('[data-acc-edit]'); if (ed) { openAccEdit(ed.dataset.accEdit); return true; }
  if (t.closest('#cpt-sup-open')) { $('#m-support').reset(); roleRadios($('#m-support-roles'), 'admin'); openModal('support'); return true; }
  const sc = t.closest('#cpt-sup-close');
  if (sc) {
    if (!accArmed(sc)) return true;
    sc.disabled = true;
    try { await del('/auth/support'); toast('Accès support fermé'); S.accKey = ''; await loadAccounts(); } catch (err) { toast(err.message); } finally { sc.disabled = false; }
    return true;
  }
  const tf = t.closest('[data-account-2fa]');
  if (tf) {
    if (!accArmed(tf)) return true;
    try {
      const a = await del(`/auth/accounts/${enc(tf.getAttribute('data-account-2fa'))}/2fa`);
      closeModal(); toast(`${a.name} : double authentification retirée, ses sessions sont fermées`);
      S.accKey = ''; await loadAccounts();
    } catch (err) { toast(err.message); }
    return true;
  }
  return false;
}
