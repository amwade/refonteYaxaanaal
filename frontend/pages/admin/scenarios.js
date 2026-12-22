// Yaxaanaal — back-office : scénarios entre modules (« quand … alors … »), exécutés par la passerelle.
// Chargé après common.js et admin/access.js, avant admin/admin.js (qui appelle loadScn, openScn et onScnClick).
'use strict';

const SCN = { v: null, key: '', edit: null };
const SCN_ALARM = new Set(['armed', 'disarmed', 'intrusion']);
const SCN_PHOTO = new Set(['armed', 'disarmed', 'intrusion', 'forced']);
const SCN_TIMED = new Set(['last-passage', 'offhours-on']);
const SCN_ICON = { armed: 'shield', disarmed: 'shield', intrusion: 'warn', forced: 'door', 'last-passage': 'door', 'offhours-on': 'clock' };
// Modèles proposés en tête de page (tout reste modifiable avant l'enregistrement)
const SCN_PRESETS = {
  armed: { name: 'Fermeture : alarme armée', when: { kind: 'armed', alarm: '', subsystem: 'all', mode: 'away' }, then: { switch: 'off', types: ['ac', 'light'] } },
  last: { name: 'Dernier départ', when: { kind: 'last-passage', minutes: 15 }, then: { switch: 'off', types: ['ac', 'light'] } },
  ac: { name: 'Climatiseur oublié', when: { kind: 'offhours-on', minutes: 15 }, then: { switch: 'off', types: ['ac'] } },
  intrusion: { name: 'Intrusion : lumière et images', when: { kind: 'intrusion', alarm: '', subsystem: '' }, then: { switch: 'on', types: ['light'], cameras: [] } },
  forced: { name: 'Porte forcée : images', when: { kind: 'forced' }, then: { switch: '', cameras: [] } }
};
const SCN_HINT = {
  armed: "Dès que la partition est armée : clavier, télécommande, badge, application ou back-office. « Toutes les partitions » : quand la dernière l'est.",
  disarmed: "Dès que la partition est désarmée. « Toutes les partitions » : quand la dernière l'est.",
  intrusion: 'Dès que la centrale passe en alarme.',
  forced: "Dès qu'un terminal signale une porte forcée.",
  'last-passage': "Hors horaires d'occupation, quand plus personne n'est passé depuis cette durée (passage accepté, bouton de sortie ou ouverture à distance). Les terminaux ne disent pas si l'on entre ou sort : une personne restée à l'intérieur peut rallumer à l'interrupteur mural.",
  'offhours-on': "Hors horaires d'occupation, chaque équipement coché qui consomme depuis cette durée est éteint. S'il est rallumé, il est de nouveau éteint après la même durée."
};

async function loadScn(force = false) {
  try { SCN.v = await api('/scenarios'); } catch (err) { if (force) toast(err.message); return; }
  renderScn(force);
}
function scnRow(sc) {
  const l = sc.last;
  const st = l ? [l.ok ? 'ok' : 'warn', `${l.ok ? 'Exécuté' : 'En partie en échec'} ${ntfWhen(l.at)} · ${l.reason} · ${l.result}`]
    : ['info', "Pas encore exécuté."];
  return `<div class="ntf-it${sc.enabled ? '' : ' off'}">
    <span class="dev-ic">${ic(SCN_ICON[sc.when.kind] || 'flow')}</span>
    <div class="grow">
      <div class="dev-n">${esc(sc.name)}${sc.enabled ? '' : '<span class="tag">suspendu</span>'}</div>
      <div class="dev-m">${esc(sc.summary)}</div>
      <div class="dev-note ${st[0] === 'info' ? '' : st[0]}">${ic(st[0])}<span>${esc(st[1])}</span></div>
    </div>
    <div class="ntf-a">
      <button type="button" class="btn-ghost sm" data-scn-run="${esc(sc.id)}" data-confirm="Confirmer l'exécution">${ic('play')}Exécuter</button>
      <button type="button" class="btn-ghost sm" data-scn-edit="${esc(sc.id)}">${ic('edit')}Modifier</button>
      <button type="button" class="btn-ghost sm" data-scn-toggle="${esc(sc.id)}">${sc.enabled ? 'Suspendre' : 'Reprendre'}</button>
      <button type="button" class="btn-ghost sm btn-danger" data-scn-del="${esc(sc.id)}" data-confirm="Confirmer le retrait">Retirer</button>
    </div>
  </div>`;
}
function renderScn(force = false) {
  const v = SCN.v; if (!v) return;
  const key = JSON.stringify(v.scenarios);
  if (key === SCN.key && !force) return; // pas de nouveau rendu : les boutons de confirmation restent armés
  SCN.key = key;
  $('#scn-list').innerHTML = v.scenarios.length ? v.scenarios.map(scnRow).join('')
    : '<p class="muted small">Aucun scénario. Partez d\'un modèle ci-dessus, ou « Ajouter un scénario ».</p>';
}

