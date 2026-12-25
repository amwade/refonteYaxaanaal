const studio=document.querySelector('#studio'),story=document.querySelector('#story'),detail=document.querySelector('#detail')
const layout='horizon';let theme=document.body.dataset.theme, topic=0
Object.assign(paths,{
sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
moon:'M21 14a9 9 0 0 1-11-11 9.4 9.4 0 1 0 11 11Z',
power:'M14 2 4 14h7l-1 8 10-12h-7z',
wallet:'M3 6h18v14H3z M3 6l14-4v4 M21 11h-6v4h6',
server:'M3 3h18v7H3z M3 14h18v7H3zM6 6.5h1m-1 11h1',
chart:'M3 3v18h18M7 15l4-6 4 3 6-8',
close:'M6 6l12 12M6 18 18 6'})
const topics=ops?[
 ['server','Supervision','Surveillez la disponibilité des sites et identifiez les passerelles hors ligne.','Regroupez les incidents par client et consultez les tickets à traiter depuis la console.','Sites en ligne','18 / 20','2 sites à vérifier',[12,13,13,15,14,17,16,18]],
 ['wallet','Facturation','Retrouvez les abonnements, les échéances et les règlements en FCFA.','Distinguez les factures à venir des impayés et ouvrez la fiche du client concerné.','Revenu mensuel récurrent','265 000 FCFA','5 abonnements actifs',[95,135,130,165,190,185,240,265]],
 ['shield','Accès sécurisé','Une seconde vérification suit la saisie du mot de passe.','Le Super Admin utilise un code à six chiffres. Les connexions de cette maquette sont simulées.','Étapes de connexion','Deux facteurs','Mot de passe et code temporaire',null]
]:[
 ['home','Domotique','Regroupez les équipements par pièce et activez vos scénarios en un geste.','Retrouvez les éclairages, la climatisation et les prises. Le mode absence permet de préparer votre départ.','Équipements en ligne','8 / 9','Villa Almadies · Dakar',[5,5,7,8,8,7,8,8]],
 ['power','Énergie','Suivez la consommation du site et le crédit de votre compteur Woyofal.','Comparez les périodes, consultez les mesures du compteur principal et téléchargez vos rapports.','Consommation du jour','8,42 kWh','Puissance actuelle · 1 087 W',[.6,.5,1.2,2.1,1.4,1.2,2.2,1.6]],
 ['shield','Sécurité','Consultez vos alertes et vérifiez l’état des accès depuis un seul espace.','Les permissions de votre compte déterminent les sites accessibles et les commandes autorisées.','Protection du site','Mode présence','Surveillance des accès',null]
]
const logo='<div class="brand"><img src="logo.png" alt="">Yaxaanaal</div>'
function controls(){
 const group=(name,items,value)=>'<div class="switcher" role="group" aria-label="'+name+'">'+items.map(([key,label,i])=>`<button type="button" data-choice="${key}" aria-pressed="${key===value}">${i?icon(i,16):''}${label}</button>`).join('')+'</div>'
 studio.innerHTML=`<div class="profile">${icon(ops?'shield':'home',17)} ${ops?'Super Admin':'Espace client'} <span>· Maquettes</span></div>${group('Thème',[['clair','Clair','sun'],['sombre','Sombre','moon']],theme)}`
}
function paint(){
 document.body.dataset.style=layout
 document.body.dataset.theme=theme
 controls()
 const buttons=topics.map(([i,n],k)=>`<button data-topic="${k}" aria-haspopup="dialog">${icon(i,17)}${n}</button>`).join('')
 const intro=ops?'Supervisez les sites clients, gérez les abonnements et suivez les paiements.':'Pilotez les équipements de votre maison ou de votre entreprise, où que vous soyez.'
 story.innerHTML=logo+`<div class="message"><div class="kicker">${ops?'Administration SaaS':'Espaces connectés'}</div><h1>${ops?'Votre plateforme,<br><span>une seule console.</span>':'Tous vos espaces,<br><span>à portée de main.</span>'}</h1><p>${intro}</p><div class="topics">${buttons}</div></div><div class="art"></div>`
}
studio.onclick=e=>{
 const b=e.target.closest('[data-choice]');if(!b)return
 const v=b.dataset.choice
 if(['clair','sombre'].includes(v))theme=v;else return
 paint();studio.querySelector('[data-choice="'+v+'"]').focus({preventScroll:true})
}
story.onclick=e=>{
 const b=e.target.closest('[data-topic]');if(!b)return
 topic=Number(b.dataset.topic)
 const [i,n,d,m]=topics[topic]
 detail.innerHTML=`<div class="dialoghead">${icon(i,26)}<button aria-label="Fermer">${icon('close')}</button></div><h2>${n}</h2><p>${d}</p><p>${m}</p>`
 detail.querySelector('button').onclick=()=>detail.close()
 detail.showModal()
}
paint()