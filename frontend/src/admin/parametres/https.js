import { reactive } from 'vue';
import { api, post } from '../api.js';
import { toast } from '../../commun/session.js';

export const HTTPS = reactive({ v: null, erreurChargement: '', erreur: '', occupe: {} });
export async function loadHttps() {
  try { HTTPS.v = await api('/https'); HTTPS.erreurChargement = ''; } catch (e) { if (e.status !== 401) HTTPS.erreurChargement = e.message; }
}
export async function regler(key, box) {
  const on = box.checked;
  HTTPS.erreur = ''; HTTPS.occupe[key] = true;
  try {
    HTTPS.v = await post('/https', { [key]: on });
    toast(key === 'force' ? (on ? 'HTTPS obligatoire sur le réseau local' : 'HTTP de nouveau permis sur le réseau local')
      : (on ? 'Connexion exigée pour la supervision' : 'Supervision libre sur le réseau local (connexion toujours exigée depuis l\'extérieur)'));
  } catch (err) { box.checked = !on; HTTPS.erreur = err.message; }
  finally { HTTPS.occupe[key] = false; }
}
