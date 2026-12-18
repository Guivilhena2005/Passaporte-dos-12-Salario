import {POTS} from '../../config/constants.js';
export const monthLabel=month=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
export const dateLabel=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)?date.split('-').reverse().join('/'):'Sem data';
export const potLabel=key=>POTS.find(p=>p.key===key)?.name||'Sem pote';
export const sumAmounts=rows=>rows.reduce((sum,r)=>sum+(Number.isSafeInteger(r.amount)?r.amount:0),0);
export const monthRecords=(rows,month)=>rows.filter(r=>String(r.date||'').startsWith(month+'-'));
export const percent=(used,total)=>total>0?Math.max(0,Math.min(100,Math.round(used/total*100))):used>0?100:0;
export function categoryTotals(expenses){
  const totals=new Map();
  for(const r of expenses)totals.set(r.category||'Outros',(totals.get(r.category||'Outros')||0)+r.amount);
  return [...totals].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount);
}
export function recentTransactions(incomes,expenses,month,limit=6){
  return [...monthRecords(incomes,month).map(r=>({...r,direction:'in'})),...monthRecords(expenses,month).map(r=>({...r,direction:'out'}))]
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,limit);
}
export function filterExpenses(rows,{month='',search='',category='',pot='all'}={}){
  const query=search.trim().toLocaleLowerCase('pt-BR');
  return rows.filter(r=>(!month||String(r.date).startsWith(month+'-'))&&(!query||[r.name,r.category,r.note].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(query)))&&(!category||r.category===category)&&(pot==='all'||r.pot===pot)).sort((a,b)=>b.date.localeCompare(a.date));
}
export function goalStatus(goal,day){
  return goal.saved>=goal.target?'complete':goal.date&&goal.date<day?'late':'active';
}
export function goalTotals(goals){
  return {saved:goals.reduce((s,g)=>s+Math.round(g.saved*100),0),target:goals.reduce((s,g)=>s+Math.round(g.target*100),0),active:goals.filter(g=>g.saved<g.target).length};
}
