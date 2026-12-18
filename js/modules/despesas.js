import {api,put,remove,today,uid,esc,money,categories,options} from '../core/finance.js';
import {POTS} from '../config/constants.js';
import {reflectionQuestions} from './expenses/before-spending.js';
import {expenseValidationError} from './expenses/expense-record.js';
import {toCents} from './salary/balance.js';
import {dateLabel,monthLabel,potLabel,monthRecords,sumAmounts,filterExpenses,categoryTotals,percent} from './shared/finance-view.js';

export async function mount(view,context){
  const root=view.querySelector('#finance-root'),$=id=>root.querySelector('#'+CSS.escape(id));
  const [expenses,recurring]=await Promise.all([api('expenses'),api('recurring')]);
  if(context.signal.aborted)return;
  const current=today().slice(0,7);
  let filters={month:current,search:'',category:'',pot:'all'},busy=false;
  const potOptions='<option value="">Sem pote</option>'+POTS.map(p=>`<option value="${p.key}">${p.name}</option>`).join('');
  const label=status=>({active:'Ativa',paused:'Pausada',closed:'Encerrada'})[status]||status;
  const recurringId=x=>'rec-'+x.id+'-'+current;
  const paid=x=>expenses.some(e=>e.id===recurringId(x));
  const eligible=x=>x.status==='active'&&x.start<=today();
  const setForm=(form,data,keys)=>keys.forEach(k=>{form.elements.namedItem(k).value=k==='amount'?data[k]/100:(data[k]??'');});
  function upsert(list,record){const i=list.findIndex(r=>r.id===record.id);if(i===-1)list.push(record);else list[i]=record;}
  function drop(list,id){const i=list.findIndex(r=>r.id===id);if(i!==-1)list.splice(i,1);}
  function status(message,error=false){$('expense-feedback').textContent=message;$('expense-feedback').classList.toggle('fin-negative',error);}
  const intro=view.querySelector('.intro');intro.classList.add('fin-page-head');intro.innerHTML='<div><h1>Despesas</h1><p>Veja para onde seu dinheiro está indo e acompanhe suas contas.</p></div><div class="fin-actions"><a class="btn outline" href="receitas.html#income-form">Registrar receita</a><button class="btn primary" type="button" id="new-expense">+ Nova despesa</button></div>';
  root.innerHTML=`
    <div class="fin-expense-summary">
      <section class="fin-balance fin-expense-hero"><div class="fin-balance-label"><span id="expense-month-label">Total gasto no mês</span><span class="fin-dark-chip">Realizado</span></div><strong id="expense-total-value" class="fin-money">—</strong><p id="expense-count"></p></section>
      <article class="fin-panel fin-metric"><small>Recorrências ativas</small><strong id="active-recurring">—</strong><span>Contas cadastradas</span></article>
      <article class="fin-panel fin-metric"><small>A pagar neste mês</small><strong class="fin-money" id="recurring-pending">—</strong><span id="pending-count"></span></article>
    </div>
    <div class="fin-expense-columns">
      <section class="fin-panel fin-entry"><div class="fin-section-head"><div><h2 id="expense-heading">Nova despesa</h2><p>Registre apenas valores efetivamente gastos.</p></div></div>
      <form id="expense" class="fin-form"><input name="id" type="hidden"><label>Descrição<input name="name" placeholder="Ex.: Transporte" required maxlength="150"></label><div class="fin-form-grid"><label>Valor (R$)<input name="amount" type="number" placeholder="0,00" min=".01" max="9999999999.99" step=".01" required></label><label>Data<input name="date" type="date" value="${today()}" required></label></div><div class="fin-form-grid"><label>Categoria<select name="category">${options(categories)}</select></label><label>Pote<select name="pot">${potOptions}</select></label></div><label>Observação<input name="note" placeholder="Opcional" maxlength="500"></label><details class="fin-reflection"><summary>Antes de gastar</summary><ul>${reflectionQuestions.map(q=>'<li>'+esc(q)+'</li>').join('')}</ul></details><button class="btn primary" type="submit">Registrar despesa</button><button class="btn outline" type="button" id="cancel-expense" hidden>Cancelar edição</button></form><p id="expense-feedback" role="status" class="fin-feedback"></p>
      </section>
      <section class="fin-panel fin-history"><div class="fin-section-head"><div><h2>Histórico de despesas</h2><p>Encontre e acompanhe seus pagamentos.</p></div><button class="btn outline" id="clear-filters">Limpar filtros</button></div><div class="fin-filter-grid"><label>Buscar<input id="filter-search" type="search" placeholder="Nome, categoria..."></label><label>Mês<input id="filter-month" type="month" value="${current}"></label><label>Categoria<select id="filter-cat"><option value="">Todas</option>${options(categories)}</select></label><label>Pote<select id="filter-pot"><option value="all">Todos</option>${potOptions}</select></label></div><div class="fin-filter-total"><span id="filter-count"></span><b id="filter-total" class="fin-money"></b></div><div id="expense-list" class="fin-expense-list"></div></section>
    </div>
    <div class="fin-recurring-layout"><section class="fin-panel"><div class="fin-section-head"><div><h2>Contas recorrentes</h2><p>Pagamentos previstos e controle de recorrências.</p></div><button class="btn outline" id="new-recurring">+ Nova conta</button></div><div id="recurring-list" class="fin-recurring-list"></div></section>
    <section class="fin-panel fin-entry" id="recurring-editor"><h2 id="recurring-heading">Nova conta recorrente</h2><form id="recurring" class="fin-form"><input name="id" type="hidden"><label>Descrição<input name="name" required maxlength="150"></label><label>Valor previsto (R$)<input name="amount" type="number" min=".01" max="9999999999.99" step=".01" required></label><div class="fin-form-grid"><label>Início<input name="start" type="date" value="${today()}" required></label><label>Dia de vencimento<input name="day" type="number" min="1" max="31" required></label></div><div class="fin-form-grid"><label>Categoria<select name="category">${options(categories)}</select></label><label>Pote<select name="pot">${potOptions}</select></label></div><button class="btn primary" type="submit">Salvar recorrência</button><button class="btn outline" id="cancel-recurring" type="button" hidden>Cancelar edição</button></form><p id="recurring-feedback" class="fin-feedback" role="status"></p></section></div>
    <section class="fin-panel"><div class="fin-section-head"><h2>Gastos por categoria</h2><span id="category-period" class="fin-note"></span></div><div id="expense-categories" class="fin-categories"></div></section>`;
  function draw(){
    const rows=filters.month?monthRecords(expenses,filters.month):expenses;
    const total=sumAmounts(rows),pending=recurring.filter(r=>eligible(r)&&!paid(r));
    $('expense-month-label').textContent=filters.month?'Total gasto · '+monthLabel(filters.month):'Total gasto · todos os meses';
    $('expense-total-value').textContent=money(total);$('expense-count').textContent=rows.length+' despesa(s) registradas';
    $('active-recurring').textContent=recurring.filter(r=>r.status==='active').length;$('recurring-pending').textContent=money(sumAmounts(pending));$('pending-count').textContent=pending.length+' conta(s) sem pagamento';
    const filtered=filterExpenses(expenses,filters);
    $('filter-count').textContent=filtered.length+' resultado(s)';$('filter-total').textContent=money(sumAmounts(filtered));
    $('expense-list').innerHTML=filtered.map(r=>`<article class="fin-expense-row"><div class="fin-expense-row-main"><span class="fin-txn-icon fin-out" aria-hidden="true">↗</span><div><b>${esc(r.name)}</b><small>${esc(r.category)} · ${dateLabel(r.date)}</small></div><strong class="fin-money">${money(r.amount)}</strong></div><div class="fin-expense-row-foot"><span class="fin-chip">${esc(potLabel(r.pot))}</span>${r.plannedItemId?'<span class="fin-chip">Item planejado</span>':''}${r.note?'<small>'+esc(r.note)+'</small>':''}<div class="fin-row-actions"><button type="button" data-edit="${esc(r.id)}" class="fin-text-button">Editar</button><button type="button" data-delete="${esc(r.id)}" class="fin-text-button fin-negative">Excluir</button></div></div></article>`).join('')||'<p class="fin-empty">Nenhuma despesa encontrada. Registre uma nova ou ajuste os filtros.</p>';
    $('recurring-list').innerHTML=recurring.map(r=>`<article class="fin-recurring-card"><div class="fin-section-head"><div><h3>${esc(r.name)}</h3><p>Vencimento dia ${r.day} · ${esc(potLabel(r.pot))}</p></div><span class="fin-chip ${r.status==='active'?'fin-chip-green':''}">${esc(label(r.status))}</span></div><strong class="fin-money">${money(r.amount)}</strong><p class="fin-note">Início: ${dateLabel(r.start)} · ${esc(r.category)}</p><div class="fin-actions">${r.status==='closed'?'<button class="btn outline" data-rec-delete="'+esc(r.id)+'">Excluir</button>':'<button class="btn outline" data-rec-edit="'+esc(r.id)+'">Editar</button><button class="btn outline" data-rec-status="'+esc(r.id)+'">'+(r.status==='active'?'Pausar':'Reativar')+'</button><button class="btn outline" data-rec-close="'+esc(r.id)+'">Cancelar</button>'}${eligible(r)?paid(r)?'<span class="fin-chip fin-chip-green">Pago neste mês</span>':'<button class="btn success" data-pay="'+esc(r.id)+'">Registrar pagamento</button>':''}</div></article>`).join('')||'<p class="fin-empty">Nenhuma conta recorrente cadastrada.</p>';
    $('category-period').textContent=filters.month?monthLabel(filters.month):'Todos os meses';
    $('expense-categories').innerHTML=categoryTotals(rows).map(r=>`<div><div class="fin-labels"><b>${esc(r.name)}</b><b class="fin-money">${money(r.amount)}</b></div><div class="fin-meter"><span style="width:${percent(r.amount,total)}%"></span></div></div>`).join('')||'<p class="fin-empty">Sem despesas no período.</p>';
  }
  const resetExpense=()=>{$('expense').reset();$('expense').elements.namedItem('id').value='';$('expense-heading').textContent='Nova despesa';$('expense').querySelector('[type=submit]').textContent='Registrar despesa';$('cancel-expense').hidden=true;};
  const resetRecurring=()=>{$('recurring').reset();$('recurring').elements.namedItem('id').value='';$('recurring-heading').textContent='Nova conta recorrente';$('cancel-recurring').hidden=true;};
  function scrollTo(form){form.scrollIntoView({behavior:'smooth',block:'center'});form.elements.namedItem('name').focus({preventScroll:true});}
  function applyFilters(){filters={search:$('filter-search').value,month:$('filter-month').value,category:$('filter-cat').value,pot:$('filter-pot').value};draw();}
  for(const id of ['filter-search','filter-month','filter-cat','filter-pot'])$(id).addEventListener(id==='filter-search'?'input':'change',applyFilters);
  async function action(fn,feedbackId){
    if(busy)return;busy=true;
    const controls=[...root.querySelectorAll('button')].map(b=>[b,b.disabled]);controls.forEach(([b])=>b.disabled=true);
    try{await fn();}catch(e){if(feedbackId){$(feedbackId).textContent=e.message;$(feedbackId).classList.add('fin-negative');}else alert(e.message);}
    finally{busy=false;controls.forEach(([b,disabled])=>{if(b.isConnected)b.disabled=disabled;});}
  }
  $('expense').onsubmit=context.track(async e=>{e.preventDefault();await action(async()=>{
    const d=Object.fromEntries(new FormData(e.target)),old=expenses.find(x=>x.id===d.id);
    const r={...d,id:d.id||uid(),name:d.name.trim(),amount:toCents(d.amount),...(old?.plannedItemId&&old.pot===d.pot&&old.date.slice(0,7)===d.date.slice(0,7)?{plannedItemId:old.plannedItemId}:{})};
    const error=expenseValidationError(r);if(error)throw Error(error);
    if(!confirm(reflectionQuestions.join('\n')+'\n\nContinuar com o registro?'))return;
    await put('expenses',r);upsert(expenses,r);resetExpense();$('filter-month').value=r.date.slice(0,7);applyFilters();status('Despesa salva.');
  },'expense-feedback');});
  $('recurring').onsubmit=context.track(async e=>{e.preventDefault();await action(async()=>{
    const d=Object.fromEntries(new FormData(e.target)),old=recurring.find(r=>r.id===d.id),r={...d,id:d.id||uid(),name:d.name.trim(),amount:toCents(d.amount),day:Number(d.day),status:old?.status||'active'};
    await put('recurring',r);upsert(recurring,r);resetRecurring();draw();$('recurring-feedback').classList.remove('fin-negative');$('recurring-feedback').textContent='Recorrência salva.';
  },'recurring-feedback');});
  intro.querySelector('#new-expense').onclick=()=>{if(!busy){resetExpense();scrollTo($('expense'));}};
  root.onclick=context.track(async e=>{
    const b=e.target.closest('button');if(!b||busy||b.type==='submit'&&b.form)return;
    const d=b.dataset;
    if(b.id==='cancel-expense'){resetExpense();status('');return;}
    if(b.id==='cancel-recurring'||b.id==='new-recurring'){resetRecurring();scrollTo($('recurring'));return;}
    if(b.id==='clear-filters'){ $('filter-search').value='';$('filter-month').value='';$('filter-cat').value='';$('filter-pot').value='all';applyFilters();return;}
    if(d.edit){const x=expenses.find(r=>r.id===d.edit);if(!x)return;setForm($('expense'),x,['id','name','amount','date','category','pot','note']);$('expense-heading').textContent='Editar despesa';$('expense').querySelector('[type=submit]').textContent='Salvar alteração';$('cancel-expense').hidden=false;scrollTo($('expense'));return;}
    if(d.recEdit){const x=recurring.find(r=>r.id===d.recEdit);if(!x)return;setForm($('recurring'),x,['id','name','amount','start','day','category','pot']);$('recurring-heading').textContent='Editar conta recorrente';$('cancel-recurring').hidden=false;scrollTo($('recurring'));return;}
    await action(async()=>{
      if(d.delete){if(!confirm('Excluir despesa?'))return;await remove('expenses',d.delete);drop(expenses,d.delete);if($('expense').elements.namedItem('id').value===d.delete)resetExpense();}
      else if(d.recDelete){if(!confirm('Excluir a recorrência? Os pagamentos anteriores serão mantidos.'))return;await remove('recurring',d.recDelete);drop(recurring,d.recDelete);if($('recurring').elements.namedItem('id').value===d.recDelete)resetRecurring();}
      else if(d.recStatus||d.recClose){const x=recurring.find(r=>r.id===(d.recStatus||d.recClose));if(!x)return;if(d.recClose&&!confirm('Encerrar esta recorrência?'))return;const r={...x,status:d.recClose?'closed':x.status==='active'?'paused':'active'};await put('recurring',r);upsert(recurring,r);}
      else if(d.pay){const x=recurring.find(r=>r.id===d.pay);if(!x||!eligible(x)||paid(x))return;const r={id:recurringId(x),name:x.name,amount:x.amount,date:today(),category:x.category,pot:x.pot||'',note:'Pagamento recorrente'};await put('expenses',r);upsert(expenses,r);}
      else return;draw();
    });
  });
  draw();
}
