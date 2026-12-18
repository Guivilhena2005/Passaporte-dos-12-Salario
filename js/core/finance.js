import {readData,writeData,cache} from './api-cache.js';
export async function api(type,id,method='GET',body){
  const key='/finance/'+type, path=key+(id?'/'+encodeURIComponent(id):'');
  if(method==='GET')return readData(path);
  return (await writeData(path,key,{method,body:body?JSON.stringify(body):undefined})).data;
}
export const put=(t,r,expected=null)=>api(t,r.id,'PUT',{record:r,expected});
export async function contribute(r){try{return await put('contributions',r);}finally{cache.invalidate('/data/goals');}}
export const remove=(t,id,expected)=>api(t,id,'DELETE',{expected});
export const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
export const uid=()=>crypto.randomUUID();
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const $=id=>document.getElementById(id);
export const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
export const cents=n=>Math.round(Number(n)*100);
export function handle(fn){return async e=>{e?.preventDefault();try{await fn(e)}catch(err){alert(err.message)}}}
export const categories=['Alimentação','Moradia','Transporte','Saúde','Educação','Lazer','Outros'];
export const options=(a)=>a.map(x=>`<option>${esc(x)}</option>`).join('');
