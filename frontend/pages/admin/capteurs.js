// Yaxaanaal — back-office : capteurs Bluetooth relayés par les modules (recherche, ajout, fiche, retrait).
// Le capteur est d'abord associé au module depuis l'interface web du module ; la passerelle lit ensuite ses mesures par le
// module. Chargé avant admin.js : senRefresh() est appelé par refresh(), onSenClick() par la chaîne d'onClick.
'use strict';

const SEN = { list: [], key: '', found: null, busy: false, sel: null, editFor: null, err: null };
const senPlace = (s) => [s.building, s.room].filter(Boolean).join(' › ');
const senMatches = (s) => !S.search || `${s.name} ${s.building} ${s.room} ${s.kindLabel} ${s.module || ''}`.toLowerCase().includes(S.search);
// Force du signal reçu par le module (Bluetooth basse consommation)
const senSignal = (r) => (r == null ? null : `signal ${nf(r)} dBm (${r >= -70 ? 'bon' : r >= -85 ? 'moyen' : 'faible'})`);
const senLimits = (s) => {
  if (s.kind === 'motion' && s.values?.temperature == null) return null;
  if (s.tempMin == null && s.tempMax == null) return 'aucun seuil de température';
  return `alerte ${[s.tempMin != null && `sous ${senLim(s.tempMin)}`, s.tempMax != null && `au-dessus de ${senLim(s.tempMax)}`].filter(Boolean).join(' et ')}`;
};

async function senRefresh(force = false) {
  try { SEN.list = await api('/sensors'); SEN.err = null; } catch (e) { if (e.status === 401) return; SEN.err = e.message; }
  const key = SEN.list.map((s) => `${s.id}:${s.name}:${s.building}:${s.room}:${s.module}:${s.kind}`).join('|');
  if (force || key !== SEN.key) { SEN.key = key; senBuild(); fillPlaceLists(); }
  senUpdate();
}

function senBuild() {
  $('#sen-grid').innerHTML = SEN.list.map((s) => `
    <article class="card dev sen" id="sen-${esc(s.id)}">
      <div class="dev-h">
        <span class="dev-ic">${ic(senIcon(s))}</span>
        <div class="grow"><div class="dev-n">${esc(s.name)}</div><div class="dev-m">${esc([s.kindLabel, senPlace(s), s.module && `relayé par ${s.module}`].filter(Boolean).join(' · '))}</div></div>
      </div>
      <div class="dev-p"><div class="big num" data-f="v"></div><span class="state" data-f="st"></span></div>
      <div class="cam-info num" data-f="info"></div>
      <div class="sen-notes" data-f="note"></div>
      <div class="tools">
        <button type="button" class="btn-ghost sm" data-sen-edit="${esc(s.id)}" data-need="manage">${ic('edit')}Modifier<span class="sr"> ${esc(s.name)}</span></button>
        <span class="grow"></span>
        <button type="button" class="btn-ghost sm btn-danger" data-sen-del="${esc(s.id)}" data-need="admin" data-confirm="Confirmer le retrait">Retirer<span class="sr"> ${esc(s.name)}</span></button>
      </div>
    </article>`).join('') + `
    <button type="button" class="add-card" data-sen-add data-need="admin">
      <span class="dev-ic">${ic('plus')}</span><b>Ajouter un capteur</b>
      <span class="t">Température, humidité ou mouvement : capteur Bluetooth déjà associé à un module.</span>
    </button>`;
}

// Explication de ce qui ne va pas (le back-office peut nommer le module)
function senHelp(s) {
  const mod = s.module ? `le module ${s.module}` : 'le module';
  if (s.state === 'missing') return ['warn', `${cap1(mod)} ne relaie plus ce capteur. Associez-le de nouveau depuis l'interface web du module, ou retirez-le.`];
  if (s.state === 'removed') return ['warn', "Le module qui relayait ce capteur a été retiré de la plateforme. Associez le capteur à un autre module, retirez-le d'ici, puis ajoutez-le de nouveau."];
  if (s.state === 'module') return ['bad', `${cap1(mod)} est injoignable : les mesures ne sont plus lues.`];
  if (s.state === 'error') return ['bad', s.error || 'Lecture impossible'];
  if (s.state === 'silent') return ['warn', `Aucune mesure reçue depuis ${dur(s.silentMin)} au moins. Pile vide, ou capteur trop loin de ${mod}.`];
  return null;
}

