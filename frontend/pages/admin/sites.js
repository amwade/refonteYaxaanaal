// Back-office : plusieurs sites. Console centrale (sites rattachés à cette passerelle), rattachement de ce site à une console,
// sélecteur « Site » du menu, sites permis à chaque compte. Chargé après common.js et avant admin.js (loadSites, onSiteClick).
'use strict';

const ST = { v: null, key: '', open: null, inv: null, acc: null, detail: null };
// Compte limité à d'autres sites : seulement la page Sites
const stRemoteOnly = () => Boolean(S.me?.user?.sites && !S.me.user.sites.includes('local') && !S.me.user.sites.some((x) => String(x).startsWith('local:')));

const stAgo = (ts) => {
  if (!ts) return 'jamais';
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60); if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 48) return `il y a ${h} h`;
  return `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
};
const stWhen = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const stHm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const stKwh = (wh) => (wh == null ? '–' : `${nf(wh / 1000, wh >= 100000 ? 0 : 1)} kWh`);
const ST_STATE = { ok: ['ok', 'Joignable'], down: ['bad', 'Injoignable'], invited: ['warn', 'En attente du site'], expired: ['', 'Clé expirée'], detached: ['', 'Détaché'] };
const ST_POWER = { normal: 'Normal', dark: 'Coupure', low: 'Sous-tension', high: 'Surtension' };
const stLinked = (s) => s.local || s.state === 'ok' || s.state === 'down';

function stAll() { const v = ST.v; return v ? [...(v.local ? [v.local] : []), ...v.sites] : []; }
function stAlerts(r) {
  const a = r?.alerts || [];
  return { critical: a.filter((x) => x.level === 'critical').length, warning: a.filter((x) => x.level === 'warning').length };
}
function stAlarm(r) {
  const parts = (r?.alarms || []).flatMap((a) => a.partitions);
  if (!r?.alarms?.length) return ['–', ''];
  if (parts.some((p) => p.alarm)) return ['Intrusion', 'warn'];
  if (r.alarms.some((a) => !a.online)) return ['Centrale injoignable', 'warn'];
  const armed = parts.filter((p) => p.arming && p.arming !== 'disarm').length;
  if (!armed) return ['Désarmée', ''];
  return [armed === parts.length ? 'Armée' : `Armée (${armed} sur ${parts.length})`, ''];
}
function stBackup(r) {
  const b = r?.backup;
  if (!b) return ['–', ''];
  if (!b.key) return ['Aucune phrase', 'warn'];
  if (b.failing) return ['En échec', 'warn'];
  if (!b.lastOk) return [b.auto ? 'Pas encore faite' : 'Jamais automatique', 'warn'];
  return [stAgo(b.lastOk), Date.now() - b.lastOk > 9 * 86400000 ? 'warn' : ''];
}
function stPower(r) {
  const p = r?.power;
  if (!p) return ['–', ''];
  if (p.state === 'normal') return [p.voltage ? `Normal · ${nf(p.voltage, 0)} V` : 'Normal', ''];
  return [`${ST_POWER[p.state]}${p.since ? ` depuis ${stHm(p.since)}` : ''}`, 'warn'];
}
function stMoney(r) {
  const s = r?.savings;
  if (!s) return '–';
  return s.savedCost != null ? `${nf(s.savedCost, 0)} ${r.currency || 'FCFA'}` : stKwh(s.savedWh);
}

async function loadSites() {
  try {
    ST.v = await api('/sites');
    $('#st-err').hidden = true;
    renderSites(); renderSitePick();
    if (ST.open && !$('#m-site').hidden) await loadSiteDetail();
  } catch (e) { if (e.status !== 401) { $('#st-err').textContent = e.message; $('#st-err').hidden = false; } }
}

function renderSites() {
  const v = ST.v; if (!v) return;
  const key = JSON.stringify([v, Math.floor(Date.now() / 30000)]);
  if (key === ST.key) return;
  ST.key = key;
  const admin = can('admin'), list = stAll();
  const consoleMode = v.mode === 'console' || v.restricted;
  $('#st-intro').hidden = v.mode !== 'none' || v.restricted;
  $('#st-console').hidden = !consoleMode;
  $('#st-link').hidden = v.mode !== 'site';
  $('#st-invite').hidden = !admin || v.mode === 'site' || v.restricted;
  if (v.mode === 'none' && !v.restricted) {
    $('#st-https').hidden = v.https;
    $('#st-intro-a').hidden = !admin;
    $('#st-intro-na').hidden = admin;
  }
  if (consoleMode) {
    const linked = list.filter(stLinked), reach = linked.filter((s) => s.local || s.state === 'ok');
    const al = linked.reduce((a, s) => { const x = stAlerts(s.report); return { c: a.c + x.critical, w: a.w + x.warning }; }, { c: 0, w: 0 });
    const cur = v.local?.report?.currency || linked.find((s) => s.report)?.report.currency || 'FCFA';
    const withCost = linked.filter((s) => s.report?.savings?.savedCost != null && (s.report.currency || 'FCFA') === cur);
    const saved = withCost.reduce((a, s) => a + s.report.savings.savedCost, 0);
    const cuts = linked.reduce((a, s) => a + (s.report?.savings?.cuts || 0), 0);
    const today = linked.reduce((a, s) => a + (s.report?.energy?.todayWh || 0), 0);
    const dark = linked.filter((s) => s.report?.power && s.report.power.state !== 'normal').length;
    const stats = [
      ['Sites joignables', nf(reach.length), `sur ${nf(linked.length)}`, reach.length < linked.length],
      ['À traiter', nf(al.c + al.w), al.c ? `${nf(al.c)} ${plural(al.c, 'urgente')}` : 'sur tous les sites', al.c + al.w > 0],
      ['Économisé ce mois', withCost.length ? nf(saved, 0) : '–', withCost.length ? `${cur} · ${nf(cuts)} ${plural(cuts, 'coupure')}` : '', false],
      ["Consommation aujourd'hui", nf(today / 1000, 1), 'kWh', false],
      ['Courant anormal', nf(dark), dark ? plural(dark, 'site') : 'sur aucun site', dark > 0]
    ];
    $('#st-stats').innerHTML = stats.map(([l, val, sub, warn]) => `<div><dt>${esc(l)}</dt><dd${warn ? ' class="warn"' : ''}>${val}<small>${esc(sub)}</small></dd></div>`).join('');
    $('#st-sub').textContent = v.restricted ? 'Sites permis à votre compte.' : `Cette passerelle est la console centrale : chaque site lui envoie son état chaque minute.`;
    $('#st-body').innerHTML = list.map((s) => {
      const r = s.report, [cls, label] = s.local ? ['ok', 'Ce site'] : ST_STATE[s.state] || ['', s.state];
      const when = s.local ? 'cette passerelle' : s.state === 'invited' ? `clé valable jusqu'au ${stWhen(s.invitedUntil)}`
        : s.state === 'detached' ? `le ${stWhen(s.detachedAt)}` : s.state === 'expired' ? 'créez une nouvelle clé' : `dernier contact ${stAgo(s.lastSeen)}`;
      const a = stAlerts(r), devs = r?.devices || [], on = devs.filter((d) => d.on).length;
      const cell = ([t, c]) => `<td${c ? ` class="${c === 'warn' ? 'warn-text' : c}"` : ''}>${esc(t)}</td>`;
      const other = r?.name && r.name !== s.name ? `<small>nom sur place : ${esc(r.name)}</small>` : '';
      return `<tr class="st-row" data-site="${esc(s.id)}" tabindex="0">
        <td><b>${esc(s.name)}</b>${s.local ? '<span class="tag">vous êtes ici</span>' : ''}${other}</td>
        <td><span class="st-state"><span class="dot ${cls}"></span>${esc(label)}</span><small>${esc(when)}</small></td>
        ${r ? `<td class="num${a.critical + a.warning ? ' warn-text' : ''}">${a.critical + a.warning ? `${nf(a.critical + a.warning)}${a.critical ? `<small>${nf(a.critical)} ${plural(a.critical, 'urgente')}</small>` : ''}` : 'Rien'}</td>
        <td class="num">${nf(on)} sur ${nf(devs.length)}</td>
        <td class="num">${stKwh(r.energy?.todayWh)}</td>
        <td class="num">${esc(stMoney(r))}</td>
        ${cell(stPower(r))}${cell(stAlarm(r))}${cell(stBackup(r))}` : '<td colspan="7" class="muted">Aucun état reçu pour l\'instant</td>'}
        <td class="r"><button type="button" class="btn-ghost sm" data-site-open="${esc(s.id)}">Détail</button></td>
      </tr>`;
    }).join('');
    $('#st-note').hidden = !admin || v.restricted;
  }
  if (v.mode === 'site') renderLink();
}

