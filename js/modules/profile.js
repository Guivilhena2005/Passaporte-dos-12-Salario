import {jsonRequest,announceSessionChange,endSession} from '../core/api-cache.js';
import {currentUser,logout} from '../core/auth.js';
export async function mount(view, context) {
const $=id=>view.querySelector('#'+CSS.escape(id));
const user=await currentUser();if(user){$('profile-name').textContent=user.name;$('profile-email').textContent=user.email;$('profile-avatar').textContent=user.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();}
const form=$('preferences');let prefs={};try{prefs=JSON.parse(localStorage.getItem('pass-preferences')||'{}')}catch{}for(const k of ['theme','density','avatar'])if(prefs[k])form.elements[k].value=prefs[k];for(const k of ['hidden','motion'])form.elements[k].checked=!!prefs[k];form.onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(form));d.hidden=form.elements.hidden.checked;d.motion=form.elements.motion.checked;try{localStorage.setItem('pass-preferences',JSON.stringify(d));window.dispatchEvent(new CustomEvent('pass-preferences',{detail:d}));$('profile-status').textContent='Preferências salvas.';context.markClean?.()}catch{$('profile-status').textContent='Não foi possível salvar neste navegador.'}};$('profile-logout').onclick=async()=>{try{await logout()}catch(e){$('profile-status').textContent=e.message}};$('install-profile').onclick=async()=>{if(window.passInstall){await window.passInstall.prompt();window.passInstall=null}else $('install-help').textContent='Use a opção Instalar aplicativo ou Adicionar à tela inicial no menu do navegador.'};


let busy=false;
$('export-backup').onclick=context.track(async()=>{
 if(busy)return;busy=true;const b=$('export-backup');b.disabled=true;
 try{const {data}=await jsonRequest('/account/export');const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='passaporte-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('account-feedback').textContent='Backup exportado. Guarde-o em uma pasta privada.';}
 catch(e){$('account-feedback').textContent=e.message;}finally{busy=false;b.disabled=false;}
});
const dialog=$('delete-account-dialog');
$('delete-account').onclick=()=>{if(!busy){$('delete-account-form').reset();$('delete-feedback').textContent='';dialog.showModal();}};
$('cancel-delete').onclick=()=>{if(!busy)dialog.close();};
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
$('delete-account-form').onsubmit=context.track(async e=>{
 e.preventDefault();if(busy)return;busy=true;const b=e.target.querySelector('[type=submit]');b.disabled=true;
 try{await jsonRequest('/account',{method:'DELETE',body:JSON.stringify({password:e.target.elements.password.value})});announceSessionChange();endSession(true,'/');}
 catch(err){$('delete-feedback').textContent=err.message;}finally{busy=false;b.disabled=false;}
});
}