function senUpdate() {
  $('#sen-empty').hidden = SEN.list.length > 0 || can('admin');
  $('#sen-err').hidden = !SEN.err;
  $('#sen-err').textContent = SEN.err ? `Capteurs : ${SEN.err}` : '';
  SEN.list.forEach((s) => {
    const el = $(`#sen-${CSS.escape(s.id)}`); if (!el) return;
    el.hidden = !senMatches(s);
    const v = s.values || {};
    let big = '–';
    if (s.kind === 'motion') big = v.illuminance != null ? `${nf(v.illuminance)}<small>lx</small>` : '–';
    else if (v.temperature != null) big = `${nf(v.temperature, 1)}<small>°C</small>${v.humidity != null ? `<span class="sen-2">${nf(v.humidity)}<small>%</small></span>` : ''}`;
    paintBox($('[data-f=v]', el), big);
    $('[data-f=v]', el).classList.toggle('stale', s.state !== 'ok'); // dernières valeurs connues, plus lues
    const [cls, txt] = senPill(s);
    const st = $('[data-f=st]', el);
    st.className = `state ${cls}`; st.textContent = txt;
    const info = [v.battery != null && `pile ${nf(v.battery)} %`, senSignal(s.rssi), s.heardAt && `dernière mesure ${senWhen(s.heardAt)}`, senLimits(s)];
    paintBox($('[data-f=info]', el), info.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(''));
    const notes = [];
    if (s.kind === 'motion' && s.motionAt) notes.push(['', 'motion', senMotion(s)]); // l'heure du mouvement ; l'état est déjà dans la pastille
    const h = senHelp(s);
    if (h) notes.push([h[0], 'warn', h[1]]);
    paintBox($('[data-f=note]', el), notes.map(([c, i, t]) => `<div class="dev-note ${c}">${ic(i)}<span>${esc(t)}</span></div>`).join(''));
  });
}

// ---------- Ajout : capteurs associés aux modules ----------
function senOpenAdd() {
  const f = $('#m-sensor');
  f.reset(); SEN.sel = null; SEN.found = null;
  openModal('sensor');
  senScan();
}
async function senScan() {
  SEN.busy = true; senPaintFound();
  try { SEN.found = await post('/sensors/discover'); } catch (e) { SEN.found = { error: e.message }; }
  SEN.busy = false;
  if (SEN.found.sensors && SEN.sel != null && !SEN.found.sensors[SEN.sel]) SEN.sel = null;
  senPaintFound();
}
function senFoundItem(c, i) {
  const sel = SEN.sel === i, usable = !c.known;
  const facts = [c.kindLabel, senValues(c), c.values.battery != null && `pile ${nf(c.values.battery)} %`, `relayé par ${c.module}`, senSignal(c.rssi),
    c.heardAt && `dernière mesure ${senWhen(c.heardAt)}`].filter(Boolean);
  return `<div class="scan-it${usable ? '' : ' off'}${sel ? ' sel' : ''}" data-sen-row="${i}">
    <span class="dev-ic">${ic(senIcon(c))}</span>
    <div class="grow">
      <div class="dev-n">${esc(c.name)}</div>
      <div class="dev-m num">${esc(facts.join(' · '))}</div>
      ${c.known ? `<div class="dev-note">${ic('ok')}<span>Déjà ajouté : ${esc(c.known)}</span></div>` : ''}
    </div>
    ${usable ? `<button type="button" class="btn-ghost sm" data-sen-pick="${i}" aria-pressed="${sel}">${sel ? `${ic('ok')}Choisi` : 'Choisir'}<span class="sr"> ${esc(c.name)}</span></button>` : ''}
  </div>`;
}
function senPaintFound() {
  const st = $('#sen-st'), list = $('#sen-list'), btn = $('#sen-scan');
  btn.disabled = SEN.busy;
  btn.textContent = SEN.busy ? 'Recherche…' : 'Rechercher de nouveau';
  if (SEN.busy) { st.textContent = 'Lecture des capteurs associés à chaque module…'; list.innerHTML = ''; return; }
  const r = SEN.found;
  if (!r) { st.textContent = ''; list.innerHTML = ''; return; }
  if (r.error) { st.textContent = r.error; list.innerHTML = ''; return; }
  const n = r.sensors.length, known = r.sensors.filter((c) => c.known).length;
  if (!r.modules) st.textContent = "Aucun module sur la plateforme : ajoutez d'abord le module qui relaie le capteur.";
  else if (!n) st.textContent = `Aucun capteur associé ${r.modules > 1 ? `aux ${nf(r.modules)} modules` : 'au module'} de la plateforme.`;
  else st.textContent = `${nf(n)} ${plural(n, 'capteur trouvé', 'capteurs trouvés')} sur ${nf(r.modules)} ${plural(r.modules, 'module')}${known ? `, dont ${nf(known)} déjà ${plural(known, 'ajouté', 'ajoutés')}` : ''}.`;
  const errs = r.errors.map((e) => `<div class="dev-note warn">${ic('warn')}<span>${esc(`${e.module} : ${e.error}`)}</span></div>`).join('');
  const hint = r.modules && !n ? "<p class=\"hint\">Associez le capteur au module depuis l'interface web du module (ajout d'un appareil Bluetooth, le capteur à moins de 10 m environ), puis relancez la recherche.</p>" : '';
  const focused = document.activeElement?.dataset?.senPick;
  list.innerHTML = r.sensors.map(senFoundItem).join('') + errs + hint;
  if (focused !== undefined) list.querySelector(`[data-sen-pick="${focused}"]`)?.focus();
}
function senPick(i) {
  const c = SEN.found?.sensors?.[i], f = $('#m-sensor');
  if (!c || c.known) return;
  const prev = SEN.found.sensors[SEN.sel];
  SEN.sel = i;
  // Nom proposé par le module ; lieu du module relais, le capteur est en général dans la même pièce
  if (!f.name.value.trim() || f.name.value === prev?.name) f.name.value = c.name;
  const relay = S.devices.find((d) => d.host === c.host);
  if (relay && !f.building.value.trim() && !f.room.value.trim()) { f.building.value = relay.building || ''; f.room.value = relay.room || ''; }
  senPaintFound();
  $('#sen-list').querySelector(`[data-sen-pick="${i}"]`)?.focus();
}