// ---------- Ce site rattaché à une console ----------
function renderLink() {
  const l = ST.v.link, admin = can('admin');
  const late = !l.lastOk || Date.now() - l.lastOk > 3 * 60000;
  $('#sl-pill').textContent = l.revoked ? 'Retiré par la console' : late ? 'Sans nouvelles' : 'En liaison';
  $('#sl-pill').className = `pill${l.revoked || late ? ' alarm' : ''}`;
  $('#sl-sub').textContent = `Ce site est rattaché à « ${l.console.name} » sous le nom « ${l.siteLabel || ST.v.consoleName} ». Il lui envoie son état chaque minute, et tout de suite quand une alerte apparaît ou disparaît.`;
  const kv = [
    ['Console', `${l.console.name} · ${l.console.host}${l.console.pinned ? ' · certificat vérifié' : ''}`],
    ['Rattaché', `${stWhen(l.linkedAt)}${l.linkedBy ? ` par ${l.linkedBy}` : ''}`],
    ['Dernier envoi réussi', l.lastOk ? stAgo(l.lastOk) : 'aucun pour l\'instant'],
    ...(l.lastError ? [['Dernière erreur', `${l.lastError} (${stAgo(l.lastErrorAt)})`]] : []),
    ...(l.lastCommand ? [['Dernière commande reçue', `${stAgo(l.lastCommand.at)} · ${l.lastCommand.ok ? 'exécutée' : 'refusée'}`]] : [])
  ];
  $('#sl-kv').innerHTML = kv.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('');
  $('#sl-revoked').hidden = !l.revoked;
  const sw = $('#sl-cmd');
  sw.setAttribute('aria-checked', String(l.commands)); sw.disabled = !admin;
  $('#sl-cmd-state').textContent = l.commands ? 'Permises' : 'Refusées';
  const f = $('#sl-url');
  if (document.activeElement !== f.siteUrl) f.siteUrl.value = l.siteUrl || '';
  f.siteUrl.disabled = !admin;
}

