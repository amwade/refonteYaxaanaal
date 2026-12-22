// Yaxaanaal — back-office : horaires du site (semaine type), jours fériés, périodes particulières (ramadan, vacances) et
// plannings hebdomadaires des équipements. Chargé après common.js et admin/access.js, avant admin/admin.js (qui appelle
// plnFillSettings, wkValue, openPlan et onPlnClick).
'use strict';

// Fêtes musulmanes : seules à date estimée (lib/calendrier.js), seules déplacées par « Corriger la date »
const CAL_ISLAMIC = ['Korité', 'Tabaski', 'Tamkharit', 'Grand Magal de Touba', 'Maouloud'];
const PLN = { year: null, sug: null, sugYear: null, replace: null, perFor: null, per: null, devFor: null, prevT: null, prevSeq: 0 };

// ---------- Éditeur de semaine : 7 lignes (lundi d'abord), 3 plages au plus par jour ----------
// data-overnight="1" sur la boîte : plage jusqu'au lendemain permise (plannings d'équipements). Une fin « 00:00 » vaut minuit.
const WK_DEFAULT = ['08:00', '17:30'];
const wkName = (d) => DAYS[d][0].toUpperCase() + DAYS[d].slice(1);
const wkHM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function wkRange(r, i, d) {
  const n = `${wkName(d)}, plage ${i + 1}`;
  return `<span class="wk-r"><input type="time" value="${esc(r[0] === '24:00' ? '00:00' : r[0])}" aria-label="${n} : début" required><span class="wk-sep" aria-hidden="true">–</span><input type="time" value="${esc(r[1] === '24:00' ? '00:00' : r[1])}" aria-label="${n} : fin" required><small class="wk-n" hidden>le lendemain</small><button type="button" class="wk-x" data-wk-del="${i}" aria-label="Retirer : ${n}" title="Retirer cette plage">${ic('x')}</button></span>`;
}
function wkHtml(week, overnight) {
  return CAL_ORDER.map((d) => {
    const r = week[d] || [];
    return `<div class="wk-row" data-day="${d}">
      <label class="check wk-d"><input type="checkbox" data-wk-open${r.length ? ' checked' : ''}>${wkName(d)}</label>
      <div class="wk-rs">${r.length ? r.map((x, i) => wkRange(x, i, d)).join('') : `<span class="muted small">${overnight ? 'rien ce jour-là' : 'fermé'}</span>`}${r.length && r.length < 3 ? `<button type="button" class="btn-ghost sm wk-add" data-wk-add>${ic('plus')}Plage</button>` : ''}</div>
    </div>`;
  }).join('') + `<div class="wk-tools"><button type="button" class="btn-ghost sm" data-wk-copy>${ic('copy')}Recopier le lundi du mardi au vendredi</button></div>`;
}
function wkRender(box, week) { box.innerHTML = wkHtml(week, box.dataset.overnight === '1'); wkMarks(box); }
// « le lendemain » après une fin plus tôt que le début (plannings d'équipements seulement)
function wkMarks(box) {
  if (box.dataset.overnight !== '1') return;
  for (const r of $$('.wk-r', box)) { const [a, b] = $$('input', r).map((i) => i.value); $('.wk-n', r).hidden = !(a && b && b !== '00:00' && hm(b) <= hm(a)); }
}
document.addEventListener('input', (e) => { const box = e.target.closest?.('.wk'); if (box) wkMarks(box); });
function wkRead(box) {
  const week = Array.from({ length: 7 }, () => []);
  for (const row of $$('.wk-row', box)) {
    if (!$('[data-wk-open]', row).checked) continue;
    week[Number(row.dataset.day)] = $$('.wk-r', row).map((r) => $$('input', r).map((i) => i.value));
  }
  return week;
}
// Valeur envoyée à la passerelle (qui valide : chevauchements, ordre, plage de nuit)
function wkValue(box) {
  return wkRead(box).map((r, d) => r.map(([a, b]) => {
    if (!a || !b) throw new Error(`${wkName(d)} : heures de début et de fin requises`);
    return [a, b === '00:00' ? '24:00' : b];
  }));
}
const wkClone = (w) => (w || []).map((r) => r.map((x) => [...x]));
function wkEdit(box, row, change, focus) {
  const week = wkRead(box), d = Number(row.dataset.day);
  if (change(week, d) === false) return;
  wkRender(box, week);
  const nr = $(`.wk-row[data-day="${d}"]`, box);
  (focus ? focus(nr) : $('[data-wk-open]', nr))?.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}
