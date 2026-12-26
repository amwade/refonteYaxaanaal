// Champs d'accès d'un compteur (blocs/AccesCompteur.vue, blocs/AccesEnLigne.vue) : valeurs de départ, contrôle avant l'envoi et corps de la requête
export const accesDe = (m) => ({ host: m?.host || '', password: '', cle: Boolean(m?.localKey), deviceId: m?.deviceId || '', version: '' });

export function corpsAcces(f, m) {
  if (!f.host.trim()) throw new Error("Saisissez l'adresse IP du compteur");
  const base = { host: f.host.trim(), password: f.password, via: f.ou };
  if (!f.cle) return base;
  if (!f.deviceId.trim()) throw new Error("Saisissez l'identifiant de l'appareil");
  if (m ? f.password && f.password.length !== 16 : f.password.length !== 16) throw new Error('La clé locale a exactement 16 signes');
  return { ...base, deviceId: f.deviceId.trim(), ...(m ? {} : { protocol: 'cle-locale' }), ...(f.version ? { version: f.version } : {}) };
}

// Service en ligne du fabricant : centres de données connus de la passerelle (adapter/service-en-ligne.js)
export const CENTRES = [['eu-centre', 'Europe centrale (Central Europe)'], ['eu-ouest', "Europe de l'Ouest (Western Europe)"], ['us-ouest', "Amérique de l'Ouest (Western America)"], ['us-est', "Amérique de l'Est (Eastern America)"]];
export const accesEnLigneDe = (m) => ({ centre: m?.centre || '', accessId: '', secret: '', appareil: (m?.onlineService && m.deviceId) || '' });

export function corpsEnLigne(f, m) {
  const accessId = f.accessId.trim(), password = f.secret.trim(), deviceId = f.appareil.trim();
  if (!f.centre) throw new Error('Choisissez le centre de données du projet');
  if (!m && !accessId) throw new Error("Saisissez l'Access ID du projet");
  if (!m && !password) throw new Error("Saisissez l'Access Secret du projet");
  if (!deviceId) throw new Error('Saisissez le Device ID du compteur');
  return { ...(m ? {} : { protocol: 'service-en-ligne' }), centre: f.centre, accessId, password, deviceId };
}
