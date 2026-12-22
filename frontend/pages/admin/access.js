// Yaxaanaal — back-office, Contrôle d'accès : terminaux biométriques (Hikvision, Dahua, ZKTeco), base des personnes, journal.
// Chargé après common.js et avant admin.js : les fonctions d'admin.js (openModal, closeModal, S) ne servent qu'à l'exécution.
// La page n'est servie qu'à une session du back-office : une session expirée renvoie vers la connexion (common.js).
'use strict';

const ACC = {
  st: null, users: [], events: [], loading: false,
  tab: ['passages', 'users', 'terminals'].includes(localStorage.getItem('yax.accTab')) ? localStorage.getItem('yax.accTab') : 'passages',
  evFilter: 'all', evTerminal: '', userFilter: 'all',
  editId: null, newPhoto: null, waiting: null,
  thumbs: new Map(), keys: {}
};
const ACC_FINGERS = ['Pouce droit', 'Index droit', 'Majeur droit', 'Annulaire droit', 'Auriculaire droit',
  'Pouce gauche', 'Index gauche', 'Majeur gauche', 'Annulaire gauche', 'Auriculaire gauche'];
const ACC_STATE = { actif: 'on', suspendu: 'off', 'expiré': 'off', 'à venir': 'off' };
const accEnc = encodeURIComponent;
const accPlural = (n, s, p = `${s}s`) => `${nf(n)} ${n > 1 ? p : s}`;
const accDay = (ts) => new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const accDate = (d) => (d ? d.split('-').reverse().join('/') : '');
const accInitials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const accTerm = (id) => (ACC.st?.terminals || []).find((t) => t.id === id);
const accUser = (id) => ACC.users.find((u) => u.id === id);

