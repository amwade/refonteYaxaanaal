// Images gardées à chaque intrusion : adresse d'une image et instant affiché
import { enc } from '../../etat/api.js';

export const image = (e, n) => `/api/intrusions/${enc(e.id)}/${n}`;
export const instant = (ts) => new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