// ---------- Fenêtre « Ajouter un scénario » / « Modifier le scénario » ----------
function openScn(id, preset) {
  const v = SCN.v;
  if (!v) { loadScn(true).then(() => SCN.v && openScn(id, preset)); return; }
  const sc = id ? v.scenarios.find((x) => x.id === id) : SCN_PRESETS[preset] || null;
  const f = $('#m-scen'); f.reset();
  SCN.edit = id || null;
  $('#m-scen-t').textContent = id ? 'Modifier le scénario' : 'Ajouter un scénario';
  $('.btn-primary', f).textContent = id ? 'Enregistrer' : 'Ajouter';
  const o = v.options, w = sc?.when || { kind: 'armed', alarm: '', subsystem: '', mode: 'any' }, t = sc?.then || { switch: 'off', types: [], devices: [], cameras: [] };
  f.kind.innerHTML = Object.entries(o.kinds).map(([k, label]) => `<option value="${k}">${esc(label)}</option>`).join('');
  f.kind.value = w.kind;
  f.name.value = sc?.name || '';
  f.alarm.innerHTML = `<option value="">${o.alarms.length > 1 ? 'Toutes les centrales' : o.alarms.length ? esc(o.alarms[0].name) : 'Aucune centrale enregistrée'}</option>`
    + (o.alarms.length > 1 ? o.alarms.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('') : '');
  f.alarm.value = o.alarms.length > 1 ? w.alarm || '' : '';
  paintScnSubsystems(w.subsystem ?? '');
  f.mode.value = w.mode || 'any';
  f.minutes.value = w.minutes || 15;
  f.offHoursOnly.checked = Boolean(sc?.offHoursOnly);
  f.switch.value = t.switch || '';
  $('#scn-doors').innerHTML = '<legend>Terminaux (aucun coché : tous)</legend>' + (o.terminals.length
    ? o.terminals.map((x) => `<label><input type="checkbox" name="term" value="${esc(x.id)}"${(w.terminals || []).includes(x.id) ? ' checked' : ''}> ${esc(x.name)}</label>`).join('')
    : '<p class="hint">Aucun terminal de contrôle d\'accès enregistré : ce scénario ne se déclenchera pas tant qu\'il n\'y en a pas.</p>');
  const count = (k) => o.devices.filter((d) => d.type === k).length;
  const types = Object.keys(o.types).filter((k) => count(k) || (t.types || []).includes(k));
  $('#scn-types').innerHTML = '<legend>Par type (y compris ceux ajoutés plus tard)</legend>' + (types.length
    ? types.map((k) => `<label><input type="checkbox" name="type" value="${k}"${(t.types || []).includes(k) ? ' checked' : ''}> ${esc(o.types[k])} (${count(k)})</label>`).join('')
    : '<p class="hint">Aucun équipement à relais enregistré.</p>');
  $('#scn-devs').innerHTML = '<legend>Ou un par un</legend>' + o.devices.map((d) =>
    `<label><input type="checkbox" name="dev" value="${esc(d.id)}" data-type="${esc(d.type)}"${(t.devices || []).includes(d.id) ? ' checked' : ''}> ${esc(d.name)}${d.room ? `<span class="muted">· ${esc(d.room)}</span>` : ''}</label>`).join('');
  $('#scn-cams').innerHTML = '<legend>Envoyer l\'image de ces caméras</legend>' + (o.cameras.length
    ? o.cameras.map((c) => `<label><input type="checkbox" name="cam" value="${esc(c.id)}"${(t.cameras || []).includes(c.id) ? ' checked' : ''}${c.snapshot ? '' : ' disabled data-nosnap="1"'}> ${esc(c.name)}${c.room ? `<span class="muted">· ${esc(c.room)}</span>` : ''}${c.snapshot ? '' : '<span class="muted">(pas d\'image fixe)</span>'}</label>`).join('')
    : '<p class="hint">Aucune caméra enregistrée.</p>');
  paintScn();
  openModal('scen');
}
// Partitions de la centrale choisie (une seule centrale : la sienne)
function paintScnSubsystems(value) {
  const f = $('#m-scen'), o = SCN.v.options;
  const al = f.alarm.value ? o.alarms.find((a) => a.id === f.alarm.value) : o.alarms.length === 1 ? o.alarms[0] : null;
  const subs = al ? al.subsystems : [];
  f.subsystem.innerHTML = '<option value="">N\'importe quelle partition</option><option value="all">Toutes les partitions</option>'
    + subs.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  f.subsystem.value = [...f.subsystem.options].some((x) => x.value === String(value)) ? String(value) : '';
}
function paintScn() {
  const f = $('#m-scen'), k = f.kind.value, o = SCN.v.options, n = SCN.v.notify;
  const show = (sel, on) => { $(sel).hidden = !on; };
  show('#scn-alarm', SCN_ALARM.has(k));
  show('#scn-mode', k === 'armed');
  show('#scn-doors', k === 'forced' || k === 'last-passage');
  show('#scn-min', SCN_TIMED.has(k));
  show('#scn-off', !SCN_TIMED.has(k));
  $('#scn-min').firstChild.textContent = k === 'offhours-on' ? 'En marche depuis (minutes)' : 'Sans passage depuis (minutes)';
  const noAlarm = SCN_ALARM.has(k) && !o.alarms.length;
  $('#scn-when-hint').textContent = `${SCN_HINT[k] || ''}${noAlarm ? " Aucune centrale d'alarme enregistrée : ce scénario ne se déclenchera pas tant qu'il n'y en a pas." : ''}`;
  const watch = k === 'offhours-on', sw = watch ? 'off' : f.switch.value;
  show('#scn-sw', !watch);
  $('#scn-types legend').textContent = watch ? 'Équipements surveillés, par type (y compris ceux ajoutés plus tard)' : 'Par type (y compris ceux ajoutés plus tard)';
  show('#scn-types', Boolean(sw));
  show('#scn-devs', Boolean(sw) && o.devices.length > 0);
  // Un équipement déjà couvert par son type est coché d'office
  const types = new Set($$('input[name=type]:checked', f).map((x) => x.value));
  $$('input[name=dev]', f).forEach((x) => { const by = types.has(x.dataset.type); x.disabled = by; if (by) x.checked = true; else if (x.dataset.byType) x.checked = false; x.dataset.byType = by ? '1' : ''; });
  const photos = SCN_PHOTO.has(k);
  show('#scn-cams', photos);
  const picked = $$('input[name=cam]:checked', f).length;
  $$('input[name=cam]', f).forEach((x) => { if (!x.checked) x.disabled = picked >= o.maxCameras || Boolean(x.dataset.nosnap); });
  $('#scn-cams-hint').hidden = !photos;
  $('#scn-cams-hint').textContent = !photos ? '' : !n.enabled ? "L'envoi des alertes est désactivé : les images ne partiront pas (voir Envoi des alertes)."
    : !n.recipients ? 'Aucun destinataire des alertes : ajoutez-en un dans Envoi des alertes pour recevoir les images.'
      : `Images envoyées par Telegram ou e-mail aux destinataires des alertes ${k === 'forced' ? "du contrôle d'accès" : "de l'alarme"} (${o.maxCameras} caméras au plus).`;
}
$('#m-scen').addEventListener('change', (e) => {
  if (e.target.name === 'alarm') paintScnSubsystems($('#m-scen').subsystem.value);
  paintScn();
});
$('#m-scen').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Enregistrement…', async () => {
    const k = f.kind.value;
    const types = $$('input[name=type]:checked', f).map((x) => x.value);
    const body = {
      name: f.name.value.trim(), offHoursOnly: f.offHoursOnly.checked,
      when: { kind: k, alarm: f.alarm.value, subsystem: f.subsystem.value, mode: f.mode.value, minutes: f.minutes.value === '' ? '' : Number(f.minutes.value),
        terminals: $$('input[name=term]:checked', f).map((x) => x.value) },
      then: { switch: k === 'offhours-on' ? 'off' : f.switch.value, types,
        devices: $$('input[name=dev]:checked', f).filter((x) => !types.includes(x.dataset.type)).map((x) => x.value),
        cameras: $$('input[name=cam]:checked', f).map((x) => x.value) }
    };
    SCN.v = SCN.edit ? await post(`/scenarios/${enc(SCN.edit)}`, body) : await post('/scenarios', body);
    closeModal(); renderScn(true);
    toast(SCN.edit ? 'Scénario enregistré' : 'Scénario ajouté : « Exécuter » le lance une fois pour vérifier.');
  });
});