// ---------- Échanges avec la passerelle ----------
async function accApi(path, { method = 'GET', body, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api/access${path}`, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 401) sessionLost();
  if (!res.ok) {
    const b = await res.json().catch(() => ({}));
    throw Object.assign(new Error(b.error || `Erreur ${res.status}`), { status: res.status });
  }
  return raw ? res : res.json();
}
const accPost = (path, body = {}) => accApi(path, { method: 'POST', body });
const accDel = (path) => accApi(path, { method: 'DELETE' });

// ---------- Chargement périodique ----------
async function accLoad() {
  const onPage = !$('#page-access').hidden, onOverview = !$('#page-overview').hidden, editing = !$('#m-acc-user').hidden || !$('#m-acc-term').hidden;
  if (ACC.loading || (ACC.st && (document.hidden || (!onPage && !onOverview && !editing)))) return;
  ACC.loading = true;
  try {
    const q = new URLSearchParams({ limit: '200' });
    if (ACC.evTerminal) q.set('terminal', ACC.evTerminal);
    if (ACC.evFilter === 'refused') q.set('refused', '1');
    const [st, events, users] = await Promise.all([
      accApi(''),
      onPage ? accApi(`/events?${q}`) : null,
      (onPage || editing || !ACC.st) && can('manage') ? accApi('/users') : null
    ]);
    ACC.st = st;
    if (events) ACC.events = events;
    if (users) { accCheckWaiting(users); ACC.users = users; }
    accRender();
    if (onOverview) renderOverview();
  } catch { /* passerelle momentanément injoignable : déjà indiqué dans le menu */ }
  finally { ACC.loading = false; }
}
// Ne redessine un bloc que si ses données ont changé (garde le défilement, le focus et les boutons armés)
function accChanged(name, data) {
  const k = JSON.stringify(data);
  if (ACC.keys[name] === k) return false;
  ACC.keys[name] = k; return true;
}
function accRender() {
  if (!ACC.st) return;
  accRenderHead(); accRenderTabs(); accRenderEvents(); accRenderUsers(); accRenderTerms();
  if (!$('#m-acc-user').hidden) accRenderUserLive();
  if (!$('#m-acc-term').hidden) accRenderDetected();
}

// Personne d'un passage (le résultat du passage : accResult, dans common.js)
const accWho = (e) => e.name || (e.kind === 'access' ? (e.card ? `Badge inconnu ${e.card}` : 'Personne inconnue') : e.kind === 'remote' ? 'Back-office' : '');

// ---------- Chiffres clés ----------
function accRenderHead() {
  const { counts: c, terminals: terms } = ACC.st, on = terms.filter((t) => t.online).length;
  if (!c) return; // compte limité à certains sites : pas de totaux
  if (!accChanged('head', [c, on, terms.length])) return;
  $('#acc-admin').innerHTML = `
    <dl class="acc-stats num">
      <div><dt>Personnes</dt><dd>${nf(c.users)}<small>${accPlural(c.active, 'active')}</small></dd></div>
      <div><dt>Visage enregistré</dt><dd>${nf(c.face)}<small>${c.users ? `${nf(Math.round((c.face / c.users) * 100))} %` : '–'}</small></dd></div>
      <div><dt>Empreintes</dt><dd>${nf(c.finger)}<small>${plural(c.finger, 'personne')}</small></dd></div>
      <div><dt>Terminaux en ligne</dt><dd>${nf(on)}<small>sur ${nf(terms.length)}</small></dd></div>
      <div><dt>Passages aujourd'hui</dt><dd>${nf(c.today)}<small>${accPlural(c.refusedToday, 'refus', 'refus')}</small></dd></div>
    </dl>`;
}

// ---------- Onglets ----------
function accSetTab(tab) {
  if (tab === 'users' && !can('manage')) tab = 'passages';
  ACC.tab = tab; localStorage.setItem('yax.accTab', tab);
  accRenderTabs(); accSyncAdd();
}
function accRenderTabs() {
  const n = { users: ACC.st.counts?.users, terminals: ACC.st.terminals.length };
  $$('[data-acc-tab]').forEach((b) => {
    const on = b.dataset.accTab === ACC.tab;
    b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    const c = $('.n', b); if (c) c.textContent = n[b.dataset.accTab] ? nf(n[b.dataset.accTab]) : '';
  });
  $$('.acc-panel').forEach((p) => (p.hidden = p.id !== `acc-p-${ACC.tab}`));
}
// Bouton d'ajout de l'en-tête sur la page Contrôle d'accès
const accAddButton = () => (ACC.tab === 'terminals' ? ['acc-term', 'Ajouter un terminal'] : ['acc-user', 'Ajouter une personne']);
function accSyncAdd() {
  if ($('#page-access').hidden) return;
  const [open, label] = accAddButton(), b = $('#top-add');
  b.dataset.open = open; b.lastChild.textContent = label;
}

// ---------- Journal des passages ----------
function accRenderEvents() {
  const sel = $('#acc-ev-term'), terms = ACC.st.terminals;
  if (accChanged('evterms', terms.map((t) => [t.id, t.name]))) {
    if (ACC.evTerminal && !accTerm(ACC.evTerminal)) ACC.evTerminal = '';
    sel.innerHTML = '<option value="">Tous les terminaux</option>' + terms.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    sel.value = ACC.evTerminal;
  }
  $$('[data-acc-ev]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accEv === ACC.evFilter)));
  const q = S.search, list = ACC.events.filter((e) => !q || [e.name, e.userId, e.department, e.terminalName, e.card].join(' ').toLowerCase().includes(q));
  if (!accChanged('events', [list, q])) return;
  const empty = $('#acc-ev-empty');
  empty.hidden = !!list.length;
  empty.textContent = !terms.length ? 'Ajoutez un terminal (onglet Terminaux) : ses passages apparaîtront ici.'
    : q ? 'Aucun passage ne correspond à la recherche.' : ACC.evFilter === 'refused' ? 'Aucun refus ni alarme de porte.' : 'Aucun passage enregistré pour l’instant.';
  $('#acc-ev-body').innerHTML = list.map((e) => {
    const [cls, txt] = accResult(e), t = accTerm(e.terminal), who = accWho(e);
    const sub = [e.userId && `matricule ${e.userId}`, e.department, e.reason, e.by && `par ${e.by}`].filter(Boolean).join(' · ');
    return `<tr class="${cls === 'warn' ? 'is-alarm' : ''}">
      <td class="num" title="${esc(new Date(e.ts).toLocaleString('fr-FR'))}">${accWhen(e.ts)}</td>
      <td>${who ? `<b>${esc(who)}</b>` : '<span class="muted">–</span>'}${sub ? `<small>${esc(sub)}</small>` : ''}</td>
      <td>${esc(e.terminalName)}${t && t.doors > 1 ? ` <span class="muted">· porte ${nf(e.door)}</span>` : ''}</td>
      <td>${esc(e.methodLabel || '–')}</td>
      <td><span class="acc-res ${cls}">${esc(txt.split(' · ')[0])}</span></td>
    </tr>`;
  }).join('');
}
async function accExport() {
  const days = Number($('#acc-exp-days').value) || 30, btn = $('[data-acc="export"]');
  btn.disabled = true;
  try {
    const res = await accApi('/export.xlsx', { method: 'POST', body: { days }, raw: true });
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'yaxaanaal-acces.xlsx';
    const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`Journal exporté : ${name}`);
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; }
}

// ---------- Personnes ----------
function accSyncSummary(u) {
  const ts = u.terminals.filter((t) => t.state !== 'none');
  const err = ts.filter((t) => t.state === 'error'), pend = ts.filter((t) => t.state === 'pending' || t.state === 'removing');
  if (err.length) return ['bad', `${accPlural(err.length, 'erreur')}`, err.map((t) => `${accTerm(t.id)?.name || t.id} : ${t.error}`).join('\n')];
  if (pend.length) return ['on', 'envoi en cours', pend.map((t) => accTerm(t.id)?.name || t.id).join(', ')];
  const ok = ts.filter((t) => t.state === 'ok').length;
  return ok ? ['', `à jour (${nf(ok)})`, ts.map((t) => accTerm(t.id)?.name || t.id).join(', ')] : ['off', 'aucun terminal', ''];
}
function accIdf(on, icon, label, n) {
  return `<span class="idf${on ? ' on' : ''}" title="${esc(label)}">${ic(icon)}${n > 1 ? `<span class="num">${nf(n)}</span>` : ''}<span class="sr">${esc(label)}</span></span>`;
}
function accAvatar(u, big = false) {
  return `<span class="acc-av${big ? ' big' : ''}" data-av="${esc(u.id)}" aria-hidden="true">${esc(accInitials(u.name))}</span>`;
}
function accRenderUsers() {
  const q = S.search, f = ACC.userFilter;
  const list = ACC.users.filter((u) => (f === 'all' || (f === 'active' ? u.state === 'actif' : f === 'suspended' ? u.state === 'suspendu' : u.state === 'expiré' || u.state === 'à venir'))
    && (!q || [u.name, u.id, u.department, u.card].join(' ').toLowerCase().includes(q)));
  $$('[data-acc-uf]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accUf === f)));
  if (accChanged('users', [list, q, ACC.st.terminals.map((t) => [t.id, t.name])])) {
    const empty = $('#acc-u-empty');
    empty.hidden = !!list.length;
    empty.innerHTML = ACC.users.length ? 'Aucune personne ne correspond.'
      : 'Aucune personne pour l’instant. Ajoutez-en une, ou importez celles déjà enregistrées dans un terminal (onglet Terminaux, « Importer ses utilisateurs »).';
    $('#acc-u-body').innerHTML = list.map((u) => {
      const [scls, stxt, stitle] = accSyncSummary(u);
      const doors = u.doors === 'all' ? 'Toutes' : u.doors.length ? u.doors.map((id) => accTerm(id)?.name).filter(Boolean).join(', ') : 'Aucune';
      const valid = u.validFrom || u.validTo ? `${u.validFrom ? `du ${accDate(u.validFrom)}` : ''}${u.validTo ? ` au ${accDate(u.validTo)}` : ''}`.trim() : 'Permanente';
      return `<tr data-acc-user="${esc(u.id)}" tabindex="0">
        <td><div class="acc-who">${accAvatar(u)}<div><b>${esc(u.name)}</b><small>${esc(u.department || '–')}</small></div></div></td>
        <td class="num">${esc(u.id)}</td>
        <td class="num">${esc(u.card || '–')}</td>
        <td><div class="idfs">${accIdf(!!u.face, 'face', u.face ? 'Visage enregistré' : 'Pas de visage')}${accIdf(u.fingers.length, 'finger', u.fingers.length ? accPlural(u.fingers.length, 'empreinte') : 'Pas d’empreinte', u.fingers.length)}${accIdf(!!u.card, 'card', u.card ? `Badge ${u.card}` : 'Pas de badge')}${accIdf(u.hasPin, 'key', u.hasPin ? 'Code personnel défini' : 'Pas de code personnel')}</div></td>
        <td class="acc-doors-c">${esc(doors)}</td>
        <td class="num">${esc(valid)}</td>
        <td><span class="state ${ACC_STATE[u.state] || 'off'}">${esc(u.state.toUpperCase())}</span></td>
        <td><span class="acc-sync ${scls}" title="${esc(stitle)}">${esc(stxt)}</span></td>
      </tr>`;
    }).join('');
  }
  list.forEach(accThumb);
}
// Photos : servies seulement au back-office, gardées en URL d'objet par version
function accThumb(u) {
  if (!u.face) return;
  const c = ACC.thumbs.get(u.id);
  if (c && c.at === u.face.at) { if (c.url) accPaintAv(u.id, c.url); return; }
  if (c?.url) URL.revokeObjectURL(c.url);
  const entry = { at: u.face.at, url: null };
  ACC.thumbs.set(u.id, entry);
  accApi(`/users/${accEnc(u.id)}/face`, { raw: true }).then((r) => r.blob()).then((b) => {
    if (ACC.thumbs.get(u.id) !== entry) return;
    entry.url = URL.createObjectURL(b); accPaintAv(u.id, entry.url);
  }).catch(() => { /* on ne réessaie qu'à la prochaine version de la photo */ });
}
function accPaintAv(id, url) {
  $$(`[data-av="${CSS.escape(id)}"]`).forEach((el) => { if (!$('img', el) || $('img', el).src !== url) el.innerHTML = `<img src="${url}" alt="">`; });
}

// ---------- Fiche d'une personne ----------
function accOpenUser(id) {
  const u = id ? accUser(id) : null;
  if (id && !u) { toast('Personne introuvable : la liste a peut-être changé'); return; }
  const f = $('#m-acc-user'); f.reset();
  ACC.editId = u ? u.id : null; ACC.newPhoto = null; ACC.waiting = null; ACC.keys.ulive = null;
  $('#acc-u-t').textContent = u ? u.name : 'Nouvelle personne';
  $('#acc-u-sub').textContent = u ? '' : 'Laissez le matricule vide pour qu’il soit attribué automatiquement.';
  f.matricule.readOnly = !!u;
  if (u) {
    f.matricule.value = u.id; f.nom.value = u.name; f.department.value = u.department; f.card.value = u.card;
    f.status.value = u.status; f.validFrom.value = u.validFrom || ''; f.validTo.value = u.validTo || '';
  }
  f.pin.placeholder = u?.hasPin ? 'inchangé (déjà défini)' : 'aucun';
  $('#acc-u-pinclear').hidden = !u?.hasPin;
  const terms = ACC.st.terminals, some = u && u.doors !== 'all';
  f.doorsMode.value = some ? 'some' : 'all';
  $('#acc-u-doors').innerHTML = terms.length ? terms.map((t) => `<label class="check"><input type="checkbox" name="door" value="${esc(t.id)}"${!some || u.doors.includes(t.id) ? ' checked' : ''}>${esc(t.name)}<span class="muted small">${esc([t.location, t.brandLabel].filter(Boolean).join(' · '))}</span></label>`).join('')
    : '<p class="hint">Aucun terminal pour l’instant : la personne sera envoyée aux terminaux ajoutés ensuite.</p>';
  accDoorsMode();
  const capF = terms.filter((t) => t.capabilities.captureFace), capP = terms.filter((t) => t.capabilities.captureFinger);
  const opt = (list) => list.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.brandLabel)})${t.online ? '' : ' · hors ligne'}</option>`).join('');
  $('#acc-u-capt').innerHTML = opt(capF);
  $('#acc-u-capbox').hidden = !u || !capF.length;
  $('#acc-u-fterm').innerHTML = opt(capP);
  $('#acc-u-finger').innerHTML = ACC_FINGERS.map((n, i) => `<option value="${i}"${i === 1 ? ' selected' : ''}>${n}</option>`).join('');
  $('#acc-u-enrol').hidden = !capP.length;
  $('#acc-u-nocap').hidden = !!capP.length;
  $('#acc-u-bio').hidden = !u;
  $('#acc-u-newhint').hidden = !!u;
  $('#acc-u-del').hidden = !u;
  $('#acc-u-save').textContent = u ? 'Enregistrer' : 'Ajouter la personne';
  $('#acc-u-wait').hidden = true;
  accRenderUserLive(true);
  openModal('acc-user');
  if (!u) setTimeout(() => f.nom.focus(), 40);
}
function accDoorsMode() {
  const f = $('#m-acc-user'), some = f.doorsMode.value === 'some';
  $('#acc-u-doors').classList.toggle('off', !some);
  $$('#acc-u-doors input').forEach((i) => (i.disabled = !some));
}
// Parties de la fiche qui évoluent seules : photo, empreintes, état d'envoi aux terminaux
function accRenderUserLive(force = false) {
  const u = ACC.editId ? accUser(ACC.editId) : null;
  if (!force && !accChanged('ulive', [u, ACC.newPhoto && ACC.newPhoto.length, ACC.waiting])) return;
  if (force) ACC.keys.ulive = JSON.stringify([u, ACC.newPhoto && ACC.newPhoto.length, ACC.waiting]);
  const ph = $('#acc-u-ph'), name = u?.name || $('#m-acc-user').nom.value;
  if (ACC.newPhoto) ph.innerHTML = `<img src="${ACC.newPhoto}" alt="Photo choisie">`;
  else if (u) { ph.innerHTML = accAvatar(u, true); accThumb(u); }
  else ph.innerHTML = `<span class="acc-av big" aria-hidden="true">${esc(accInitials(name) === '?' ? '' : accInitials(name))}${accInitials(name) === '?' ? ic('user') : ''}</span>`;
  $('#acc-u-phdel').hidden = !(u?.face || ACC.newPhoto);
  $('#acc-u-phinfo').textContent = u?.face ? `Photo ${(u.face.source || '').replace(/^photo\s*/, '')} le ${accDay(u.face.at)}`.replace(/\s+/g, ' ') : ACC.newPhoto ? 'Photo prête : elle sera enregistrée avec la personne.' : 'Aucune photo : la reconnaissance faciale ne fonctionnera pas pour cette personne.';
  if (!u) return;
  $('#acc-u-sub').textContent = `Matricule ${u.id} · ${u.source ? `${u.source} · ` : ''}ajoutée le ${accDay(u.createdAt)}`;
  const byFinger = new Map();
  for (const x of u.fingers) (byFinger.get(x.finger) || byFinger.set(x.finger, []).get(x.finger)).push(x);
  $('#acc-u-fingers').innerHTML = byFinger.size ? [...byFinger].sort((a, b) => a[0] - b[0]).map(([n, xs]) => `<li><span>${ic('finger')}<b>${esc(ACC_FINGERS[n])}</b><small>${xs.map((x) => `${esc(x.brandLabel)} · ${esc(x.source || '')} · ${accDay(x.at)}`).join(' ; ')}</small></span><button type="button" class="btn-link btn-danger" data-acc="finger-del" data-finger="${n}">Supprimer</button></li>`).join('')
    : '<li class="muted small">Aucune empreinte enregistrée.</li>';
  const LBL = { ok: ['ok', 'à jour'], pending: ['on', 'envoi en cours'], error: ['bad', 'erreur'], removing: ['on', 'retrait en cours'], none: ['off', 'pas d’accès'] };
  $('#acc-u-sync').innerHTML = u.terminals.length ? u.terminals.map((x) => {
    const t = accTerm(x.id), [c, l] = LBL[x.state] || ['off', x.state];
    return `<span class="chip acc-chip ${c}"${x.error ? ` title="${esc(x.error)}"` : ''}>${esc(t?.name || x.id)} · ${l}</span>`;
  }).join('') + u.terminals.filter((x) => x.error).map((x) => `<div class="dev-note bad">${ic('warn')}<span>${esc(accTerm(x.id)?.name || x.id)} : ${esc(x.error)}</span></div>`).join('')
    : '<span class="hint">Aucun terminal pour l’instant.</span>';
  const w = ACC.waiting, box = $('#acc-u-wait');
  box.hidden = !w;
  if (w) { box.className = `dev-note ${w.late ? 'warn' : ''}`; box.innerHTML = `${ic(w.late ? 'warn' : 'clock')}<span>${esc(w.late ? `Toujours rien reçu de ${w.terminal}. Vérifiez que la personne a terminé sur le terminal, puis réessayez si besoin.` : w.message)}</span>`; }
}
// Enrôlement ZKTeco : le terminal renvoie l'empreinte ou la photo quelques secondes plus tard
const accWaitKey = (u, w) => JSON.stringify(w.kind === 'finger' ? u.fingers.filter((x) => x.finger === w.finger) : u.face);
function accWait(kind, finger, term, message) {
  const u = accUser(ACC.editId); if (!u) return;
  ACC.waiting = { id: u.id, kind, finger, terminal: term.name, message, since: Date.now() };
  ACC.waiting.base = accWaitKey(u, ACC.waiting);
  accRenderUserLive();
}
function accCheckWaiting(users) {
  const w = ACC.waiting; if (!w) return;
  const u = users.find((x) => x.id === w.id);
  if (!u) { ACC.waiting = null; return; }
  const got = accWaitKey(u, w) !== w.base;
  if (got) { toast(w.kind === 'finger' ? `Empreinte reçue de ${w.terminal} : ${ACC_FINGERS[w.finger].toLowerCase()}` : `Photo reçue de ${w.terminal}`); ACC.waiting = null; }
  else if (!w.late && Date.now() > w.since + 120000) w.late = true;
}
function accUserBody(f) {
  const b = {
    name: f.nom.value.trim(), department: f.department.value.trim(), card: f.card.value.trim(), status: f.status.value,
    validFrom: f.validFrom.value || null, validTo: f.validTo.value || null,
    doors: f.doorsMode.value === 'all' ? 'all' : $$('#acc-u-doors input:checked').map((i) => i.value)
  };
  if (f.pin.value) b.pin = f.pin.value; else if (f.pinClear.checked) b.pin = '';
  if (!ACC.editId) { if (f.matricule.value.trim()) b.id = f.matricule.value.trim(); if (ACC.newPhoto) b.photo = ACC.newPhoto; }
  return b;
}
async function accUserSubmit(e) {
  e?.preventDefault();
  const f = $('#m-acc-user'), er = $('.form-err', f), btn = $('#acc-u-save');
  if (!f.reportValidity()) return;
  const body = accUserBody(f);
  if (body.doors !== 'all' && !body.doors.length && ACC.st.terminals.length && body.status === 'active') {
    er.textContent = 'Cochez au moins une porte, ou choisissez « Toutes les portes ».'; er.hidden = false; return;
  }
  btn.disabled = true; er.hidden = true;
  try {
    if (ACC.editId) {
      const u = await accPost(`/users/${accEnc(ACC.editId)}`, body);
      accPutUser(u); closeModal();
      toast(`${u.name} : fiche enregistrée · envoi aux terminaux en cours`);
    } else {
      const u = await accPost('/users', body);
      accPutUser(u);
      toast(`${u.name} ajouté(e) · matricule ${u.id} · envoi aux terminaux en cours`);
      accOpenUser(u.id); // on reste sur la fiche pour la capture du visage et des empreintes
    }
    accLoad();
  } catch (err) {
    er.textContent = err.message; er.hidden = false;
  } finally { btn.disabled = false; btn.textContent = ACC.editId ? 'Enregistrer' : 'Ajouter la personne'; }
}
function accPutUser(u) {
  const i = ACC.users.findIndex((x) => x.id === u.id);
  if (i >= 0) ACC.users[i] = u; else ACC.users.push(u);
  ACC.users.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  ACC.keys.users = null; ACC.keys.ulive = null;
  if (ACC.st) accRenderUsers();
  if (!$('#m-acc-user').hidden) accRenderUserLive();
}
// Action de la fiche : erreurs affichées dans la fiche
async function accUserAction(btn, busyText, run) {
  const f = $('#m-acc-user'), er = $('.form-err', f), label = btn.innerHTML;
  btn.disabled = true; er.hidden = true;
  if (busyText) btn.textContent = busyText;
  try { await run(); }
  catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { btn.disabled = false; btn.innerHTML = label; }
}

