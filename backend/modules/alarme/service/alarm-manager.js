// Centrales d'alarme côté passerelle : enregistrement, sondage, journal, alertes et commandes protégées par code.
//
// Toute commande (armer, désarmer, contourner une zone, activer une sortie relais, retirer la centrale) exige une session du
// back-office (vérifiée par server.js) et le code à 4–8 chiffres choisi à l'ajout (stocké haché, scrypt + sel).
// 5 codes erronés → commandes de la centrale bloquées 5 min. Chaque commande est journalisée avec son auteur (compte du back-office et poste).

'use strict';
const { boxName } = require('../../../core/via');
const crypto = require('crypto');
const { HikAlarmClient, probeAlarm, ARMING, ZONE_TYPE, detectorLabel, isContact } = require('../adapter/ax-pro');
const { parseAddress } = require('../../video/adapter/camera');

const CODE_MAX_FAILS = 5;
const CODE_LOCK_MS = 5 * 60000;
const DEVICES_EVERY_MS = 30000;
const OFFLINE_AFTER = 2; // échecs de suite avant de déclarer la centrale injoignable
const SOURCE_EXT = 'depuis le clavier, une télécommande, un badge ou l’application Hik-Connect';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const hashCode = (code, salt) => crypto.scryptSync(String(code), salt, 32).toString('hex');
const BAD_STATUS = { offline: 'hors ligne', breakDown: 'en défaut', heartbeatAbnormal: 'liaison perdue' };
const isBad = (x) => Boolean(BAD_STATUS[x.status]);
const isLow = (x) => (x.battery !== null && x.battery !== undefined && x.battery <= 20) || /low/i.test(x.charge || '');
const plural = (n, s, p = `${s}s`) => (n > 1 ? p : s);

class AlarmManager {
  // config : objet de configuration (clé alarms) ; save() l'écrit ; isTaken(id) : identifiant déjà utilisé ailleurs
  // onChange(ev) : armement, désarmement ou intrusion d'une partition (scénarios), jamais au premier relevé
  constructor({ config, save, logEvent, isTaken = () => false, pollSeconds = 3, onChange = null }) {
    Object.assign(this, { config, save, logEvent, isTaken, onChange, pollMs: Math.max(1, pollSeconds) * 1000 });
    this.config.alarms = this.config.alarms || [];
    this.alarms = new Map();
    this.config.alarms.forEach((cfg) => this.register(cfg));
    this.timer = setInterval(() => this.pollAll(), this.pollMs);
    this.pollAll();
  }

  register(cfg) {
    this.alarms.set(cfg.id, {
      cfg, client: new HikAlarmClient(cfg), online: null, fails: 0, lastError: null, lastSeen: null, seenOnce: false,
      subsystems: [], zones: [], devices: [], devicesAt: 0, busy: false, outputs: [], outputsAt: 0, outputsSupported: null,
      codeFails: 0, codeLockedUntil: 0, pending: new Map() // partition → { kind: 'arm'|'disarm', from, at }
    });
  }

  get size() { return this.alarms.size; }
  has(id) { return this.alarms.has(id); }

  // ---------- Sondage ----------
  pollAll() { for (const al of this.alarms.values()) this.poll(al); }

  async poll(al) {
    if (al.busy || al.client.paused) return;
    al.busy = true;
    try {
      const st = await al.client.status();
      this.applyStatus(al, st);
      if (Date.now() - al.devicesAt > DEVICES_EVERY_MS) {
        al.devicesAt = Date.now();
        const devs = await al.client.devices().catch(() => null);
        if (devs) this.applyDevices(al, devs);
      }
      // Sorties relais : relues à chaque passage s'il y en a, sinon avec les périphériques ; abandon si non gérées
      if (al.outputsSupported !== false && (al.outputs.length || Date.now() - al.outputsAt > DEVICES_EVERY_MS)) {
        al.outputsAt = Date.now();
        const outs = await al.client.outputs().catch((e) => { if (e.notAuthorized || e.paused) throw e; return undefined; });
        if (outs === null) { al.outputsSupported = false; al.outputs = []; }
        else if (outs) { al.outputsSupported = true; this.applyOutputs(al, outs); }
      }
      if (al.online === false && al.seenOnce) this.logEvent(al.cfg.id, 'online', `Centrale ${al.cfg.name} de nouveau joignable`);
      Object.assign(al, { online: true, fails: 0, lastError: null, lastSeen: Date.now(), seenOnce: true });
    } catch (e) {
      al.lastError = e.message;
      if (e.notAuthorized || e.paused) {
        if (!al.authLogged) this.logEvent(al.cfg.id, 'error', `Centrale ${al.cfg.name} : mot de passe refusé`, e.message);
        al.authLogged = true;
      } else if (++al.fails >= OFFLINE_AFTER) {
        if (al.online !== false) this.logEvent(al.cfg.id, 'offline', `Centrale ${al.cfg.name} injoignable`, e.message);
        al.online = false;
      }
    } finally {
      al.busy = false;
      if (!al.client.paused) al.authLogged = false;
    }
  }

