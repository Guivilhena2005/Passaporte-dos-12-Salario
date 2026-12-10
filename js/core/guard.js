import {currentUser,logout} from './auth.js';
const loginUrl=new URL('../../pages/login.html',import.meta.url);
try {
 const user=await currentUser();
 if(!user){window.location.replace(loginUrl.href)}
 else {
   sessionStorage.setItem('passaporte12:activeUser',user.id);
   document.documentElement.classList.add('auth-ready');
   const name=document.getElementById('account-name');
   if(name) name.textContent=user.name;
   const welcome=document.getElementById('welcome-name');
   if(welcome) welcome.textContent='Olá, '+user.name+'!';
   const nav=document.querySelector('#account');
   if(nav){const link=document.createElement('a');link.href='/pages/perfil.html';link.className='account-link';const avatar=document.createElement('span');avatar.className='account-avatar';avatar.textContent=user.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();link.append(avatar);const label=document.createElement('span');label.textContent='Minha conta';link.append(label);nav.replaceChildren(link);}

 }
} catch(e){document.documentElement.classList.add('auth-ready');document.body.innerHTML='<main style="max-width:600px;margin:15vh auto;padding:25px;font:16px system-ui"><h1>Configuração de autenticação necessária</h1><p id="auth-error"></p><a href="'+loginUrl.href+'">Ir para login</a></main>';document.getElementById('auth-error').textContent=e.message}