// Photo choisie sur le poste : recadrée en carré si besoin, réduite et réencodée en JPEG ≤ 200 ko (limite des terminaux)
async function accPhotoFromFile(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Choisissez une image (JPEG, PNG…)');
  const img = await new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), i = new Image();
    i.onload = () => { URL.revokeObjectURL(url); ok(i); };
    i.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Image illisible')); };
    i.src = url;
  });
  if (img.naturalWidth < 120 || img.naturalHeight < 120) throw new Error('Photo trop petite : 120 × 120 pixels au moins, visage bien visible');
  // Portrait plus haut que 4/3 : on garde le haut de l'image, là où se trouve le visage
  const w = img.naturalWidth, h = Math.min(img.naturalHeight, Math.round(w * 4 / 3));
  for (const max of [640, 480, 360]) {
    const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, w, h, 0, 0, c.width, c.height);
    for (const q of [0.88, 0.8, 0.7, 0.6]) {
      const data = c.toDataURL('image/jpeg', q);
      if ((data.length - 23) * 0.75 <= 195 * 1024) return data;
    }
  }
  throw new Error('Photo impossible à réduire sous 200 ko');
}
async function accOnPhoto(input) {
  const file = input.files[0]; input.value = '';
  const f = $('#m-acc-user'), er = $('.form-err', f);
  er.hidden = true;
  try {
    const data = await accPhotoFromFile(file);
    if (!ACC.editId) { ACC.newPhoto = data; accRenderUserLive(); return; }
    await accUserAction($('[data-acc="photo-pick"]'), null, async () => {
      const r = await accPost(`/users/${accEnc(ACC.editId)}/face`, { photo: data });
      accPutUser(r.user); toast(`Photo de ${r.user.name} enregistrée · envoi aux terminaux en cours`);
    });
  } catch (err) { er.textContent = err.message; er.hidden = false; }
}