// Boutons de la liste et modèles
async function onScnClick(t) {
  const pr = t.closest('[data-scn-preset]'); if (pr) { openScn(null, pr.dataset.scnPreset); return true; }
  const ed = t.closest('[data-scn-edit]'); if (ed) { openScn(ed.dataset.scnEdit); return true; }
  const run = t.closest('[data-scn-run]');
  if (run) {
    const sc = SCN.v?.scenarios.find((x) => x.id === run.dataset.scnRun); if (!sc || !accArmed(run)) return true;
    run.disabled = true; run.lastChild.textContent = 'Exécution…';
    try {
      const r = await post(`/scenarios/${enc(sc.id)}/run`);
      SCN.v = r; toast(`${sc.name} : ${r.result.result}`);
    } catch (err) { toast(err.message); await loadScn(); }
    renderScn(true);
    return true;
  }
  const tg = t.closest('[data-scn-toggle]');
  if (tg) {
    const sc = SCN.v?.scenarios.find((x) => x.id === tg.dataset.scnToggle); if (!sc) return true;
    tg.disabled = true;
    try { SCN.v = await post(`/scenarios/${enc(sc.id)}`, { enabled: !sc.enabled }); renderScn(true); toast(sc.enabled ? `${sc.name} : suspendu` : `${sc.name} : repris`); }
    catch (err) { toast(err.message); tg.disabled = false; }
    return true;
  }
  const de = t.closest('[data-scn-del]');
  if (de) {
    const sc = SCN.v?.scenarios.find((x) => x.id === de.dataset.scnDel); if (!sc || !accArmed(de)) return true;
    try { SCN.v = await del(`/scenarios/${enc(sc.id)}`); renderScn(true); toast(`Scénario retiré : ${sc.name}`); } catch (err) { toast(err.message); }
    return true;
  }
  return false;
}
