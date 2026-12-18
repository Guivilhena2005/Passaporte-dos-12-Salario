import {jsonRequest,announceSessionChange} from '../../core/api-cache.js';
const $=id=>document.getElementById(id);let id=null,busy=false;
const feedback=text=>$('status').textContent=text;
async function action(form,fn){if(busy)return;busy=true;const b=form.querySelector('[type=submit]');b.disabled=true;try{await fn();}catch(e){feedback(e.message);}finally{b.disabled=false;busy=false;}}
$('recovery').onsubmit=e=>{e.preventDefault();void action(e.target,async()=>{
 const r=await jsonRequest('/auth/recover',{method:'POST',body:JSON.stringify({email:$('email').value})});id=r.challengeId;$('recovery').hidden=true;$('reset').hidden=false;feedback(r.message);$('code').focus();
});};
$('reset').onsubmit=e=>{e.preventDefault();void action(e.target,async()=>{
 const password=$('new-password').value;if(password!==$('confirmation').value)throw Error('As senhas não coincidem.');
 await jsonRequest('/auth/reset-password',{method:'POST',body:JSON.stringify({challengeId:id,code:$('code').value,password})});$('reset').reset();$('reset').hidden=true;id=null;announceSessionChange();feedback('Senha atualizada. Volte ao login para entrar com a nova senha.');
});};
$('repeat').onclick=()=>{if(busy)return;id=null;$('reset').reset();$('reset').hidden=true;$('recovery').hidden=false;feedback('Aguarde pelo menos 60 segundos após a última solicitação.');};
