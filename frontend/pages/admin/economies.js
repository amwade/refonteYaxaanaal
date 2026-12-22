// Back-office : bilan et économies (page Rapports et exports) et chiffre « Économisé ce mois » de la vue d'ensemble.
// Chargé après common.js et avant admin.js (qui appelle loadSav, loadSavSummary et onSavClick).

const SAV = { v: null, month: '', site: '', sum: null, busy: false }; // site : '' = ensemble des sites (sites-locaux.js)

// Montant ou énergie, selon que le tarif est renseigné
const savMoney = (cost, wh, cur) => (cost != null ? `${nf(cost)} ${cur}` : `${kwh(wh)} kWh`);
const savPct = (p) => (p == null ? null : p > 0 ? `+${p} %` : p < 0 ? `−${-p} %` : '0 %');

async function loadSavSummary() {
  try { SAV.sum = await api('/savings/summary'); } catch { return; }
  if (typeof renderOverview === 'function') renderOverview();
}

async function loadSav(fresh = false) {
  if (SAV.busy) return;
  SAV.busy = true;
  try {
    if (SAV.site && !lsSites().some((x) => x.id === SAV.site)) SAV.site = '';
    const q = new URLSearchParams({ ...(SAV.month ? { month: SAV.month } : {}), ...(SAV.site ? { site: SAV.site } : {}) }).toString();
    SAV.v = await api(`/savings${q ? `?${q}` : ''}`);
    SAV.month = SAV.v.month;
    renderSav(fresh);
  } catch (err) {
    $('#sav-err').textContent = err.message; $('#sav-err').hidden = false;
  } finally { SAV.busy = false; }
}

