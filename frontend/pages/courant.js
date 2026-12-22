// Courant électrique : coupures, sous- et surtensions, redémarrage échelonné (données de GET /api/power, lib/courant.js).
// Partagé par la supervision (#dash-pw-card, #pw-full) et le back-office (#pw-full, #pw-restart). Aucun nom de personne.
const PW = { v: null, key: '', site: null }; // site : site affiché par la supervision (plusieurs sites sur la passerelle)
const PW_STATE = { normal: ['off', 'Normal'], dark: ['alarm', 'Modules injoignables'], low: ['alarm', 'Sous-tension'], high: ['alarm', 'Surtension'] };
const pwDur = (ms) => (ms < 60000 ? "moins d'1 min" : dur(ms / 60000));
const pwWhen = (ts) => {
  const d = new Date(ts);
  return d.toDateString() === new Date().toDateString() ? hhmm(ts) : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hhmm(ts)}`;
};
const pwNames = (list) => list.map((d) => d.name).join(', ');

// Titre et détail d'un événement du journal du courant
function pwEvent(e) {
  const span = e.startKnown ? `${hhmm(e.start)} → ${e.end ? hhmm(e.end) : 'en cours'}` : `passerelle arrêtée aussi, retour à ${hhmm(e.end)}`;
  const len = `${e.startKnown ? '' : 'au plus '}${pwDur(e.durationMs)}`;
  const n = e.devices.length;
  const restarts = (e.restarts || []).map((r) => `${r.name} ${r.result === 'planned' ? `: redémarrage prévu à ${hhmm(r.at)}` : `${r.label}${r.result === 'ok' && r.at ? ` à ${hhmm(r.at)}` : ''}`}`);
  if (e.kind === 'cut') return { warn: true, title: `${e.label} · ${len}`, detail: [span, `${n > 1 ? `les ${n} équipements` : pwNames(e.devices)}`, ...restarts] };
  if (e.kind === 'partial') return { warn: true, title: `${e.label} · ${len}`, detail: [span, pwNames(e.devices), ...restarts] };
  if (e.kind === 'reboot') return { warn: false, title: `${e.label} · ${pwNames(e.devices)}`, detail: [span, 'privé de courant ou redémarré seul', ...restarts] };
  if (e.kind === 'network') return { warn: false, title: `${e.label} · ${pwDur(e.durationMs)}`, detail: [span, "modules injoignables sans redémarrage : ce n'était pas une coupure de courant"] };
  const ext = e.kind === 'low' ? `${nf(e.minV)} V au plus bas` : `${nf(e.maxV)} V au plus haut`;
  return { warn: true, title: `${e.label} · ${ext}${e.open ? ' · en cours' : ''}`, detail: [e.open ? `depuis ${hhmm(e.start)}` : `${span} (${pwDur(e.durationMs)})`, `seuil ${nf(e.limit)} V`, pwNames(e.devices)] };
}
function pwEventsHtml(list, empty) {
  if (!list.length) return `<li class="muted small">${esc(empty)}</li>`;
  return list.map((e) => {
    const x = pwEvent(e);
    return `<li><time class="num" datetime="${new Date(e.start).toISOString()}" title="${new Date(e.start).toLocaleString('fr-FR')}">${dayLabel(e.start)}</time><div><span class="${x.warn ? 'warn-t' : ''}">${esc(x.title)}</span><small>${esc(x.detail.filter(Boolean).join(' · '))}</small></div></li>`;
  }).join('');
}
function pwMetrics(p) {
  const m = p.month, v = p.now;
  const range = v.modules > 1 && v.max - v.min >= 1 ? `${nf(v.min)} à ${nf(v.max)} V` : '';
  const cells = [
    ['Tension', v.voltage != null ? `${nf(v.voltage)}<small>V</small>` : '–', range || (v.modules ? `${v.modules} ${plural(v.modules, 'module')}` : 'aucune mesure')],
    ['Fréquence', v.freq != null ? `${nf(v.freq, 1)}<small>Hz</small>` : '–', ''],
    ['Coupures ce mois', nf(m.cuts), m.cuts ? `${m.unknownStart ? 'au plus ' : ''}${pwDur(m.cutMs)} au total` : 'aucune'],
    ['La plus longue', m.cuts ? pwDur(m.longestMs) : '–', m.partial ? `dont ${m.partial} ${plural(m.partial, 'partielle')}` : ''],
    ['Sous- et surtensions', nf(m.low + m.high), `seuils ${nf(p.limits.lowV)} et ${nf(p.limits.highV)} V`],
    ['Climatiseurs rallumés', nf(m.restarts), p.restart ? `${p.restart.enabled.length} ${plural(p.restart.enabled.length, 'équipement')} en redémarrage échelonné` : 'par la passerelle, ce mois']
  ];
  return cells.map(([k, val, sub]) => `<div class="metric"><span>${esc(k)}</span><b>${val}</b>${sub ? `<small class="muted small">${esc(sub)}</small>` : ''}</div>`).join('');
}

function renderPower(force = false) {
  const p = PW.v; if (!p) return;
  const key = JSON.stringify(p);
  if (!force && key === PW.key) return;
  PW.key = key;
  const [cls, label] = PW_STATE[p.state] || PW_STATE.normal;
  // Tableau de bord de la supervision : une ligne d'état et le nombre de coupures du mois
  const card = $('#dash-pw-card');
  if (card) {
    const v = p.now, volts = v.voltage != null ? `, ${nf(v.voltage)} V` : '';
    card.dataset.st = p.state === 'dark' ? 'bad' : p.state === 'normal' ? '' : 'warn';
    // sans tension relevée (aucun module joignable), rien ne permet de dire que le courant est stable
    $('#dash-pw').textContent = p.state === 'dark' ? `Tous les modules injoignables depuis ${hhmm(p.since)}`
      : p.state === 'low' ? `Tension trop basse${volts}` : p.state === 'high' ? `Tension trop haute${volts}`
      : v.voltage != null ? `Courant stable${volts}` : 'Tension non mesurée';
    const lastCut = p.events.find((e) => e.kind === 'cut' || e.kind === 'partial');
    $('#dash-power').textContent = p.state === 'dark' ? 'Coupure de courant ou panne du Wi-Fi.'
      : p.month.cuts ? `${nf(p.month.cuts)} ${plural(p.month.cuts, 'coupure')} ce mois${lastCut ? `, la dernière : ${pwWhen(lastCut.start)}` : ''}`
      : !v.modules ? 'Aucun module joignable pour relever la tension.' : 'Aucune coupure ce mois.';
  }
  // Page Domotique et énergie (supervision et back-office) : carte complète
  const full = $('#pw-full');
  if (full) {
    $('#pw-pill').className = `pill ${cls}`; $('#pw-pill').textContent = label;
    $('#pw-metrics').innerHTML = pwMetrics(p);
    $('#pw-events').innerHTML = pwEventsHtml(p.events, 'Aucune coupure ni tension anormale sur les 30 derniers jours.');
    $('#pw-sub').textContent = p.state === 'dark' ? `Tous les modules sont injoignables depuis ${hhmm(p.since)} : ${p.darkWhy || 'coupure de courant ou panne du Wi-Fi'}. La passerelle le dira au retour des modules.`
      : p.state === 'low' ? `Tension trop basse depuis ${hhmm(p.since)} : les climatiseurs et les moteurs chauffent.`
        : p.state === 'high' ? `Tension trop haute depuis ${hhmm(p.since)} : risque pour les équipements électroniques.`
          : 'Tension mesurée par les modules ; coupures repérées au redémarrage des modules.';
  }
  // Back-office : redémarrage échelonné
  const rs = $('#pw-restart');
  if (rs && p.restart) {
    const r = p.restart, lim = p.limits;
    const delay = lim.restartDelaySec >= 60 ? `${nf(lim.restartDelaySec / 60, lim.restartDelaySec % 60 ? 1 : 0)} min` : `${nf(lim.restartDelaySec)} s`;
    $('#pw-rs-how').textContent = `Au retour du courant, ces équipements restent éteints ; la passerelle rallume ceux qui marchaient avant la coupure, ${delay} après le retour puis un toutes les ${nf(lim.restartStepSec)} s, pendant les horaires d'occupation seulement. Cela évite le pic de démarrage simultané et protège les compresseurs.`;
    $('#pw-rs-list').innerHTML = r.enabled.length ? r.enabled.map((d) => `<span class="chip">${ic(d.type)}${esc(d.name)}</span>`).join('') : '<span class="muted small">Aucun équipement pour l’instant.</span>';
    $('#pw-rs-queue').innerHTML = r.queue.length ? `${ic('clock')}En attente : ${r.queue.map((q) => `${esc(q.name)} à ${hhmm(q.due)}`).join(', ')}` : '';
    $('#pw-rs-queue').hidden = !r.queue.length;
    const btn = $('#pw-rs-all');
    btn.hidden = !r.candidates.length;
    btn.dataset.ids = r.candidates.map((d) => d.id).join(',');
    btn.dataset.confirm = `Confirmer : régler ${r.candidates.length > 1 ? `les ${r.candidates.length} modules` : 'le module'}`;
    if (!btn.dataset.armed) btn.textContent = r.candidates.length > 1 ? `Activer pour les ${r.candidates.length} climatiseurs` : `Activer pour ${r.candidates[0]?.name || 'le climatiseur'}`;
  }
}
async function loadPower(force = false) {
  try { PW.v = await api(PW.site ? `/power?site=${encodeURIComponent(PW.site)}` : '/power'); renderPower(force); } catch { /* passerelle momentanément injoignable */ }
}
