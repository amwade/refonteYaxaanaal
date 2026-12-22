// « aujourd'hui à 18:30 » ou « le 7 déc. à 18:30 »
export const quand = (ts) => {
  const d = new Date(ts), t = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `aujourd'hui à ${t}` : `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${t}`;
};