// ---------- Fiche d'un site ----------
async function loadSiteDetail() {
  const id = ST.open;
  try { ST.detail = id === 'local' ? ST.v.local : await api(`/sites/${enc(id)}`); renderSiteDetail(); }
  catch (e) { $('#ms-err').textContent = e.message; $('#ms-err').hidden = false; }
}
function openSite(id) {
  ST.open = id; ST.detail = (stAll().find((s) => s.id === id)) || null;
  $('#ms-err').hidden = true;
  renderSiteDetail(); openModal('site');
  if (id !== 'local') { loadSiteDetail(); setTimeout(() => { if (ST.open === id && !$('#m-site').hidden) loadSiteDetail(); }, 2000); } // état frais demandé au site
}
function renderSiteDetail() {
  const s = ST.detail; if (!s) return;
  const r = s.report, admin = can('admin') && !s.local && !ST.v?.restricted;
  const [cls, label] = s.local ? ['ok', 'Ce site'] : ST_STATE[s.state] || ['', s.state];
  $('#ms-title').textContent = s.name;
  $('#ms-sub').innerHTML = `<span class="dot ${cls}"></span> ${esc(label)}${s.local ? '' : ` · dernier contact ${esc(stAgo(s.lastSeen))}`}${r?.today ? ` · ${esc(r.today)}` : ''}${r ? ` · ${r.offHours ? 'hors horaires' : "pendant les horaires d'ouverture"}` : ''}`;
  const tools = [];
  if (s.siteUrl) tools.push(`<a class="btn-ghost sm" href="${esc(s.siteUrl)}/admin/" target="_blank" rel="noopener noreferrer">${ic('ext')}Ouvrir son back-office</a>`);
  if (s.local) tools.push('<a class="btn-ghost sm" href="#overview" data-page-link="overview" data-close>Vue d\'ensemble de ce site</a>');
  if (admin) tools.push(`<button type="button" class="btn-ghost sm" data-site-ren="${esc(s.id)}">Renommer</button>`,
    `<button type="button" class="btn-ghost sm" data-site-key="${esc(s.id)}">Nouvelle clé</button>`,
    `<button type="button" class="btn-ghost sm btn-danger" data-site-del="${esc(s.id)}" data-confirm="Confirmer le retrait">Retirer</button>`);
  $('#ms-tools').innerHTML = tools.join('');
  $('#ms-body').hidden = !r;
  $('#ms-none').hidden = Boolean(r);
  $('#ms-none').textContent = s.state === 'invited' ? `En attente du site : sa clé de rattachement est valable jusqu'au ${stWhen(s.invitedUntil)}.`
    : s.state === 'detached' ? 'Ce site s\'est détaché de la console depuis son propre back-office.' : "Aucun état reçu pour l'instant.";
  if (!r) return;
  const a = stAlerts(r), devs = r.devices || [];
  $('#ms-stats').innerHTML = [
    ['Équipements en marche', `${nf(devs.filter((d) => d.on).length)}<small>sur ${nf(devs.length)}</small>`],
    ["Aujourd'hui", `${nf((r.energy?.todayWh || 0) / 1000, 1)}<small>kWh${r.energy?.powerW ? ` · ${nf(r.energy.powerW, 0)} W` : ''}</small>`],
    ['Économisé ce mois', `${esc(stMoney(r))}<small>${nf(r.savings?.cuts || 0)} ${plural(r.savings?.cuts || 0, 'coupure')}</small>`],
    ['Coupures de courant', `${nf(r.power?.monthCuts || 0)}<small>ce mois</small>`],
    ['À traiter', `<span class="${a.critical + a.warning ? 'warn-text' : ''}">${nf(a.critical + a.warning)}</span><small>${a.critical ? `${nf(a.critical)} ${plural(a.critical, 'urgente')}` : ''}</small>`]
  ].map(([l, x]) => `<div><dt>${esc(l)}</dt><dd>${x}</dd></div>`).join('');
  $('#ms-alerts').innerHTML = (r.alerts || []).map((x) => `<div class="alert ${x.level}">${ic(x.level === 'info' ? 'info' : 'warn')}<div class="grow"><b>${esc(x.title)}</b><p>${esc(x.text)}</p></div></div>`).join('')
    || `<div class="all-good">${ic('ok')}Rien à traiter sur ce site.</div>`;
  const canCmd = !s.local && s.commands && s.state === 'ok' && can('operate');
  $('#ms-devs').innerHTML = devs.map((d) => `<tr>
    <td><b>${esc(d.name)}</b><small>${esc([d.typeLabel, d.room].filter(Boolean).join(' · '))}</small></td>
    <td>${d.online ? (d.on ? '<span class="tag on">en marche</span>' : '<span class="tag">éteint</span>') : '<span class="warn-text">injoignable</span>'}${d.on && d.offHoursNow ? '<small class="warn-text">hors horaires</small>' : ''}</td>
    <td class="num">${d.powerW != null ? `${nf(d.powerW, 0)} W` : '–'}</td>
    <td class="num">${stKwh(d.todayWh)}</td>
    <td class="r">${d.relay && canCmd && d.online ? `<button type="button" class="switch" role="switch" aria-checked="${d.on}" aria-label="${esc(d.on ? `Éteindre ${d.name}` : `Allumer ${d.name}`)}" data-site-sw="${esc(d.id)}"></button>` : d.relay ? '' : '<small class="muted">mesure seule</small>'}</td>
  </tr>`).join('') || '<tr><td colspan="5" class="muted">Aucun équipement sur ce site.</td></tr>';
  $('#ms-cmd-hint').textContent = s.local ? 'Les commandes de ce site se font depuis ses propres pages (Domotique et énergie).'
    : !s.commands ? "Ce site n'accepte pas les commandes de la console : son administrateur peut les permettre dans son propre back-office (page Sites)."
      : s.state !== 'ok' ? 'Site injoignable : commandes impossibles pour l\'instant.' : 'Chaque commande est inscrite au journal du site avec votre nom.';
  const [al] = stAlarm(r), [bk] = stBackup(r);
  const kv = [
    ['Alarme', r.alarms?.length ? r.alarms.map((x) => `${x.name} : ${x.online ? x.partitions.map((p) => `${p.name} ${p.alarm ? 'en alarme' : (p.label || '').toLowerCase()}`).join(', ') : 'injoignable'}`).join(' · ') : al],
    ["Contrôle d'accès", r.access?.terminals ? `${nf(r.access.online)} terminal(aux) en ligne sur ${nf(r.access.terminals)} · ${nf(r.access.today)} passage(s) aujourd'hui${r.access.refusedToday ? `, ${nf(r.access.refusedToday)} refusé(s)` : ''}` : 'aucun terminal'],
    ['Vidéosurveillance', r.cameras?.total ? `${nf(r.cameras.online)} caméra(s) en ligne sur ${nf(r.cameras.total)} · la vidéo se regarde sur le site` : 'aucune caméra'],
    ['Courant', stPower(r)[0]],
    ['Sauvegarde', `${bk}${r.backup?.auto && r.backup.describe ? ` · automatique ${r.backup.describe}` : r.backup?.key ? ' · automatique désactivée' : ''}`],
    ...(s.local ? [] : [['Passerelle', `version ${r.version || '?'} · démarrée ${stAgo(r.startedAt)}`]])
  ];
  $('#ms-kv').innerHTML = kv.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('');
}

