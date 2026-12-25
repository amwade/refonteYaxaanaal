'use strict';
// Routes HTTP : vérification des droits, lecture de la requête, réponse.
const { ShellyClient } = require('../adapter/shelly');
const { discoverModules } = require('../../recherche/adapter/decouverte-appareils');
const { checkPlanning, describePlanning } = require('../service/plannings');
const { COMP_LABEL } = require('../service/equipements');
const { IDLE_MIN } = require('../service/protection');
const { SUIVANT } = require('../../../core/controller/suivant');

// Nombre entier de min à max ; un booléen, un vide ou un texte qui n'est pas un nombre est refusé (null)
const whole = (v, min, max) => {
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const COVER_ACTIONS = { open: ['Cover.Open', 'ouverture'], close: ['Cover.Close', 'fermeture'], stop: ['Cover.Stop', 'arrêt'] };

exports.equipements = async (app, ctx) => {
  const { req, res, url, parts, sess, actor, M, full, deny, can, refuse } = ctx;
  if (parts[1] === 'devices') {
      const id = parts[2];
      if (!id && M === 'GET') return app.send(res, 200, [...app.devices.values()].map(full ? app.publicDevice : app.frontDevice));

      // POST /api/devices/discover { networks? } : modules du réseau (mDNS, puis adresse par adresse : GET /shelly), sans identifiants.
      // Le réseau de la passerelle est parcouru sauf si config.scanLocal vaut false.
      if (id === 'discover' && !parts[3] && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        let sweep;
        try { sweep = app.scanNetworks(await app.readBody(req), actor); } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        try { return app.send(res, 200, app.scanReply(await app.runDeviceScan(app.scanKey('modules', sweep), () => discoverModules({ isKnown: app.knownModule, sweep, local: app.config.scanLocal !== false }).then((x) => (app.lastScan.modules = x))))); }
        catch (e) { return app.send(res, 500, { error: `Recherche impossible : ${e.message}` }); }
      }

      if (!id && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        const b = await app.readBody(req);
        // Par Internet (lib/liens.js) : l'équipement est créé tout de suite, en attente du module ; l'adresse de
        // raccordement (avec son jeton) n'est rendue qu'ici, une seule fois.
        if (b.internet === true || b.internet === 'on') {
          const name = String(b.name || '').trim().slice(0, 80);
          if (!name) return app.send(res, 400, { error: 'Nom requis' });
          if (!app.httpsReady()) return app.send(res, 409, { error: "HTTPS indisponible : la liaison par Internet passe uniquement par HTTPS (Administration → Passerelles et intégrations → Accès à distance et HTTPS)" });
          if (app.config.links.length >= 1000) return app.send(res, 409, { error: 'Trop de modules raccordés par Internet sur cette passerelle (1 000 au plus)' });
          let site;
          try { site = app.localSites.check(b.site); } catch (e) { return app.send(res, 400, { error: e.message }); }
          const lk = app.liens.create();
          const added = app.addShellyChannels({ host: `lien:${lk.id}`, password: '', type: b.type, room: b.room, building: b.building, site }, name, [0], 1, actor);
          const d = app.devices.get(added[0]);
          app.pollDevice(d).catch(() => {});
          return app.send(res, 201, { ...app.publicDevice(d), added: [app.publicDevice(d)], ...app.linkInfo(req, lk.token, name) });
        }
        const via = b.via ? String(b.via) : '';
        if (via) {
          try { app.checkVia(via, 'Module'); } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        } else if (app.HOSTED) return app.send(res, 409, { error: "Sur un serveur en ligne, un module s'ajoute par un boîtier de site ou par Internet" });
        if (!b.host) return app.send(res, 400, { error: 'Adresse IP requise' });
        let site;
        try { site = app.localSites.check(b.site); } catch (e) { return app.send(res, 400, { error: e.message }); }
        const client = new ShellyClient({ host: b.host, password: b.password, via: via || undefined, needPassword: 'Ce module a un mot de passe : saisissez-le' });
        let info, raw;
        // GetDeviceInfo reste accessible sans mot de passe : on valide aussi GetStatus
        try { info = await client.getDeviceInfo(); raw = await client.getStatus(); } catch (e) {
          return app.send(res, 502, { error: `Connexion impossible : ${e.message.charAt(0).toLowerCase()}${e.message.slice(1).replace(/\.?$/, '.')}` });
        }
        // Une seule sorte de canal par module : relais d'abord, puis variateur, volet, et mesure seule
        const kind = ['switch', 'light', 'cover', 'pm1'].find((k) => app.compIds(raw, k).length);
        let chans = kind ? app.compIds(raw, kind) : [];
        if (!chans.length) {
          return app.send(res, 422, { error: "Ce module n'a ni relais, ni variateur, ni volet, ni mesure de puissance pris en charge (compteur triphasé ou capteur). Compteur général, triphasé ou monophasé : il s'ajoute dans Énergie → Compteur principal" });
        }
        if (b.switchId !== undefined && b.switchId !== null && b.switchId !== '') {
          const n = Number(b.switchId);
          if (!chans.includes(n)) return app.send(res, 400, { error: `Ce module n'a pas de ${COMP_LABEL[kind] || 'relais'} n° ${n + 1}` });
          chans = [n];
        }
        const fresh = chans.filter((n) => !app.sameShelly(b.host, n, via));
        if (!fresh.length) {
          return app.send(res, 409, { error: `Ce module est déjà enregistré${chans.length > 1 ? `, avec tous ses ${kind === 'light' ? 'variateurs' : kind === 'cover' ? 'volets' : 'relais'}` : ''} : ${app.sameShelly(b.host, chans[0], via).cfg.name}` });
        }
        // Un module de mesure peut déjà servir de compteur général ou de source solaire : son énergie serait comptée deux fois
        const metered = [...app.meters.list(), ...app.solar.list()].find((c) => c.host === b.host && (c.via || '') === via);
        if (metered) return app.send(res, 409, { error: `Ce module est déjà enregistré comme compteur : ${metered.name}` });
        const added = app.addShellyChannels({ host: b.host, password: b.password || '', type: b.type, room: b.room, building: b.building, site, meterOnly: kind === 'pm1', via, comp: COMP_LABEL[kind] ? kind : '' },
          String(b.name || info.name || info.id).trim(), fresh, chans.length, actor);
        await Promise.all(added.map((x) => app.pollDevice(app.devices.get(x))));
        const list = added.map((x) => app.publicDevice(app.devices.get(x)));
        return app.send(res, 201, { ...list[0], added: list });
      }

      const dev = app.devices.get(id);
      if (!dev) return app.send(res, 404, { error: 'Équipement inconnu' });
      if (!parts[3] && M === 'GET') return app.send(res, 200, full ? app.publicDevice(dev) : app.frontDevice(dev));
      if (parts[3] === 'history' && M === 'GET') {
        return app.send(res, 200, app.store.history(id, Date.now() - app.hoursParam(url) * 3600000));
      }
      // Tout le reste (retrait, exports, commandes, réglages) : back-office
      if (!sess) return deny();

      if (!parts[3] && M === 'DELETE') {
        if (!can('admin')) return refuse('admin');
        if (dev.cfg.restartAfterCut) await app.setRestartAfterCut(dev, false, actor).catch((e) => app.logEvent(id, 'error', `${dev.cfg.name} : démarrage du module non rétabli`, e.message, actor));
        // Arrêts copiés dans le module : retirés avec l'équipement (sinon le module continuerait d'éteindre seul chaque soir)
        const offsLeft = await app.moduleOffs.clear(dev).catch(() => dev.cfg.moduleJobs?.length || 0);
        if (offsLeft) app.logEvent(id, 'error', `${dev.cfg.name} : ${offsLeft} arrêt${offsLeft > 1 ? 's' : ''} resté${offsLeft > 1 ? 's' : ''} dans le module`, 'module injoignable : à retirer depuis l\'application du fabricant, ou en ajoutant de nouveau le module puis en décochant la copie des arrêts', actor);
        app.devices.delete(id);
        app.store.remove(id);
        app.config.devices = app.config.devices.filter((d) => d.id !== id);
        // Dernier équipement d'un module raccordé par Internet : le raccordement disparaît, son adresse ne marche plus
        if (app.isLink(dev.cfg.host) && !app.linkGroup(app.linkIdOf(dev.cfg.host)).length) app.liens.remove(app.linkIdOf(dev.cfg.host));
        app.saveConfig();
        app.logEvent(id, 'removed', `${dev.cfg.name} retiré de la plateforme`, '', actor);
        return app.send(res, 200, offsLeft ? { ok: true, offsLeft } : { ok: true });
      }
      // Anciens liens par équipement : même export que /api/export.xlsx|csv, limité à cet équipement
      if ((parts[3] === 'export.xlsx' || parts[3] === 'export.csv') && M === 'GET') {
        if (!can('manage')) return refuse('manage');
        const q = new URLSearchParams(url.searchParams); q.set('devices', id); q.delete('device');
        let p;
        try { p = app.exportParams(q); } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        if (parts[3] === 'export.csv') return app.send(res, 200, app.exportCsv(p), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${app.exportName(p, 'csv')}"`, ...app.NO_STORE });
        return app.send(res, 200, app.exportWorkbook(p), app.XLSX_MIME, { 'Content-Disposition': `attachment; filename="${app.exportName(p, 'xlsx')}"`, ...app.NO_STORE });
      }

      // POST /api/devices/:id/channels : ajoute les autres relais du même Shelly (2PM, Pro 4PM…)
      // POST /api/devices/:id/address { address } : le module a changé d'adresse (DHCP) ; tous ses canaux suivent
      if (parts[3] === 'address' && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        if (app.isLink(dev.cfg.host)) return app.send(res, 409, { error: "Module raccordé par Internet : il n'a pas d'adresse sur le réseau de la passerelle" });
        if (dev.cfg.via) return app.send(res, 409, { error: "Module joint par un boîtier : pour une nouvelle adresse, retirez-le puis ajoutez-le de nouveau" });
        const { address } = await app.readBody(req), mac = app.normMac(dev.info?.mac);
        try {
          if (mac.length !== 12) throw app.httpError(409, "Identité du module inconnue (il n'a pas répondu depuis le démarrage de la passerelle) : retirez-le puis ajoutez-le de nouveau.");
          const it = app.movedTarget('modules', String(address || ''), (x) => app.normMac(x.mac) === mac);
          const old = dev.cfg.host, group = [...app.devices.values()].filter((d) => d.cfg.host === old);
          if (it.address === old) throw app.httpError(409, 'Le module est déjà enregistré à cette adresse');
          if ([...app.devices.values()].some((d) => d.cfg.host === it.address)) throw app.httpError(409, 'Un autre module est déjà enregistré à cette adresse');
          for (const d of group) {
            d.cfg.host = it.address;
            d.client = app.deviceClient(d.cfg);
          }
          app.saveConfig();
          app.logEvent(dev.cfg.id, 'admin', `${group.map((d) => d.cfg.name).join(', ')} : nouvelle adresse du module`, `${old} → ${it.address}`, actor);
          for (const d of group) app.pollDevice(d).catch(() => {});
          return app.send(res, 200, { ok: true, address: it.address, devices: group.map((d) => d.cfg.id) });
        } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
      }
      // POST /api/devices/:id/password { password } : mot de passe d'un module déjà ajouté (défini après l'ajout, par l'outil
      // de raccordement ou dans le module). Vérifié auprès du module, un seul essai, avant d'être gardé ; jamais renvoyé.
      if (parts[3] === 'password' && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        if (app.isLink(dev.cfg.host)) return app.send(res, 409, { error: "Module raccordé par Internet : la plateforme n'a pas besoin de son mot de passe" });
        const { password } = await app.readBody(req);
        if (typeof password !== 'string' || !password || password.length > 64) return app.send(res, 400, { error: 'Saisissez le mot de passe du module (64 caractères au plus)' });
        const client = new ShellyClient({ host: dev.cfg.host, password, via: dev.cfg.via });
        try {
          const info = await client.getDeviceInfo();
          // Un autre module à cette adresse : rien ne lui est envoyé de plus
          if (dev.info?.mac && app.normMac(info.mac) !== app.normMac(dev.info.mac)) return app.send(res, 409, { error: "Un autre module répond à cette adresse : relancez la recherche dans « Ajouter un module »" });
          if (info.auth_en === false) return app.send(res, 409, { error: "Ce module n'a pas de mot de passe" });
          await client.getStatus();
        } catch (e) { return app.send(res, e.busy ? 429 : e.auth ? 400 : 502, { error: e.message }); } // jamais 401 : réservé à la session
        const group = [...app.devices.values()].filter((d) => app.hostKey(d.cfg) === app.hostKey(dev.cfg));
        for (const d of group) { d.cfg.password = password; d.client = app.deviceClient(d.cfg); }
        app.saveConfig();
        app.logEvent(dev.cfg.id, 'admin', `${group.map((d) => d.cfg.name).join(', ')} : mot de passe du module enregistré`, '', actor);
        await Promise.all(group.map((d) => app.pollDevice(d).catch(() => {})));
        return app.send(res, 200, app.publicDevice(dev));
      }
      // POST /api/devices/:id/link : nouvelle adresse de raccordement (module par Internet) ; l'ancienne cesse de marcher,
      // le module reste déconnecté jusqu'à ce que la nouvelle y soit écrite. Le jeton n'est rendu qu'ici.
      if (parts[3] === 'link' && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        if (!app.isLink(dev.cfg.host)) return app.send(res, 409, { error: "Ce module est sur le réseau de la passerelle : il n'a pas d'adresse de raccordement" });
        if (!app.httpsReady()) return app.send(res, 409, { error: 'HTTPS indisponible : la liaison par Internet passe uniquement par HTTPS' });
        const lid = app.linkIdOf(dev.cfg.host), token = app.liens.renew(lid);
        for (const d of app.linkGroup(lid)) d.info = null;
        app.logEvent(dev.cfg.id, 'admin', `${app.linkNames(lid)} : nouvelle adresse de raccordement`, "L'ancienne ne fonctionne plus ; le module se reconnectera quand la nouvelle y sera écrite", actor);
        return app.send(res, 200, app.linkInfo(req, token, dev.cfg.name));
      }
      if (parts[3] === 'channels' && M === 'POST') {
        if (!can('admin')) return refuse('admin');
        const fresh = (dev.channels || []).filter((n) => !app.sameShelly(dev.cfg.host, n, dev.cfg.via));
        if (!(app.hasRelay(dev) || dev.cfg.comp === 'cover') || !fresh.length) return app.send(res, 409, { error: dev.cfg.comp === 'cover' ? 'Tous les volets de ce module sont déjà sur la plateforme' : 'Tous les relais de ce module sont déjà sur la plateforme' });
        const base = dev.cfg.name.replace(/\s+(?:—\s+relais \d+|\((?:relais|variateur|volet) \d+\))$/, ''); // ancien nom « X — relais 1 » accepté
        const added = app.addShellyChannels({ host: dev.cfg.host, password: dev.cfg.password || '', type: dev.cfg.type, room: dev.cfg.room, building: dev.cfg.building, site: dev.cfg.site || null, via: dev.cfg.via, comp: dev.cfg.comp || '' }, base, fresh, dev.channels.length, actor);
        await Promise.all(added.map((x) => app.pollDevice(app.devices.get(x))));
        return app.send(res, 201, { added: added.map((x) => app.publicDevice(app.devices.get(x))) });
      }

      const noRelay = () => app.send(res, 409, { error: dev.cfg.comp === 'cover' ? `${dev.cfg.name} est un volet : il s'ouvre et se ferme, il ne peut être ni allumé, ni éteint, ni programmé`
        : `${dev.cfg.name} : ce module mesure sans relais, il ne peut pas être allumé ni éteint à distance` });
      const dimmer = dev.cfg.comp === 'light', protege = `${dev.cfg.name} est protégé contre les arrêts : ni planning, ni minuterie, ni délestage, ni redémarrage échelonné`;
      // Commande qui ne change pas l'état allumé ou éteint (intensité, volet). Un seul essai : une commande physique n'est jamais relancée. L'auteur est posé
      // avant l'appel comme pour un relais, puis retiré : il ne doit pas signer un changement fait plus tard à l'interrupteur mural.
      const command = async (method, params, kind, text) => {
        const before = dev.pendingBy, mine = { who: actor, origin: 'remote', at: Date.now() };
        dev.pendingBy = mine;
        try {
          await dev.client.call(method, { id: dev.cfg.switchId ?? 0, ...params });
          app.logEvent(id, kind, text, '', actor);
          await app.pollDevice(dev);
          return app.send(res, 200, app.publicDevice(dev));
        } catch (e) { return app.send(res, 502, { error: e.message }); }
        finally { if (dev.pendingBy === mine) dev.pendingBy = before || null; }
      };
      // POST /api/devices/:id/level { brightness: 1..100, code? } : intensité d'un variateur, allumé ou éteint
      if (parts[3] === 'level' && !parts[4] && M === 'POST') {
        if (!can('operate')) return refuse('operate');
        if (!dimmer) return app.send(res, 409, { error: `${dev.cfg.name} n'a pas de variateur : son intensité ne se règle pas` });
        const b = await app.readBody(req), brightness = whole(b.brightness, 1, 100);
        if (brightness === null) return app.send(res, 400, { error: 'Intensité invalide (1 à 100 %)' });
        const refus = app.checkControlCode(dev, b.code, actor);
        if (refus) return app.send(res, refus.status, refus.body);
        return command('Light.Set', { brightness }, 'level', `Intensité de ${dev.cfg.name} réglée à ${brightness} %`);
      }
      // POST /api/devices/:id/cover { action: open|close|stop } ou { position: 0..100 }, code? : volet
      if (parts[3] === 'cover' && !parts[4] && M === 'POST') {
        if (!can('operate')) return refuse('operate');
        if (dev.cfg.comp !== 'cover') return app.send(res, 409, { error: `${dev.cfg.name} n'est pas un volet` });
        const b = await app.readBody(req), byPosition = b.position !== undefined && b.action === undefined;
        const position = byPosition ? whole(b.position, 0, 100) : null, action = !byPosition && b.position === undefined && Object.hasOwn(COVER_ACTIONS, b.action) ? COVER_ACTIONS[b.action] : null;
        if (position === null && !action) return app.send(res, 400, { error: 'Commande de volet invalide : ouvrir, fermer, arrêter, ou une position de 0 à 100 %' });
        const refus = app.checkControlCode(dev, b.code, actor);
        if (refus) return app.send(res, refus.status, refus.body);
        if (action) return command(action[0], {}, 'cover', `${dev.cfg.name} : ${action[1]} du volet`);
        if (!dev.cover) return app.send(res, 502, { error: `${dev.cfg.name} : le module n'a pas encore répondu` });
        if (!dev.cover.canPosition) return app.send(res, 409, { error: `${dev.cfg.name} : volet non calibré, il s'ouvre et se ferme mais ne va pas à une position. Lancez la calibration depuis l'interface du module` });
        return command('Cover.GoToPosition', { pos: position }, 'cover', `${dev.cfg.name} : volet demandé à ${position} %`);
      }
      // POST /api/devices/:id/switch  { on: true|false }
      if (parts[3] === 'switch' && M === 'POST') {
        if (!app.hasRelay(dev)) return noRelay();
        const b = await app.readBody(req);
        const refus = app.checkControlCode(dev, b.code, actor); // code de commande de l'équipement, s'il en a un
        if (refus) return app.send(res, refus.status, refus.body);
        const garde = b.on === true ? null : app.checkGuard(dev, sess, b.confirm); // équipement protégé : compte autorisé et confirmation
        if (garde) return app.send(res, garde.status, garde.body);
        try {
          dev.pendingBy = { who: actor, origin: 'remote', at: Date.now() };
          if (typeof b.on === 'boolean') await dev.client.setSwitch(dev.cfg.switchId ?? 0, b.on);
          else await dev.client.toggle(dev.cfg.switchId ?? 0);
          await app.pollDevice(dev);
          return app.send(res, 200, app.publicDevice(dev));
        } catch (e) { return app.send(res, 502, { error: e.message }); }
      }

      // POST /api/devices/:id/timer { minutes }  -> arrêt après N minutes (minuterie native du Shelly)
      if (parts[3] === 'timer' && M === 'POST') {
        if (!app.hasRelay(dev)) return noRelay();
        const b = await app.readBody(req);
        const minutes = Number(b.minutes);
        if (!dev.status?.output) return app.send(res, 409, { error: "L'équipement est déjà éteint" });
        if (minutes > 0 && app.isGuarded(dev)) return app.send(res, 409, { error: protege, reason: 'guard' });
        try {
          const sid = dev.cfg.switchId ?? 0;
          const set = dimmer ? 'Light.Set' : 'Switch.Set';
          if (minutes > 0) await dev.client.call(set, { id: sid, on: true, toggle_after: Math.round(minutes * 60) });
          else await dev.client.call(set, { id: sid, on: true });
          // arrêt par cette minuterie compté dans les économies (pollDevice : source « timer »)
          dev.timerByPlatform = minutes > 0 ? { minutes, until: Date.now() + Math.round(minutes * 60) * 1000 } : null;
          app.logEvent(id, 'timer', minutes > 0 ? `Arrêt de ${dev.cfg.name} programmé dans ${minutes} min` : `Minuterie de ${dev.cfg.name} annulée`, '', actor);
          await app.pollDevice(dev);
          return app.send(res, 200, app.publicDevice(dev));
        } catch (e) { return app.send(res, 502, { error: e.message }); }
      }

      // POST /api/devices/:id/planning { planning: { mode: 'site'|'custom', … } | null } (lib/plannings.js)
      if (parts[3] === 'planning' && M === 'POST') {
        if (!can('manage')) return refuse('manage');
        const b = await app.readJson(req).catch(() => ({}));
        let planning;
        try { planning = checkPlanning(b.planning); } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        if (planning && !app.hasRelay(dev)) return noRelay();
        if (planning && app.isGuarded(dev)) return app.send(res, 409, { error: protege, reason: 'guard' });
        if (b.copyOffs && dimmer) return app.send(res, 409, { error: `${dev.cfg.name} est un variateur : la copie des arrêts dans le module n'est possible que pour un relais` });
        // copyOffs : copier aussi les arrêts dans le module (lib/arrets-module.js), choix de l'utilisateur pour cet équipement
        const copy = 'copyOffs' in b && app.hasRelay(dev) ? Boolean(b.copyOffs) : (dev.cfg.copyOffs ?? null);
        const planChanged = JSON.stringify(dev.cfg.planning || null) !== JSON.stringify(planning);
        const copyChanged = copy !== null && copy !== Boolean(dev.cfg.copyOffs);
        if (planChanged || copyChanged) {
          if (planChanged) { if (planning) { dev.cfg.planning = planning; app.plannings?.skipPast(dev.cfg); } else delete dev.cfg.planning; }
          if (copy !== null) dev.cfg.copyOffs = copy;
          const i = app.config.devices.findIndex((d) => d.id === id);
          app.config.devices[i] = dev.cfg;
          app.saveConfig();
          if (planChanged) app.logEvent(id, 'schedule', planning ? `Planning de ${dev.cfg.name} enregistré` : `Planning de ${dev.cfg.name} supprimé`, describePlanning(planning), actor);
          // module joignable : copie faite avant la réponse (8 s au plus par appel), sinon au retour du module
          await Promise.race([app.moduleOffs.kick(dev, actor), new Promise((r) => setTimeout(r, 6000))]);
        }
        return app.send(res, 200, app.publicDevice(dev));
      }

      // GET  /api/devices/:id/guard → { on, mine } ; administrateur : { …, allow, idleMin, accounts }. mine : ce compte peut l'éteindre.
      // POST /api/devices/:id/guard { on, allow: [comptes], idleMin } (administrateur) : protection contre les arrêts (protection.js)
      if (parts[3] === 'guard' && !parts[4]) {
        const vue = () => app.send(res, 200, { on: app.isGuarded(dev), mine: !app.isGuarded(dev) || app.mayCut(dev, sess), ...(can('admin') && { allow: dev.cfg.guard?.allow || [], idleMin: dev.cfg.guard?.idleMin ?? IDLE_MIN, accounts: app.auth.accounts.filter((a) => !a.support).map((a) => ({ username: a.username, name: a.name, roleLabel: app.auth.publicAccount(a).roleLabel })) }) }, 'application/json', app.NO_STORE);
        if (M === 'GET') return can('operate') ? vue() : refuse('operate');
        if (M === 'POST') {
          if (!can('admin')) return refuse('admin');
          const b = await app.readBody(req);
          if (typeof b.on !== 'boolean') return app.send(res, 400, { error: 'Choix manquant (on : true ou false)' });
          if (b.on && !app.hasRelay(dev)) return noRelay();
          try { if (b.on) app.guardDevice(dev, actor, b.allow ?? undefined, b.idleMin ?? undefined); else app.unguardDevice(dev, actor); } catch (e) { return app.send(res, e.status || 500, { error: e.message }); }
          return vue();
        }
      }

      // POST /api/devices/:id/settings { autoOffAt: "18:30"|null, name, room, building, type, onThresholdW, restartAfterCut }
      if (parts[3] === 'settings' && M === 'POST') {
        if (!can('manage')) return refuse('manage');
        const b = await app.readBody(req);
        if (app.isGuarded(dev) && (b.autoOffAt || b.shed || b.restartAfterCut)) return app.send(res, 409, { error: protege, reason: 'guard' });
        if ('restartAfterCut' in b && Boolean(b.restartAfterCut) !== Boolean(dev.cfg.restartAfterCut)) {
          if (b.restartAfterCut && !app.hasRelay(dev)) return noRelay();
          if (b.restartAfterCut && dimmer) return app.send(res, 409, { error: `${dev.cfg.name} est un variateur : le redémarrage échelonné n'est possible que pour un relais` });
          try { await app.setRestartAfterCut(dev, Boolean(b.restartAfterCut), actor); } catch (e) { return app.send(res, 502, { error: `${dev.cfg.name} : réglage du module impossible (${e.message})` }); }
        }
        if ('autoOffAt' in b) {
          if (b.autoOffAt && !app.hasRelay(dev)) return noRelay();
          if (b.autoOffAt && !app.HHMM.test(b.autoOffAt)) return app.send(res, 400, { error: 'Heure invalide (HH:MM)' });
          if ((dev.cfg.autoOffAt || null) !== (b.autoOffAt || null)) {
            app.logEvent(id, 'schedule', b.autoOffAt ? `Arrêt quotidien de ${dev.cfg.name} à ${b.autoOffAt}` : `Arrêt quotidien de ${dev.cfg.name} supprimé`, '', actor);
          }
          dev.cfg.autoOffAt = b.autoOffAt || null;
          if (dev.cfg.copyOffs) setImmediate(() => app.moduleOffs.kick(dev, actor));
        }
        if ('controlCode' in b) {
          if (!can('admin')) return refuse('admin');
          if (b.controlCode !== null && b.controlCode !== '' && !app.hasRelay(dev) && dev.cfg.comp !== 'cover') return noRelay();
          try { app.setControlCode(dev, b.controlCode === undefined ? null : b.controlCode, actor); } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        }
        if (typeof b.type === 'string' && b.type && !app.TYPE_LABEL[b.type]) return app.send(res, 400, { error: "Type d'équipement inconnu" });
        let site;
        if ('site' in b) { try { site = app.localSites.check(b.site); } catch (e) { return app.send(res, 400, { error: e.message }); } }
        if ('onThresholdW' in b && b.onThresholdW !== null && !(Number.isFinite(b.onThresholdW) && b.onThresholdW >= 0 && b.onThresholdW <= 5000)) {
          return app.send(res, 400, { error: 'Seuil de marche invalide (0 à 5 000 W)' });
        }
        if ('shed' in b) {
          if (b.shed && !app.hasRelay(dev)) return noRelay();
          try { b.shed = require('../service/delestage').checkShed(b.shed); } catch (e) { return app.send(res, e.status || 400, { error: e.message }); }
        }
        const before = JSON.stringify([dev.cfg.name, dev.cfg.room, dev.cfg.building, dev.cfg.type, dev.cfg.onThresholdW, dev.cfg.site, dev.cfg.shed]);
        if (site !== undefined) app.setSite(id, site);
        for (const k of ['name', 'type']) if (typeof b[k] === 'string' && b[k].trim()) dev.cfg[k] = b[k].trim().slice(0, 60);
        if (typeof b.room === 'string') dev.cfg.room = b.room.trim().slice(0, 60);
        if (typeof b.building === 'string') { if (b.building.trim()) dev.cfg.building = b.building.trim().slice(0, 60); else delete dev.cfg.building; }
        if ('onThresholdW' in b) { if (b.onThresholdW === null) delete dev.cfg.onThresholdW; else dev.cfg.onThresholdW = b.onThresholdW; }
        if ('shed' in b) { if (b.shed) dev.cfg.shed = b.shed; else delete dev.cfg.shed; }
        if (before !== JSON.stringify([dev.cfg.name, dev.cfg.room, dev.cfg.building, dev.cfg.type, dev.cfg.onThresholdW, dev.cfg.site, dev.cfg.shed])) {
          app.logEvent(id, 'settings', `${dev.cfg.name} : fiche modifiée`, [app.localSites.multi && app.localSites.name(app.localSites.of(dev.cfg)), app.TYPE_LABEL[dev.cfg.type], dev.cfg.building, dev.cfg.room].filter(Boolean).join(' · '), actor);
        }
        const i = app.config.devices.findIndex((d) => d.id === id);
        app.config.devices[i] = dev.cfg;
        app.saveConfig();
        return app.send(res, 200, app.publicDevice(dev));
      }
    }
  return SUIVANT;
};