  // Source d'un changement d'armement : [précision, auteur] — commande récente du back-office, sinon clavier, badge, application…
  source(al, sid, kind) {
    for (const key of [sid, 'all']) {
      const p = al.pending.get(key);
      if (p && p.kind === kind && Date.now() - p.at < 10 * 60000) {
        if (key !== 'all') al.pending.delete(key); // « toutes les partitions » : vaut pour chacune, jusqu'à expiration
        return ['depuis l’espace client', p.from];
      }
    }
    return [SOURCE_EXT, ''];
  }

  applyStatus(al, st) {
    const pn = al.cfg.name, id = al.cfg.id, log = (kind, text, detail = '', by = '') => this.logEvent(id, kind, text, detail, by);
    const changes = [];
    if (al.seenOnce) {
      const prevSubs = new Map(al.subsystems.map((s) => [s.id, s]));
      const prevZones = new Map(al.zones.map((z) => [z.id, z]));
      const subName = (n) => (st.subsystems.find((s) => s.id === n) || {}).name || `partition ${n}`;
      for (const s of st.subsystems) {
        const p = prevSubs.get(s.id);
        if (!p) continue;
        if (p.arming !== s.arming && s.arming !== 'arming') {
          if (s.arming === 'disarm') log('disarm', `${pn} · ${s.name} désarmée`, ...this.source(al, s.id, 'disarm'));
          else log('arm', `${pn} · ${s.name} : ${(ARMING[s.arming] || s.arming).toLowerCase()}`, ...this.source(al, s.id, 'arm'));
          changes.push({ type: s.arming === 'disarm' ? 'disarmed' : 'armed', subsystem: s.id, subsystemName: s.name, mode: s.arming });
        }
        if (!p.alarm && s.alarm) {
          const zs = st.zones.filter((z) => z.alarm && (z.subsystem === s.id || z.linked.includes(s.id))).map((z) => z.name);
          log('alarm', `ALARME ${pn} · ${s.name}`, zs.length ? `${plural(zs.length, 'Zone')} : ${zs.join(', ')}` : 'Déclenchée par la centrale (autoprotection, clavier ou télécommande)');
          changes.push({ type: 'intrusion', subsystem: s.id, subsystemName: s.name, mode: s.arming,
            zones: st.zones.filter((z) => z.alarm && (z.subsystem === s.id || z.linked.includes(s.id))).map((z) => ({ id: z.id, name: z.name })) });
        }
        if (p.alarm && !s.alarm) log('alarm-end', `Fin d'alarme ${pn} · ${s.name}`);
      }
      for (const z of st.zones) {
        const p = prevZones.get(z.id);
        if (!p) continue;
        const where = `${pn} · ${subName(z.subsystem)}`;
        if (!p.alarm && z.alarm && prevSubs.get(z.subsystem)?.alarm) log('alarm', `Alarme ${pn} : ${z.name}`, `${detectorLabel(z.detectorType)} · ${subName(z.subsystem)}`);
        if (!p.tamper && z.tamper) log('tamper', `Autoprotection : ${z.name}`, where);
        if (p.tamper && !z.tamper) log('tamper-end', `Autoprotection rétablie : ${z.name}`, where);
        if (!isBad(p) && isBad(z)) log('offline', `Détecteur ${z.name} ${BAD_STATUS[z.status]}`, where);
        if (isBad(p) && !isBad(z)) log('online', `Détecteur ${z.name} de nouveau en ligne`, where);
        if (p.bypassed !== z.bypassed) {
          const pend = al.pending.get(`zone:${z.id}`);
          al.pending.delete(`zone:${z.id}`);
          log('bypass', `Zone ${z.name} ${z.bypassed ? 'contournée' : 'rétablie'}`, `${where} · ${pend ? 'depuis l’espace client' : SOURCE_EXT}`, pend ? pend.from : '');
        }
        if (!isLow(p) && isLow(z)) log('battery', `Pile faible : ${z.name}${z.battery !== null ? ` (${z.battery} %)` : ''}`, where);
      }
    }
    al.subsystems = st.subsystems;
    al.zones = st.zones;
    // Après la mise à jour de l'état : un scénario « toutes les partitions » voit l'état complet de la centrale
    for (const c of changes) {
      try { this.onChange?.({ ...c, alarmId: id, alarmName: pn, subsystems: st.subsystems.map((x) => ({ id: x.id, arming: x.arming })) }); }
      catch { /* un scénario ne bloque jamais le relevé de la centrale */ }
    }
  }

