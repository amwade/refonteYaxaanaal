// Adaptateur pur pour le format de Meters.view. Ne jamais sommer les relais avec le compteur.
const valeur = n => Number.isFinite(n) ? n : null
const watts = n => valeur(n) === null ? null : Math.round(n * 1000)
export function carte(m) {
  const live = m?.online === true
  const phases = live && Array.isArray(m.phases) ? m.phases.map((p,i)=>({
    phase:'L'+(i+1), v:valeur(p.v), a:valeur(p.a), p:watts(p.kw), s:watts(p.kva), pf:valeur(p.pf), hz:valeur(p.hz)
  })) : []
  return {nom:m?.name || 'Compteur principal', etat:live?'ok':m?.state || 'absent',
    total:live?watts(m.powerKw):null, phases, triphase:phases.length===3,
    energie:m?.today?.coverage>0?valeur(m.today.kwh):null,
    couverture:valeur(m?.today?.coverage), souscription:valeur(m?.contract?.subscribedKw)}
}