function onWkClick(t) {
  const box = t.closest('.wk'); if (!box) return false;
  const row = t.closest('.wk-row');
  const add = t.closest('[data-wk-add]');
  if (add && row) {
    wkEdit(box, row, (w, d) => {
      const r = w[d], last = r[r.length - 1], s = hm(last[0]), e = hm(last[1]);
      if (e <= s) { toast('La plage qui finit le lendemain doit rester la dernière de la journée'); return false; }
      const start = Math.min(e + 60, 1380);
      if (start <= e) { toast('Plus de place après la dernière plage'); return false; }
      r.push([wkHM(start), wkHM(Math.min(start + 120, 1439))]);
    }, (nr) => $$('.wk-r', nr).pop()?.querySelector('input'));
    return true;
  }
  const del = t.closest('[data-wk-del]');
  if (del && row) { wkEdit(box, row, (w, d) => { w[d].splice(Number(del.dataset.wkDel), 1); }); return true; }
  if (t.closest('[data-wk-copy]')) {
    const week = wkRead(box);
    for (const d of [2, 3, 4, 5]) week[d] = wkClone([week[1]])[0];
    wkRender(box, week); $('[data-wk-copy]', box)?.focus();
    box.dispatchEvent(new Event('input', { bubbles: true }));
    toast(week[1].length ? 'Horaires du lundi recopiés du mardi au vendredi' : 'Lundi fermé : mardi à vendredi fermés aussi');
    return true;
  }
  return false;
}
// Boutons de l'éditeur traités tout de suite (pas dans la chaîne asynchrone d'onClick : la ligne serait déjà redessinée)
document.addEventListener('click', (e) => onWkClick(e.target));
// Case « ouvert » : ouvre le jour avec les plages du jour ouvert précédent (sinon 08:00 – 17:30), ou le ferme
document.addEventListener('change', (e) => {
  const cb = e.target.closest('[data-wk-open]'); if (!cb) return;
  const box = cb.closest('.wk'), row = cb.closest('.wk-row');
  const before = wkRead(box);
  wkEdit(box, row, (w, d) => {
    if (!cb.checked) { w[d] = []; return; }
    const i = CAL_ORDER.indexOf(d);
    const prev = [...CAL_ORDER.slice(0, i)].reverse().map((x) => before[x]).find((r) => r.length);
    w[d] = prev ? wkClone([prev])[0] : [[...WK_DEFAULT]];
  });
});

