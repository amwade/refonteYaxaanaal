// Yaxaanaal — back-office : sites de cette passerelle (lib/sites-locaux.js). Une passerelle peut suivre plusieurs lieux (un
// établissement et une maison), chacun avec son nom, ses horaires, son tarif du kWh et sa partie du bilan mensuel.
// Carte « Sites de cette passerelle » de Paramètres du site (choix du site réglé, ajout, retrait, rattachement des appareils)
// et champ « Site » des fenêtres d'ajout et de modification (masqué tant qu'il n'y a qu'un site).
// À ne pas confondre avec la page Sites (sites.js : console centrale, plusieurs passerelles).
// Chargé avant plannings.js et admin.js.
'use strict';

const LS = { site: 'principal', items: null, attachTo: null };
const lsSites = () => (S.cfg.sites?.length ? S.cfg.sites
  : [{ id: 'principal', name: S.cfg.siteName, main: true, calendar: S.cfg.calendar, tariffPerKwh: S.cfg.tariffPerKwh }]);
const lsMulti = () => lsSites().length > 1;
const lsSite = (id) => lsSites().find((x) => x.id === id) || lsSites()[0];
const lsName = (id) => lsSite(id).name;
const lsOf = (x) => lsSite(x?.site || 'principal').id; // site inconnu : le premier, comme le serveur
// En-tête : le nom du site, ou des sites
function lsLabel() {
  const l = lsSites();
  return l.length === 1 ? l[0].name : l.length === 2 ? `${l[0].name}, ${l[1].name}` : `${l[0].name} et ${l.length - 1} autres sites`;
}
// Calendrier d'un site (celui réglé dans Paramètres du site par défaut) ; chemin d'API avec ?site=
const lsCal = (id = LS.site) => (lsSite(id).main ? S.cfg.calendar : lsSite(id).calendar);
const lsQ = (path, id = LS.site) => (lsSite(id).main ? path : `${path}${path.includes('?') ? '&' : '?'}site=${enc(lsSite(id).id)}`);
// Calendrier modifié (réponse de /calendar) : rangé dans le bon site
function lsSetCal(v, id = LS.site) {
  const c = { week: v.week, holidays: v.holidays, periods: v.periods, weekText: v.weekText };
  const st = (S.cfg.sites || []).find((x) => x.id === lsSite(id).id);
  if (st) { st.calendar = c; if (v.today) st.today = v.today; }
  if (lsSite(id).main) { S.cfg.calendar = c; if (v.today) S.cfg.today = v.today; }
}
// Champ « site » d'une requête : seulement s'il est proposé (plusieurs sites)
const lsBody = (f) => (f.site && !f.site.disabled ? { site: f.site.value } : {});

// ---------- Carte « Sites de cette passerelle » ----------
async function lsLoad() {
  try {
    const r = await api('/local-sites');
    S.cfg.sites = r.sites; LS.items = r.items;
  } catch (e) { if (e.status !== 401) toast(e.message); }
  lsRender();
}
function lsRender() {
  if (!lsSites().some((x) => x.id === LS.site)) LS.site = 'principal';
  const count = (id) => (LS.items || []).filter((x) => x.site === id).length;
  const cur = S.cfg.currency || 'FCFA';
  $('#ls-list').innerHTML = lsSites().map((x) => {
    const n = count(x.id), on = x.id === LS.site;
    const meta = [LS.items && `${n} ${plural(n, 'appareil')}`, x.calendar?.weekText, x.tariffPerKwh != null ? `${nf(x.tariffPerKwh, 2)} ${cur}/kWh` : 'tarif non renseigné']
      .filter(Boolean).join(' · ');
    const rm = !x.main && can('admin') ? `<button type="button" class="btn-ghost sm btn-danger" data-ls-del="${esc(x.id)}" data-confirm="Confirmer le retrait"${n ? ` disabled title="Rattachez d'abord ses appareils à un autre site"` : ''}>Retirer</button>` : '';
    return `<li class="ls-it"><button type="button" class="ls-pick" data-ls-pick="${esc(x.id)}" aria-pressed="${on}">
        <span class="ls-dot" aria-hidden="true"></span><span class="grow"><b>${esc(x.name)}</b><small>${esc(meta)}</small></span></button>${rm}</li>`;
  }).join('');
  $('[data-ls="attach"]').hidden = !lsMulti();
  $('#ls-hint').hidden = lsMulti();
}
// Site réglé par le formulaire et la carte des jours fériés
function lsPick(id) {
  LS.site = lsSite(id).id;
  lsRender(); fillSettings();
}

