import {api,put,remove,today,uid,esc,money} from '../core/finance.js';
import {loadData} from '../core/auth.js';
import {POTS} from '../config/constants.js';
import {toCents} from './salary/balance.js';
import {budgetSummary,monthPlan,validIncomeAllocation} from './salary/monthly-budget.js';

export async function mount(view,context){
  const root=view.querySelector('#finance-root'),$=id=>root.querySelector('#'+CSS.escape(id));
  const [planning,cycles,expenses,income]=await Promise.all([loadData('planning'),api('cycles'),api('expenses'),api('income')]);
  if(context.signal.aborted)return;
  let editing=null,month=today().slice(0,7);
  const current=today().slice(0,7);
  const kindLabel=r=>r.kind==='salary'?'Salário':r.kind==='extra'?'Receita extra':'Sem classificação';
  const distributionLabel=r=>r.distribution==='auto'?'Percentuais atuais':r.distribution==='manual'?'Potes específicos':r.distribution==='none'?'Não distribuída':'';
  function render(){
    const b=budgetSummary(planning,cycles,expenses,income,month),rows=income.filter(r=>r.date.startsWith(month+'-')).sort((a,b)=>b.date.localeCompare(a.date)),confirmed=rows.some(r=>r.kind==='salary');
    root.innerHTML=`
      <div class="budget-toolbar"><label>Mês <input id="income-month" type="month" value="${month}"></label><a href="planejamento.html" class="btn outline">Abrir planejamento</a></div>
      <section class="budget-hero"><div><p>Entradas recebidas</p><strong>${money(b.received)}</strong><p>Salário recebido ${money(b.salaryReceived)} · Extras ${money(b.extraTotal)}</p></div><div class="budget-hero-side"><span>Despesas <b>${money(b.actual)}</b></span><span>Saldo em caixa <b>${money(b.cashBalance)}</b></span></div></section>
      <div class="budget-metrics"><article><small>Salário previsto</small><strong>${money(b.plan.salary)}</strong></article><article><small>Orçamento do mês</small><strong>${money(b.budget)}</strong></article><article><small>Receitas sem classificação</small><strong>${money(b.unclassified)}</strong></article></div>
      <section class="section"><div class="budget-section-head"><div><h2>Salário do mês</h2><p>Confirme somente quando receber. O salário já faz parte do orçamento previsto.</p></div><button id="confirm-salary" class="btn primary" ${confirmed?'disabled':''}>${confirmed?'Salário confirmado':'Confirmar recebimento'}</button></div></section>
      <section class="section"><h2 id="income-heading">Registrar receita</h2>
      <form id="income-form" class="finance-form"><label>Tipo<select name="kind"><option value="extra">Receita extra</option><option value="salary">Salário</option></select></label><label>Descrição<input name="name" maxlength="150" required></label><label>Valor (R$)<input name="amount" type="number" min=".01" max="9999999999.99" step=".01" required></label><label>Data<input name="date" type="date" required value="${month===current?today():month+'-01'}"></label>
      <fieldset id="distribution-fields" class="budget-distribution"><legend>Destino da receita extra</legend><label><input type="radio" name="distribution" value="auto" checked> Distribuir conforme percentuais</label><label><input type="radio" name="distribution" value="pot"> Direcionar para um pote</label><label><input type="radio" name="distribution" value="manual"> Distribuir manualmente</label><label><input type="radio" name="distribution" value="none"> Manter sem distribuição</label><label id="specific-pot" hidden>Pote<select name="pot">${POTS.map(p=>'<option value="'+p.key+'">'+p.name+'</option>').join('')}</select></label><div id="manual-values" class="budget-manual" hidden>${POTS.map((p,i)=>'<label>'+p.name+' (R$)<input name="alloc'+i+'" type="number" min="0" step=".01" value="0"></label>').join('')}</div><p id="allocation-preview" role="status"></p></fieldset>
      <button class="btn primary" id="income-submit">Registrar receita</button><button type="button" class="btn outline" id="cancel-edit" hidden>Cancelar edição</button></form></section>
      <section class="section"><h2>Receitas registradas</h2>${rows.map(r=>`<div class="finance-line"><span><b>${esc(r.name)}</b><br><small>${esc(r.date)} · ${kindLabel(r)} ${distributionLabel(r)?' · '+distributionLabel(r):''}</small></span><strong class="fin-money">${money(r.amount)}</strong><div class="finance-actions"><button class="btn outline" data-edit="${esc(r.id)}">Editar</button><button class="btn outline" data-delete="${esc(r.id)}">Excluir</button></div></div>`).join('')||'<p>Nenhuma receita registrada neste mês.</p>'}</section>
      <section class="section"><h2>Saídas do mês</h2>${expenses.filter(x=>x.date.startsWith(month+'-')).map(x=>'<div class="finance-line"><span>'+esc(x.name)+'</span><b class="fin-money">'+money(x.amount)+'</b></div>').join('')||'<p>Nenhuma despesa registrada.</p>'}<a href="despesas.html">Gerenciar despesas</a></section>`;
    preview();
  }
  function preview(){
    const f=$('income-form'),kind=f.elements.kind.value,mode=f.elements.distribution.value;
    $('distribution-fields').hidden=kind==='salary';$('specific-pot').hidden=mode!=='pot';$('manual-values').hidden=mode!=='manual';
    let amount=Number(f.elements.amount.value)||0;
    const distributed=mode==='manual'?POTS.reduce((s,_,i)=>s+(Number(f.elements['alloc'+i].value)||0),0):mode==='none'?0:amount;
    $('allocation-preview').textContent=mode==='manual'?'Distribuído: '+money(Math.round(distributed*100))+' · Restante: '+money(Math.round((amount-distributed)*100)):mode==='none'?'O valor ficará disponível para distribuição futura.':mode==='auto'?'O valor acompanha os percentuais do ciclo.':'Todo o valor será destinado ao pote escolhido.';
  }
  function edit(r){
    context.markDirty?.();
    const f=$('income-form');editing=r.id;f.elements.name.value=r.name;f.elements.amount.value=r.amount/100;f.elements.date.value=r.date;f.elements.kind.value=r.kind||'extra';
    f.elements.distribution.value=r.distribution||'auto';POTS.forEach((p,i)=>f.elements['alloc'+i].value=(r.allocations?.[i]||0)/100);
    $('income-heading').textContent=r.kind?'Editar receita':'Classificar receita antiga';$('income-submit').textContent='Salvar alterações';$('cancel-edit').hidden=false;preview();f.scrollIntoView({block:'center',behavior:'smooth'});
  }
  root.oninput=e=>{if(e.target.closest('#income-form'))preview();};
  root.onchange=e=>{if(e.target.id==='income-month'){month=e.target.value||current;editing=null;context.markClean?.();render();}else if(e.target.closest('#income-form'))preview();};
  const action=fn=>context.track(async e=>{try{await fn(e);}catch(err){alert(err.message);}});
  let busy=false;
  root.onsubmit=action(async e=>{
    e.preventDefault();if(busy||e.target.id!=='income-form')return;const f=e.target,d=Object.fromEntries(new FormData(f)),a=toCents(d.amount);
    let r={id:editing||uid(),name:d.name.trim(),amount:a,date:d.date,kind:d.kind};
    if(d.kind==='salary'){
      if(income.some(x=>x.id!==r.id&&x.kind==='salary'&&x.date.startsWith(r.date.slice(0,7)+'-')))throw Error('Já existe um salário confirmado neste mês. Edite o registro.');
    }else{
      r.distribution=d.distribution==='pot'?'manual':d.distribution;
      if(d.distribution==='manual')r.allocations=POTS.map((_,i)=>toCents(d['alloc'+i]||0));
      if(d.distribution==='pot')r.allocations=POTS.map(p=>p.key===d.pot?a:0);
    }
    if(!a||!r.name||!validIncomeAllocation(r))throw Error('Confira valores e distribuição: não ultrapasse a receita.');
    busy=true;$('income-submit').disabled=true;
    try{await put('income',r,income.find(x=>x.id===r.id)||null);const i=income.findIndex(x=>x.id===r.id);if(i<0)income.push(r);else income[i]=r;month=r.date.slice(0,7);editing=null;context.markClean?.();render();}
    finally{busy=false;const button=$('income-submit');if(button)button.disabled=false;}
  });
  root.onclick=action(async e=>{
    const b=e.target.closest('button');if(!b||busy)return;
    if(b.id==='confirm-salary'){
      const f=$('income-form');editing=null;f.reset();context.markDirty?.();f.elements.kind.value='salary';f.elements.name.value='Salário';f.elements.amount.value=monthPlan(planning,cycles,month).salary/100;preview();f.scrollIntoView({behavior:'smooth',block:'center'});
    }else if(b.id==='cancel-edit'){editing=null;context.markClean?.();render();}
    else if(b.dataset.edit)edit(income.find(x=>x.id===b.dataset.edit));
    else if(b.dataset.delete&&confirm('Excluir receita? O orçamento será recalculado.')){
      busy=true;try{await remove('income',b.dataset.delete,income.find(x=>x.id===b.dataset.delete));income.splice(income.findIndex(x=>x.id===b.dataset.delete),1);editing=null;render();}finally{busy=false;}
    }
  });
  render();
}
