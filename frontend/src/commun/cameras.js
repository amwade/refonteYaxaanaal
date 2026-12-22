// Images fixes des caméras, partagées par la supervision et le mur de caméras.
// Elles passent par la passerelle : le navigateur ne parle jamais à la caméra, le mot de passe reste sur la passerelle.
import { reactive } from 'vue';

export const SNAP = { url: reactive(new Map()), ts: reactive(new Map()), err: reactive(new Map()), at: new Map(), busy: new Set() };
export const camPaused = (c) => c.snapshotPausedUntil > Date.now();

export async function chargerImage(id) {
  SNAP.busy.add(id); SNAP.at.set(id, Date.now());
  try {
    const res = await fetch(`/api/cameras/${encodeURIComponent(id)}/snapshot`, { cache: 'no-store' });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erreur ${res.status}`);
    const url = URL.createObjectURL(await res.blob());
    const old = SNAP.url.get(id);
    SNAP.url.set(id, url); SNAP.ts.set(id, Date.now()); SNAP.err.delete(id);
    if (old) setTimeout(() => URL.revokeObjectURL(old), 2000);
  } catch (e) { SNAP.err.set(id, e.message); }
  finally { SNAP.busy.delete(id); SNAP.at.set(id, Date.now()); }
}