function renderSav(fresh = false) {
  const v = SAV.v; if (!v) return;
  $('#sav-err').hidden = true;
  const sel = $('#sav-month');
  const opts = v.months.map((m) => `<option value="${esc(m.month)}"${m.month === v.month ? ' selected' : ''}>${esc(m.label)}</option>`).join('');
  if (fresh || sel.dataset.key !== opts) { sel.innerHTML = opts; sel.dataset.key = opts; }
  // plusieurs sites : bilan de l'ensemble ou d'un site
  const ss = $('#sav-site'), sopts = lsMulti() ? `<option value="">Ensemble des sites</option>${lsSites().map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}` : '';
  ss.hidden = !lsMulti();
  if (ss.dataset.key !== sopts) { ss.innerHTML = sopts; ss.dataset.key = sopts; }
  ss.value = SAV.site;
  const t = v.totals, cur = v.currency, money = t.cost != null;
  const share = t.wh > 0 ? (t.offWh / t.wh) * 100 : 0;
  const days = v.complete ? v.totalDays : v.elapsedDays;
  const stats = [
    ['Économisé', savMoney(t.savedCost, t.savedWh, cur), `${money ? `${kwh(t.savedWh)} kWh · ` : ''}${t.cuts} ${plural(t.cuts, 'coupure')}`, ''],
    ['Consommation', `${kwh(t.wh)} kWh`, money ? `≈ ${nf(t.cost)} ${cur}` : 'tarif non renseigné', ''],
    ['Hors horaires', `${kwh(t.offWh)} kWh`, `${nf(share, 1)} %${money ? ` · ${nf(t.offCost)} ${cur}` : ''}`, share >= 5 ? 'warn' : ''],
    ['Jours mesurés', `${v.measuredDays} / ${days}`, v.complete ? 'mois complet' : 'mois en cours', '']
  ];
  $('#sav-kpis').innerHTML = stats.map(([l, val, sub, cls]) => `<div><dt>${esc(l)}</dt><dd class="${cls}">${esc(val)}<small>${esc(sub)}</small></dd></div>`).join('');

  const notes = [];
  const p = v.previous;
  if (p) {
    const parts = [['consommation', p.whPct], ['hors horaires', p.offPct], ['économies', p.savedPct]].filter(([, x]) => x != null).map(([l, x]) => `${l} ${savPct(x)}`);
    if (parts.length) notes.push(`Par rapport à ${p.label} : ${parts.join(', ')}.`);
  }
  if (t.openCuts) notes.push(`${t.openCuts} ${plural(t.openCuts, 'coupure')} encore en cours de comptage.`);
  const noTariff = (v.sites || []).filter((x) => x.tariff == null).map((x) => x.name);
  if (!money) notes.push(noTariff.length ? `Renseignez le tarif du kWh de ${noTariff.join(', ')} dans Paramètres du site pour obtenir les montants de l'ensemble.` : 'Renseignez le tarif du kWh dans Paramètres du site pour obtenir les montants.');
  $('#sav-note').textContent = notes.join(' ');
  $('#sav-note').hidden = !notes.length;

  const origins = v.byOrigin.length ? `<ul class="sav-orig">${v.byOrigin.map((o) => `<li><span>${esc(o.label)}</span><b class="num">${esc(savMoney(o.savedCost, o.savedWh, cur))}</b><small>${o.cuts} ${plural(o.cuts, 'coupure')}</small></li>`).join('')}</ul>`
    : '<p class="muted small">Aucune coupure comptée ce mois-ci. Les économies viennent des scénarios, de l\'arrêt quotidien programmé, des minuteries et des coupures à distance faites hors horaires.</p>';
  const sites = v.sites ? `<div class="zone-wrap"><table class="zones acc-table sav-table">
    <thead><tr><th scope="col">Site</th><th scope="col" class="r">Consommation</th><th scope="col" class="r">Hors horaires</th><th scope="col" class="r">Économisé</th><th scope="col" class="r">Jours mesurés</th></tr></thead>
    <tbody>${v.sites.map((x) => `<tr><td>${esc(x.name)}<small>${esc(x.tariff != null ? `${nf(x.tariff, 2)} ${cur}/kWh` : 'tarif non renseigné')}</small></td>
      <td class="r num">${kwh(x.totals.wh)} kWh${x.totals.cost != null ? `<small>≈ ${nf(x.totals.cost)} ${esc(cur)}</small>` : ''}</td>
      <td class="r num${x.totals.offWh >= 1000 ? ' warn-t' : ''}">${kwh(x.totals.offWh)} kWh<small>${x.totals.wh > 0 ? `${nf((x.totals.offWh / x.totals.wh) * 100, 1)} %` : ''}</small></td>
      <td class="r num">${x.totals.savedWh > 0 ? esc(savMoney(x.totals.savedCost, x.totals.savedWh, cur)) : '–'}</td><td class="r num">${x.measuredDays}</td></tr>`).join('')}</tbody>
  </table></div>` : '';
  const devs = v.devices.filter((d) => d.wh > 0 || d.savedWh > 0);
  const devTable = devs.length ? `<div class="zone-wrap"><table class="zones acc-table sav-table">
    <thead><tr><th scope="col">Équipement</th><th scope="col" class="r">Consommation</th><th scope="col" class="r">Hors horaires</th><th scope="col" class="r">Économisé</th><th scope="col" class="r">Coupures</th></tr></thead>
    <tbody>${devs.map((d) => `<tr><td>${esc(d.name)}<small>${esc([v.sites && d.siteName, d.typeLabel, d.room, d.removed && 'retiré depuis'].filter(Boolean).join(' · '))}</small></td>
      <td class="r num">${kwh(d.wh)} kWh</td><td class="r num${d.offWh >= 1000 ? ' warn-t' : ''}">${kwh(d.offWh)} kWh</td>
      <td class="r num">${d.savedWh > 0 ? esc(savMoney(d.savedCost, d.savedWh, cur)) : '–'}</td><td class="r num">${d.cuts || '–'}</td></tr>`).join('')}</tbody>
  </table></div>` : '<p class="muted small">Pas encore de mesure ce mois-ci.</p>';
  const shown = v.cuts.slice(0, 10);
  const cutTable = shown.length ? `<div class="zone-wrap"><table class="zones acc-table sav-table">
    <thead><tr><th scope="col">Coupure</th><th scope="col">Équipement</th><th scope="col" class="r">Éteint hors horaires</th><th scope="col" class="r">Économisé</th></tr></thead>
    <tbody>${shown.map((c) => `<tr><td class="num">${esc(dayLabel(c.ts))}<small>${esc(c.label || c.originLabel)}</small></td>
      <td>${esc(c.name)}<small>${esc(`${nf(c.powerW)} W avant la coupure`)}</small></td>
      <td class="r num">${c.offMin ? esc(dur(c.offMin)) : '–'}<small>${esc(c.endLabel)}</small></td>
      <td class="r num">${esc(savMoney(c.savedCost, c.savedWh, cur))}</td></tr>`).join('')}</tbody>
  </table></div>${v.cuts.length > shown.length ? `<p class="hint">${v.cuts.length - shown.length} ${plural(v.cuts.length - shown.length, 'autre coupure', 'autres coupures')} dans le classeur.</p>` : ''}` : '';
  $('#sav-detail').innerHTML = `${sites ? `<h3>Par site</h3>${sites}` : ''}<h3>Économies par règle</h3>${origins}<h3>Par équipement</h3>${devTable}${cutTable ? `<h3>Dernières coupures comptées</h3>${cutTable}` : ''}`;

  const r = v.report;
  const last = r.last ? `Dernier envoi : ${esc(v.months.find((m) => m.month === r.last.month)?.label || r.last.month)}, ${esc(dayLabel(r.last.at))}`
    + (r.last.disabled ? ' (envoi des alertes désactivé)' : ` à ${r.last.sent} ${plural(r.last.sent, 'destinataire')}${r.last.failed ? `, ${r.last.failed} en échec` : ''}`) + '.' : '';
  $('#sav-auto').innerHTML = r.recipients
    ? `Envoi automatique du bilan du mois écoulé le 1<sup>er</sup> de chaque mois à 8 h, à ${r.recipients} ${plural(r.recipients, 'destinataire')} (Telegram, e-mail, avec le classeur). ${last}`
    : `Aucun destinataire ne reçoit le bilan : cochez « Bilan mensuel » sur un destinataire dans <a href="#notifications" data-page-link="notifications">Envoi des alertes</a>. ${last}`;
  $('#sav-send').disabled = !r.recipients;
  $('#sav-send').title = r.recipients ? '' : 'Aucun destinataire du bilan';
}

