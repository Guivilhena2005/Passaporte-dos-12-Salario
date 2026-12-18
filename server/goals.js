import {isDeepStrictEqual} from 'node:util';
const MAX=999999999999;
export function validDate(v){return typeof v==='string'&&/^(19\d\d|[2-9]\d{3})-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
export function realCents(v){return typeof v==='number'&&Number.isFinite(v)&&v>=0&&Math.abs(v*100-Math.round(v*100))<0.001&&Math.round(v*100)<=MAX?Math.round(v*100):null;}
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function validGoals(list,previous=[]){
  if(!Array.isArray(list)||list.length>200||new Set(list.map(g=>g?.id)).size!==list.length)return false;
  return list.every(g=>{
    if(!g||!str(g.id,145)||!str(g.name,150)||!(realCents(g.target)>0)||realCents(g.saved)===null)return false;
    const old=previous.find(x=>x.id===g.id);
    if(old && isDeepStrictEqual(old,g))return true; // legacy untouched
    if(!validDate(g.created)||!validDate(g.date)||g.date<g.created)return false;
    return old?g.saved===old.saved&&g.created===old.created:g.saved===0;
  });
}
export function applyContribution(goals,record){
  const goal=goals.find(g=>g.id===record.goalId);
  if(!goal)throw Object.assign(Error('Meta não encontrada.'),{status:404});
  const current=realCents(goal.saved);
  if(current===null||current+record.amount>MAX)throw Object.assign(Error('Valor acumulado inválido ou acima do limite.'),{status:400});
  return goals.map(g=>g.id===record.goalId?{...g,saved:(current+record.amount)/100}:g);
}
export async function contribute(client,userId,record){
  const {rows:[row]}=await client.query("SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo='goals'",[userId]);
  const goals=row?.conteudo||[];
  const {rows:[existing]}=await client.query("SELECT payload, payload=$3::jsonb AS matches FROM finance_records WHERE usuario_id=$1 AND tipo='contributions' AND id=$2",[userId,record.id,JSON.stringify(record)]);
  if(existing){if(!existing.matches)throw Object.assign(Error('Identificador de contribuição já utilizado.'),{status:409});return goals;}
  const next=applyContribution(goals,record);
  await client.query("INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,'contributions',$2,$3::jsonb)",[userId,record.id,JSON.stringify(record)]);
  await client.query("UPDATE dados_usuario SET conteudo=$2::jsonb,atualizado_em=NOW() WHERE usuario_id=$1 AND tipo='goals'",[userId,JSON.stringify(next)]);
  return next;
}
