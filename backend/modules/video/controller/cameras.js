'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { probeCamera, parseAddress, through } = require('../adapter/camera');
const { discoverCameras, parseNetworks } = require('../../recherche/adapter/decouverte-cameras');
const { SUIVANT } = require('../../../core/controller/suivant');

exports.cameras = async (app, ctx) => {
  const { req, res, parts, sess, ip, actor, M, full, deny, can, refuse } = ctx;
  // Vue d'une caméra : l'état seulement pour un compte limité depuis Internet (lib/acces-internet.js)
  const view = (c) => (app.internetLimited(sess, ip, 'video', app.localSites.of(c.cfg)) ? app.stateCamera(c) : full ? app.publicCamera(c) : app.frontCamera(c));
  if (parts[1] === 'cameras') {
      const id = parts[2];
      if (!id && M === 'GET') return app.send(res, 200, [...app.cameras.values()].map((c) => view(c)));

      // POST /api/cameras { host, username, password, name?, room?, rtspPort?, batch?, via? } : détection puis enregistrement
      // (back-office). via : boîtier de site par lequel joindre la caméra (obligatoire sur un serveur en ligne).
      // Échec : { error, reason: duplicate | auth | probe } ; « auth » = identifiants refusés (l'ajout groupé s'arrête alors).
      // batch: true (ajout groupé, une requête par caméra) : vidéo relancée une seule fois après le dernier ajout
      if (!id && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        const b = await app.readBody(req);
        const addr = parseAddress(b.host);
        if (!addr) return app.send(res, 400, { error: 'Adresse IP requise (ex. 10.10.130.20, ou 10.10.130.20:8000 si le port ONVIF est différent)' });
        const isRtsp = addr.scheme === 'rtsp';
        const username = String(b.username || '').trim() || 'admin';
        const password = String(b.password ?? '');
        let site;
        try { site = app.localSites.check(b.site); } catch (e) { return app.send(res, 400, { error: e.message }); }
        let via;
        try { via = app.checkVia(b.via, 'Vidéosurveillance'); } catch (e) { return app.send(res, e.status, { error: e.message }); }
        const dup = [...app.cameras.values()].find((c) => c.cfg.host === addr.host && (c.cfg.via || '') === via && (isRtsp || !addr.port || c.cfg.httpPort === addr.port));
        if (dup) return app.send(res, 409, { error: `Cette caméra est déjà enregistrée : ${dup.cfg.name}`, reason: 'duplicate' });
        let found;
        try {
          found = await through(via ? app.boitiers.route(via) : null, () => probeCamera({ host: addr.host, username, password,
            onvifPort: isRtsp ? null : addr.port, httpPort: isRtsp ? null : addr.port,
            rtspPort: Number(b.rtspPort) || (isRtsp ? addr.port : null) }));
        } catch (e) {
          // Inscrit au journal du back-office seulement (type « admin », jamais montré sur la supervision)
          app.logEvent('cameras', 'admin', `Ajout de la caméra ${addr.host} impossible`, e.message, actor);
          return app.send(res, 502, { error: e.message, reason: e.notAuthorized ? 'auth' : 'probe' });
        }
        const maker = [found.manufacturer, found.model].filter(Boolean).join(' ');
        const label = maker || (found.brandHint ? `chemin RTSP ${found.brandHint}` : 'marque inconnue');
        const name = String(b.name || '').trim().slice(0, 60) || maker || app.defaultCameraName(addr.host);
        const base = app.slugify(name, 'camera');
        let newId = base;
        for (let n = 2; app.cameras.has(newId) || app.devices.has(newId) || app.alarms.has(newId) || app.access.has(newId); n++) newId = `${base}-${n}`;
        const cfg = { id: newId, name, room: String(b.room || '').trim().slice(0, 60), ...(site ? { site } : {}), host: addr.host, ...(via ? { via } : {}), username, password, ...found, addedAt: Date.now() };
        app.config.cameras.push(cfg);
        app.saveConfig();
        app.registerCamera(cfg);
        const cam = app.cameras.get(newId);
        app.markCameraOnline(cam);
        app.logEvent(newId, 'added', `Caméra ${name} ajoutée à la plateforme`, `${label} · ${addr.host} · ${found.method === 'onvif' ? 'ONVIF' : 'RTSP'}`, actor);
        if (b.batch === true) app.syncVideoSoon(); else await app.syncVideo();
        return app.send(res, 201, app.publicCamera(cam));
      }

      // POST /api/cameras/discover { networks? } : caméras qui répondent sur le réseau local (ONVIF, Hikvision, Dahua, XMeye) et,
      // adresse par adresse, dans les autres réseaux de caméras (VLAN routés). Sans identifiants. `networks` (texte) remplace
      // les réseaux enregistrés (config.cameraNetworks) ; absent, ce sont eux qui sont analysés.
      if (id === 'discover' && !parts[3] && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        if (app.HOSTED) return app.send(res, 409, { error: 'La recherche des caméras n\'est pas disponible sur un serveur en ligne (vidéosurveillance : saisissez l\'adresse)' });
        const b = await app.readBody(req);
        let sweep;
        try {
          if (typeof b.networks === 'string') {
            sweep = parseNetworks(b.networks);
            const list = sweep.map((x) => x.text), before = (app.config.cameraNetworks || []).join(' ');
            if (list.join(' ') !== before) {
              app.config.cameraNetworks = list;
              app.saveConfig();
              app.logEvent('site', 'site', 'Réseaux des caméras modifiés', list.length ? list.join(', ') : 'aucun autre réseau', actor);
            }
          } else {
            try { sweep = parseNetworks((app.config.cameraNetworks || []).join(' ')); } catch { sweep = []; }
          }
        } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        const key = sweep.map((x) => x.text).join(' ');
        if (app.discovering && app.discoveringKey !== key) await app.discovering.catch(() => {});
        if (!app.discovering) {
          const isKnown = (ip, port) => {
            const c = [...app.cameras.values()].find((x) => !x.cfg.via && x.cfg.host === ip && (!port || port === 80 || !x.cfg.httpPort || [x.cfg.httpPort, x.cfg.onvifPort].includes(port)));
            return c && { id: c.cfg.id, name: c.cfg.name };
          };
          app.discoveringKey = key;
          app.discovering = discoverCameras({ isKnown, sweep }).finally(() => { app.discovering = null; });
        }
        try {
          const found = await app.discovering, refused = app.recentCameraRefusals();
          const list = found.cameras.map((c) => (refused.has(c.ip) ? { ...c, refusedAt: refused.get(c.ip) } : c));
          return app.send(res, 200, { ...found, cameras: list, savedNetworks: (app.config.cameraNetworks || []).join(', ') });
        }
        catch (e) { return app.send(res, 500, { error: `Recherche impossible : ${e.message}` }); }
      }

      const cam = app.cameras.get(id);
      if (!cam) return app.send(res, 404, { error: 'Caméra inconnue' });
      if (!parts[3] && M === 'GET') return app.send(res, 200, view(cam));
      if (!parts[3] && M === 'DELETE') {
        if (!can('admin')) return refuse('admin');
        app.cameras.delete(id);
        app.config.cameras = app.config.cameras.filter((c) => c.id !== id);
        delete app.config.detection.cameras[id];
        app.saveConfig();
        app.logEvent(id, 'removed', `Caméra ${cam.cfg.name} retirée de la plateforme`, '', actor);
        app.syncVideo();
        return app.send(res, 200, { ok: true });
      }
      // POST /api/cameras/:id/settings { name, room } : renommer, changer d'emplacement (back-office)
      if (parts[3] === 'settings' && !parts[4] && M === 'POST') {
        if (!can('manage')) return refuse('manage');
        const b = await app.readBody(req);
        let site;
        if ('site' in b) { try { site = app.localSites.check(b.site); } catch (e) { return app.send(res, 400, { error: e.message }); } }
        const before = JSON.stringify([cam.cfg.name, cam.cfg.room, cam.cfg.site]);
        if (site !== undefined) app.setSite(id, site);
        if (typeof b.name === 'string' && b.name.trim()) cam.cfg.name = b.name.trim().slice(0, 60);
        if (typeof b.room === 'string') cam.cfg.room = b.room.trim().slice(0, 60);
        if (before !== JSON.stringify([cam.cfg.name, cam.cfg.room, cam.cfg.site])) {
          app.logEvent(id, 'settings', `${cam.cfg.name} : fiche modifiée`, [app.localSites.multi && app.localSites.name(app.localSites.of(cam.cfg)), cam.cfg.room].filter(Boolean).join(' · '), actor);
          app.saveConfig();
        }
        return app.send(res, 200, app.publicCamera(cam));
      }
      // Commandes (back-office) : POST /controls (nouvelle détection, administrateur) · POST /ptz { pan, tilt, zoom } de -1 à 1,
      // zéros = arrêt ; à redire tant que le bouton est tenu, sinon la caméra est arrêtée · GET /presets · POST /presets { name }
      // · POST /presets/:n/goto · DELETE /presets/:n
      if (parts[3] === 'controls' && !parts[4] && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        try { await app.detectCameraControls(cam, true); } catch (e) { return app.send(res, e.paused ? 423 : 502, { error: e.message }); }
        return app.send(res, 200, app.publicCamera(cam));
      }
      if (parts[3] === 'ptz' && !parts[4] && M === 'POST') {
        if (!can('operate')) return refuse('operate');
        const b = await app.readBody(req);
        try { await app.cameraMove(cam, b, actor); return app.send(res, 200, { ok: true }); }
        catch (e) { return app.send(res, e.status || (e.paused ? 423 : 502), { error: e.message }); }
      }
      if (parts[3] === 'presets') {
        if (!sess) return deny();
        const pid = parts[4] !== undefined ? decodeURIComponent(parts[4]) : null;
        try {
          if (pid === null && M === 'GET') return app.send(res, 200, await app.cameraPresets(cam), 'application/json', app.NO_STORE);
          if (pid === null && M === 'POST') {
            if (!can('manage')) return refuse('manage');
            return app.send(res, 201, await app.cameraSavePreset(cam, (await app.readBody(req)).name, actor));
          }
          if (pid !== null && parts[5] === 'goto' && M === 'POST') {
            if (!can('operate')) return refuse('operate');
            await app.cameraGoto(cam, pid, actor);
            return app.send(res, 200, { ok: true });
          }
          if (pid !== null && !parts[5] && M === 'DELETE') {
            if (!can('manage')) return refuse('manage');
            return app.send(res, 200, await app.cameraRemovePreset(cam, pid, actor));
          }
        } catch (e) { return app.send(res, e.status || (e.paused ? 423 : 502), { error: e.message }); }
        return app.send(res, 404, { error: 'Route inconnue' });
      }
      // Réglages d'image, gestionnaire de site. GET /api/cameras/:id/image · POST { brightness?, contrast?, saturation?,
      // sharpness?, irCut? } · POST /image/restore : remet les valeurs relevées avant le premier changement fait ici
      if (parts[3] === 'image') {
        if (!sess) return deny();
        if (!can('manage')) return refuse('manage');
        const restore = parts[4] === 'restore' && M === 'POST';
        if (!restore && (parts[4] || (M !== 'GET' && M !== 'POST'))) return app.send(res, 404, { error: 'Route inconnue' });
        const b = M === 'POST' && !restore ? await app.readBody(req) : {};
        try { return app.send(res, 200, await app.cameraImage(cam, { change: M === 'POST' && !restore ? b : null, restore, actor }), 'application/json', app.NO_STORE); }
        catch (e) { return app.send(res, e.status || (e.sansOnvif ? 409 : e.paused ? 423 : 502), { error: e.message }); }
      }
      // POST /api/cameras/:id/relays : rechercher les sorties · /relays/:jeton { active } : commander une sortie (back-office)
      if (parts[3] === 'relays' && M === 'POST') {
        if (!sess) return deny();
        if (!parts[4]) {
          if (!can('admin')) return refuse('admin'); // nouvelle détection des sorties : réglage du module
          try { await app.detectCameraRelays(cam, true); } catch (e) { return app.send(res, e.paused ? 423 : 502, { error: e.message }); }
          return app.send(res, 200, app.publicCamera(cam));
        }
        const token = decodeURIComponent(parts[4]);
        const i = (cam.cfg.relays || []).findIndex((r) => r.token === token);
        if (i < 0) return app.send(res, 404, { error: 'Sortie inconnue' });
        const r = cam.cfg.relays[i], label = r.name || `Sortie ${i + 1}`;
        const b = await app.readBody(req);
        if (typeof b.active !== 'boolean') return app.send(res, 400, { error: 'État demandé manquant (active : true ou false)' });
        try { await cam.client.setRelay(r.token, b.active); } catch (e) {
          app.logEvent(id, 'error', `Caméra ${cam.cfg.name} · ${label} : commande refusée`, e.message, actor);
          return app.send(res, e.paused ? 423 : 502, { error: e.message });
        }
        const pulse = r.mode === 'Monostable' && b.active;
        cam.relayState.set(r.token, { active: b.active, at: Date.now() });
        if (pulse) setTimeout(() => { if (cam.relayState.get(r.token)?.active) cam.relayState.set(r.token, { active: false, at: Date.now() }); }, Math.max(1, r.delay || 1) * 1000);
        app.logEvent(id, 'output', `Caméra ${cam.cfg.name} · ${label} ${b.active ? 'activée' : 'désactivée'}`, pulse ? `impulsion de ${app.nfr(r.delay || 1)} s` : '', actor);
        return app.send(res, 200, app.publicCamera(cam));
      }
      // GET /api/cameras/:id/snapshot : dernière image de la caméra (JPEG ou PNG), relayée par la passerelle
      if (parts[3] === 'snapshot' && M === 'GET') {
        try {
          const img = await app.cameraSnapshot(cam);
          return app.send(res, 200, img.buffer, img.type, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        } catch (e) { return app.send(res, 502, { error: e.message }); }
      }
      return app.send(res, 404, { error: 'Route inconnue' });
    }
  return SUIVANT;
};