  applyOutputs(al, outs) {
    if (al.outputsSeen) {
      const prev = new Map(al.outputs.map((o) => [o.id, o]));
      for (const o of outs) {
        const p = prev.get(o.id);
        if (!p || p.on === o.on) continue;
        const pend = al.pending.get(`out:${o.id}`);
        al.pending.delete(`out:${o.id}`);
        this.logEvent(al.cfg.id, 'output', `${al.cfg.name} · sortie ${o.name} ${o.on ? 'activée' : 'désactivée'}`,
          pend ? 'depuis l’espace client' : 'depuis la centrale (scénario, clavier ou application)', pend ? pend.from : '');
      }
    }
    al.outputs = outs;
    al.outputsSeen = true;
  }

  applyDevices(al, devs) {
    if (al.devicesSeen) {
      const prev = new Map(al.devices.map((d) => [`${d.kind}:${d.id}`, d]));
      for (const d of devs) {
        const p = prev.get(`${d.kind}:${d.id}`);
        if (!p) continue;
        const name = `${d.kind} ${d.name}`;
        if (!p.tamper && d.tamper) this.logEvent(al.cfg.id, 'tamper', `Autoprotection : ${name}`, al.cfg.name);
        if (!isBad(p) && isBad(d)) this.logEvent(al.cfg.id, 'offline', `${name} ${BAD_STATUS[d.status]}`, al.cfg.name);
        if (isBad(p) && !isBad(d)) this.logEvent(al.cfg.id, 'online', `${name} de nouveau en ligne`, al.cfg.name);
        if (!isLow(p) && isLow(d)) this.logEvent(al.cfg.id, 'battery', `Pile faible : ${name}${d.battery !== null ? ` (${d.battery} %)` : ''}`, al.cfg.name);
      }
    }
    al.devices = devs;
    al.devicesSeen = true;
  }