// Clics de la carte (renvoie vrai si traité)
async function onSavClick(t) {
  const dl = t.closest('#sav-dl');
  if (dl) {
    const label = dl.innerHTML;
    dl.disabled = true; dl.textContent = 'Préparation du fichier…';
    try { await download(`${API}/savings/report.xlsx?month=${encodeURIComponent(SAV.month)}`); }
    catch (err) { $('#sav-err').textContent = err.message; $('#sav-err').hidden = false; }
    finally { dl.disabled = false; dl.innerHTML = label; }
    return true;
  }
  const sd = t.closest('#sav-send');
  if (sd) {
    if (!accArmed(sd)) return true;
    sd.disabled = true; sd.textContent = 'Envoi…';
    try {
      const r = await post('/savings/report/send', { month: SAV.month });
      const l = r.last;
      toast(l.failed ? `Bilan envoyé à ${l.sent} ${plural(l.sent, 'destinataire')}, ${l.failed} en échec (voir Envoi des alertes)` : `Bilan envoyé à ${l.sent} ${plural(l.sent, 'destinataire')}`);
    } catch (err) { $('#sav-err').textContent = err.message; $('#sav-err').hidden = false; }
    finally { delete sd.dataset.armed; sd.classList.remove('armed'); sd.innerHTML = sd.dataset.label || sd.innerHTML; await loadSav(); }
    return true;
  }
  return false;
}
$('#sav-month').addEventListener('change', (e) => { SAV.month = e.target.value; loadSav(); });
$('#sav-site').addEventListener('change', (e) => { SAV.site = e.target.value; loadSav(); });