// ---------- Terminaux ----------
function accTermCard(t) {
  const id = esc(t.id), [scls, stxt] = accTermState(t), cap = t.capabilities || {};
  const addr = t.brand === 'zkteco' ? `n° de série ${t.serial} · ${t.host || 'adresse inconnue'} (ADMS)` : `${t.host}${t.port ? `:${t.port}` : ''}`;
  const notes = [];
  if (t.pausedUntil) notes.push(['bad', `Mot de passe refusé : la passerelle ne réessaiera qu'à ${hhmm(t.pausedUntil)} pour ne pas bloquer le compte. S'il a été changé dans le terminal, retirez celui-ci puis ajoutez-le de nouveau.`]);
  else if (t.online === false) notes.push(['bad', t.lastError || 'Terminal injoignable']);
  const caps = [cap.face && 'Visage', cap.finger && 'Empreinte', cap.card && 'Badge', cap.pin && 'Code'].filter(Boolean);
  const last = t.lastEvent;
  const s = t.sync, total = s.onTerminal + s.pending;
  const doors = Math.max(1, t.doors || 1);
  const openBtns = doors > 1 ? Array.from({ length: doors }, (_, i) => `<button type="button" class="btn-ghost sm" data-acc="open" data-id="${id}" data-door="${i + 1}">${ic('door')}Ouvrir porte ${i + 1}</button>`).join('')
    : `<button type="button" class="btn-ghost sm" data-acc="open" data-id="${id}" data-door="1">${ic('door')}Ouvrir la porte</button>`;
  return `<article class="card acc-term">
    <div class="dev-h">
      <span class="dev-ic">${ic('reader')}</span>
      <div class="grow"><div class="dev-n">${esc(t.name)}</div><div class="dev-m num">${esc([t.location, [t.brandLabel, t.model].filter(Boolean).join(' '), addr, t.firmware && `firmware ${t.firmware}`].filter(Boolean).join(' · '))}</div></div>
      <span class="state ${scls}">${stxt}</span>
    </div>
    ${notes.map(([c, x]) => `<div class="dev-note ${c}">${ic('warn')}<span>${esc(x)}</span></div>`).join('')}
    ${t.newAddress ? `<div class="dev-note warn">${ic('warn')}<span>Ce terminal appelle maintenant depuis ${esc(t.newAddress)} (au lieu de ${esc(t.host)}). Si c'est bien lui (adresse changée par le DHCP), confirmez ; sinon, un autre appareil se fait passer pour lui.</span></div>
      <div class="tools"><button type="button" class="btn-warn" data-acc="adopt" data-id="${id}">Confirmer la nouvelle adresse</button></div>` : ''}
    <div class="cam-info"><span>Identification : ${esc(caps.join(', ') || '–')}</span>${t.brand === 'dahua' ? '<span>Empreintes : à enregistrer sur le terminal</span>' : ''}</div>
    <div class="acc-syncbox">
      <div class="acc-sync-h"><span><b class="num">${nf(s.onTerminal)}</b> ${s.onTerminal > 1 ? 'personnes à jour' : 'personne à jour'}${s.pending ? ` · <span class="acc-sync on">${nf(s.pending)} en attente</span>` : ''}${s.errorCount ? ` · <span class="acc-sync bad">${accPlural(s.errorCount, 'erreur')}</span>` : ''}</span>
        ${s.errorCount ? `<button type="button" class="btn-link" data-acc="resync" data-id="${id}">Réessayer maintenant</button>` : ''}</div>
      <div class="bar"><div style="width:${total ? Math.round((s.onTerminal / total) * 100) : 0}%"></div></div>
      ${s.errors.map((x) => `<div class="dev-note bad">${ic('warn')}<span>${esc(x.name)} : ${esc(x.error)}</span></div>`).join('')}
    </div>
    <p class="muted small">${last ? `Dernier passage : ${accWhen(last.ts)} · ${esc(accWho(last) || '–')} · ${esc(accResult(last)[1])}` : 'Aucun passage enregistré.'}</p>
    ${doorHolds(t)}
    <div class="tools">
      ${openBtns}
      ${cap.importUsers !== false ? `<button type="button" class="btn-ghost sm" data-acc="import" data-id="${id}">${ic('down')}Importer ses utilisateurs</button>` : ''}
      ${t.webUrl ? `<a class="btn-ghost sm" data-need="admin" href="${esc(t.webUrl)}" target="_blank" rel="noopener noreferrer">${ic('ext')}Interface du terminal</a>` : ''}
      <span class="grow"></span>
      <button type="button" class="btn-ghost sm btn-danger" data-acc="term-del" data-id="${id}" data-confirm="Confirmer le retrait">Retirer</button>
    </div>
  </article>`;
}
function accRenderTerms() {
  const st = ACC.st;
  if (!accChanged('terms', [st.terminals.map(({ lastSeen, ...t }) => t), st.detected.map((d) => [d.sn, d.ip])])) return;
  const det = st.detected.map((d) => `<div class="alert info">${ic('info')}<div class="grow"><b>Terminal ZKTeco détecté · n° ${esc(d.sn)}</b><p>Il appelle la passerelle depuis ${esc(d.ip)}${d.firmware ? ` (firmware ${esc(d.firmware)})` : ''}. Ajoutez-le pour lui envoyer les personnes et recevoir ses passages.</p><div class="alert-a"><button type="button" class="btn-ghost sm" data-acc="add-zk" data-sn="${esc(d.sn)}">Ajouter ce terminal</button></div></div></div>`).join('');
  $('#acc-detected').innerHTML = det;
  $('#acc-term-grid').innerHTML = st.terminals.map(accTermCard).join('') + `
    <button type="button" class="add-card" data-open="acc-term">
      <span class="dev-ic">${ic('plus')}</span><b>Ajouter un terminal</b>
      <span class="t">Hikvision ou Dahua : adresse IP, identifiant et mot de passe. ZKTeco : le terminal appelle la passerelle (ADMS).</span>
    </button>`;
}

