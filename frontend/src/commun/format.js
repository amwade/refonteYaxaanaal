export const nf = (n, d = 0) => (n == null || !Number.isFinite(Number(n)) ? '–' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const kwh = (wh) => nf((wh || 0) / 1000, (wh || 0) < 10000 ? 2 : 1);
export const hhmm = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const plural = (n, s, p = `${s}s`) => (n > 1 ? p : s);
export const cap1 = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
const midnight = () => { const m = new Date(); m.setHours(0, 0, 0, 0); return m.getTime(); };
export const when = (ts) => (ts >= midnight() ? hhmm(ts) : ts >= midnight() - 86400000 ? `hier ${hhmm(ts)}` : `le ${new Date(ts).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`);
