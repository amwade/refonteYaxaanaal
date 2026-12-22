// Gestes rejoués sur le back-office
import { readFileSync } from 'node:fs';

export function scenarios(t) {
  const r = JSON.parse(readFileSync(new URL('./admin-donnees.json', import.meta.url), 'utf8'));
  r['access/events'] = [{ ts: t - 600000, terminal: 'porte-principale', terminalName: 'Porte principale', kind: 'access', granted: false, methodLabel: 'Badge', card: '999', door: 1, reason: 'Badge inconnu' },
    { ts: t - 900000, terminal: 'porte-principale', terminalName: 'Porte principale', kind: 'access', granted: true, methodLabel: 'Visage', name: 'Awa Essai', userId: '1', department: 'Scolarité', door: 1 },
    { ts: t - 7200000, terminal: 'porte-principale', terminalName: 'Porte principale', kind: 'door', code: 'forced', text: 'Porte forcée', door: 1 }];
  const api = (o = {}) => ({ ...structuredClone(r), 'POST auth/touch': { ok: true }, 'POST plannings/preview': { next: [{ ts: t + 3600000, on: false, label: 'Fermeture du site' }] }, 'POST auth/logout': { ok: true }, ...o });
  const base = (o) => ({ visible: true, api: api(), ...o });
  const panne = (route, erreur) => ({ statut: 400, corps: { error: erreur } });
  const F = (id) => [['cliquer', `#m-${id} [data-close]`]];

  return {
    'vue d’ensemble': base({ gestes: [['tic', 5000], ['cliquer', '[data-theme-toggle]'], ['cliquer', '#side-toggle'], ['cliquer', '#side-toggle'], ['cliquer', '#me-btn'], ['touche', 'Escape']] }),
    'domotique et fenêtres': base({ gestes: [['aller', 'devices'], ['saisir', '#search', 'clim'], ['saisir', '#search', 'zzz'], ['saisir', '#search', ''],
      ['cliquer', '#top-add'], ...F('add'), ['cliquer', '[data-timer]'], ...F('timer'), ['cliquer', '[data-plan]', 450], ...F('plan'), ['cliquer', '[data-dev-edit]'], ['touche', 'Escape'],
      ['cliquer', '[data-sen-edit]'], ...F('senedit'), 
      // l'ancienne page visait le champ « Site » masqué (rien d'actif à l'écran) : la nouvelle met le curseur sur « Annuler »
      ['cliquer', '[data-sen-add]', 0, 'sans champ actif'], ...F('sensor')] }),
    'caméras': base({ gestes: [['aller', 'cameras'], ['saisir', '#search', 'zzz'], ['saisir', '#search', ''], ['cliquer', '[data-cam-edit]'], ...F('camedit'), ['cliquer', '#top-add'], ['touche', 'Escape']] }),
    'alarme': base({ gestes: [['aller', 'alarm'], ['saisir', '#search', 'porte'], ['saisir', '#search', ''], ['cliquer', '[data-alarm-cmd]'], ['touche', 'Escape'], ['cliquer', '#top-add'], ...F('alarm')] }),
    'contrôle d’accès': base({ gestes: [['aller', 'access'], ['cliquer', '[data-acc-ev=refused]'], ['choisir', '#acc-ev-term', 'porte-principale'], ['cliquer', '[data-acc-tab=users]'], ['cliquer', '[data-acc-uf=suspended]'], ['cliquer', '[data-acc-uf=all]'],
      ['cliquer', '[data-acc-user="1"]'], ...F('acc-user'), ['cliquer', '#top-add'], ...F('acc-user'), ['cliquer', '[data-acc-tab=terminals]'], ['cliquer', '#top-add'], ['choisir', '#m-acc-term select[name=brand]', 'zkteco'], ['touche', 'Escape']] }),
    'scénarios': base({ gestes: [['aller', 'scenarios'], ['cliquer', '[data-scn-preset=forced]'], ...F('scen'), ['cliquer', '[data-scn-edit]'], ['choisir', '#m-scen select[name=kind]', 'offhours-on'], ['choisir', '#m-scen select[name=kind]', 'intrusion'], ...F('scen'), ['cliquer', '[data-scn-run]']] }),
    'rapports': base({ gestes: [['aller', 'reports']] }),
    'paramètres': base({ gestes: [['aller', 'settings'], ['cliquer', '[data-cal=period-new]'], ...F('period'), ['cliquer', '[data-ls=add]'], ...F('lsite')] }),
    'envoi des alertes': base({ gestes: [['aller', 'notifications'], ['cliquer', '[data-ntf-edit]'], ...F('notif'), ['cliquer', '#top-add'], ['choisir', '#m-notif input[name=channel][value=email]', 'email'], ...F('notif'), ['cliquer', '[data-ntf-del]']] }),
    'comptes': base({ gestes: [['aller', 'accounts'], ['cliquer', '[data-acc-edit="gest"]'], ['cliquer', '[data-account-role]'], ...F('role'), ['cliquer', '#top-add'], ...F('account'), ['cliquer', '#cpt-sup-open'], ...F('support'),
      ['cliquer', '[data-adm=me]'], ['cliquer', '[data-me=email]'], ['cliquer', '#m-myemail [data-me=back]'], ['cliquer', '[data-me=password]'], ...F('password')] }),
    'sites': base({ gestes: [['aller', 'sites'], ['cliquer', '#st-intro-link'], ...F('sitelink')] }),
    'sauvegarde': base({ gestes: [['aller', 'backup'], ['cliquer', '#bk-key-btn'], ...F('bkkey')] }),
    'téléphone': base({ telephone: true, gestes: [['cliquer', '#mm-open'], ['touche', 'Escape'], ['aller', 'devices'], ['aller', 'reports']] }),
    'gestionnaire': base({ api: api({ 'auth/me': { ...r['auth/me'], user: { ...r['auth/me'].user, role: 'manager', roleLabel: 'Gestionnaire de site', can: { operate: true, manage: true, admin: false } } } }), gestes: [['aller', 'accounts'], ['aller', 'sites'], ['aller', 'settings']] }),
    'passerelle perdue': base({ gestes: [['api', 'devices', 'coupé'], ['tic', 5000], ['api', 'devices', r.devices], ['tic', 5000]] })
  };
}