// Fenêtre d'ajout d'un terminal
function accOpenTerm(sn = null) {
  const f = $('#m-acc-term'); f.reset();
  f.brand.value = sn ? 'zkteco' : 'auto';
  ACC.keys.det = null;
  accBrandMode(); accRenderDetected(sn);
  openModal('acc-term');
  if (!sn) dscOpen('acc-term'); // recherche des terminaux du réseau (recherche.js) ; pas pour un ZKTeco déjà choisi
}
function accBrandMode() {
  const f = $('#m-acc-term'), zk = f.brand.value === 'zkteco';
  for (const [sel, on] of [['#acc-t-http', !zk], ['#acc-t-zk', zk]]) {
    const box = $(sel); box.hidden = !on;
    $$('input', box).forEach((i) => (i.disabled = !on));
  }
  $('#acc-t-ok').textContent = zk ? 'Ajouter le terminal' : 'Connecter et ajouter';
}
function accRenderDetected(pick = null) {
  const st = ACC.st, box = $('#acc-t-det'), f = $('#m-acc-term');
  const hosts = st.adms.hosts.length ? st.adms.hosts : ['adresse IP de ce PC'];
  $('#acc-t-adms').innerHTML = `Sur le terminal ZKTeco : <b>Menu → COMM. → Serveur cloud (ADMS)</b>. Adresse du serveur : ${hosts.map((h) => `<code>${esc(h)}</code>`).join(' ou ')}, port <code>${nf(st.adms.port).replace(/\s/g, '')}</code>, HTTPS et nom de domaine désactivés. Le terminal apparaît ci-dessous dans la minute.`;
  if (!accChanged('det', st.detected.map((d) => [d.sn, d.ip]))) return;
  const keep = pick || f.serial?.value || (box.querySelector('input:checked') || {}).value;
  box.innerHTML = st.detected.length ? st.detected.map((d, i) => `<label><input type="radio" name="serial" value="${esc(d.sn)}" required${(keep ? d.sn === keep : i === 0) ? ' checked' : ''}${f.brand.value === 'zkteco' ? '' : ' disabled'}><span class="grow"><b>N° ${esc(d.sn)}</b><span class="muted small"> · ${esc(d.ip)}${d.firmware ? ` · firmware ${esc(d.firmware)}` : ''}</span></span></label>`).join('')
    : `<p class="hint">${ic('clock')} Aucun terminal ZKTeco n'appelle encore la passerelle. Réglez le serveur ADMS sur le terminal : cette liste se met à jour toute seule.</p>`;
}
async function accTermSubmit(e) {
  e.preventDefault();
  const f = e.target, er = $('.form-err', f), btn = $('#acc-t-ok'), label = btn.textContent;
  const data = Object.fromEntries(new FormData(f));
  if (data.brand === 'zkteco' && !data.serial) { er.textContent = 'Aucun terminal ZKTeco détecté : réglez d’abord son serveur ADMS.'; er.hidden = false; return; }
  btn.disabled = true; btn.textContent = data.brand === 'zkteco' ? 'Ajout…' : 'Connexion au terminal…'; er.hidden = true;
  try {
    const t = await accPost('/terminals', data);
    closeModal(); f.reset();
    toast(`Terminal ${t.name} ajouté · ${[t.brandLabel, t.model].filter(Boolean).join(' ')} · envoi des personnes autorisées en cours`);
    accSetTab('terminals'); ACC.keys = {}; await accLoad();
  } catch (err) {
    er.textContent = err.message; er.hidden = false;
  } finally { btn.disabled = false; btn.textContent = label; }
}