$('#m-sensor').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Ajout…', async () => {
    const c = SEN.found?.sensors?.[SEN.sel];
    if (!c) throw new Error('Choisissez un capteur dans la liste.');
    const s = await post('/sensors', { addr: c.addr, host: c.host, name: f.name.value, building: f.building.value, room: f.room.value, ...lsBody(f) });
    closeModal();
    toast(`${s.name} ajouté. Ses mesures sont lues toutes les ${nf(S.cfg.pollIntervalSeconds || 10)} s.`);
    await senRefresh(true);
  });
});

// ---------- Fiche : nom, lieu, seuils de température ----------
function senOpenEdit(id) {
  const s = SEN.list.find((x) => x.id === id); if (!s) return;
  const f = $('#m-senedit'), dec = (x) => (x == null ? '' : String(x).replace('.', ','));
  f.reset(); SEN.editFor = id;
  $('#m-senedit-sub').textContent = [s.kindLabel, s.module && `relayé par ${s.module}`].filter(Boolean).join(' · ');
  f.name.value = s.name; f.building.value = s.building; f.room.value = s.room;
  f.site.dataset.value = lsOf(s);
  $('#m-senedit-temp').hidden = s.kind === 'motion' && s.values?.temperature == null;
  f.tempMin.value = dec(s.tempMin); f.tempMax.value = dec(s.tempMax);
  openModal('senedit');
}
$('#m-senedit').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, id = SEN.editFor;
  submitIn(f, 'Enregistrement…', async () => {
    const body = { name: f.name.value, building: f.building.value, room: f.room.value, ...lsBody(f) };
    if (!$('#m-senedit-temp').hidden) { body.tempMin = f.tempMin.value.trim() || null; body.tempMax = f.tempMax.value.trim() || null; }
    const s = await post(`/sensors/${enc(id)}/settings`, body);
    closeModal();
    toast(`${s.name} enregistré`);
    await senRefresh(true);
  });
});

// ---------- Clics (appelé par onClick d'admin.js) ----------
async function onSenClick(t) {
  if (t.closest('[data-sen-add]')) { senOpenAdd(); return true; }
  if (t.closest('#sen-scan')) { senScan(); return true; }
  const pk = t.closest('[data-sen-pick]'); if (pk) { senPick(Number(pk.dataset.senPick)); return true; }
  const row = t.closest('[data-sen-row]'); if (row && !row.classList.contains('off')) { senPick(Number(row.dataset.senRow)); return true; }
  const ed = t.closest('[data-sen-edit]'); if (ed) { senOpenEdit(ed.dataset.senEdit); return true; }
  const rm = t.closest('[data-sen-del]');
  if (rm) {
    const s = SEN.list.find((x) => x.id === rm.dataset.senDel); if (!s || !accArmed(rm)) return true;
    try {
      await del(`/sensors/${enc(s.id)}`);
      toast(`${s.name} retiré. Il reste associé au module ; son historique reste sur le disque de la passerelle.`);
      await senRefresh(true);
    } catch (err) { toast(err.message); }
    return true;
  }
  return false;
}
