// Yaxaanaal — page d'installation du certificat de l'autorité locale (/certificat), libre, en HTTP comme en HTTPS
'use strict';
const $ = (s) => document.querySelector(s);
(async () => {
  let v = null;
  try { v = await (await fetch('/certificat/info.json', { cache: 'no-store' })).json(); } catch { /* passerelle injoignable */ }
  if (!v) { $('#cert-sub').textContent = 'Passerelle injoignable.'; return; }
  const https = location.protocol === 'https:';
  $('#cert-sub').textContent = https ? 'Vous êtes connecté en HTTPS.' : 'Vous êtes connecté en HTTP : les échanges ne sont pas chiffrés.';
  if (!v.enabled) { $('#cert-off').hidden = false; return; }
  if (v.mode === 'custom') $('#cert-custom').hidden = false;
  else if (v.ca) {
    $('#cert-ok').hidden = false;
    $('#cert-name').textContent = v.ca.name;
    $('#cert-until').textContent = new Date(v.ca.validTo).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    $('#cert-fp').textContent = v.ca.fingerprint;
  }
  const open = $('#cert-open');
  open.href = `https://${location.hostname.includes(':') ? `[${location.hostname}]` : location.hostname}:${v.port}/`;
  open.textContent = https ? 'Ouvrir Yaxaanaal' : `Ouvrir Yaxaanaal en HTTPS (port ${v.port})`;
  open.hidden = false;
  $('#cert-app').hidden = false;
})();