// ---------- Actions ----------
function accOpen(name) {
  if (name === 'acc-user') accOpenUser(null);
  if (name === 'acc-term') accOpenTerm();
}
// Bouton à deux temps pour les actions sans retour (retrait, suppression)
function accArmed(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; btn.dataset.label = btn.innerHTML; btn.textContent = btn.dataset.confirm;
  btn.classList.add('armed');
  setTimeout(() => { if (btn.isConnected && btn.dataset.armed) { delete btn.dataset.armed; btn.innerHTML = btn.dataset.label; btn.classList.remove('armed'); } }, 5000);
  return false;
}
async function accTermAction(btn, run) {
  btn.disabled = true;
  try { await run(); ACC.keys.terms = null; await accLoad(); }
  catch (err) { toast(err.message); }
  finally { btn.disabled = false; }
}
async function accClick(b) {
  const act = b.dataset.acc, id = b.dataset.id, t = id ? accTerm(id) : null;
  switch (act) {
    case 'export': accExport(); break;
    case 'add-zk': accOpenTerm(b.dataset.sn); break;
    case 'open':
      if (!t) return;
      accTermAction(b, async () => {
        await accPost(`/terminals/${accEnc(t.id)}/open`, { door: Number(b.dataset.door) || 1 });
        toast(`Porte ouverte à distance : ${t.name}${t.doors > 1 ? ` (porte ${b.dataset.door})` : ''}`);
      });
      break;
    case 'import':
      if (!t) return;
      accTermAction(b, async () => {
        b.lastChild.textContent = 'Import en cours…';
        try {
          const r = await accPost(`/terminals/${accEnc(t.id)}/import`);
          toast(r.pending ? r.message : `Import de ${t.name} : ${accPlural(r.added, 'personne ajoutée', 'personnes ajoutées')}, ${accPlural(r.completed, 'fiche complétée', 'fiches complétées')}${r.skipped ? `, ${nf(r.skipped)} ignorée(s) (matricule non numérique)` : ''}`);
        } finally { b.lastChild.textContent = 'Importer ses utilisateurs'; }
        ACC.keys.users = null;
      });
      break;
    case 'resync':
      if (t) accTermAction(b, async () => { await accPost(`/terminals/${accEnc(t.id)}/sync`); toast(`Nouvel envoi vers ${t.name}`); });
      break;
    case 'adopt':
      if (t) accTermAction(b, async () => { await accPost(`/terminals/${accEnc(t.id)}/address`); toast(`${t.name} : nouvelle adresse confirmée`); });
      break;
    case 'term-del':
      if (!t) return;
      if (!accArmed(b)) return;
      accTermAction(b, async () => { await accDel(`/terminals/${accEnc(t.id)}`); toast(`Terminal ${t.name} retiré. Les personnes déjà enregistrées dans le terminal y restent.`); });
      break;
    // ----- Fiche d'une personne -----
    case 'photo-pick': $('#acc-u-file').click(); break;
    case 'photo-del': {
      if (!ACC.editId) { ACC.newPhoto = null; accRenderUserLive(); break; }
      if (!accArmed(b)) return;
      accUserAction(b, null, async () => { accPutUser(await accDel(`/users/${accEnc(ACC.editId)}/face`)); toast('Photo supprimée · retrait des terminaux en cours'); });
      break;
    }
    case 'capture-face': {
      const term = accTerm($('#acc-u-capt').value); if (!term || !ACC.editId) return;
      accUserAction(b, 'Capture en cours…', async () => {
        const r = await accPost(`/users/${accEnc(ACC.editId)}/face`, { terminal: term.id });
        if (r.pending) accWait('face', null, term, r.message);
        else { accPutUser(r.user); toast(`Photo capturée sur ${term.name}`); }
      });
      break;
    }
    case 'enrol': {
      const term = accTerm($('#acc-u-fterm').value), finger = Number($('#acc-u-finger').value);
      if (!term || !ACC.editId) return;
      accUserAction(b, 'Posez le doigt sur le terminal…', async () => {
        const r = await accPost(`/users/${accEnc(ACC.editId)}/fingers`, { terminal: term.id, finger });
        if (r.pending) accWait('finger', finger, term, r.message);
        else { accPutUser(r.user); toast(`Empreinte enregistrée sur ${term.name} : ${ACC_FINGERS[finger].toLowerCase()}`); }
      });
      break;
    }
    case 'finger-del':
      if (!accArmed(b)) return;
      accUserAction(b, null, async () => { accPutUser(await accDel(`/users/${accEnc(ACC.editId)}/fingers/${b.dataset.finger}`)); toast('Empreinte supprimée · retrait des terminaux en cours'); });
      break;
    case 'user-del': {
      const u = accUser(ACC.editId); if (!u) return;
      if (!accArmed(b)) return;
      accUserAction(b, null, async () => {
        await accDel(`/users/${accEnc(u.id)}`);
        ACC.users = ACC.users.filter((x) => x.id !== u.id); ACC.keys.users = null;
        closeModal(); toast(`${u.name} supprimé(e) : fiche et données biométriques effacées, retrait des terminaux en cours`);
        accLoad();
      });
      break;
    }
  }
}

