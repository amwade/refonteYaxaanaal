const ops=document.body.classList.contains('ops'),panel=document.querySelector('#panel')
const paths={
 home:'M3 10l9-7 9 7v10H3z M9 20v-7h6v7',
 shield:'M12 2L3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
 user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2q0-5 8-5t8 5v2',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 hidden:'M3 3l18 18 M9 5q8-2 13 7l-3 4 M5 8l-3 4q5 8 13 6',
 arrow:'M4 12h16m-7-7 7 7-7 7',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6M12 7v.5',
 phone:'M6 2h12v20H6Z M11 18h2'}
const icon=(name,size=19)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
const chip='<div class="chip">'+icon(ops?'shield':'home',16)+(ops?'Super Admin · SaaS':'Espace client')+'</div>'
const demo='<div class="hint">'+icon('info',16)+'<span><b>Mode démonstration</b> · Identifiants fictifs préremplis. Aucune donnée de connexion n’est envoyée.</span></div>'
const back='<button type="button" class="secondary" id="back">Retour à la connexion</button>'
const next=label=>'<button class="primary" type="submit">'+label+icon('arrow')+'</button>'
const user=ops?'admin@demo.example':'ahmed@demo.example'
function show(html){
 panel.innerHTML=chip+html+demo
 const b=panel.querySelector('#back')
 if(b)b.onclick=login
 const h=panel.querySelector('h2');h.tabIndex=-1;h.style.outline='none'
}
function login(){
 show('<h2>'+(ops?'Console de gestion':'Bienvenue')+'</h2><p>'+(ops?'Accès réservé aux administrateurs de la plateforme.':'Connectez-vous pour retrouver vos sites et vos équipements.')+'</p><form autocomplete="off"><label for="login">Identifiant '+(ops?'administrateur':'')+'</label><div class="control">'+icon('user')+'<input id="login" readonly value="'+user+'"></div><div class="line"><label for="pass">Mot de passe</label><button type="button" class="link" id="lost">Mot de passe oublié ?</button></div><div class="control">'+icon('lock')+'<input id="pass" readonly type="password" value="Yaxa-Demo-26"><button type="button" class="eye" id="eye" aria-label="Afficher le mot de passe">'+icon('eye')+'</button></div>'+next(ops?'Continuer':'Se connecter')+'</form>')
 const eye=panel.querySelector('#eye'),pass=panel.querySelector('#pass')
 eye.onclick=()=>{const reveal=pass.type==='password';pass.type=reveal?'text':'password';eye.innerHTML=icon(reveal?'hidden':'eye');eye.setAttribute('aria-label',(reveal?'Masquer':'Afficher')+' le mot de passe')}
 panel.querySelector('#lost').onclick=recovery
 panel.querySelector('form').onsubmit=e=>{e.preventDefault();if(ops)verify();else done()}
}
function recovery(){
 show('<h2>Mot de passe oublié ?</h2><p>Recevez un code de récupération à l’adresse associée à votre compte.</p><form><label for="account">Identifiant</label><div class="control">'+icon('user')+'<input id="account" readonly value="'+user+'"></div>'+next('Simuler l’envoi du code')+back+'</form>')
 panel.querySelector('form').onsubmit=e=>{e.preventDefault();show('<h2>Vérifiez votre messagerie</h2><p>Si ce compte existe, un code de récupération sera envoyé à son adresse e-mail. Dans cette maquette, aucun message n’est expédié.</p>'+back)}
}
function verify(){
 show('<h2>Double authentification</h2><p>Confirmez votre identité avec le code à six chiffres de votre application d’authentification.</p><form><div class="code" aria-label="Code de démonstration">'+[3,1,6,0,8,2].map(n=>'<span>'+n+'</span>').join('')+'</div><small>Code fictif de démonstration</small>'+next('Accéder à la console')+back+'</form>')
 panel.querySelector('form').onsubmit=e=>{e.preventDefault();done()}
}
login()

function done(){
 show('<h2>Fin de la démonstration</h2><p>Après validation par le serveur, vous accéderez à '+(ops?'la console Super Admin.':'votre espace client.')+'</p>'+back)
}