// ---------- Ajouter un site ----------
function lsOpenAdd() {
  const f = $('#m-lsite'); f.reset();
  $('#m-lsite-same').textContent = `Mêmes horaires que ${lsSite('principal').name}`;
  f.tariffPerKwh.value = S.cfg.tariffPerKwh ?? '';
  const blds = new Map();
  for (const x of LS.items || []) {
    if (!x.building) continue;
    const k = x.building.toLocaleLowerCase('fr');
    if (!blds.has(k)) blds.set(k, { name: x.building, n: 0, sites: new Set() });
    const b = blds.get(k); b.n += 1; b.sites.add(lsName(x.site));
  }
  const list = [...blds.values()].sort((a, z) => a.name.localeCompare(z.name, 'fr', { numeric: true }));
  $('#m-lsite-blds').hidden = !list.length;
  $('#m-lsite-blds').innerHTML = `<legend>Bâtiments à rattacher à ce site (facultatif)</legend>${list.map((b) => `<label class="check"><input type="checkbox" name="bld" value="${esc(b.name)}"><span><b>${esc(b.name)}</b><small>${b.n} ${plural(b.n, 'appareil')} · aujourd'hui : ${esc([...b.sites].join(', '))}</small></span></label>`).join('')}`;
  openModal('lsite');
}
$('#m-lsite').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  submitIn(f, 'Ajout…', async () => {
    const t = f.tariffPerKwh.value.trim();
    const r = await post('/local-sites', { name: f.name.value.trim(), hours: f.hours.value, tariffPerKwh: t === '' ? null : Number(t),
      buildings: $$('input[name=bld]:checked', f).map((x) => x.value) });
    S.cfg.sites = r.sites; LS.items = r.items;
    closeModal();
    toast(`Site ${lsName(r.added)} ajouté${r.moved ? `, ${r.moved} ${plural(r.moved, 'appareil rattaché', 'appareils rattachés')}` : ''}`);
    lsPick(r.added); renderSite(); refresh(true);
  });
});

// ---------- Rattacher des appareils à un site ----------
function lsOpenAttach() {
  const f = $('#m-lsattach'); f.reset();
  f.site.innerHTML = lsSites().map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  f.site.value = LS.site;
  lsPaintAttach();
  openModal('lsattach');
}
function lsPaintAttach() {
  const f = $('#m-lsattach'), to = f.site.value, items = LS.items || [];
  const here = items.filter((x) => x.site === to).length;
  const place = (x) => [x.building, x.room].filter(Boolean).join(' › ');
  const groups = lsSites().filter((x) => x.id !== to).map((st) => ({ st, list: items.filter((x) => x.site === st.id) })).filter((g) => g.list.length);
  $('#m-lsattach-list').innerHTML = (groups.length ? groups.map((g) => `<fieldset class="ntf-mods ls-group"><legend>${esc(g.st.name)}</legend>${g.list.map((x) => `<label class="check"><input type="checkbox" name="id" value="${esc(x.id)}"><span><b>${esc(x.name)}</b><small>${esc([x.kindLabel, place(x)].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</fieldset>`).join('')
    : '<p class="muted small">Tous les appareils sont déjà sur ce site.</p>')
    + `<p class="hint">${here} ${plural(here, 'appareil')} déjà sur ${esc(lsName(to))}.</p>`;
}
$('#m-lsattach').addEventListener('change', (e) => { if (e.target.name === 'site') lsPaintAttach(); });
$('#m-lsattach').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, to = f.site.value, ids = $$('input[name=id]:checked', f).map((x) => x.value);
  submitIn(f, 'Enregistrement…', async () => {
    if (!ids.length) throw new Error('Cochez au moins un appareil');
    const r = await post(`/local-sites/${enc(to)}/attach`, { ids });
    S.cfg.sites = r.sites; LS.items = r.items;
    closeModal(); toast(`${r.moved} ${plural(r.moved, 'appareil rattaché', 'appareils rattachés')} à ${lsName(to)}`);
    lsRender(); refresh(true);
  });
});

// ---------- Champ « Site » des fenêtres (modules, capteurs, caméras, centrales, terminaux) ----------
// Appelé par openModal() : options à jour, masqué avec un seul site ; une fenêtre de modification pose data-value avant
function lsPrepare(form) {
  for (const sel of $$('[data-ls-select]', form)) {
    sel.innerHTML = lsSites().map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
    sel.disabled = !lsMulti(); sel.closest('label').hidden = !lsMulti();
    sel.value = sel.dataset.value ? lsSite(sel.dataset.value).id : lsGuess(form) || 'principal';
    delete sel.dataset.touched;
  }
}
// Fenêtre d'ajout : site du bâtiment saisi, s'il est déjà connu
function lsGuess(form) {
  const b = trimmed(form.building?.value).toLocaleLowerCase('fr');
  if (!b) return null;
  const known = [...S.devices, ...(SEN.list || [])].find((x) => trimmed(x.building).toLocaleLowerCase('fr') === b);
  return known ? lsOf(known) : null;
}
for (const sel of $$('[data-ls-select]')) {
  const form = sel.form;
  sel.addEventListener('change', () => (sel.dataset.touched = '1'));
  form.addEventListener('input', (e) => {
    if (e.target.name !== 'building' || sel.dataset.value || sel.dataset.touched || sel.disabled) return;
    const g = lsGuess(form); if (g) sel.value = g;
  });
}

// ---------- Clics (appelé par onClick d'admin.js) ----------
async function onLsClick(t) {
  const pk = t.closest('[data-ls-pick]'); if (pk) { lsPick(pk.dataset.lsPick); return true; }
  const k = t.closest('[data-ls]')?.dataset.ls;
  if (k === 'add') { lsOpenAdd(); return true; }
  if (k === 'attach') { lsOpenAttach(); return true; }
  const rm = t.closest('[data-ls-del]');
  if (rm) {
    if (!accArmed(rm)) return true;
    rm.disabled = true;
    const name = lsName(rm.dataset.lsDel);
    try {
      const r = await del(`/local-sites/${enc(rm.dataset.lsDel)}`);
      S.cfg.sites = r.sites; LS.items = r.items;
      toast(`Site ${name} retiré`); lsPick('principal'); renderSite();
    } catch (err) { toast(err.message); rm.disabled = false; }
    return true;
  }
  return false;
}