// ---------- Sélecteur « Site » du menu ----------
function renderSitePick() {
  const v = ST.v, list = stAll().filter(stLinked), multi = v && (v.mode === 'console' || v.restricted) && list.length > 1;
  const b = $('#site-pick');
  // compte limité à d'autres sites : le menu nomme ses sites, jamais cette passerelle qu'il ne voit pas
  if (stRemoteOnly() && v) { const mine = list.filter((s) => !s.local); $('#site-name').textContent = mine.length === 1 ? mine[0].name : `${nf(mine.length)} sites`; }
  b.classList.toggle('multi', Boolean(multi));
  b.setAttribute('aria-disabled', String(!multi));
  if (!multi) { $('#site-menu').hidden = true; b.setAttribute('aria-expanded', 'false'); return; }
  $('#site-menu').innerHTML = list.map((s) => {
    const [cls] = s.local ? ['ok'] : ST_STATE[s.state] || [''];
    const a = stAlerts(s.report), n = a.critical + a.warning;
    return `<button type="button" role="menuitem" data-site-go="${esc(s.id)}"><span class="dot ${cls}"></span><span class="grow">${esc(s.name)}${s.local ? '<small>ce site</small>' : ''}</span>${n ? `<span class="chip warn">${nf(n)}</span>` : ''}</button>`;
  }).join('') + '<a href="#sites" data-page-link="sites" class="site-menu-all">Tous les sites</a>';
}
function toggleSitePick(open) {
  const b = $('#site-pick'), m = $('#site-menu');
  if (b.getAttribute('aria-disabled') === 'true') return;
  const on = open ?? m.hidden;
  m.hidden = !on; b.setAttribute('aria-expanded', String(on));
  if (on) $('button', m)?.focus();
}