  // ---------- Vue publique (jamais de mot de passe ni de code) ----------
  publicAlarm(al) {
    const c = al.cfg, now = Date.now();
    const subName = (n) => (al.subsystems.find((s) => s.id === n) || {}).name || null;
    return {
      id: c.id, name: c.name, room: c.room || '', site: c.site || 'principal', brand: c.brand, manufacturer: c.manufacturer, model: c.model, serial: c.serial,
      firmware: c.firmware, host: c.host, port: c.port || null, username: c.username, addedAt: c.addedAt,
      ...(c.via && { via: c.via, boxName: boxName(c.via) }),
      webUrl: c.via ? null : `http://${c.host}${c.port && c.port !== 80 ? `:${c.port}` : ''}`,
      online: al.online, lastSeen: al.lastSeen, lastError: al.lastError,
      pausedUntil: al.client.paused ? al.client.blockedUntil : null,
      controlsLockedUntil: al.codeLockedUntil > now ? al.codeLockedUntil : null,
      subsystems: al.subsystems.map((s) => ({ ...s, label: ARMING[s.arming] || s.arming })),
      zones: al.zones.map((z) => ({
        ...z, subsystemName: subName(z.subsystem), detectorLabel: detectorLabel(z.detectorType),
        zoneTypeLabel: ZONE_TYPE[z.zoneType] || z.zoneType || '', contact: isContact(z.detectorType),
        fault: BAD_STATUS[z.status] || null, lowBattery: isLow(z)
      })),
      devices: al.devices.map((d) => ({ ...d, fault: BAD_STATUS[d.status] || null, lowBattery: isLow(d) })),
      outputs: al.outputs.map(({ id, name, on, fault }) => ({ id, name, on, fault }))
    };
  }
  list() { return [...this.alarms.values()].map((al) => this.publicAlarm(al)); }
  // Même centrale retrouvée à une autre adresse par la recherche (identité vérifiée par server.js) : seule l'adresse change ;
  // nouvelle session à la prochaine requête, une pause après un refus de mot de passe reste en place.
  moveAddress(id, { host, port = null }, from) {
    const al = this.get(id), at = (c) => (c.port && c.port !== 80 ? `${c.host}:${c.port}` : c.host), old = at(al.cfg);
    al.cfg.host = host; al.cfg.port = port || null;
    al.client.cookie = null; al.client.loginPromise = null; al.fails = 0;
    this.save();
    this.logEvent(id, 'admin', `Centrale ${al.cfg.name} : nouvelle adresse`, `${old} → ${at(al.cfg)}`, from);
    return this.publicAlarm(al);
  }
  get(id) {
    const al = this.alarms.get(id);
    if (!al) throw httpError(404, "Centrale d'alarme inconnue");
    return al;
  }

  // ---------- Alertes « À traiter » ----------
  alerts() {
    const out = [];
    for (const al of this.alarms.values()) {
      const pn = al.cfg.name, id = al.cfg.id;
      if (al.client.paused) {
        out.push({ level: 'warning', deviceId: id, title: `Centrale ${pn} : mot de passe refusé`, action: null,
          text: `La passerelle ne réessaiera qu'à ${hhmm(al.client.blockedUntil)} pour ne pas bloquer le compte. Le mot de passe a peut-être été changé dans la centrale : retirez-la puis ajoutez-la de nouveau.` });
        continue;
      }
      if (al.online === false) { out.push({ level: 'critical', deviceId: id, title: `Centrale ${pn} injoignable`, text: al.lastError || 'Pas de réponse de la centrale', action: null }); continue; }
      for (const s of al.subsystems.filter((x) => x.alarm)) {
        const zs = al.zones.filter((z) => z.alarm && (z.subsystem === s.id || z.linked.includes(s.id))).map((z) => z.name);
        out.push({ level: 'critical', deviceId: id, title: `Alarme en cours : ${pn} · ${s.name}`, action: 'alarm',
          text: `${zs.length ? `${plural(zs.length, 'Zone')} en alarme : ${zs.join(', ')}. ` : ''}Désarmez la partition pour arrêter l'alarme (code requis).` });
      }
      for (const z of al.zones) {
        if (z.tamper) out.push({ level: 'warning', deviceId: id, title: `Autoprotection : ${z.name}`, text: `${pn} · ${detectorLabel(z.detectorType)} : boîtier ouvert ou arraché.`, action: 'alarm' });
        if (isBad(z)) out.push({ level: 'warning', deviceId: id, title: `Détecteur ${BAD_STATUS[z.status]} : ${z.name}`, text: `${pn} · vérifiez la pile et la portée radio.`, action: 'alarm' });
        if (isLow(z)) out.push({ level: 'info', deviceId: id, title: `Pile faible : ${z.name}${z.battery !== null ? ` (${z.battery} %)` : ''}`, text: `${pn} · à remplacer prochainement.`, action: 'alarm' });
      }
      for (const d of al.devices) {
        const name = `${d.kind} ${d.name}`;
        if (d.tamper) out.push({ level: 'warning', deviceId: id, title: `Autoprotection : ${name}`, text: `${pn} · boîtier ouvert ou arraché.`, action: 'alarm' });
        if (isBad(d)) out.push({ level: 'warning', deviceId: id, title: `${name} ${BAD_STATUS[d.status]}`, text: pn, action: 'alarm' });
        if (isLow(d)) out.push({ level: 'info', deviceId: id, title: `Pile faible : ${name}${d.battery !== null ? ` (${d.battery} %)` : ''}`, text: `${pn} · à remplacer prochainement.`, action: 'alarm' });
      }
      if (al.codeLockedUntil > Date.now()) {
        out.push({ level: 'warning', deviceId: id, title: `Commandes bloquées : ${pn}`, text: `5 codes erronés : commandes bloquées jusqu'à ${hhmm(al.codeLockedUntil)}.`, action: 'alarm' });
      }
    }
    return out;
  }

