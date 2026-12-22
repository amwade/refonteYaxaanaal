// Réponses de l'API pour la comparaison de la supervision : valeurs d'essai, formes reprises de la passerelle.
export function scenarios(t) {
  const heure = 3600000;
  const tranche = 300000, fin = Math.floor(t / tranche) * tranche;
  const historique = Array.from({ length: 60 }, (_, i) => ({ ts: fin - (59 - i) * tranche, avgPower: 40 + (i % 7), maxPower: 60, energyWh: 3.5, voltage: 228, current: 0.2, tempC: 31 }));
  const eq = (id, name, o = {}) => ({ id, name, type: 'light', typeLabel: 'Éclairage', building: '', room: '', relay: true, online: true, todayWh: 420, yesterdaySameTimeWh: 500,
    offHours24hWh: 10, offHours24hMin: 4, onMinutesToday: 95, offHoursNow: false, onThresholdW: 3, modelLabel: '1PM Gen3', firmware: '1.3.3', lastSeen: t - 4000,
    status: { output: true, apower: 45.2, voltage: 229.4, current: 0.213, freq: 50, pf: 0.93, tempC: 31.5, energyTotalWh: 12500, rssi: -61, uptime: 93000 }, ...o });
  const eteint = (id, name, o = {}) => eq(id, name, { status: { output: false, apower: 0, voltage: 229, current: 0, freq: 50, pf: 0, tempC: 29, energyTotalWh: 800, rssi: -55, uptime: 500 }, ...o });
  const equipements = [
    eq('lampe', 'Lampe', { building: 'CPGE', room: 'Salle 1', offHoursNow: true, offHoursSince: t - heure, stateSince: t - 2 * heure }),
    eq('clim', 'Climatiseur', { type: 'ac', typeLabel: 'Climatiseur', building: 'CPGE', room: 'Salle 2', offHoursNow: true, status: { output: true, apower: 820, voltage: 229, current: 3.6, freq: 50, pf: 0.98, tempC: 40, energyTotalWh: 99000, rssi: -70, uptime: 9000, timerEndsAt: t + heure } }),
    eteint('hall', 'Hall', { building: 'Administration', nextAction: { ts: t + 14 * heure, on: true }, stateSince: t - 30 * heure }),
    eteint('b1', 'Bureau 1', { building: 'Administration', autoOffAt: '18:30' }),
    eteint('b2', 'Bureau 2', { building: 'Administration', offHours24hWh: 90, offHours24hMin: 130 }),
    eq('coupe', 'Pompe', { type: 'pump', typeLabel: 'Pompe', online: false, lastSeen: t - 5 * heure, todayWh: 0 }),
    eteint('net', 'Préau', { online: false, internet: true, link: { state: 'waiting' }, todayWh: 0, lastSeen: null }),
  ];
  const cameras = [
    { id: 'c1', name: 'Entrée', room: 'Hall', online: true, hasSnapshot: false, live: false, method: 'onvif', onvifPort: 80, streams: [{ width: 1920, height: 1080, encoding: 'H264', name: 'main' }], firmware: '5.7', manufacturer: 'Acme', model: 'X1', notes: ['Flux secondaire absent'],
      relays: [{ token: 'r1', name: 'Sirène', active: null, mode: 'Bistable' }, { token: 'r2', name: 'Gâche', active: false, mode: 'Monostable', delay: 3 }] },
    { id: 'c2', name: 'Cour', room: '', online: false, hasSnapshot: false, live: false, method: 'rtsp', rtspPort: 554, streams: [], lastError: 'Injoignable', lastSeen: t - 3 * heure },
  ];
  const centrales = [{ id: 'a1', name: 'Centrale', room: 'Accueil', online: true, manufacturer: 'Acme', model: 'AX', subsystems: [{ id: 1, name: 'Bâtiment', arming: 'away', label: 'armée totale' }, { id: 2, name: 'Magasin', arming: 'disarm', label: 'désarmée' }],
    zones: [{ id: 1, name: 'Porte', subsystem: 1, subsystemName: 'Bâtiment', detectorLabel: 'Contact', zoneTypeLabel: 'Immédiate', contact: true, open: true, battery: 15, lowBattery: true }, { id: 2, name: 'Couloir', subsystem: 2, subsystemName: 'Magasin', detectorLabel: 'Mouvement', zoneTypeLabel: 'Temporisée', bypassed: true }],
    outputs: [{ id: 1, name: 'Sirène', on: false }], devices: [{ kind: 'Clavier', name: 'Hall', battery: 80 }] }];
  const terminaux = [{ id: 't1', name: 'Porte principale', location: 'Entrée', brandLabel: 'Acme', model: 'K1', doors: 2, online: true, canHold: true, holdOpen: [{ door: 2, since: t - heure }],
    lastEvent: { ts: t - heure, kind: 'pass', granted: true, methodLabel: 'Visage' } }, { id: 't2', name: 'Magasin', doors: 1, online: false, brand: 'zkteco' }];
  const passages = [{ ts: t - 600000, terminal: 't1', terminalName: 'Porte principale', kind: 'pass', granted: false, methodLabel: 'Badge', reason: 'Badge inconnu', door: 2 },
    { ts: t - 900000, terminal: 't2', terminalName: 'Magasin', kind: 'door', code: 'forced', text: 'Porte forcée', door: 1 },
    { ts: t - 30 * heure, terminal: 't1', terminalName: 'Porte principale', kind: 'pass', granted: true, door: 1 }];
  const capteurs = [{ id: 's1', name: 'Température salle', kind: 'climate', kindLabel: 'Température et humidité', building: 'CPGE', room: 'Salle 1', state: 'ok', heardAt: t - 120000, values: { temperature: 27.4, humidity: 41, battery: 88 }, tempMax: 26, tempState: 'high' },
    { id: 's2', name: 'Mouvement hall', kind: 'motion', kindLabel: 'Détecteur de mouvement', building: 'Administration', room: '', state: 'ok', heardAt: t - 60000, motion: false, motionAt: t - 2 * heure, values: { illuminance: 96, battery: 12 } }];
  const semaine = [[], ...Array(5).fill([['08:00', '18:00']]), []];
  const calendrier = { week: semaine, holidays: [], periods: [] };
  const courant = { state: 'normal', limits: { lowV: 207, highV: 253 }, now: { voltage: 229, freq: 50, modules: 3, min: 227, max: 231 }, month: { cuts: 2, cutMs: 5400000, longestMs: 3600000, unknownStart: 0, partial: 1, low: 0, high: 1, restarts: 0 },
    events: [{ kind: 'cut', label: 'Coupure de courant', start: t - 50 * heure, end: t - 49 * heure, startKnown: true, durationMs: heure, devices: [{ name: 'Lampe' }, { name: 'Climatiseur' }] },
      { kind: 'high', label: 'Surtension', start: t - 3 * heure, end: t - 2 * heure, durationMs: heure, maxV: 258, limit: 253, devices: [{ name: 'Lampe' }] }] };
  const energie = { wh: 9000, offWh: 1500, peak: { w: 1200, ts: t - 4 * heure }, compare: { pct: -12 }, hours: Array.from({ length: 24 }, (_, h) => ({ h, wh: h < 20 ? (h % 5) * 200 : 0, offWh: h > 18 ? 100 : 0, measured: h !== 3 })) };
  const economies = { label: 'décembre 2026', savedWh: 5400, savedCost: 650, currency: 'FCFA', cuts: 3, offWh: 2500, offCost: 300 };
  const config = { siteName: 'EPT', bucketMinutes: 5, tariffPerKwh: 120, currency: 'FCFA', calendar: calendrier };
  const plein = {
    config, devices: equipements, cameras, alarms: centrales, sensors: capteurs, video: { installed: true, running: false, error: null },
    access: { terminals: terminaux, counts: { today: 8, refusedToday: 2, users: 14, active: 12 } }, 'access/events': passages,
    'auth/me': { user: null }, power: courant, 'energy/today': energie, 'savings/summary': economies, '*history': historique,
    alerts: [{ title: 'Lampe en marche hors horaires', text: 'Depuis 19:00', level: 'warning', action: 'schedule' }, { title: 'Version disponible', text: 'Information', level: 'info' }],
    events: [{ ts: t - 300000, deviceId: 'lampe', kind: 'on', text: 'Lampe allumée' }, { ts: t - 7 * heure, deviceId: 'coupe', kind: 'offline', text: 'Pompe injoignable' }],
    'POST auth/logout': { ok: true }, 'POST auth/touch': { ok: true }, 'POST devices/lampe/switch': { ok: true }, 'POST devices/clim/switch': { statut: 502, corps: { error: 'Module injoignable' } },
    'POST alarms/a1/command': { statut: 403, corps: { error: 'Code incorrect' } }, 'POST cameras/c1/relays/r1': { ok: true }, 'POST access/terminals/t1/hold': { ok: true },
  };
  const gestionnaire = { ...plein, 'auth/me': { user: { name: 'Gestion', role: 'manager', can: { operate: true, manage: true } } } };
  const vide = { config: { siteName: 'Site principal' }, devices: [], cameras: [], alarms: [], sensors: [], video: { installed: false, running: false }, access: { terminals: [], counts: { today: 0, refusedToday: 0, users: 0, active: 0 } }, 'access/events': [],
    'auth/me': { user: null }, power: { ...courant, now: { modules: 0 }, month: { ...courant.month, cuts: 0, partial: 0 }, events: [] }, 'energy/today': { wh: 0, offWh: 0, hours: [] }, 'savings/summary': { label: 'décembre 2026', savedWh: 0, savedCost: null, cuts: 0 } };
  const deuxSites = { ...plein, config: { ...config, sites: [{ id: 'principal', name: 'CPGE', main: true, calendar: calendrier, tariffPerKwh: 120 }, { id: 'maison', name: 'Ma maison', calendar: calendrier, tariffPerKwh: null }] },
    devices: equipements.map((d) => ({ ...d, site: d.building === 'Administration' ? 'maison' : 'principal' })) };

  return {
    'consultation, tableau de bord': { api: plein, gestes: [['tic', 5000], ['saisir', '#search', 'bureau'], ['saisir', '#search', 'zzz'], ['saisir', '#search', ''], ['cliquer', '[data-theme-toggle]'], ['cliquer', '#side-toggle']] },
    'bâtiment tout éteint, replié puis affiché': { api: { ...plein, sensors: [capteurs[0]] }, gestes: [['cliquer', '[data-fold]:not([hidden])'], ['tic', 5000], ['cliquer', '[data-fold]:not([hidden])']] },
    'choix du bâtiment': { api: plein, gestes: [['choisir', 'select[data-place=building]', 'Administration'], ['aller', 'devices'], ['choisir', 'select[data-place=room]', ''], ['choisir', 'select[data-place=building]', '']] },
    'domotique : courbes et regroupements': { api: plein, gestes: [['aller', 'devices'], ['cliquer', '#series [data-series=clim]'], ['cliquer', '#range [data-h="6"]'], ['cliquer', '#det-lampe [data-m=voltage]'], ['cliquer', '#det-clim [data-h="6"]'],
      ['cliquer', '[data-place-group=building]'], ['cliquer', '[data-place-group=room]'], ['choisir', 'select[data-place=room]', 'Salle 1'], ['cliquer', '#sdet-s1 [data-h="168"]'], ['cliquer', '[data-place-group=none]'], ['tic', 60000]] },
    'caméras, alarme, accès': { api: plein, gestes: [['aller', 'cameras'], ['saisir', '#search', 'cour'], ['saisir', '#search', ''], ['aller', 'alarm'], ['saisir', '#search', 'porte'], ['saisir', '#search', ''], ['aller', 'access'], ['saisir', '#search', 'principale'], ['aller', 'dashboard']] },
    'session : alertes, interrupteurs, déconnexion': { api: gestionnaire, gestes: [['cliquer', '#bell'], ['cliquer', '[data-dismiss]'], ['touche', 'Escape'], ['cliquer', '#card-lampe [data-relay]'], ['cliquer', '#card-clim [data-relay]'], ['cliquer', '#front-logout']] },
    'session : éteindre les équipements': { api: gestionnaire, gestes: [['cliquer', '[data-oh-off]'], ['cliquer', '#m-off [data-close]'], ['cliquer', '[data-oh-off]'], ['envoyer', '#m-off']] },
    'session : sorties, portes': { api: gestionnaire, gestes: [['aller', 'alarm'], ['cliquer', '[data-relay=alarm]'], ['envoyer', '#m-relay'], ['touche', 'Escape'], ['aller', 'cameras'], ['cliquer', '[data-relay=cam]'], ['aller', 'access'], ['cliquer', '[data-relay=door]'],
      ['api', 'access', { ...plein.access, terminals: [{ ...terminaux[0], holdOpen: [...terminaux[0].holdOpen, { door: 1, since: t }] }, terminaux[1]] }], ['envoyer', '#m-relay']] },
    'plusieurs sites': { api: deuxSites, gestes: [['choisir', 'select[data-place=site]', JSON.stringify(['maison', ''])], ['aller', 'devices'], ['aller', 'cameras'], ['aller', 'dashboard'], ['choisir', 'select[data-place=site]', JSON.stringify(['principal', 'CPGE'])]] },
    'site vide': { api: vide, gestes: [['aller', 'devices'], ['aller', 'cameras'], ['aller', 'alarm'], ['aller', 'access']] },
    'passerelle injoignable au chargement': { api: { config: 'coupé', devices: 'coupé', cameras: 'coupé', alarms: 'coupé', video: 'coupé', sensors: 'coupé', 'auth/me': 'coupé', access: 'coupé' }, gestes: [['cliquer', '#gw-retry']] },
    'passerelle perdue puis revenue': { api: plein, gestes: [['api', 'devices', 'coupé'], ['tic', 5000], ['api', 'devices', equipements], ['tic', 5000]] },
    'courant coupé': { api: { ...plein, power: { ...courant, state: 'dark', since: t - heure, darkWhy: 'coupure de courant ou panne du Wi-Fi' }, devices: equipements.map((d) => ({ ...d, online: false })) }, depuis: 1, gestes: [['tic', 5000], ['aller', 'devices']] },
    'téléphone': { api: plein, telephone: true, gestes: [['aller', 'devices']] },
  };
}