// ---------- Fenêtres ----------
function openSiteInvite(siteId = null) {
  const f = $('#m-siteinv'), s = siteId && stAll().find((x) => x.id === siteId);
  ST.inv = { siteId };
  f.reset();
  $('#m-siteinv-t').textContent = s ? `Nouvelle clé · ${s.name}` : 'Ajouter un site';
  $('#si-intro').textContent = s ? "Pour remplacer le PC du site sans sauvegarde, ou si la clé a été perdue. La liaison actuelle reste valable jusqu'à l'utilisation de la nouvelle clé."
    : "Cette passerelle devient la console centrale. Chaque site s'y rattache avec une clé à usage unique, valable 24 heures.";
  f.name.closest('label').hidden = Boolean(s);
  f.name.required = !s;
  f.url.value = ST.v?.defaultUrl || '';
  $('#si-form').hidden = false; $('#si-key').hidden = true; $('#si-copy').hidden = true; $('#si-go').hidden = false;
  openModal('siteinv');
}
function openAccSites(username) {
  const a = S.accounts.find((x) => x.username === username); if (!a) return;
  ST.acc = username;
  $('#m-acsites-sub').textContent = `${a.name} (${a.username}) · ${a.roleLabel}`;
  const all = !a.sites, has = (id) => all || a.sites.includes(id);
  $('#m-acsites-list').innerHTML = `<legend>Sites visibles avec ce compte</legend>
    <label><input type="checkbox" name="all"${all ? ' checked' : ''}> <span><b>Tous les sites</b>, y compris ceux ajoutés plus tard</span></label>
    <label><input type="checkbox" name="site" value="local"${has('local') ? ' checked' : ''}${all ? ' disabled' : ''}> ${esc(S.cfg.siteName)} (ce site)</label>
    ${(S.siteNames || []).map((s) => `<label><input type="checkbox" name="site" value="${esc(s.id)}"${has(s.id) ? ' checked' : ''}${all ? ' disabled' : ''}> ${esc(s.name)}</label>`).join('')}`;
  openModal('acsites');
}
// Résumé des sites permis (tableau des comptes)
function stAccSites(a) {
  if (!(S.siteNames || []).length) return '';
  if (!a.sites) return '<small>tous les sites</small>';
  const names = a.sites.map((id) => (id === 'local' ? 'ce site' : (S.siteNames.find((s) => s.id === id) || {}).name || '?'));
  return `<small>${esc(names.join(', '))}</small>`;
}

