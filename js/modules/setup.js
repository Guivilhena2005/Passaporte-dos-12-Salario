import {startSession,jsonRequest} from '../core/api-cache.js';
import {currentUser,loadData} from '../core/auth.js';
import {money,$} from '../core/finance.js';
let step=0;const form=$('setup-form'),salary=$('salary'),day=$('day'),status=$('setup-status');
function render(){document.querySelectorAll('[data-step]').forEach((el,i)=>{el.hidden=i!==step;el.querySelectorAll('input').forEach(x=>x.disabled=i!==step)});$('step-label').textContent=`Etapa ${step+1} de 4`;$('step-progress').value=step+1;$('back').disabled=step===0;$('next').textContent=step===3?'Concluir configuração':'Continuar';$('review').textContent=`Salário: ${money(Math.round(Number(salary.value)*100))} · Pagamento: dia ${day.value}`;}
let expected=null,ready=false; $('next').disabled=true;
try{const user=await currentUser();if(!user)location.replace('/pages/login.html');else{startSession(user);const d=(await jsonRequest('/setup')).data;const p=await loadData('planning');expected={day:d||null,salaryCents:p?.salaryCents??null};if(p?.salaryCents)salary.value=p.salaryCents/100;if(d)day.value=d;ready=true;$('next').disabled=false;render();}}catch(e){status.textContent=e.message;}
$('back').onclick=()=>{step=Math.max(0,step-1);render()};form.onsubmit=async e=>{e.preventDefault();if(!ready)return;if(step<3){step++;render();return}const b=$('next');b.disabled=true;try{await jsonRequest('/setup',{method:'PUT',body:JSON.stringify({salaryCents:Math.round(Number(salary.value)*100),day:Number(day.value),expected})});location.replace('/pages/inicio.html')}catch(e){status.textContent=e.message;b.disabled=false}};
