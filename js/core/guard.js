import {startSession,cache} from './api-cache.js';
import {startRouter} from './router.js';
import {currentUser,logout} from './auth.js';
const loginUrl=new URL('../../pages/login.html',import.meta.url);
try {
 const [user, setupResponse]=await Promise.all([currentUser(), fetch('/api/setup',{cache:'no-store'}).catch(()=>null)]);
 if(!user){window.location.replace(loginUrl.href)}
 else {
   if(!setupResponse?.ok)throw Error('Não foi possível consultar a configuração inicial.');
   const setup=(await setupResponse.json()).data;
   if(!setup&&!location.pathname.endsWith('/boas-vindas.html')){location.replace('/pages/boas-vindas.html');}else{
   sessionStorage.setItem('passaporte12:activeUser',user.id);
   startSession(user);
   document.documentElement.classList.add('auth-ready');
   const name=document.getElementById('account-name');
   if(name) name.textContent=user.name;
   const welcome=document.getElementById('welcome-name');
   if(welcome) welcome.textContent='Olá, '+user.name+'!';
   const nav=document.querySelector('#account');
   if(nav){
     const initials=(user.name||'Conta').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
     nav.innerHTML=`<div class="account-panel"><a class="account-link" href="/pages/perfil.html" aria-label="Abrir meu perfil"><span class="account-avatar"></span><span class="account-copy"><strong></strong><small>Minha conta</small></span><svg class="account-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></a><button class="account-exit" type="button" aria-label="Sair da conta" title="Sair da conta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 17l5-5-5-5m5 5H3m10-9h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg><span>Sair da conta</span></button><small class="account-status" role="status"></small></div>`;
     nav.querySelector('.account-avatar').textContent=initials;
     nav.querySelector('.account-copy strong').textContent=user.name||'Minha conta';
     const exit=nav.querySelector('.account-exit');
     exit.addEventListener('click',async()=>{if(cache.pending){alert('Aguarde o salvamento.');return;}exit.disabled=true;try{await logout()}catch(e){nav.querySelector('.account-status').textContent=e.message;exit.disabled=false}});
   }
   startRouter(user);

 }
 }
} catch(e){document.documentElement.classList.add('auth-ready');document.body.innerHTML='<main style="max-width:600px;margin:15vh auto;padding:25px;font:16px system-ui"><h1>Configuração de autenticação necessária</h1><p id="auth-error"></p><a href="'+loginUrl.href+'">Ir para login</a></main>';document.getElementById('auth-error').textContent=e.message}