  // ---------- Code de commande ----------
  checkCode(al, code, from) {
    const now = Date.now();
    if (al.codeLockedUntil > now) throw httpError(423, `Trop de codes erronés : commandes de cette centrale bloquées jusqu'à ${hhmm(al.codeLockedUntil)}`);
    const s = String(code ?? '').trim();
    if (!s) throw httpError(400, 'Code requis');
    const ok = /^\d{4,8}$/.test(s) && crypto.timingSafeEqual(Buffer.from(hashCode(s, al.cfg.codeSalt), 'hex'), Buffer.from(al.cfg.codeHash, 'hex'));
    if (ok) { al.codeFails = 0; return; }
    al.codeFails += 1;
    if (al.codeFails >= CODE_MAX_FAILS) {
      al.codeFails = 0;
      al.codeLockedUntil = now + CODE_LOCK_MS;
      this.logEvent(al.cfg.id, 'code', `${CODE_MAX_FAILS} codes erronés : commandes de ${al.cfg.name} bloquées 5 min`, '', from);
      throw httpError(423, `Code incorrect. ${CODE_MAX_FAILS} essais erronés : commandes bloquées jusqu'à ${hhmm(al.codeLockedUntil)}`);
    }
    const left = CODE_MAX_FAILS - al.codeFails;
    throw httpError(403, `Code incorrect (encore ${left} ${plural(left, 'essai')} avant blocage des commandes)`);
  }

  // ---------- Ajout, retrait, commandes ----------
  async add(b, from) {
    const addr = parseAddress(b.host);
    if (!addr) throw httpError(400, 'Adresse IP de la centrale requise (ex. 10.10.130.30, ou 10.10.130.30:8080 si le port HTTP a été changé)');
    if (addr.scheme === 'https') throw httpError(400, 'HTTPS non pris en charge : indiquez l’adresse HTTP de la centrale (port 80 par défaut)');
    const username = String(b.username || '').trim() || 'admin';
    const password = String(b.password ?? '');
    const code = String(b.code ?? '').trim();
    if (!password) throw httpError(400, 'Mot de passe de la centrale requis');
    if (!/^\d{4,8}$/.test(code)) throw httpError(400, 'Code de commande : 4 à 8 chiffres');
    const port = addr.port && addr.port !== 80 ? addr.port : null;
    const via = String(b.via || ''); // boîtier de site, déjà vérifié par la route
    const dup = [...this.alarms.values()].find((a) => a.cfg.host === addr.host && (a.cfg.port || null) === port && (a.cfg.via || '') === via);
    if (dup) throw httpError(409, `Cette centrale est déjà enregistrée : ${dup.cfg.name}`);
    let found;
    try { found = await probeAlarm({ host: addr.host, port, username, password, via }); }
    catch (e) { throw httpError(e.network ? 502 : 400, e.message); }
    let name = String(b.name || '').trim();
    if (!name) { name = 'Alarme'; for (let n = 2; this.alarms.has(name.toLowerCase().replace(' ', '-')) || this.isTaken(name.toLowerCase().replace(' ', '-')); n++) name = `Alarme ${n}`; }
    const base = String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'alarme';
    let id = base;
    for (let n = 2; this.alarms.has(id) || this.isTaken(id); n++) id = `${base}-${n}`;
    const codeSalt = crypto.randomBytes(16).toString('hex');
    const cfg = {
      id, name, room: String(b.room || '').trim(), brand: 'hikvision', host: addr.host, port, ...(via ? { via } : {}), username, password,
      manufacturer: found.manufacturer, model: found.model || null, serial: found.serial || null, firmware: found.firmware || null,
      codeSalt, codeHash: hashCode(code, codeSalt), addedAt: Date.now()
    };
    this.config.alarms.push(cfg);
    this.save();
    this.register(cfg);
    const al = this.alarms.get(id);
    this.logEvent(id, 'added', `Centrale d'alarme ${name} ajoutée à la plateforme`,
      `${addr.host} · ${found.subsystems.length} ${plural(found.subsystems.length, 'partition')}, ${found.zoneCount} ${plural(found.zoneCount, 'zone')}`, from);
    await this.poll(al);
    return this.publicAlarm(al);
  }