// ---------- Paramètres du site : semaine type, jours fériés, périodes particulières ----------
const calYearNow = () => { const d = new Date(); return d.getMonth() >= 10 ? d.getFullYear() + 1 : d.getFullYear(); }; // nov.-déc. : l'année suivante
function plnFillSettings() {
  const c = lsCal();
  wkRender($('#set-week'), c?.week || Array.from({ length: 7 }, (_, d) => (S.cfg.occupancy.days.includes(d) ? [[S.cfg.occupancy.start, S.cfg.occupancy.end]] : [])));
  plnRenderCal();
}
function plnSetCal(v) {
  lsSetCal(v); // site réglé dans Paramètres du site (sites-locaux.js)
  PLN.sug = null;
  plnRenderCal(); renderSite(); lsRender();
  refresh(); // prochaines actions des équipements
}
async function plnSuggest(year) {
  if (PLN.sug && PLN.sugYear === year && PLN.sugSite === LS.site) return PLN.sug;
  try { PLN.sug = await api(lsQ(`/calendar/suggest?year=${year}`)); PLN.sugYear = year; PLN.sugSite = LS.site; } catch { PLN.sug = null; }
  return PLN.sug;
}
async function plnRenderCal() {
  const c = lsCal(); if (!c) return;
  const now = new Date().getFullYear(), today = calKey(Date.now());
  if (!PLN.year) PLN.year = calYearNow();
  const years = [...new Set([now, now + 1, now + 2, PLN.year, ...c.holidays.map((h) => Number(h.date.slice(0, 4)))])].filter((y) => y >= now - 1).sort();
  $('#cal-year').innerHTML = years.map((y) => `<option value="${y}"${y === PLN.year ? ' selected' : ''}>${y}</option>`).join('');
  const hol = c.holidays.filter((h) => h.date.startsWith(`${PLN.year}-`));
  $('#cal-holidays').innerHTML = hol.length ? hol.map((h) => `<li class="cal-it${h.date < today ? ' past' : ''}">
      <span class="cal-d num">${esc(calDate(h.date))}</span>
      <span class="grow"><b>${esc(h.name)}</b>${h.estimated ? '<span class="tag" title="Fête musulmane : la date dépend de l\'observation de la lune. Corrigez-la à l\'annonce officielle.">date estimée</span>' : ''}</span>
      <span class="tools tools-r">${h.estimated ? `<button type="button" class="btn-ghost sm" data-hol-fix="${esc(h.date)}">Corriger la date</button>` : ''}<button type="button" class="btn-ghost sm btn-danger" data-hol-del="${esc(h.date)}" data-confirm="Confirmer le retrait">Retirer</button></span>
    </li>`).join('') : `<li class="muted small">Aucun jour férié saisi pour ${PLN.year}.</li>`;
  const per = [...c.periods].sort((a, b) => a.from.localeCompare(b.from));
  $('#cal-periods').innerHTML = per.length ? per.map((p) => `<li class="cal-it${p.to < today ? ' past' : ''}">
      <span class="cal-d num">${p.from === p.to ? esc(calDate(p.from)) : `du ${esc(calDate(p.from, p.from.slice(0, 4) !== p.to.slice(0, 4)))}<br>au ${esc(calDate(p.to))}`}</span>
      <span class="grow"><b>${esc(p.name)}</b>${p.estimated ? '<span class="tag" title="Dates calculées d\'après le calendrier hégirien : à ajuster à l\'annonce officielle.">dates estimées</span>' : ''}${p.from <= today && today <= p.to ? '<span class="tag on">en cours</span>' : ''}<small class="muted">${esc(calDescribe(p.week))}</small></span>
      <span class="tools tools-r"><button type="button" class="btn-ghost sm" data-per-edit="${esc(p.id)}">${ic('edit')}Modifier</button><button type="button" class="btn-ghost sm btn-danger" data-per-del="${esc(p.id)}" data-confirm="Confirmer le retrait">Retirer</button></span>
    </li>`).join('') : '<li class="muted small">Aucune période particulière.</li>';
  const sen = $('[data-cal="senegal"]'), ram = $('[data-cal="ramadan"]');
  sen.lastChild.textContent = `Ajouter les jours fériés du Sénégal ${PLN.year}`;
  const year = PLN.year, sug = await plnSuggest(year);
  if (year !== PLN.year) return; // année changée entre-temps
  const missing = sug?.missing || [];
  sen.disabled = Boolean(sug) && !missing.length;
  $('#cal-sen-hint').textContent = !sug ? '' : missing.length
    ? `${missing.length} ${plural(missing.length, 'jour férié', 'jours fériés')} de ${year} à ajouter : ${missing.map((h) => `${h.name} (${calDate(h.date, false)}${h.estimated ? ', estimée' : ''})`).join(', ')}.`
    : `Tous les jours fériés du Sénégal ${year} sont saisis.`;
  const r = sug?.ramadan?.[0];
  const has = r && c.periods.some((p) => p.from <= r.to && r.from <= p.to);
  ram.hidden = !r || has;
  if (r) { ram.lastChild.textContent = `Ramadan ${year} (du ${calDate(r.from, false)} au ${calDate(r.to, false)}, dates estimées)`; ram.dataset.from = r.from; ram.dataset.to = r.to; }
}
function plnHolReset() {
  const f = $('#cal-hol-form'); f.reset(); PLN.replace = null;
  $('button.btn-primary', f).textContent = 'Ajouter'; $('#cal-hol-cancel').hidden = true;
}
$('#cal-year').addEventListener('change', (e) => { PLN.year = Number(e.target.value); plnRenderCal(); });
$('#cal-hol-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  let v = null;
  await submitIn(f, 'Enregistrement…', async () => {
    const name = f.name.value.trim(), date = f.date.value, rp = PLN.replace;
    // date déjà fériée (autre fête) : une seule entrée « A et B », comme deux fêtes le même jour
    const other = lsCal().holidays.find((h) => h.date === date && h.date !== rp?.date);
    const body = { date, name: other && !other.name.split(' et ').includes(name) ? `${other.name} et ${name}` : name };
    v = await post(lsQ('/calendar/holidays'), body);
    // correction : l'ancienne date garde les fêtes non déplacées (ex. Lundi de Pentecôte), sinon elle est retirée
    if (rp && rp.date !== date) v = rp.keep ? await post(lsQ('/calendar/holidays'), { date: rp.date, name: rp.keep }) : await del(lsQ(`/calendar/holidays/${enc(rp.date)}`));
    toast(rp ? `${name} : date corrigée (${calDate(date)})` : `Jour férié ajouté : ${name} (${calDate(date)})`);
    PLN.year = Number(date.slice(0, 4));
  });
  if (v) { plnHolReset(); plnSetCal(v); } // après submitIn, qui rétablit le texte du bouton
});
$('#cal-hol-cancel').addEventListener('click', plnHolReset);

