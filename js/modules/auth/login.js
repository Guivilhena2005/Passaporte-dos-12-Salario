import {announceSessionChange} from '../../core/api-cache.js';
import {currentUser,login} from '../../core/auth.js';

const $=id=>document.getElementById(id);
const form=$('form'),verification=$('verification-form');
let mode='login',challengeId=null,pending=null,timer=null,resendAt=0,busy=false;

function message(id,text,ok=false){
  const field=$(id);
  field.textContent=text;
  field.className=ok?'feedback ok':'feedback';
}
function passwordVisibility(show){
  $('password').type=show?'text':'password';
  $('toggle-password').setAttribute('aria-pressed',String(show));
  $('toggle-password').setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha');
  $('toggle-password').title=show?'Ocultar senha':'Mostrar senha';
}
function setMode(next,{email='',name=''}={}){
  mode=next;
  const sign=next==='signup';
  $('form-title').textContent=sign?'Crie sua conta':'Boas-vindas de volta!';
  $('form-subtitle').textContent=sign?'Comece a organizar seus salários e acompanhar seus objetivos.':'Entre na sua conta para continuar sua jornada.';
  $('submit').textContent=sign?'Criar minha conta':'Entrar na minha conta';
  $('name-row').hidden=!sign;
  $('name').required=sign;
  $('confirm-row').hidden=!sign;
  $('confirm-password').required=sign;
  $('password-hint').hidden=!sign;
  $('password').setAttribute('aria-describedby',sign?'password-hint':'');
  $('switch-prompt').textContent=sign?'Já tem uma conta?':'Ainda não tem uma conta?';
  $('switch-mode').textContent=sign?'Entrar':'Criar conta';
  $('password').autocomplete=sign?'new-password':'current-password';
  $('password').minLength=sign?10:1;
  form.reset();
  $('email').value=email;
  $('name').value=name;
  passwordVisibility(false);
  message('feedback','');
  document.title=(sign?'Criar conta':'Entrar')+' | Passaporte dos 12 Salários';
}
function setBusy(value,button,loadingText){
  busy=value;
  if(value){
    button.dataset.idleText=button.textContent;
    button.textContent=loadingText;
    button.setAttribute('aria-busy','true');
  }else{
    if(button.dataset.idleText)button.textContent=button.dataset.idleText;
    delete button.dataset.idleText;
    button.removeAttribute('aria-busy');
  }
  $('submit').disabled=value;
  $('verify-submit').disabled=value;
  $('switch-mode').disabled=value;
  $('cancel-code').disabled=value;
  $('resend-code').disabled=value||Date.now()<resendAt;
}
$('switch-mode').addEventListener('click',()=>{
  if(busy)return;
  const email=$('email').value;
  setMode(mode==='login'?'signup':'login',{email});
  $(mode==='signup'?'name':'email').focus();
});
$('toggle-password').addEventListener('click',()=>passwordVisibility($('password').type==='password'));
$('email-code').addEventListener('input',()=>{
  $('email-code').value=$('email-code').value.replace(/\D/g,'').slice(0,6);
});

async function post(path,data){
  const response=await fetch('/api/auth/'+path,{
    method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(body.error||'Não foi possível concluir a solicitação. Tente novamente.');
  return body;
}
function updateCooldown(){
  const left=Math.max(0,Math.ceil((resendAt-Date.now())/1000));
  const button=$('resend-code');
  button.disabled=busy||left>0;
  button.textContent=left?'Reenviar em '+left+'s':'Reenviar código';
  if(!left){clearInterval(timer);timer=null;}
}
function cooldown(){
  clearInterval(timer);
  resendAt=Date.now()+60000;
  updateCooldown();
  timer=setInterval(updateCooldown,1000);
}
function showCode(){
  form.hidden=true;
  $('form-links').hidden=true;
  verification.hidden=false;
  $('form-title').textContent='Confirme seu e-mail';
  $('form-subtitle').textContent='Enviamos um código de verificação para '+pending.email+'.';
  document.title='Confirme seu e-mail | Passaporte dos 12 Salários';
  // The pending password is required by the existing resend endpoint, not stored on disk.
  $('password').value='';
  $('confirm-password').value='';
  passwordVisibility(false);
  verification.reset();
  message('code-feedback','');
  $('email-code').focus();
}
form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy)return;
  const submit=$('submit');
  setBusy(true,submit,mode==='signup'?'Enviando código…':'Entrando…');
  message('feedback','');
  try{
    const email=$('email').value.trim(),password=$('password').value;
    if(mode==='signup'){
      if(password!==$('confirm-password').value)throw Error('As senhas não coincidem. Confira os campos.');
      if(new TextEncoder().encode(password).length>72)throw Error('A senha deve ter no máximo 72 bytes.');
      const details={name:$('name').value.trim(),email,password};
      if(!details.name)throw Error('Informe seu nome.');
      const result=await post('register',details);
      if(!result.challengeId)throw Error('Não foi possível iniciar a verificação.');
      challengeId=result.challengeId;
      pending=details;
      showCode();
      cooldown();
    }else{
      await login(email,password);
      location.replace('/pages/inicio.html');
    }
  }catch(err){message('feedback',err.message||'Falha ao entrar. Tente novamente.');}
  finally{setBusy(false,submit);}
});
verification.addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy||!challengeId)return;
  const button=$('verify-submit');
  setBusy(true,button,'Verificando…');
  message('code-feedback','');
  try{
    await post('verify-email',{challengeId,code:$('email-code').value});
    pending=null;challengeId=null;
    clearInterval(timer);
    announceSessionChange();
    location.replace('/pages/inicio.html');
  }catch(err){message('code-feedback',err.message||'Não foi possível verificar o código.');}
  finally{setBusy(false,button);}
});
$('resend-code').addEventListener('click',async()=>{
  if(busy||!pending||Date.now()<resendAt)return;
  const button=$('resend-code');
  setBusy(true,button,'Enviando…');
  message('code-feedback','');
  try{
    const result=await post('register',pending);
    if(!result.challengeId)throw Error('Não foi possível obter um novo código.');
    challengeId=result.challengeId;
    $('email-code').value='';
    message('code-feedback','Novo código enviado. Confira seu e-mail.',true);
    cooldown();
  }catch(err){message('code-feedback',err.message||'Não foi possível reenviar o código.');}
  finally{setBusy(false,button);updateCooldown();}
});
$('cancel-code').addEventListener('click',()=>{
  if(busy)return;
  const previous={email:pending?.email||'',name:pending?.name||''};
  pending=null;challengeId=null;resendAt=0;
  clearInterval(timer);
  verification.hidden=true;
  form.hidden=false;
  $('form-links').hidden=false;
  setMode('signup',previous);
  $('password').focus();
});
setMode(new URLSearchParams(location.search).get('mode')==='signup'?'signup':'login');
currentUser().then(user=>{if(user)location.replace('/pages/inicio.html');}).catch(()=>message('feedback','Servidor indisponível. Tente novamente em instantes.'));