  async remove(id, code, from) {
    const al = this.get(id);
    this.checkCode(al, code, from);
    this.alarms.delete(id);
    this.config.alarms = this.config.alarms.filter((c) => c.id !== id);
    this.save();
    al.client.logout().catch(() => {});
    this.logEvent(id, 'removed', `Centrale d'alarme ${al.cfg.name} retirée de la plateforme`, '', from);
  }

  // b : { action: 'arm'|'disarm'|'bypass'|'output', subsystem: n|'all', mode: 'away'|'stay', zone: n, bypass: bool, output: n, on: bool, code }
  async command(id, b, from) {
    const al = this.get(id);
    const action = b.action;
    if (!['arm', 'disarm', 'bypass', 'output'].includes(action)) throw httpError(400, 'Commande inconnue');
    if (action === 'output') return this.setOutput(al, b, from);
    let sid = null, zone = null;
    if (action === 'bypass') {
      zone = al.zones.find((z) => z.id === Number(b.zone));
      if (!zone) throw httpError(400, 'Zone inconnue');
    } else if (b.subsystem === 'all') sid = 'all';
    else {
      sid = Number(b.subsystem);
      if (!al.subsystems.some((s) => s.id === sid)) throw httpError(400, 'Partition inconnue');
    }
    this.checkCode(al, b.code, from);
    const target = sid === 'all' ? 'toutes les partitions' : sid !== null ? (al.subsystems.find((s) => s.id === sid) || {}).name : zone.name;
    const what = action === 'bypass' ? `${b.bypass ? 'Contournement' : 'Rétablissement'} de la zone ${target}`
      : action === 'disarm' ? `Désarmement de ${target}` : `Armement ${b.mode === 'stay' ? 'partiel' : 'total'} de ${target}`;
    try {
      const hik = sid === 'all' ? '0xffffffff' : sid;
      if (action === 'arm') await al.client.arm(hik, b.mode === 'stay' ? 'stay' : 'away');
      else if (action === 'disarm') await al.client.disarm(hik);
      else await al.client.bypass(zone.id, Boolean(b.bypass));
    } catch (e) {
      this.logEvent(id, 'error', `${what} refusé : ${al.cfg.name}`, e.message, from);
      throw httpError(e.paused ? 423 : e.network ? 502 : 409, e.message);
    }
    if (action === 'bypass') al.pending.set(`zone:${zone.id}`, { kind: 'bypass', from, at: Date.now() });
    else al.pending.set(sid, { kind: action, from, at: Date.now() });
    await this.poll(al);
    return this.publicAlarm(al);
  }

  async setOutput(al, b, from) {
    const out = al.outputs.find((o) => o.id === Number(b.output));
    if (!out) throw httpError(400, 'Sortie inconnue');
    if (typeof b.on !== 'boolean') throw httpError(400, 'État demandé manquant (on : true ou false)');
    this.checkCode(al, b.code, from);
    const what = `${b.on ? 'Activation' : 'Désactivation'} de la sortie ${out.name}`;
    try { await al.client.output(out.id, b.on); }
    catch (e) {
      this.logEvent(al.cfg.id, 'error', `${what} refusée : ${al.cfg.name}`, e.message, from);
      throw httpError(e.paused ? 423 : e.network ? 502 : 409, e.message);
    }
    al.pending.set(`out:${out.id}`, { kind: 'output', from, at: Date.now() });
    al.outputsAt = 0;
    await this.poll(al);
    return this.publicAlarm(al);
  }

  stop() { clearInterval(this.timer); for (const al of this.alarms.values()) al.client.logout().catch(() => {}); }
}

module.exports = { AlarmManager };
