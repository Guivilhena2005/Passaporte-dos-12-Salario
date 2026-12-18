import {POTS} from '../../config/constants.js';
import {distribute} from './balance.js';

export const KEYS=POTS.map(p=>p.key);
export const DEFAULT_PERCENT=POTS.map(p=>p.percent);
export const MAX=999999999999;
export const validMoney=(n)=>Number.isSafeInteger(n)&&n>=0&&n<=MAX;
export const validMonth=m=>typeof m==='string'&&/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/.test(m);
export const sum=values=>values.reduce((a,b)=>a+b,0);
export function previousMonth(month){
  const [y,m]=month.split('-').map(Number);
  const d=new Date(Date.UTC(y,m-2,1));return d.toISOString().slice(0,7);
}
export function monthPlan(planning,cycles,month){
  const saved=cycles.find(c=>c.month===month);
  return {id:month,month,salary:saved?.salary??planning?.salaryCents??0,
    percents:validPercents(saved?.percents)?saved.percents:validPercents(planning?.percents)?planning.percents:DEFAULT_PERCENT.slice(),items:saved?.items&&typeof saved.items==='object'&&!Array.isArray(saved.items)?Object.fromEntries(Object.entries(saved.items).filter(([k,v])=>KEYS.includes(k)&&Array.isArray(v))):{},
    transfers:Array.isArray(saved?.transfers)?saved.transfers:[],carryFromPrevious:!!saved?.carryFromPrevious,
    closedAt:saved?.closedAt??null,checkin:saved?.checkin??''};
}
export function validPercents(p){return Array.isArray(p)&&p.length===5&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=100)&&sum(p)<=100+1e-9;}
export function validIncomeAllocation(r){
  if(r.kind===undefined)return true; // older receipts need classification, never automatically increase budget
  if(r.kind==='salary')return !r.distribution&&!r.allocations;
  if(r.kind!=='extra'||!['auto','manual','none'].includes(r.distribution))return false;
  if(r.distribution!=='manual')return !r.allocations;
  return Array.isArray(r.allocations)&&r.allocations.length===5&&r.allocations.every(validMoney)&&sum(r.allocations)<=r.amount;
}
export function cycleValidationError(r){
  if(!r||!validMonth(r.month)||r.id!==r.month)return 'Mês ou identificador do ciclo inválido.';
  if(!validMoney(r.salary)||r.salary===0)return 'Informe um salário previsto maior que zero no ciclo antes de adicionar itens.';
  if(!validPercents(r.percents))return 'Os cinco percentuais precisam ser válidos e somar no máximo 100%.';
  if(!r.items||typeof r.items!=='object'||Array.isArray(r.items)||Object.keys(r.items).some(k=>!KEYS.includes(k)))return 'Os itens precisam pertencer a um dos cinco potes.';
  const itemIds=new Set();
  for(const [key,list] of Object.entries(r.items)){
    const label=POTS.find(p=>p.key===key).name;
    if(!Array.isArray(list)||list.length>100)return 'O pote '+label+' aceita até 100 itens.';
    for(const x of list){
      if(!x||typeof x.id!=='string'||!x.id.trim()||x.id.length>150)return 'Identificador de item inválido no pote '+label+'.';
      if(itemIds.has(x.id))return 'Identificador de item duplicado.';
      itemIds.add(x.id);
      if(typeof x.name!=='string'||!x.name.trim()||x.name.length>150)return 'Informe um nome válido para o item do pote '+label+'.';
      if(!validMoney(x.amount))return 'Valor previsto inválido no pote '+label+'.';
      if(Object.keys(x).some(k=>!['id','name','amount','description','target'].includes(k)))return 'Campos desconhecidos no item planejado.';
      if(x.description!==undefined&&(typeof x.description!=='string'||x.description.length>300))return 'A descrição do item deve ter até 300 caracteres no pote '+label+'.';
      if(x.target!==undefined&&!validMoney(x.target))return 'Valor-alvo do item inválido no pote '+label+'.';
    }
  }
  if(!Array.isArray(r.transfers)||r.transfers.length>500||!r.transfers.every(t=>t&&Object.keys(t).every(k=>['from','to','amount'].includes(k))&&KEYS.includes(t.from)&&KEYS.includes(t.to)&&t.from!==t.to&&validMoney(t.amount)&&t.amount>0))return 'Transferências do ciclo inválidas ou limite de 500 atingido.';
  if(typeof r.carryFromPrevious!=='boolean'||!(r.closedAt===null||typeof r.closedAt==='string'&&Number.isFinite(Date.parse(r.closedAt)))||typeof r.checkin!=='string'||r.checkin.length>1000)return 'Dados de encerramento ou reflexão do ciclo inválidos.';
  return null;
}
export function validCycle(r){return cycleValidationError(r)===null;}
function monthRows(rows,month){return rows.filter(r=>String(r.date||'').startsWith(month+'-'));}
export function budgetSummary(planning,cycles,expenses,income,month,override=null){
  const plan=override||monthPlan(planning,cycles,month);
  const receipts=monthRows(income,month), spent=monthRows(expenses,month);
  const received=sum(receipts.map(r=>r.amount)), salaryReceived=sum(receipts.filter(r=>r.kind==='salary').map(r=>r.amount));
  const extras=receipts.filter(r=>r.kind==='extra'), extraTotal=sum(extras.map(r=>r.amount));
  const unclassified=sum(receipts.filter(r=>!r.kind).map(r=>r.amount));
  const actual=sum(spent.map(r=>r.amount)), byPot=KEYS.map(k=>sum(spent.filter(r=>r.pot===k).map(r=>r.amount)));
  let carry=0;
  const previous=previousMonth(month);
  if(plan.carryFromPrevious&&cycles.some(c=>c.month===previous&&c.closedAt))
    carry=Math.max(0,budgetSummary(planning,cycles,expenses,income,previous).cashBalance);
  const base=distribute(plan.salary,plan.percents);
  // Salary base and automatic extras use current percentages; direct allocations are per-receipt values.
  const amounts=base.amounts.slice();
  for(const value of [...extras.filter(r=>r.distribution==='auto').map(r=>r.amount),carry]){
    // Split very large accumulated balances into safe chunks.
    let left=value;while(left>0){const chunk=Math.min(MAX,left);distribute(chunk,plan.percents).amounts.forEach((n,i)=>amounts[i]+=n);left-=chunk;}
  }
  for(const r of extras.filter(r=>r.distribution==='manual'&&validIncomeAllocation(r)))r.allocations.forEach((n,i)=>amounts[i]+=n);
  const transferResults=[];
  for(const t of plan.transfers){
    const from=KEYS.indexOf(t.from),to=KEYS.indexOf(t.to);
    if(from<0||to<0||from===to||!validMoney(t.amount))continue;
    const applied=Math.min(t.amount,Math.max(0,amounts[from]-byPot[from]));
    amounts[from]-=applied;amounts[to]+=applied;transferResults.push({...t,applied});
  }
  const budget=plan.salary+extraTotal+carry, allocated=sum(amounts);
  return {plan,budget,allocated,unallocated:budget-allocated,amounts,received,salaryReceived,extraTotal,unclassified,carry,actual,byPot,
    cashBalance:received+carry-actual,remaining:budget-actual,transferResults,unassigned:actual-sum(byPot)};
}
export function goalPot(goal,today){
  if(!goal?.date)return null;
  const date=new Date((goal.created||today)+'T12:00:00Z');
  if(!Number.isFinite(+date))return null;
  const day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+1);
  const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,last));
  return goal.date<=date.toISOString().slice(0,10)?'quero':'sonho';
}
