import {fillPlannedExpenseForm,makePlannedExpense} from './expenses/expense-record.js';
import {loadData} from '../core/auth.js';
import {POTS} from '../config/constants.js';
import {toCents,distribute} from './salary/balance.js';
import {api,put,today,uid,esc,money,categories,options} from '../core/finance.js';
import {KEYS,monthPlan,budgetSummary,previousMonth,goalPot,validPercents,cycleValidationError} from './salary/monthly-budget.js';

export async function mount(view,context){
  const root=view.querySelector('#finance-root'), $=id=>root.querySelector('#'+CSS.escape(id));
  const [planning,cycles,expenses,income,goals,contributions]=await Promise.all([
    loadData('planning'),api('cycles'),api('expenses'),api('income'),loadData('goals'),api('contributions')]);
  if(context.signal.aborted)return;
  const current=today().slice(0,7);
  let month=current, state=monthPlan(planning,cycles,month), pending=false, failed=false, draft=null, expenseSaving=false, saveMessage='Salvamento automático ativo';
  const monthLabel=m=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
  const name=k=>POTS.find(p=>p.key===k)?.name||k;
  const potSelect=()=>POTS.map(p=>'<option value="'+p.key+'">'+p.name+'</option>').join('');
  const status=(msg,retry=false)=>{const el=$('save-status');if(el)el.textContent=msg;const b=$('retry-save');if(b)b.hidden=!retry;};
  function storeCycle(value){const i=cycles.findIndex(c=>c.month===value.month);if(i<0)cycles.push(value);else cycles[i]=value;}
  async function persist(next){
    if(pending)return;
    const oldCycle=cycles.find(c=>c.month===next.month);
    if(oldCycle&&cycleValidationError(oldCycle)&&Object.keys(oldCycle).some(k=>!['id','month','salary','closedAt','checkin'].includes(k)))throw Error('O ciclo possui dados antigos inconsistentes. Exporte seus dados no Perfil antes de solicitar reparo. Os registros foram preservados.');
    const error=cycleValidationError(next);if(error)throw Error(error);
    draft=structuredClone(next);pending=true;failed=false;saveMessage='Salvando no banco…';render();
    try{
      await put('cycles',draft,cycles.find(c=>c.month===draft.month)||null);storeCycle(draft);state=structuredClone(draft);draft=null;context.markClean?.();saveMessage='Salvo no banco de dados.';status(saveMessage);
    }catch(e){failed=true;saveMessage='Não foi possível salvar. '+e.message+(e.status===409?' Descarte o rascunho e recarregue a página para obter a versão atual.':'');status(saveMessage,true);}
    finally{pending=false;render();}
  }
  context.canLeave=()=>!pending&&!failed&&!expenseSaving;
  window.addEventListener('beforeunload',e=>{if(pending||failed||expenseSaving){e.preventDefault();e.returnValue='';}},{signal:context.signal});
  function render(){
    const open=[...root.querySelectorAll('details[open]')].map(x=>x.id);
    const s=draft||state,b=budgetSummary(planning,cycles,expenses,income,month,s),locked=pending||failed||!!s.closedAt;
    const disabled=locked?'disabled':'', goalMap=Object.fromEntries((goals||[]).map(g=>[g.id,g]));
    const totalReserved=contributions.filter(c=>c.date.startsWith(month+'-')).reduce((a,c)=>a+c.amount,0);
    const reserved=KEYS.map(k=>contributions.filter(c=>c.date.startsWith(month+'-')&&goalPot(goalMap[c.goalId],today())===k).reduce((a,c)=>a+c.amount,0));
    const old=cycles.find(c=>c.month===previousMonth(month));
    const monthOptions=[...new Set([current,month,...cycles.map(c=>c.month),...income.map(r=>r.date.slice(0,7)),...expenses.map(r=>r.date.slice(0,7))])].sort().reverse();
    root.innerHTML=`
      <div class="budget-toolbar"><label>Mês do planejamento <input id="budget-month" type="month" value="${month}" max="${current}" ${pending||failed?'disabled':''}></label><span class="budget-save" id="save-status" role="status">${esc(s.closedAt&&!pending&&!failed?'Ciclo encerrado':saveMessage)}</span><button id="retry-save" class="btn outline" ${failed?'':'hidden'}>Tentar novamente</button><button id="discard-save" class="btn outline" ${failed?'':'hidden'}>Descartar alteração</button></div>
      <section class="budget-hero"><div><p>Orçamento previsto · ${esc(monthLabel(month))}</p><strong>${money(b.budget)}</strong><p>Salário base ${money(s.salary)} · Receitas extras ${money(b.extraTotal)}${b.carry?' · Saldo anterior '+money(b.carry):''}</p></div><div class="budget-hero-side"><span>Recebido de fato <b>${money(b.received)}</b></span><span>Saldo em caixa <b>${money(b.cashBalance)}</b></span><span>Reservado em metas no mês <b class="fin-money">${money(totalReserved)}</b></span><span>Caixa após aportes do mês <b class="fin-money">${money(b.cashBalance-totalReserved)}</b></span></div></section>
      <section class="budget-metrics"><article><small>Distribuído</small><strong>${money(b.allocated)}</strong></article><article><small>Sem distribuição</small><strong>${money(b.unallocated)}</strong></article><article><small>Realizado</small><strong>${money(b.actual)}</strong></article><article><small>Orçamento restante</small><strong class="${b.remaining<0?'budget-over':''}">${money(b.remaining)}</strong></article></section>
      ${b.unclassified?'<p class="budget-notice">Existem <span class="fin-money">'+money(b.unclassified)+'</span> em receitas antigas sem classificação. Edite-as em <a href="receitas.html">Receitas</a> para indicar salário ou renda extra.</p>':''}
      ${b.unassigned?'<p class="budget-notice"><span class="fin-money">'+money(b.unassigned)+'</span> em despesas sem pote. Classifique-as em <a href="despesas.html">Despesas</a>.</p>':''}
      <section class="section budget-edit"><div class="budget-section-head"><div><h2>Distribuição do orçamento</h2><p>Ajuste os percentuais sem ultrapassar 100%.</p></div><button id="reset-percent" class="btn outline" ${disabled}>Restaurar sugestão</button></div>
      <div class="budget-percent-head"><span>Percentuais distribuídos</span><strong id="percent-total">${s.percents.reduce((a,b)=>a+b,0).toFixed(2)}%</strong></div>
      <div class="budget-stack">${POTS.map((p,i)=>'<span class="pot-'+i+'" style="width:'+s.percents[i]+'%"></span>').join('')}</div>
      <div class="budget-pots">${POTS.map((p,i)=>{const allocated=b.amounts[i],spent=b.byPot[i],remain=allocated-spent,items=s.items[p.key]||[];return `
      <article class="finance-card pot-card pot-${i}"><div class="budget-pot-heading"><h3>${p.name}</h3><strong>${money(allocated)}</strong></div>
      <label class="budget-percent-label">Percentual <input data-percent="${i}" type="number" min="0" max="100" step="0.01" value="${s.percents[i]}" ${disabled}></label>
      <div class="budget-progress" role="progressbar" aria-label="Uso do pote ${p.name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,allocated?Math.round(spent/allocated*100):spent?100:0)}"><span style="width:${Math.min(100,allocated?spent/allocated*100:spent?100:0)}%"></span></div>
      <div class="budget-pot-values"><span>Realizado <b>${money(spent)}</b></span><span>Disponível <b class="${remain<0?'budget-over':''}">${money(remain)}</b></span></div>
      ${reserved[i]?'<p class="finance-note">Contribuições a metas: '+money(reserved[i])+' (não são despesas).</p>':''}
      ${remain<0?'<p class="budget-over">Limite do pote ultrapassado.</p>':''}
      <details id="${p.key}"><summary>Itens planejados · ${items.length}</summary>
      <div class="budget-item-list">${items.map(x=>{const actual=expenses.filter(e=>e.date.startsWith(month+'-')&&e.plannedItemId===x.id&&e.pot===p.key).reduce((a,e)=>a+e.amount,0);return `<div class="budget-item"><b>${esc(x.name)}</b><span>Previsto: ${money(x.amount)} · Realizado: ${money(actual)}</span>${x.description?'<small>'+esc(x.description)+'</small>':''}<div class="finance-actions"><button class="btn outline" data-item-edit="${esc(x.id)}" data-pot="${p.key}" ${disabled}>Editar</button><button class="btn outline" data-item-delete="${esc(x.id)}" data-pot="${p.key}" ${disabled}>Excluir</button><button class="btn outline" data-item-spend="${esc(x.id)}" data-pot="${p.key}" ${pending||failed?'disabled':''}>Registrar gasto</button></div></div>`}).join('')||'<p>Nenhum item planejado.</p>'}</div>
      <form class="finance-form budget-item-form" data-pot="${p.key}"><input name="id" type="hidden"><label>Nome<input name="name" maxlength="150" required ${disabled}></label><label>Valor previsto (R$)<input name="amount" type="number" required min="0" max="9999999999.99" step="0.01" ${disabled}></label><label>Observação<input name="description" maxlength="300" ${disabled}></label><button class="btn outline" ${disabled}>Adicionar item</button></form></details></article>`}).join('')}</div></section>
      <details id="budget-simulation" class="section"><summary>Simular um salário diferente</summary><p>Esta simulação não altera seu planejamento.</p><label class="budget-percent-label">Salário simulado (R$)<input id="simulated-salary" type="number" min="0" max="9999999999.99" step=".01" value="${s.salary/100}"></label><p class="budget-simulation-output" id="simulation-output">${POTS.map((p,i)=>p.name+': '+money(distribute(s.salary,s.percents).amounts[i])).join(' · ')}</p></details>
      <section class="section"><h2>Transferência entre potes</h2><p>Transfira orçamento disponível sem mudar o salário ou os percentuais.</p><form class="finance-form" id="transfer-form"><label>Origem<select name="from" ${disabled}>${potSelect()}</select></label><label>Destino<select name="to" ${disabled}>${potSelect()}</select></label><label>Valor (R$)<input name="amount" type="number" min=".01" step=".01" required ${disabled}></label><button class="btn primary" ${disabled}>Transferir</button></form>
      ${b.transferResults.map((t,i)=>'<div class="finance-line"><span>'+name(t.from)+' → '+name(t.to)+' · '+money(t.applied)+(t.applied<t.amount?' (ajustado ao orçamento atual)':'')+'</span><button class="btn outline" data-transfer-delete="'+i+'" '+disabled+'>Desfazer</button></div>').join('')}</section>
      <section class="section"><h2>Ciclo salarial</h2><form class="finance-form" id="salary-form"><label>Salário previsto neste mês (R$)<input name="salary" type="number" required min=".01" max="9999999999.99" step=".01" value="${s.salary/100}" ${disabled}></label><button class="btn outline" ${disabled}>Atualizar salário do ciclo</button><button type="button" id="copy-previous" class="btn outline" ${!old||locked?'disabled':''}>Copiar distribuição anterior</button></form>
      <label class="switch-row"><input id="carry" type="checkbox" ${s.carryFromPrevious?'checked':''} ${!old?.closedAt||locked?'disabled':''}> Aproveitar saldo positivo do ciclo anterior encerrado</label>
      <p class="finance-note">O saldo anterior é distribuído conforme os percentuais atuais. O salário base dos próximos ciclos pode ser alterado no Perfil.</p>
      <form id="checkin" class="finance-form"><label>Reflexão do mês<textarea name="checkin" maxlength="1000" ${disabled}>${esc(s.checkin)}</textarea></label><button class="btn outline" ${disabled}>Salvar reflexão</button></form>
      <button id="close-cycle" class="btn ${s.closedAt?'outline':'primary'}" ${pending||failed?'disabled':''}>${s.closedAt?'Reabrir ciclo':'Encerrar ciclo'}</button><p class="finance-note">O encerramento preserva o planejamento; receitas, despesas e saldos transportados podem ser recalculados quando registros reais forem alterados. Meses sem ciclo salvo usam uma estimativa do salário base.</p></section>
      <section class="section"><h2>Histórico de ciclos</h2><div class="budget-history">${monthOptions.filter(m=>m<=current).map(m=>{const c=monthPlan(planning,cycles,m),x=budgetSummary(planning,cycles,expenses,income,m);return '<button class="budget-history-row" data-month="'+m+'" '+(pending||failed?'disabled':'')+'><span>'+esc(monthLabel(m))+'</span><small>'+(c.closedAt?'Encerrado':cycles.some(z=>z.month===m)?'Em andamento':'Sem planejamento salvo · estimativa')+'</small><b>'+money(x.budget)+' · saldo '+money(x.cashBalance)+'</b></button>'}).join('')}</div></section>
      <dialog id="spend-dialog"><form id="spend-form" class="finance-form"><h2>Registrar gasto do item</h2><input type="hidden" name="plannedItemId"><input type="hidden" name="pot"><label>Descrição<input name="name" required maxlength="150"></label><label>Valor realizado (R$)<input name="amount" required type="number" step=".01" min=".01"></label><label>Data<input name="date" required type="date" min="${month}-01" max="${month}-${new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate()}"></label><label>Categoria<select name="category">${options(categories)}</select></label><p id="spend-status" role="status"></p><button class="btn primary" type="submit">Registrar despesa</button><button id="cancel-spend" type="button" class="btn outline">Cancelar</button></form></dialog>`;
    $('spend-dialog').addEventListener('cancel',e=>{if(expenseSaving)e.preventDefault();});
    open.forEach(id=>$(id)?.setAttribute('open',''));
    if(context.url.hash)try{$(decodeURIComponent(context.url.hash.slice(1)))?.setAttribute('open','');}catch{}
  }
  const changeMonth=m=>{if(pending||failed||!/^\d{4}-\d{2}$/.test(m)||m>current)return;month=m;state=monthPlan(planning,cycles,month);draft=null;context.markClean?.();render();};
  const action=fn=>context.track(async e=>{try{await fn(e);}catch(err){alert(err.message);render();}});
  root.onchange=action(async e=>{
    const t=e.target;if(t.id==='simulated-salary')return;if(t.id==='budget-month'){changeMonth(t.value);return;}
    if(pending||failed||state.closedAt)return;
    const next=structuredClone(state);
    if(t.matches('[data-percent]')){
      if(!t.value||!t.validity.valid)throw Error('Percentual inválido.');
      next.percents[Number(t.dataset.percent)]=Number(t.value);
      if(!validPercents(next.percents))throw Error('Reduza outro pote antes de ultrapassar 100%.');
    }else if(t.id==='carry')next.carryFromPrevious=t.checked;else return;
    await persist(next);
  });
  root.oninput=e=>{if(e.target.id==='simulated-salary'){try{const d=distribute(toCents(e.target.value),state.percents);$('simulation-output').textContent=POTS.map((p,i)=>p.name+': '+money(d.amounts[i])).join(' · ');}catch{$('simulation-output').textContent='Informe um salário válido.';}}};
  root.onsubmit=action(async e=>{
    e.preventDefault();if(pending||failed)return;const f=e.target,d=Object.fromEntries(new FormData(f)),next=structuredClone(state);
    if(f.id==='spend-form'){
      if(expenseSaving)return;
      const message=$('spend-status'),button=f.querySelector('[type="submit"]');
      expenseSaving=true;button.disabled=true;$('cancel-spend').disabled=true;message.textContent='Registrando despesa…';
      try{
        const record=makePlannedExpense(d,state,uid());
        await put('expenses',record);expenses.push(record);context.markClean?.();render();
      }catch(error){message.textContent=error.message;}
      finally{expenseSaving=false;button.disabled=false;const cancel=$('cancel-spend');if(cancel)cancel.disabled=false;}
      return;
    }
    if(state.closedAt)return;
    if(f.id==='transfer-form'){
      const amount=toCents(d.amount),b=budgetSummary(planning,cycles,expenses,income,month,state),i=KEYS.indexOf(d.from);
      if(d.from===d.to||amount<=0||amount>b.amounts[i]-b.byPot[i])throw Error('Selecione potes diferentes e um valor disponível.');
      next.transfers.push({from:d.from,to:d.to,amount});
    }else if(f.id==='salary-form'){next.salary=toCents(d.salary);if(!next.salary)throw Error('Informe um salário positivo.');}
    else if(f.id==='checkin')next.checkin=d.checkin;
    else if(f.matches('.budget-item-form')){
      const list=next.items[f.dataset.pot]??=[],old=list.find(x=>x.id===d.id);
      const item={...old,id:d.id||uid(),name:d.name.trim(),amount:toCents(d.amount),description:d.description};
      if(!item.name)throw Error('Informe o nome do item.');
      if(old)list[list.indexOf(old)]=item;else list.push(item);
    }else return;
    await persist(next);
  });
  root.onclick=action(async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.id==='cancel-spend'){if(!expenseSaving)$('spend-dialog').close();return;}
    if(b.id==='retry-save'&&draft){await persist(draft);return;}
    if(b.id==='discard-save'){if(confirm('Descartar alteração ainda não salva?')){draft=null;failed=false;saveMessage='Alteração descartada';context.markClean?.();render();}return;}
    if(pending||failed||expenseSaving)return;
    if(b.dataset.month){changeMonth(b.dataset.month);return;}
    const next=structuredClone(state),k=b.dataset.pot;
    if(b.dataset.itemSpend){const item=state.items[k]?.find(x=>x.id===b.dataset.itemSpend),f=$('spend-form');fillPlannedExpenseForm(f,item,k,month===current?today():month+'-01');$('spend-status').textContent='';$('spend-dialog').showModal();return;}
    if(b.id==='close-cycle'){if(!confirm(state.closedAt?'Reabrir o planejamento?':'Encerrar o planejamento deste mês?'))return;next.closedAt=state.closedAt?null:new Date().toISOString();}
    else if(state.closedAt)return;
    else if(b.id==='copy-previous'){const old=cycles.find(c=>c.month===previousMonth(month));if(!old)return;next.percents=(old.percents||planning.percents).slice();}
    else if(b.id==='reset-percent')next.percents=POTS.map(p=>p.percent);
    else if(b.dataset.transferDelete!==undefined)next.transfers.splice(Number(b.dataset.transferDelete),1);
    else if(b.dataset.itemDelete){if(!confirm('Excluir item planejado? Os gastos registrados serão preservados.'))return;next.items[k]=next.items[k].filter(x=>x.id!==b.dataset.itemDelete);}
    else if(b.dataset.itemEdit){const item=state.items[k].find(x=>x.id===b.dataset.itemEdit),f=root.querySelector('.budget-item-form[data-pot="'+k+'"]');f.elements.id.value=item.id;f.elements.name.value=item.name;f.elements.amount.value=item.amount/100;f.elements.description.value=item.description||'';context.markDirty?.();f.querySelector('button').textContent='Salvar item';f.elements.name.focus();return;}
    else return;
    await persist(next);
  });
  render();
  if(state.salary>0&&!cycles.some(c=>c.month===month))await persist(state);
}