// ---------- Mise en route (appelée par admin.js au démarrage) ----------
function accInit() {
  if (ACC.tab === 'users' && !can('manage')) ACC.tab = 'passages';
  document.addEventListener('click', (e) => {
    const t = e.target;
    const b = t.closest('[data-acc]'); if (b && !b.disabled) { accClick(b); return; }
    const tab = t.closest('[data-acc-tab]'); if (tab) { accSetTab(tab.dataset.accTab); return; }
    const ev = t.closest('[data-acc-ev]'); if (ev) { ACC.evFilter = ev.dataset.accEv; ACC.events = []; ACC.keys.events = null; accRenderEvents(); accLoad(); return; }
    const uf = t.closest('[data-acc-uf]'); if (uf) { ACC.userFilter = uf.dataset.accUf; accRenderUsers(); return; }
    const row = t.closest('[data-acc-user]'); if (row) accOpenUser(row.dataset.accUser);
  });
  document.addEventListener('keydown', (e) => {
    const row = e.target.closest?.('[data-acc-user]');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); accOpenUser(row.dataset.accUser); }
    const tab = e.target.closest?.('[data-acc-tab]');
    if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const tabs = $$('[data-acc-tab]'), i = tabs.indexOf(tab), n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      accSetTab(n.dataset.accTab); n.focus();
    }
  });
  $('#acc-ev-term').addEventListener('change', (e) => { ACC.evTerminal = e.target.value; ACC.events = []; ACC.keys.events = null; accRenderEvents(); accLoad(); });
  $('#m-acc-user').addEventListener('submit', accUserSubmit);
  $('#m-acc-user').addEventListener('change', (e) => { if (e.target.name === 'doorsMode') accDoorsMode(); });
  $('#m-acc-user').nom.addEventListener('input', () => { if (!ACC.editId && !ACC.newPhoto) accRenderUserLive(true); });
  $('#acc-u-file').addEventListener('change', (e) => accOnPhoto(e.target));
  $('#m-acc-term').addEventListener('submit', accTermSubmit);
  $('#m-acc-term').brand.addEventListener('change', () => { accBrandMode(); ACC.keys.det = null; accRenderDetected(); });
  accLoad();
  setInterval(accLoad, 3000);
}
