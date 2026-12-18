import {loadData,currentUser} from '../core/auth.js';
import {api,today,esc,money} from '../core/finance.js';
import {POTS} from '../config/constants.js';
import {budgetSummary} from './salary/monthly-budget.js';
import {monthLabel,dateLabel,potLabel,monthRecords,categoryTotals,recentTransactions,percent,goalStatus,goalTotals} from './shared/finance-view.js';

export async function mount(view,context){
  const root=view.querySelector('#finance-root');
  const [user,planning,expenses,cycles,income,goalsData]=await Promise.all([
    currentUser(),loadData('planning'),api('expenses'),api('cycles'),api('income'),loadData('goals')]);
  if(context.signal.aborted)return;
  const goals=goalsData||[],day=today(),month=day.slice(0,7),summary=budgetSummary(planning,cycles,expenses,income,month);
  const categories=categoryTotals(monthRecords(expenses,month)),recent=recentTransactions(income,expenses,month);
  const goalSummary=goalTotals(goals),activeGoals=goals.filter(g=>goalStatus(g,day)!=='complete').sort((a,b)=>String(a.date||'9999').localeCompare(String(b.date||'9999'))).slice(0,3);
  const cycleCount=Math.min(12,new Set(cycles.map(c=>c.month)).size);
  const intro=view.querySelector('.intro');intro.innerHTML='<div><p class="fin-kicker">'+esc(monthLabel(month))+'</p><h1>Olá, '+esc((user?.name||'').trim().split(/\s+/)[0]||'bem-vindo')+'!</h1><p>Acompanhe seu dinheiro e sua evolução neste mês.</p></div><div class="fin-actions"><a class="btn outline" href="despesas.html#expense">− Registrar despesa</a><a class="btn primary" href="receitas.html#income-form">+ Registrar receita</a></div>';
  intro.classList.add('fin-page-head');
  const cash=summary.cashBalance;
  const cashIn=summary.received+summary.carry;
  const flowMax=Math.max(cashIn,summary.actual,1);
  root.innerHTML=`
    <div class="fin-dashboard-top">
      <section class="fin-balance"><div class="fin-balance-label">Saldo em caixa <span class="fin-dark-chip">Neste mês</span></div><strong class="fin-money">${money(cash)}</strong><p>Receitas recebidas menos despesas${summary.carry?' · inclui saldo anterior':''}</p><div class="fin-balance-parts"><div><small>Entradas recebidas</small><b class="fin-money">+ ${money(summary.received)}</b></div><div><small>Saídas registradas</small><b class="fin-money">− ${money(summary.actual)}</b></div></div><a href="receitas.html" class="fin-light-link">Ver movimentações <span aria-hidden="true">→</span></a></section>
      <section class="fin-panel fin-overview"><div class="fin-section-head"><h2>Orçamento do mês</h2><a href="planejamento.html">Ajustar</a></div><div class="fin-overview-total"><small>Orçamento previsto</small><strong class="fin-money">${money(summary.budget)}</strong></div><div class="fin-meter"><span style="width:${percent(summary.actual,summary.budget)}%" class="${summary.actual>summary.budget?'fin-fill-danger':''}"></span></div><div class="fin-labels"><span>${percent(summary.actual,summary.budget)}% realizado</span><span class="fin-money">${money(summary.actual)} gastos</span></div><div class="fin-detail-row"><span>Restante do orçamento</span><b class="fin-money ${summary.remaining<0?'fin-negative':'fin-positive'}">${money(summary.remaining)}</b></div><div class="fin-detail-row"><span>Sem distribuição</span><b class="fin-money">${money(summary.unallocated)}</b></div></section>
    </div>
    <div class="fin-dashboard-middle">
      <section class="fin-panel fin-pots"><div class="fin-section-head"><div><h2>Meus cinco potes</h2><p>Planejado e realizado por categoria.</p></div><a href="planejamento.html">Ver planejamento <span aria-hidden="true">→</span></a></div>
      <div class="fin-pot-grid">${POTS.map((p,i)=>{const used=summary.byPot[i],limit=summary.amounts[i],rest=limit-used;return `<a class="fin-pot-row pot-${i}" href="planejamento.html#${p.key}"><span class="fin-pot-symbol"><span class="fin-pot-icon" aria-hidden="true"></span><b>${p.name}</b></span><div class="fin-pot-main"><div class="fin-pot-title"><span>Realizado</span><b class="fin-money">${money(used)}</b></div><div class="fin-meter"><span style="width:${percent(used,limit)}%" class="${rest<0?'fin-fill-danger':''}"></span></div></div><div class="fin-pot-rest"><b class="fin-money ${rest<0?'fin-negative':''}">${money(rest)}</b><small>${rest<0?'Excedente':'Disponível'}</small><span class="fin-pot-budget">Planejado: <span class="fin-money">${money(limit)}</span></span></div></a>`;}).join('')}
      </div>
      ${summary.unassigned?'<p class="fin-note">Sem pote: '+money(summary.unassigned)+' em despesas.</p>':''}</section>
      <div class="fin-dashboard-side"><section class="fin-panel"><div class="fin-section-head"><h2>Entradas e saídas</h2></div><div class="fin-flow"><div><span>Entradas${summary.carry?' + saldo anterior':''}</span><b class="fin-money">${money(cashIn)}</b><div class="fin-meter"><span class="fin-fill-green" style="width:${percent(cashIn,flowMax)}%"></span></div></div><div><span>Saídas</span><b class="fin-money">${money(summary.actual)}</b><div class="fin-meter"><span class="fin-fill-danger" style="width:${percent(summary.actual,flowMax)}%"></span></div></div></div></section>
      <section class="fin-panel" id="journey"><div class="fin-section-head"><h2>Jornada dos 12 salários</h2><b>${cycleCount}/12</b></div><div class="fin-journey">${Array.from({length:12},(_,i)=>`<span class="${i<cycleCount?'is-done':''}" aria-label="Ciclo ${i+1}${i<cycleCount?', registrado':''}">${i+1}</span>`).join('')}</div><p class="fin-note">${cycleCount} de 12 ciclos registrados.</p></section></div>
    </div>
    <div class="fin-dashboard-bottom">
      <section class="fin-panel"><div class="fin-section-head"><h2>Últimas movimentações</h2><a href="receitas.html">Ver receitas</a></div>
      <div class="fin-transactions">${recent.map(r=>`<div class="fin-transaction"><span class="fin-txn-icon ${r.direction==='in'?'fin-in':'fin-out'}" aria-hidden="true">${r.direction==='in'?'↙':'↗'}</span><div><b>${esc(r.name)}</b><small>${dateLabel(r.date)} · ${esc(r.direction==='in'?(r.kind==='salary'?'Salário':'Receita'):potLabel(r.pot))}</small></div><strong class="fin-money ${r.direction==='in'?'fin-positive':''}">${r.direction==='in'?'+':'−'} ${money(r.amount)}</strong></div>`).join('')||'<p class="fin-empty">Nenhuma movimentação registrada neste mês.</p>'}</div><a class="fin-bottom-link" href="despesas.html">Ver todas as despesas →</a></section>
      <section class="fin-panel"><div class="fin-section-head"><h2>Despesas por categoria</h2><a href="despesas.html">Detalhes</a></div><div class="fin-categories">${categories.map(r=>`<div><div class="fin-labels"><span>${esc(r.name)}</span><b class="fin-money">${money(r.amount)}</b></div><div class="fin-meter"><span style="width:${percent(r.amount,summary.actual)}%"></span></div></div>`).join('')||'<p class="fin-empty">As categorias aparecem após registrar despesas.</p>'}</div></section>
    </div>
    <section class="fin-panel"><div class="fin-section-head"><div><h2>Minhas metas</h2><p>${goalSummary.active} metas em andamento · ${goals.length-goalSummary.active} concluídas</p></div><a href="metas.html">Ver metas →</a></div><div class="fin-home-goals">${activeGoals.map(g=>`<article><h3>${esc(g.name)}</h3><div class="fin-labels"><b class="fin-money">${money(Math.round(g.saved*100))}</b><span class="fin-money">${money(Math.round(g.target*100))}</span></div><div class="fin-meter"><span style="width:${percent(g.saved,g.target)}%"></span></div><small>${percent(g.saved,g.target)}% · ${dateLabel(g.date)}</small></article>`).join('')||'<p class="fin-empty">Nenhuma meta em andamento. <a href="metas.html">Criar uma meta</a></p>'}</div></section>`;
}