// ---------- Période particulière (fenêtre) ----------
function openPeriod(id, preset) {
  const c = lsCal(), p = id ? c.periods.find((x) => x.id === id) : preset;
  if (id && !p) return;
  PLN.perFor = id || null; PLN.per = p || null;
  const f = $('#m-period'); f.reset();
  $('#m-period-t').textContent = id ? 'Modifier la période' : 'Période particulière';
  f.name.value = p?.name || ''; f.from.value = p?.from || ''; f.to.value = p?.to || '';
  wkRender($('#per-week'), wkClone(p?.week || c.week));
  $('#m-period-hint').textContent = p?.estimated
    ? "Dates estimées d'après le calendrier hégirien : à ajuster à l'annonce officielle. Réglez ci-dessous les horaires de la période (journée continue, fermeture avancée…)."
    : 'La période remplace la semaine type du premier au dernier jour inclus. Les jours fériés restent fermés.';
  openModal('period');
}
$('#m-period').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, id = PLN.perFor, p = PLN.per;
  submitIn(f, 'Enregistrement…', async () => {
    const body = { name: f.name.value.trim(), from: f.from.value, to: f.to.value, week: wkValue($('#per-week')),
      estimated: Boolean(p?.estimated) && f.from.value === p.from && f.to.value === p.to };
    const v = await post(lsQ(id ? `/calendar/periods/${enc(id)}` : '/calendar/periods'), body);
    closeModal(); toast(`${body.name} : période ${id ? 'modifiée' : 'ajoutée'}`);
    plnSetCal(v);
  });
});

