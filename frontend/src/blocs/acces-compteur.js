// Champs d'accès d'un compteur (blocs/AccesCompteur.vue) : valeurs de départ, contrôle avant l'envoi et corps de la requête
export const accesDe = (m) => ({ host: m?.host || '', password: '', cle: Boolean(m?.localKey), deviceId: m?.deviceId || '', version: '' });

export function corpsAcces(f, m) {
  if (!f.host.trim()) throw new Error("Saisissez l'adresse IP du compteur");
  const base = { host: f.host.trim(), password: f.password, via: f.ou };
  if (!f.cle) return base;
  if (!f.deviceId.trim()) throw new Error("Saisissez l'identifiant de l'appareil");
  if (m ? f.password && f.password.length !== 16 : f.password.length !== 16) throw new Error('La clé locale a exactement 16 signes');
  return { ...base, deviceId: f.deviceId.trim(), ...(m ? {} : { protocol: 'cle-locale' }), ...(f.version ? { version: f.version } : {}) };
}