async function onSiteClick(t, e) {
  const go = t.closest('[data-site-go]');
  if (go) { toggleSitePick(false); const id = go.dataset.siteGo; if (id === 'local') location.hash = 'overview'; else { location.hash = 'sites'; openSite(id); } return true; }
  if (t.closest('#site-pick')) { toggleSitePick(); return true; }
  if (!t.closest('#site-menu') && !$('#site-menu').hidden) toggleSitePick(false);
  const open = t.closest('[data-site-open]') || (t.closest('.st-row') && !t.closest('button, a') ? t.closest('.st-row') : null);
  if (open) { openSite(open.dataset.siteOpen || open.dataset.site); return true; }
  if (t.closest('#st-invite') || t.closest('#st-intro-invite')) { openSiteInvite(); return true; }
  if (t.closest('#st-intro-link')) { $('#m-sitelink').reset(); openModal('sitelink'); return true; }
  const key = t.closest('[data-site-key]'); if (key) { openSiteInvite(key.dataset.siteKey); return true; }
  const ren = t.closest('[data-site-ren]');
  if (ren) { const s = stAll().find((x) => x.id === ren.dataset.siteRen); const f = $('#m-siteren'); f.reset(); f.name.value = s?.name || ''; ST.inv = { siteId: ren.dataset.siteRen }; openModal('siteren'); return true; }
  const del = t.closest('[data-site-del]');
  if (del) {
    if (!accArmed(del)) return true;
    del.disabled = true;
    try { await api(`/sites/${enc(del.dataset.siteDel)}`, { method: 'DELETE' }); closeModal(); ST.open = null; toast('Site retiré : son jeton ne vaut plus rien'); await loadSites(); }
    catch (err) { toast(err.message); del.disabled = false; }
    return true;
  }
  const sw = t.closest('[data-site-sw]');
  if (sw) {
    const on = sw.getAttribute('aria-checked') !== 'true';
    sw.disabled = true; $('#ms-err').hidden = true;
    try {
      const r = await post(`/sites/${enc(ST.open)}/switch`, { deviceId: sw.dataset.siteSw, on });
      const d = ST.detail?.report?.devices.find((x) => x.id === sw.dataset.siteSw);
      if (d && r.device) Object.assign(d, r.device);
      toast(`${d?.name || 'Équipement'} ${r.device?.on ? 'allumé' : 'éteint'} sur ${ST.detail.name}`);
      renderSiteDetail();
    } catch (err) { $('#ms-err').textContent = err.message; $('#ms-err').hidden = false; sw.disabled = false; }
    return true;
  }
  if (t.closest('#si-copy')) {
    const txt = $('#si-text');
    try { await navigator.clipboard.writeText(txt.value); toast('Clé copiée'); } catch { txt.select(); document.execCommand('copy'); toast('Clé copiée'); }
    return true;
  }
  const acs = t.closest('[data-account-sites]'); if (acs) { openAccSites(acs.dataset.accountSites); return true; }
  const det = t.closest('#sl-detach');
  if (det) {
    if (!accArmed(det)) return true;
    det.disabled = true;
    try { await api('/sites/link', { method: 'DELETE' }); toast('Ce site est détaché de la console'); await loadSites(); }
    catch (err) { $('#sl-err').textContent = err.message; $('#sl-err').hidden = false; }
    finally { det.disabled = false; }
    return true;
  }
  return false;
}