// ---------- Planning d'un équipement (fenêtre) ----------
function openPlan(id) {
  const d = S.devices.find((x) => x.id === id); if (!d || !d.relay) return;
  PLN.devFor = id;
  const f = $('#m-plan'), p = d.planning || null; f.reset();
  $('#m-plan-sub').textContent = [d.name, d.typeLabel, d.room].filter(Boolean).join(' · ');
  $$('input[name=mode]', f).forEach((r) => (r.checked = r.value === (p?.mode || '')));
  f.offAfter.value = p?.mode === 'site' ? p.offAfter : 0;
  f.onSite.checked = p?.mode === 'site' && p.on;
  f.onBefore.value = p?.mode === 'site' && p.on ? p.onBefore : 15;
  wkRender($('#plan-week'), wkClone(p?.mode === 'custom' ? p.week : lsCal(lsOf(d))?.week || []));
  f.onCustom.checked = p?.mode === 'custom' ? p.on : true;
  f.holidaysNormal.checked = p?.mode === 'custom' && p.holidays === 'normal';
  $('#m-plan-daily').textContent = d.autoOffAt ? `L'arrêt quotidien de ${d.autoOffAt} (Programmer l'arrêt) reste en place en plus du planning.` : '';
  // Copie des arrêts dans le module : cochée d'office pour un module raccordé par Internet, choix gardé ensuite
  f.copyOffs.checked = d.copyOffs ?? Boolean(d.internet);
  const cs = $('#plan-copy-st'), st = copyState(d);
  cs.textContent = st.text; cs.classList.toggle('bad', st.bad);
  plnPaint(); openModal('plan');
  setTimeout(() => $('input[name=mode]:checked', f)?.focus(), 40);
}
function plnBody() {
  const f = $('#m-plan'), mode = $('input[name=mode]:checked', f)?.value || '';
  if (mode === 'site') return { mode, offAfter: Number(f.offAfter.value || 0), on: f.onSite.checked, onBefore: Number(f.onBefore.value || 0) };
  if (mode === 'custom') return { mode, week: wkValue($('#plan-week')), on: f.onCustom.checked, holidays: f.holidaysNormal.checked ? 'normal' : 'closed' };
  return null;
}
function plnPaint() {
  const f = $('#m-plan'), mode = $('input[name=mode]:checked', f)?.value || '';
  $('#plan-site').hidden = mode !== 'site'; $('#plan-custom').hidden = mode !== 'custom';
  const d = S.devices.find((x) => x.id === PLN.devFor);
  $('#plan-copy').hidden = !mode && !d?.autoOffAt && !d?.offsCopy?.count; // rien à copier ni à retirer
  f.onBefore.disabled = !f.onSite.checked; f.onBefore.closest('label').classList.toggle('dim', !f.onSite.checked);
  clearTimeout(PLN.prevT); PLN.prevT = setTimeout(plnPreview, 250);
}
async function plnPreview() {
  const d = S.devices.find((x) => x.id === PLN.devFor), box = $('#plan-prev'); if (!d) return;
  const seq = ++PLN.prevSeq;
  let body;
  try { body = plnBody(); } catch (err) { box.innerHTML = `<p class="pv-err">${esc(err.message)}</p>`; return; }
  try {
    const r = await post('/plannings/preview', { planning: body, autoOffAt: d.autoOffAt || null, site: lsOf(d) });
    if (seq !== PLN.prevSeq) return;
    box.innerHTML = `<div class="pv-h">Prochaines actions (7 jours)</div>${r.next.length
      ? `<ol class="pv-list">${r.next.map((a) => `<li><span class="num">${esc(calWhen(a.ts))}</span><b class="${a.on ? 'pv-on' : 'pv-off'}">${a.on ? 'Allumer' : 'Éteindre'}</b><small>${esc(a.label)}</small></li>`).join('')}</ol>`
      : `<p class="muted small">${body ? 'Aucune action dans les 7 prochains jours (jours fermés ou fériés).' : 'Aucune action programmée : la passerelle ne commande pas cet équipement selon les horaires.'}</p>`}`;
  } catch (err) { if (seq === PLN.prevSeq) box.innerHTML = `<p class="pv-err">${esc(err.message)}</p>`; }
}
$('#m-plan').addEventListener('input', plnPaint);
$('#m-plan').addEventListener('change', plnPaint);
$('#m-plan').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, id = PLN.devFor, d = S.devices.find((x) => x.id === id);
  submitIn(f, 'Enregistrement…', async () => {
    const planning = plnBody();
    await post(`/devices/${enc(id)}/planning`, { planning, copyOffs: f.copyOffs.checked });
    closeModal(); toast(planning ? `${d.name} : planning enregistré` : `${d.name} : planning retiré`);
    await refresh();
  });
});

// Arrêts copiés dans le module (lib/arrets-module.js) : phrase de la fenêtre Planning et morceau de la fiche
function copyState(d) {
  const c = d.offsCopy;
  if (!c) return { text: '', short: '', bad: false };
  const n = c.count, arr = `${n} arrêt${n > 1 ? 's' : ''}`;
  const clock = c.clock === false ? " Le module n'a pas l'heure : ses arrêts ne partiront pas sans la passerelle tant qu'il ne l'a pas reprise par Internet." : '';
  if (c.state === 'error' || c.state === 'full') return { text: `Copie dans le module impossible : ${c.error || 'erreur du module'}. Nouvel essai dans 10 min.${clock}`, short: 'copie dans le module impossible', bad: true };
  if (c.state === 'wait') return { text: `Copie en attente : module injoignable, elle se fera à son retour.${clock}`, short: 'copie dans le module en attente', bad: false };
  if (c.state === 'pending') return { text: `Copie dans le module en cours.${clock}`, short: 'copie dans le module en cours', bad: false };
  if (!c.on) return n ? { text: `${arr} encore dans le module, retirés à son retour.`, short: `${arr} à retirer du module`, bad: false } : { text: '', short: '', bad: false };
  if (!n) return { text: `Aucun arrêt dans les 7 prochains jours : rien dans le module.${clock}`, short: '', bad: Boolean(clock) };
  return { text: `Dans le module : ${c.text}.${clock}`, short: c.clock === false ? 'module sans heure' : `${arr} copié${n > 1 ? 's' : ''} dans le module`, bad: c.clock === false };
}
// Ligne « Planning » de la fiche d'un équipement (Domotique et énergie)
function planLine(d) {
  if (!d.relay) return '';
  const what = d.planning ? (d.planning.mode === 'site' ? 'Suit les horaires du site' : 'Horaires propres') : d.autoOffAt ? `Arrêt chaque jour à ${d.autoOffAt}` : 'Pas de planning';
  const next = d.nextAction ? ` · ${d.nextAction.on ? 'allumage' : 'arrêt'} ${calWhen(d.nextAction.ts)}` : '';
  const cs = copyState(d);
  const copy = cs.short ? ` · <span class="${cs.bad ? 'bad' : ''}"${cs.text ? ` title="${esc(cs.text)}"` : ''}>${esc(cs.short)}</span>` : '';
  return `<div class="dev-plan"${d.planningText ? ` title="${esc(d.planningText)}"` : ''}>${ic('cal')}<span>${esc(what + next)}${copy}</span></div>`;
}

