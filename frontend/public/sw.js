// Yaxaanaal — service de l'application installée. Ne garde AUCUNE donnée du site ni page du back-office : seulement une page
// « passerelle injoignable » et ce qu'elle affiche, montrée quand la passerelle ne répond pas à l'ouverture d'une page.
'use strict';
const CACHE = 'yax-hors-ligne-3';
const FILES = ['/hors-ligne.html', '/style.css', '/theme.js', '/img/logo-160.png', '/img/logo-320.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Pages : toujours le réseau ; la page de secours seulement si la passerelle est injoignable. Le reste n'est pas intercepté.
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.mode !== 'navigate' || r.method !== 'GET') return;
  e.respondWith(fetch(r).catch(() => caches.match('/hors-ligne.html')));
});