document.addEventListener('change', (e) => {
  if (e.target.name === 'all' && e.target.closest('#m-acsites')) $$('#m-acsites input[name="site"]').forEach((i) => { i.disabled = e.target.checked; if (e.target.checked) i.checked = true; });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#site-menu').hidden) { toggleSitePick(false); $('#site-pick').focus(); }
  const row = e.target.closest?.('.st-row');
  if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openSite(row.dataset.site); }
});

$('#m-siteinv').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Création…', async () => {
    const id = ST.inv?.siteId;
    const r = id ? await post(`/sites/${enc(id)}/key`, { url: f.url.value.trim() }) : await post('/sites/invite', { name: f.name.value.trim(), url: f.url.value.trim() });
    $('#si-name').textContent = r.site.name;
    $('#si-exp').textContent = stWhen(r.expires);
    $('#si-text').value = r.key;
    $('#si-form').hidden = true; $('#si-key').hidden = false; $('#si-copy').hidden = false; $('#si-go').hidden = true;
    $('#si-text').focus(); $('#si-text').select();
    loadSites();
  });
});
$('#m-sitelink').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Vérification de la console…', async () => {
    const r = await post('/sites/link', { key: f.key.value.trim() });
    closeModal(); toast(`Ce site est rattaché à « ${r.console.name} »`);
    await loadSites();
  });
});
$('#m-siteren').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    await post(`/sites/${enc(ST.inv.siteId)}`, { name: f.name.value.trim() });
    closeModal(); toast('Site renommé'); await loadSites();
  });
});
$('#m-acsites').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    const sites = f.all.checked ? null : $$('input[name="site"]:checked', f).map((i) => i.value);
    await post(`/auth/accounts/${enc(ST.acc)}/sites`, { sites });
    closeModal(); toast('Sites permis enregistrés : ses sessions ouvertes sont fermées'); S.accKey = ''; await loadAccounts();
  });
});
$('#sl-url').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, er = $('#sl-err');
  er.hidden = true;
  try { ST.v.link = await post('/sites/link/options', { siteUrl: f.siteUrl.value.trim() }); renderLink(); toast('Adresse enregistrée'); }
  catch (err) { er.textContent = err.message; er.hidden = false; }
});
$('#sl-cmd').addEventListener('click', async (e) => {
  const sw = e.currentTarget, on = sw.getAttribute('aria-checked') !== 'true', er = $('#sl-err');
  er.hidden = true; sw.disabled = true;
  try { ST.v.link = await post('/sites/link/options', { commands: on }); renderLink(); toast(on ? 'La console peut maintenant allumer et éteindre les équipements de ce site' : 'Commandes de la console refusées'); }
  catch (err) { er.textContent = err.message; er.hidden = false; }
  finally { sw.disabled = !can('admin'); }
});
