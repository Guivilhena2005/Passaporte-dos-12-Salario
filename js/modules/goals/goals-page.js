import {dateLabel,goalStatus,goalTotals,percent} from '../shared/finance-view.js';
import {goalPot as classifyGoalPot} from '../salary/monthly-budget.js';
import {api,put,contribute,remove,uid,today,cents,esc} from '../../core/finance.js';
import {distinctCheckins} from './habit-progress.js';
import {createHabits} from './habits.js';
import {currentUser,loadData,saveData} from '../../core/auth.js';
export async function mount(view, context) {
const $=id=>view.querySelector('#'+CSS.escape(id));
const renderHabits=createHabits(view, context);
const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n);
const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let goals=[],expectedGoals=null,pendingContribution=null;
let contributions=[];
let busy=false;
let loaded=false;
context.canLeave=()=>!pendingContribution;
context.signal.addEventListener('abort',()=>clearTimeout(toast.timer),{once:true});
try { const [g,c]=await Promise.all([loadData('goals'),api('contributions')]); goals=g||[]; expectedGoals=g; contributions=c; loaded=true; } catch { toast('Não foi possível carregar as metas. Recarregue a página.'); }
async function persist(next){if(context.signal.aborted)return false;if(busy||!loaded)return false;busy=true;try{await saveData('goals',next,expectedGoals);goals=next;expectedGoals=next;context.markClean?.();return true}catch(e){toast(e.message||'Não foi possível salvar no servidor.');return false}finally{busy=false}}
function toast(t){$('toast').textContent=t;$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',3000)}
function goalPot(g){return ({quero:'Quero',sonho:'Sonho'})[classifyGoalPot(g,today())]||'Sem prazo';}
function render(){
  const totals=goalTotals(goals),progress=percent(totals.saved,totals.target);
  $('active-count').textContent=totals.active;
  $('goal-saved-total').textContent=money(totals.saved/100);
  $('goal-target-total').textContent=money(totals.target/100);
  $('goal-total-bar').style.width=progress+'%';
  $('goal-total-progress').textContent=progress+'% acumulado';
  $('goal-completed-count').textContent=(goals.length-totals.active)+' concluídas';
  const filter=$('goal-filter').value, rows=goals.filter(g=>filter==='all'||goalStatus(g,today())===filter);
  $('goals-grid').innerHTML=rows.length?rows.map(g=>{
    const progress=percent(g.saved,g.target),status=goalStatus(g,today()),days=g.date?Math.ceil((Date.parse(g.date)-Date.parse(today()))/86400000):null;
    return `<article class="fin-goal-card"><div class="fin-section-head"><span class="fin-chip">${goalPot(g)}</span><span class="fin-chip ${status==='complete'?'fin-chip-green':status==='late'?'fin-chip-danger':''}">${({complete:'Concluída',late:'Prazo vencido',active:'Em andamento'})[status]}</span></div><h3>${safe(g.name)}</h3><div class="fin-goal-amount"><small>Acumulado</small><strong class="fin-money">${money(g.saved)}</strong></div><div class="fin-meter"><span class="${status==='complete'?'fin-fill-green':''}" style="width:${progress}%"></span></div><div class="fin-labels"><b>${progress}%</b><span class="fin-money">Meta: ${money(g.target)}</span></div><div class="fin-detail-row"><span>Falta acumular</span><b class="fin-money">${money(Math.max(0,g.target-g.saved))}</b></div><div class="fin-detail-row"><span>Prazo</span><b>${dateLabel(g.date)}${days!==null&&days>=0&&status!=='complete'?' · '+days+' dias':''}</b></div><div class="fin-row-actions"><button class="btn primary" data-contribute="${safe(g.id)}">Contribuir</button><button class="btn outline" data-history="${safe(g.id)}">Histórico</button><button class="fin-text-button" data-edit="${safe(g.id)}">Editar</button><button class="fin-text-button fin-negative" data-delete="${safe(g.id)}">Excluir</button></div></article>`;
  }).join(''):'<p class="fin-empty">'+(goals.length?'Nenhuma meta nesta situação.':'Nenhuma meta cadastrada. Crie sua primeira meta.')+'</p>';
}
$('goal-filter').addEventListener('change',render);
view.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
$('contribution-form').addEventListener('submit',context.track(async e=>{
  e.preventDefault();if(busy||!loaded)return;
  const g=goals.find(x=>x.id===$('contribution-id').value),v=Number($('contribution-value').value);
  if(!g||!Number.isFinite(v)||v<=0)return;
  busy=true;const button=e.target.querySelector('[type=submit]');button.disabled=true;
  try{
    if(pendingContribution&&(pendingContribution.goalId!==g.id||pendingContribution.amount!==cents(v)))throw Error('Há uma contribuição aguardando confirmação. Repita o mesmo valor para confirmar sem duplicar.');
    const c=pendingContribution||{id:uid(),goalId:g.id,amount:cents(v),date:today()};
    pendingContribution=c;
    const result=await contribute(c);
    goals=result.goals;expectedGoals=goals;
    if(!contributions.some(x=>x.id===c.id))contributions.push(c);
    pendingContribution=null;
    if(context.signal.aborted)return;
    render();$('contribution-dialog').close();context.markClean?.();toast('Contribuição registrada.');
    try{await refreshAwards();}catch{toast('Contribuição registrada. Atualize para consultar as conquistas.');}
  }catch(e){if(e.status&&e.status<500)pendingContribution=null;toast(e.message||'Falha ao registrar. Repita o mesmo valor para confirmar a operação.');}finally{busy=false;button.disabled=false;}
}));
function openGoal(g){if(busy||!loaded)return;$('goal-form').reset();$('goal-id').value=g?.id||'';$('goal-name').value=g?.name||'';$('goal-target').value=g?.target||'';$('goal-saved').value=g?.saved??0;$('goal-saved').readOnly=true;$('goal-date').value=g?.date||'';$('modal-title').textContent=g?'Editar meta financeira':'Nova meta financeira';$('goal-dialog').showModal()}
$('add-goal').addEventListener('click',()=>openGoal());$('close-dialog').addEventListener('click',()=>$('goal-dialog').close());$('cancel-dialog').addEventListener('click',()=>$('goal-dialog').close());$('goal-form').addEventListener('submit',context.track(async e=>{e.preventDefault();if(busy||!loaded)return;const id=$('goal-id').value;const name=$('goal-name').value.trim();const target=Number($('goal-target').value);const saved=id?(goals.find(g=>g.id===id)?.saved||0):Number($('goal-saved').value);const date=$('goal-date').value;if(!date||(!id&&date<today())||!name||!Number.isFinite(target)||target<=0||!Number.isFinite(saved)||saved<0){toast('Confira os valores da meta.');return}const old=goals.find(g=>g.id===id);const goal={id:id||crypto.randomUUID(),name,target:Math.round(target*100)/100,saved:Math.round(saved*100)/100,date,created:old?.created||today(),emoji:old?.emoji||'🎯'};const next=id?goals.map(g=>g.id===id?goal:g):[...goals,goal];if(!await persist(next))return;render();$('goal-dialog').close();toast('Meta salva com sucesso!');await refreshAwards()}));$('goals-grid').addEventListener('click',context.track(async e=>{if(busy||!loaded)return;const cb=e.target.closest('[data-contribute]'),hb=e.target.closest('[data-history]');if(hb){const g=goals.find(x=>x.id===hb.dataset.history);$('history-goal-name').textContent=g?.name||'';$('goal-history-list').innerHTML=contributions.filter(c=>c.goalId===hb.dataset.history).sort((a,b)=>b.date.localeCompare(a.date)).map(c=>`<div class="fin-detail-row"><span>${dateLabel(c.date)}</span><b class="fin-money fin-positive">+ ${money(c.amount/100)}</b></div>`).join('')||'<p class="fin-empty">Sem contribuições registradas.</p>';$('history-dialog').showModal();return}if(cb){const g=goals.find(x=>x.id===cb.dataset.contribute);if(!g)return;$('contribution-form').reset();$('contribution-id').value=g.id;$('contribution-name').textContent=g.name;$('contribution-dialog').showModal();return}const edit=e.target.closest('[data-edit]');const del=e.target.closest('[data-delete]');if(edit){const g=goals.find(x=>x.id===edit.dataset.edit);if(g)openGoal(g)}if(del&&confirm('Excluir esta meta e seu histórico de contribuições? Exporte seus dados antes de continuar.')){if(!await persist(goals.filter(g=>g.id!==del.dataset.delete)))return;render();toast('Meta excluída.')}}));
if(context.signal.aborted)return;
if(loaded)render();else {$('add-goal').disabled=true;$('goals-grid').textContent='Não foi possível carregar as metas.';}

async function refreshAwards(){const [habits,initialAwards]=await Promise.all([api('habits'),api('awards')]);let awards=initialAwards; if(context.signal.aborted)return;const grid=view.querySelector('.awards-grid');
 for(const h of habits){const dates=distinctCheckins(h);const marks=h.frequency==='weekly'?[[1,'Primeiro registro'],[2,'Duas semanas'],[4,'Primeiro mês'],[12,'Três meses']]:[[1,'Primeiro dia'],[7,'Primeira semana'],[14,'Duas semanas'],[30,'Primeiro mês'],[90,'Três meses']];for(const [n,label] of marks){if(dates.length<n)continue;const id=h.id+'-'+n;if(!awards.some(a=>a.id===id)){const a={id,name:label+' — '+h.name,date:dates[n-1]};a.name=a.name.slice(0,150);if(context.signal.aborted)return;await put('awards',a);awards.push(a)}}}
 for(const g of goals.filter(g=>g.saved>=g.target)){const id='goal-'+g.id;if(!awards.some(a=>a.id===id)){const a={id,name:('Meta concluída — '+g.name).slice(0,150),date:today()};if(context.signal.aborted)return;await put('awards',a);awards.push(a)}}
 const visible=awards.filter(a=>!a.hidden);grid.innerHTML=visible.sort((a,b)=>a.date.localeCompare(b.date)).map(a=>`<article><b>${esc(a.name)}</b><small>Conquistada em ${dateLabel(a.date)}</small><button class="btn outline" data-award="${esc(a.id)}">Excluir</button></article>`).join('')||'<p>Registre seu primeiro hábito para desbloquear conquistas.</p>'; $('award-count').textContent=visible.length;grid.onclick=context.track(async e=>{const id=e.target.closest('[data-award]')?.dataset.award;if(id&&confirm('Excluir conquista do histórico?')){const old=awards.find(a=>a.id===id);await put('awards',{...old,hidden:true},old);await refreshAwards()}});
}
try{await renderHabits(refreshAwards);await refreshAwards()}catch(e){toast(e.message)}

}