// ---------- Clics (appelé par onClick d'admin.js) ----------
async function onPlnClick(t) {
  const pl = t.closest('[data-plan]'); if (pl) { openPlan(pl.dataset.plan); return true; }
  if (t.closest('[data-plan-timer]')) { const id = S.timerFor; closeModal(); openPlan(id); return true; }
  const cal = t.closest('[data-cal]');
  if (cal) {
    const k = cal.dataset.cal;
    if (k === 'period-new') openPeriod(null, null);
    if (k === 'ramadan') openPeriod(null, { name: `Ramadan ${PLN.year}`, from: cal.dataset.from, to: cal.dataset.to, week: wkClone(lsCal().week), estimated: true });
    if (k === 'senegal') {
      cal.disabled = true;
      try {
        const v = await post(lsQ('/calendar/holidays/senegal'), { year: PLN.year });
        toast(v.added.length ? `${v.added.length} ${plural(v.added.length, 'jour férié ajouté', 'jours fériés ajoutés')} pour ${PLN.year}${v.added.some((h) => h.estimated) ? ' : vérifiez les dates estimées à leur annonce' : ''}` : 'Rien à ajouter');
        plnSetCal(v);
      } catch (err) { toast(err.message); cal.disabled = false; }
    }
    return true;
  }
  const fix = t.closest('[data-hol-fix]');
  if (fix) {
    const h = lsCal().holidays.find((x) => x.date === fix.dataset.holFix); if (!h) return true;
    const f = $('#cal-hol-form'), parts = h.name.split(' et '), moving = parts.filter((n) => CAL_ISLAMIC.includes(n));
    const move = moving.length ? moving : parts;
    PLN.replace = { date: h.date, keep: parts.filter((n) => !move.includes(n)).join(' et ') };
    f.date.value = h.date; f.name.value = move.join(' et ');
    $('button.btn-primary', f).textContent = 'Enregistrer la date'; $('#cal-hol-cancel').hidden = false;
    f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); f.date.focus();
    return true;
  }
  const hd = t.closest('[data-hol-del]');
  if (hd) {
    if (!accArmed(hd)) return true;
    hd.disabled = true;
    try { const h = lsCal().holidays.find((x) => x.date === hd.dataset.holDel); plnSetCal(await del(lsQ(`/calendar/holidays/${enc(hd.dataset.holDel)}`))); toast(`Jour férié retiré : ${h?.name || ''}`); }
    catch (err) { toast(err.message); hd.disabled = false; }
    return true;
  }
  const pe = t.closest('[data-per-edit]'); if (pe) { openPeriod(pe.dataset.perEdit); return true; }
  const pd = t.closest('[data-per-del]');
  if (pd) {
    if (!accArmed(pd)) return true;
    pd.disabled = true;
    try { const p = lsCal().periods.find((x) => x.id === pd.dataset.perDel); plnSetCal(await del(lsQ(`/calendar/periods/${enc(pd.dataset.perDel)}`))); toast(`Période retirée : ${p?.name || ''}`); }
    catch (err) { toast(err.message); pd.disabled = false; }
    return true;
  }
  return false;
}
