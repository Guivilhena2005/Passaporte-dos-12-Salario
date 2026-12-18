import {api,put,remove,today,uid,esc,money,categories,options} from '../core/finance.js';
import {POTS} from '../config/constants.js';
import {reflectionQuestions} from './expenses/before-spending.js';
import {expenseValidationError} from './expenses/expense-record.js';
import {toCents} from './salary/balance.js';
import {dateLabel,monthLabel,potLabel,monthRecords,sumAmounts,filterExpenses,categoryTotals,percent} from './shared/finance-view.js';

// Stable category colors and unrounded cumulative chart segments.
const CHART_COLORS=['#589df5','#8c79d6','#42a6b5','#50a878','#e9a255','#d87699','#8da1bd'];
export function expenseCategorySegments(rows){
  const total=sumAmounts(rows);if(!total)return [];
  let end=0;const totals=categoryTotals(rows);
  return totals.map((r,i)=>{
    const start=end;end=i===totals.length-1?100:Math.min(100,end+r.amount/total*100);
    return {...r,start,end,color:CHART_COLORS[Math.max(0,categories.indexOf(r.name))%CHART_COLORS.length]};
  });
}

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
  const intro=view.querySelector('.intro');view.classList.add('expense-workspace');intro.classList.add('fin-page-head','expense-page-head');intro.innerHTML='<div><h1>Despesas</h1><p>Controle seus gastos e pagamentos.</p></div><div class="fin-actions"><a class="btn outline" href="receitas.html#income-form">Registrar receita</a><button class="btn primary" type="button" id="new-expense"><span aria-hidden="true">+</span> Nova despesa</button></div>';
  root.innerHTML=`
    <section class="expense-overview" aria-label="Resumo financeiro">
      <div class="expense-hero"><div class="expense-hero-top"><span>Total de despesas</span><span class="expense-period" id="expense-month-label"></span></div><strong class="fin-money" id="expense-total-value">—</strong><p id="expense-count"></p><div class="expense-hero-bottom"><span>Valor efetivamente gasto</span><a href="planejamento.html">Ver planejamento <span aria-hidden="true">→</span></a></div></div>
      <div class="expense-stat"><div class="expense-stat-icon" aria-hidden="true"><span class="expense-calendar"></span></div><div><small>Contas a pagar neste mês</small><strong class="fin-money" id="recurring-pending">—</strong><p id="pending-count"></p></div></div>
      <div class="expense-stat"><div class="expense-stat-icon" aria-hidden="true"><span class="expense-repeat">↻</span></div><div><small>Recorrências ativas</small><strong id="active-recurring">—</strong><p>Contas cadastradas</p></div></div>
    </section>
    <p id="expense-notice" class="expense-notice" role="status" hidden></p>
    <div class="expense-main-grid">
      <section class="expense-card expense-history"><div class="expense-card-heading"><div><h2>Movimentações</h2><p>Histórico de despesas</p></div><label class="expense-month-picker"><span>Mês</span><input type="month" id="filter-month" value="${current}"></label></div>
      <div class="expense-search"><label class="expense-search-field"><span class="expense-search-icon" aria-hidden="true"></span><input type="search" id="filter-search" placeholder="Buscar uma despesa..." aria-label="Buscar uma despesa"></label><details class="expense-filters" id="expense-filters"><summary>Filtros <span aria-hidden="true">⌄</span></summary><div class="expense-filter-pop"><label>Categoria<select id="filter-cat"><option value="">Todas</option>${options(categories)}</select></label><label>Pote<select id="filter-pot"><option value="all">Todos</option>${potOptions}</select></label><button class="btn outline" type="button" id="clear-filters">Limpar filtros</button></div></details></div>
      <div class="expense-ledger-heading"><span>Descrição</span><span>Data</span><span>Valor</span><span class="expense-action-heading">Ações</span></div><div id="expense-list" class="expense-ledger"></div>
      <div class="expense-ledger-footer"><span id="filter-count"></span><div>Total filtrado <b id="filter-total" class="fin-money"></b></div></div></section>
      <section class="expense-card expense-breakdown"><div class="expense-card-heading"><div><h2>Por categoria</h2><p id="category-period"></p></div></div><div id="expense-categories"></div></section>
    </div>
    <section class="expense-card expense-recurring"><div class="expense-card-heading"><div><h2>Contas recorrentes</h2><p>Acompanhe os próximos pagamentos.</p></div><button class="btn outline" type="button" id="new-recurring">+ Nova conta</button></div><div id="recurring-list" class="expense-recurring-grid"></div></section>
    <dialog class="expense-dialog" id="expense-dialog" aria-labelledby="expense-heading"><div class="expense-dialog-head"><div><h2 id="expense-heading">Nova despesa</h2><p>Registre um valor efetivamente gasto.</p></div><button class="expense-close" data-close-dialog="expense-dialog" type="button" aria-label="Fechar">×</button></div><form id="expense" class="fin-form"><input name="id" type="hidden"><label>Descrição<input name="name" placeholder="Ex.: Transporte" required maxlength="150"></label><div class="fin-form-grid"><label>Valor (R$)<input name="amount" type="number" placeholder="0,00" min=".01" max="9999999999.99" step=".01" required></label><label>Data<input name="date" type="date" value="${today()}" required></label></div><div class="fin-form-grid"><label>Categoria<select name="category">${options(categories)}</select></label><label>Pote<select name="pot">${potOptions}</select></label></div><label>Observação<input name="note" placeholder="Opcional" maxlength="500"></label><details class="fin-reflection"><summary>Antes de gastar</summary><ul>${reflectionQuestions.map(q=>'<li>'+esc(q)+'</li>').join('')}</ul></details><p id="expense-feedback" role="status" class="fin-feedback"></p><div class="expense-dialog-actions"><button class="btn outline" type="button" id="cancel-expense">Cancelar</button><button class="btn primary" type="submit">Registrar despesa</button></div></form></dialog>
    <dialog class="expense-dialog" id="recurring-dialog" aria-labelledby="recurring-heading"><div class="expense-dialog-head"><div><h2 id="recurring-heading">Nova conta recorrente</h2><p>Planeje uma conta mensal.</p></div><button class="expense-close" data-close-dialog="recurring-dialog" type="button" aria-label="Fechar">×</button></div><form id="recurring" class="fin-form"><input name="id" type="hidden"><label>Descrição<input name="name" placeholder="Ex.: Internet" required maxlength="150"></label><label>Valor previsto (R$)<input name="amount" type="number" min=".01" max="9999999999.99" step=".01" required></label><div class="fin-form-grid"><label>Início<input name="start" type="date" value="${today()}" required></label><label>Dia de vencimento<input name="day" type="number" min="1" max="31" required></label></div><div class="fin-form-grid"><label>Categoria<select name="category">${options(categories)}</select></label><label>Pote<select name="pot">${potOptions}</select></label></div><p id="recurring-feedback" class="fin-feedback" role="status"></p><div class="expense-dialog-actions"><button class="btn outline" id="cancel-recurring" type="button">Cancelar</button><button class="btn primary" type="submit">Salvar conta</button></div></form></dialog>`;
  const notify=message=>{const n=$('expense-notice');n.hidden=false;n.textContent=message;};
  const potClass=key=>{const i=POTS.findIndex(p=>p.key===key);return i<0?'expense-no-pot':'pot-'+i;};
  const potIcon=key=>`<span class="expense-pot ${potClass(key)}" aria-hidden="true"><span class="fin-pot-icon"></span></span>`;
  function draw(){
    const rows=filters.month?monthRecords(expenses,filters.month):expenses;
    const total=sumAmounts(rows),pending=recurring.filter(r=>eligible(r)&&!paid(r));
    $('expense-month-label').textContent=filters.month?monthLabel(filters.month):'Todos os meses';
    $('expense-total-value').textContent=money(total);$('expense-count').textContent=rows.length+' despesa(s) registradas';
    $('active-recurring').textContent=recurring.filter(r=>r.status==='active').length;$('recurring-pending').textContent=money(sumAmounts(pending));$('pending-count').textContent=pending.length+' conta(s) sem pagamento';
    const filtered=filterExpenses(expenses,filters);
    $('filter-count').textContent=filtered.length+' resultado(s)';$('filter-total').textContent=money(sumAmounts(filtered));
    $('expense-list').innerHTML=filtered.map(r=>`<article class="expense-ledger-row"><div class="expense-ledger-name">${potIcon(r.pot)}<div><b>${esc(r.name)}</b><small>${esc(r.category)} · ${esc(potLabel(r.pot))}</small>${r.plannedItemId?'<small class="expense-linked">Item planejado</small>':''}${r.note?'<small>'+esc(r.note)+'</small>':''}</div></div><time datetime="${esc(r.date)}">${dateLabel(r.date)}</time><strong class="fin-money">${money(r.amount)}</strong><div class="expense-ledger-actions"><button type="button" data-edit="${esc(r.id)}" class="expense-text-action">Editar</button><button type="button" data-delete="${esc(r.id)}" class="expense-text-action fin-negative">Excluir</button></div></article>`).join('')||'<div class="expense-empty"><span class="expense-empty-mark" aria-hidden="true">—</span><b>Nenhuma despesa encontrada</b><p>Registre uma despesa ou ajuste os filtros.</p><button type="button" class="btn outline" data-new-expense>+ Nova despesa</button></div>';
    $('recurring-list').innerHTML=recurring.map(r=>`<article class="expense-recurring-item"><div class="fin-section-head"><div><h3>${esc(r.name)}</h3><p>Vencimento dia ${r.day} · ${esc(potLabel(r.pot))}</p></div><span class="fin-chip ${r.status==='active'?'fin-chip-green':''}">${esc(label(r.status))}</span></div><strong class="fin-money">${money(r.amount)}</strong><p class="fin-note">Início: ${dateLabel(r.start)} · ${esc(r.category)}</p><div class="fin-actions">${r.status==='closed'?'<button class="btn outline" data-rec-delete="'+esc(r.id)+'">Excluir</button>':'<button class="btn outline" data-rec-edit="'+esc(r.id)+'">Editar</button><button class="btn outline" data-rec-status="'+esc(r.id)+'">'+(r.status==='active'?'Pausar':'Reativar')+'</button><button class="btn outline" data-rec-close="'+esc(r.id)+'">Cancelar</button>'}${eligible(r)?paid(r)?'<span class="fin-chip fin-chip-green">Pago neste mês</span>':'<button class="btn success" data-pay="'+esc(r.id)+'">Registrar pagamento</button>':''}</div></article>`).join('')||'<div class="expense-empty expense-empty-recurring"><span class="expense-empty-mark" aria-hidden="true">↻</span><div><b>Nenhuma conta recorrente</b><p>Cadastre suas contas fixas para acompanhar os vencimentos.</p></div></div>';
    $('category-period').textContent=filters.month?monthLabel(filters.month):'Todos os meses';
    const segments=expenseCategorySegments(rows);
    const gradient=segments.map(r=>`${r.color} ${r.start}% ${r.end}%`).join(',');
    $('expense-categories').innerHTML=`<div class="expense-donut-wrap"><div class="expense-donut" style="${segments.length?'--expense-chart:conic-gradient('+gradient+')':''}"><div class="expense-donut-center"><small>Total gasto</small><strong class="fin-money">${money(total)}</strong></div></div></div><div class="expense-legend">${segments.map(r=>`<div><span class="expense-legend-dot" style="--category-color:${r.color}"></span><div><b>${esc(r.name)}</b><small>${percent(r.amount,total)}% do total</small></div><strong class="fin-money">${money(r.amount)}</strong></div>`).join('')||'<p class="expense-chart-empty">Sem despesas no período.</p>'}</div>`;
  }
  const resetExpense=()=>{$('expense').reset();$('expense').elements.namedItem('id').value='';$('expense-heading').textContent='Nova despesa';$('expense').querySelector('[type=submit]').textContent='Registrar despesa';status('');};
  const resetRecurring=()=>{$('recurring').reset();$('recurring').elements.namedItem('id').value='';$('recurring-heading').textContent='Nova conta recorrente';$('recurring-feedback').textContent='';$('recurring-feedback').classList.remove('fin-negative');};
  function openEditor(id){const dialog=$(id);if(!dialog.open)dialog.showModal();dialog.querySelector('[name=name]').focus();}
  function newExpense(){if(busy)return;resetExpense();openEditor('expense-dialog');}
  for(const id of ['expense-dialog','recurring-dialog'])$(id).addEventListener('cancel',e=>{if(busy)e.preventDefault();});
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
    if(old?.recurringId){r.recurringId=old.recurringId;r.competence=old.competence;}
    if(old?.id.startsWith('rec-')&&old.date.slice(0,7)!==r.date.slice(0,7))throw Error('O pagamento recorrente deve permanecer no mês original.');
    const error=expenseValidationError(r);if(error)throw Error(error);
    if(!confirm(reflectionQuestions.join('\n')+'\n\nContinuar com o registro?'))return;
    await put('expenses',r,old||null);upsert(expenses,r);context.markClean?.();$('expense-dialog').close();resetExpense();$('filter-month').value=r.date.slice(0,7);applyFilters();notify('Despesa salva.');
  },'expense-feedback');});
  $('recurring').onsubmit=context.track(async e=>{e.preventDefault();await action(async()=>{
    const d=Object.fromEntries(new FormData(e.target)),old=recurring.find(r=>r.id===d.id),r={...d,id:d.id||uid(),name:d.name.trim(),amount:toCents(d.amount),day:Number(d.day),status:old?.status||'active'};
    await put('recurring',r,old||null);upsert(recurring,r);context.markClean?.();$('recurring-dialog').close();resetRecurring();draw();notify('Conta recorrente salva.');
  },'recurring-feedback');});
  intro.querySelector('#new-expense').onclick=newExpense;
  root.onclick=context.track(async e=>{
    const b=e.target.closest('button');if(!b||busy||b.type==='submit'&&b.form)return;
    const d=b.dataset;
    if(d.closeDialog){$(d.closeDialog).close();return;}
    if(b.id==='cancel-expense'){$('expense-dialog').close();return;}
    if(b.id==='cancel-recurring'){$('recurring-dialog').close();return;}
    if(b.id==='new-recurring'){resetRecurring();openEditor('recurring-dialog');return;}
    if('newExpense' in d){newExpense();return;}
    if(b.id==='clear-filters'){ $('filter-search').value='';$('filter-month').value='';$('filter-cat').value='';$('filter-pot').value='all';applyFilters();$('expense-filters').open=false;return;}
    if(d.edit){resetExpense();const x=expenses.find(r=>r.id===d.edit);if(!x)return;setForm($('expense'),x,['id','name','amount','date','category','pot','note']);$('expense-heading').textContent='Editar despesa';$('expense').querySelector('[type=submit]').textContent='Salvar alteração';openEditor('expense-dialog');return;}
    if(d.recEdit){resetRecurring();const x=recurring.find(r=>r.id===d.recEdit);if(!x)return;setForm($('recurring'),x,['id','name','amount','start','day','category','pot']);$('recurring-heading').textContent='Editar conta recorrente';openEditor('recurring-dialog');return;}
    await action(async()=>{
      if(d.delete){if(!confirm('Excluir despesa?'))return;await remove('expenses',d.delete,expenses.find(x=>x.id===d.delete));drop(expenses,d.delete);if($('expense').elements.namedItem('id').value===d.delete)resetExpense();}
      else if(d.recDelete){if(!confirm('Excluir a recorrência? Os pagamentos anteriores serão mantidos.'))return;await remove('recurring',d.recDelete,recurring.find(x=>x.id===d.recDelete));drop(recurring,d.recDelete);if($('recurring').elements.namedItem('id').value===d.recDelete)resetRecurring();}
      else if(d.recStatus||d.recClose){const x=recurring.find(r=>r.id===(d.recStatus||d.recClose));if(!x)return;if(d.recClose&&!confirm('Encerrar esta recorrência?'))return;const r={...x,status:d.recClose?'closed':x.status==='active'?'paused':'active'};await put('recurring',r,x);upsert(recurring,r);}
      else if(d.pay){const x=recurring.find(r=>r.id===d.pay);if(!x||!eligible(x)||paid(x))return;const r={id:recurringId(x),name:x.name,amount:x.amount,date:today(),category:x.category,pot:x.pot||'',note:'Pagamento recorrente',recurringId:x.id,competence:current};await put('expenses',r);upsert(expenses,r);}
      else return;draw();
    });
  });
  draw();
  context.onHash=url=>{if(url.hash==='#expense'&&!$('expense-dialog').open)newExpense();};
  if(context.url?.hash==='#expense')context.onHash(context.url);
}
