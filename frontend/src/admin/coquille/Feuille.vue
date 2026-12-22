<!-- Menu du téléphone : les pages absentes de la barre du bas, le site, le thème et le compte -->
<script setup>
import { S } from '../etat.js';
import { closeSheet, menu } from './chrome.js';

function clic(e) {
  if (e.target === e.currentTarget) { closeSheet(); return; } // clic sur le voile
  if (e.target.closest('[data-page-link], #to-front, [data-site-go]')) closeSheet(false);
}
// Focus gardé dans le menu ouvert
function tab(e) {
  const f = [...e.currentTarget.querySelectorAll('a[href], button:not([disabled])')].filter((x) => x.offsetParent);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
}
</script>

<template>
  <div class="mm-bg" id="mm" :hidden="!menu.feuille" @click="clic" @keydown.tab="tab">
    <section class="mm" role="dialog" aria-modal="true" aria-labelledby="mm-t">
      <div class="mm-h"><h2 id="mm-t">Menu</h2><button type="button" class="icon-btn mm-x" id="mm-close" aria-label="Fermer le menu" @click="closeSheet()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="slot" id="mm-site"></div>
      <nav class="mm-nav" aria-label="Autres pages du back-office">
      <div class="mm-g">Gestion</div>
      <a href="#sites" data-page-link="sites" data-mm="sites" :aria-current="S.page === 'sites' ? 'page' : undefined"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M5 21V8l5-3v16M10 21V3l9 4v14M14 9h2M14 13h2M14 17h2M7 12h1M7 16h1"/></svg><span>Sites</span></a>
      <a href="#scenarios" data-page-link="scenarios" data-mm="scenarios" :aria-current="S.page === 'scenarios' ? 'page' : undefined" data-need="manage"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="6" rx="1.5"/><rect x="14" y="15" width="7" height="6" rx="1.5"/><path d="M6.5 9v4a2 2 0 0 0 2 2H14"/></svg><span>Scénarios</span></a>
      <div class="mm-g" data-need="manage">Administration</div>
      <a href="#reports" data-page-link="reports" data-mm="reports" :aria-current="S.page === 'reports' ? 'page' : undefined" data-need="manage"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/></svg><span>Rapports et exports</span></a>
      <a href="#settings" data-page-link="settings" data-mm="settings" :aria-current="S.page === 'settings' ? 'page' : undefined" data-need="manage"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg><span>Paramètres du site</span></a>
      <a href="#notifications" data-page-link="notifications" data-mm="notifications" :aria-current="S.page === 'notifications' ? 'page' : undefined" data-need="admin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg><span>Envoi des alertes</span></a>
      <a href="#accounts" data-page-link="accounts" data-mm="accounts" :aria-current="S.page === 'accounts' ? 'page' : undefined" data-need="admin"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/></svg><span>Comptes</span></a>
      <a href="#backup" data-page-link="backup" data-mm="backup" :aria-current="S.page === 'backup' ? 'page' : undefined" data-need="admin"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="5" rx="1.5"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/></svg><span>Sauvegarde</span></a>
    </nav>
      <div class="mm-more"><div class="slot" id="mm-front"></div><div class="slot" id="mm-theme"></div></div>
      <div class="mm-foot"><div class="slot" id="mm-gw"></div><div class="slot" id="mm-me"></div></div>
    </section>
  </div>
</template>
