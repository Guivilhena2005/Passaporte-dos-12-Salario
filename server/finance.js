import {expenseValidationError} from '../js/modules/expenses/expense-record.js';
import {validCycle,cycleValidationError,validIncomeAllocation,DEFAULT_PERCENT,validPercents,validMoney,validMonth,KEYS} from '../js/modules/salary/monthly-budget.js';
import {pool} from './db.js';
import {lockAccount} from './security.js';
import {contribute,validDate} from './goals.js';
import {dateToday,distinctCheckins} from '../js/modules/goals/habit-progress.js';
import {budgetSummary} from '../js/modules/salary/monthly-budget.js';
const types=['expenses','recurring','habits','contributions','awards','cycles','income'];
const money=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999999;
const date=v=>validDate(v)&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const name=v=>typeof v==='string'&&v.trim().length>0&&v.length<=150;
const pots=['','preciso','quero','sonho','protejo','cresco'];
const cats=['Alimentação','Moradia','Transporte','Saúde','Educação','Lazer','Outros'];
const fields={
 income:['id','name','amount','date','kind','distribution','allocations'],
 expenses:['id','name','amount','date','category','pot','note','plannedItemId','recurringId','competence'],
 recurring:['id','name','amount','start','day','category','pot','status'],
 habits:['id','name','start','end','frequency','status','checkins','motivation'],
 contributions:['id','goalId','amount','date'],
 awards:['id','name','date','hidden'],
 cycles:['id','month','salary','percents','items','transfers','carryFromPrevious','closedAt','checkin']
};
export function validRecord(t,r){
 if(!r||!name(r.id)||!fields[t]||Object.keys(r).some(k=>!fields[t].includes(k)))return false;
 switch(t){
 case 'income':return name(r.name)&&money(r.amount)&&date(r.date)&&['salary','extra'].includes(r.kind)&&validIncomeAllocation(r);
 case 'expenses':return expenseValidationError(r)===null&&date(r.date)&&((r.recurringId===undefined&&r.competence===undefined)||(name(r.recurringId)&&validMonth(r.competence)&&r.date.slice(0,7)===r.competence&&r.id==='rec-'+r.recurringId+'-'+r.competence));
 case 'recurring':return (r.pot===undefined||pots.includes(r.pot))&&name(r.name)&&money(r.amount)&&date(r.start)&&Number.isInteger(r.day)&&r.day>=1&&r.day<=31&&cats.includes(r.category)&&['active','paused','closed'].includes(r.status);
 case 'habits':return (r.end===undefined||(date(r.end)&&r.end>=r.start))&&name(r.name)&&date(r.start)&&['daily','weekly'].includes(r.frequency)&&['active','paused','closed'].includes(r.status)&&Array.isArray(r.checkins)&&r.checkins.length<=5000&&r.checkins.every(d=>date(d)&&d>=r.start&&d<=dateToday()&&(!r.end||d<=r.end))&&new Set(r.checkins).size===r.checkins.length&&(r.motivation===undefined||typeof r.motivation==='string'&&r.motivation.length<=300);
 case 'contributions':return name(r.goalId)&&money(r.amount)&&date(r.date)&&r.date<=dateToday();
 case 'awards':return name(r.name)&&date(r.date)&&(r.hidden===undefined||typeof r.hidden==='boolean');
 case 'cycles':return validCycle(r)&&r.month<=dateToday().slice(0,7);
 default:return false;
 }
}
// Preserve previous planning items as planned amounts in the last known cycle.
async function migratePlanning(userId){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT id FROM usuarios WHERE id=$1 FOR UPDATE',[userId]);
  const {rows}=await client.query("SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo='planning'",[userId]);
  const old=rows[0]?.conteudo;
  if(old&&old.version!==2){
    const {rows:records}=await client.query("SELECT payload FROM finance_records WHERE usuario_id=$1 AND tipo='cycles' ORDER BY id DESC LIMIT 1",[userId]);
    const last=validMonth(records[0]?.payload?.month)?records[0].payload:null;
    const month=last?.month||new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7);
    const data={id:month,month,salary:last?.salary||old.salaryCents,percents:validPercents(old.percents)?old.percents:DEFAULT_PERCENT,items:Object.fromEntries(KEYS.map(k=>[k,(Array.isArray(old.items?.[k])?old.items[k]:[]).filter(x=>x&&typeof x.name==='string'&&x.name.trim()&&validMoney(x.amount)).slice(0,100).map((x,i)=>({id:typeof x.id==='string'&&x.id.length&&x.id.length<=150?x.id:k+'-legacy-'+i,name:x.name.slice(0,150),amount:x.amount,description:typeof x.description==='string'?x.description.slice(0,300):'',...(validMoney(x.target)?{target:x.target}:{})}))])),transfers:[],carryFromPrevious:false,closedAt:last?.closedAt||null,checkin:last?.checkin||''};
    if(!last?.percents){if(!validCycle(data)){await client.query('COMMIT');return;}await client.query("INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,'cycles',$2,$3) ON CONFLICT(usuario_id,tipo,id) DO UPDATE SET payload=EXCLUDED.payload",[userId,month,JSON.stringify(data)]);}
    // Original items remain in the original JSON as an archive, never counted as expenses.
    await client.query("UPDATE dados_usuario SET conteudo=jsonb_set(conteudo,'{version}','2'::jsonb) WHERE usuario_id=$1 AND tipo='planning'",[userId]);
  }
  await client.query('COMMIT');
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
export function financeRoutes(app,logged,wrap){
 app.get('/api/finance/:type',logged,wrap(async(req,res)=>{
  const t=req.params.type;if(!types.includes(t))return res.sendStatus(404);
  if(t==='cycles'){
    const {rows}=await pool.query("SELECT conteudo->>'version' AS version FROM dados_usuario WHERE usuario_id=$1 AND tipo='planning'",[req.session.userId]);
    if(rows.length&&rows[0].version!=='2')await migratePlanning(req.session.userId);
  }
  const month=req.query.month;
  if(month!==undefined&&(!['income','expenses','contributions'].includes(t)||!validMonth(month)))return res.status(400).json({error:'Mês inválido para este tipo de registro.'});
  const {rows}=month?await pool.query("SELECT payload FROM finance_records WHERE usuario_id=$1 AND tipo=$2 AND left(payload->>'date',7)=$3 ORDER BY id",[req.session.userId,t,month]):await pool.query('SELECT payload FROM finance_records WHERE usuario_id=$1 AND tipo=$2 ORDER BY id',[req.session.userId,t]);
  res.json({data:rows.map(r=>r.payload)});
 }));
 const conflict=(res,message='Registro alterado em outra aba ou dispositivo. Recarregue os dados antes de tentar novamente.')=>res.status(409).json({error:message});
 app.put('/api/finance/:type/:id',logged,wrap(async(req,res)=>{
  const t=req.params.type,r=req.body?.record,expected=req.body?.expected,userId=req.session.userId;
  if(!types.includes(t)||r?.id!==req.params.id||expected===undefined)return res.status(400).json({error:'Registro ou versão inválida. Atualize o aplicativo.'});
  if(!validRecord(t,r)){
    const error=t==='expenses'?expenseValidationError(r):t==='cycles'?cycleValidationError(r):null;
    return res.status(400).json({error:error||'Registro inválido.'});
  }
  if(JSON.stringify(r).length>100000)return res.status(413).json({error:'Registro muito grande.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await lockAccount(client,req);
    const {rows:[old]}=await client.query('SELECT payload,payload=$4::jsonb AS matches,payload=$5::jsonb AS identical FROM finance_records WHERE usuario_id=$1 AND tipo=$2 AND id=$3',[userId,t,r.id,JSON.stringify(expected),JSON.stringify(r)]);
    // Contributions are immutable and update the goal in the same transaction.
    if(t==='contributions'){
      if(expected!==null){await client.query('ROLLBACK');return conflict(res,'Contribuições não podem ser sobrescritas.');}
      if(!old){const {rows:[n]}=await client.query("SELECT count(*)::int AS n FROM finance_records WHERE usuario_id=$1 AND tipo='contributions'",[userId]);if(n.n>=2000){await client.query('ROLLBACK');return res.status(400).json({error:'Limite de contribuições atingido.'});}}
      try{const goals=await contribute(client,userId,r);await client.query('COMMIT');return res.json({ok:true,data:{goals,contribution:r}});}
      catch(e){if([400,404,409].includes(e.status)){await client.query('ROLLBACK');return res.status(e.status).json({error:e.message});}throw e;}
    }
    if(old?.identical){await client.query('COMMIT');return res.json({ok:true});}
    if((old&&!old.matches)||(!old&&expected!==null)){await client.query('ROLLBACK');return conflict(res);}
    if(!old){
      const {rows:[n]}=await client.query('SELECT count(*)::int AS n FROM finance_records WHERE usuario_id=$1 AND tipo=$2',[userId,t]);
      if(n.n>=2000){await client.query('ROLLBACK');return res.status(400).json({error:'Limite de registros atingido. Exporte seus dados antes de organizar o histórico.'});}
    }
    if(t==='income'&&r.kind==='salary'){
      const {rows}=await client.query("SELECT id FROM finance_records WHERE usuario_id=$1 AND tipo='income' AND id<>$2 AND payload->>'kind'='salary' AND left(payload->>'date',7)=$3",[userId,r.id,r.date.slice(0,7)]);
      if(rows.length){await client.query('ROLLBACK');return conflict(res,'Já existe um salário confirmado neste mês. Edite o registro existente.');}
    }
    if(t==='habits'){
      const oldDates=old?.payload.checkins||[];
      const counts=distinctCheckins(r).length;
      const oldDuplicateCount=oldDates.length-distinctCheckins({frequency:r.frequency,checkins:oldDates}).length;
      if(r.checkins.length-counts>oldDuplicateCount){await client.query('ROLLBACK');return res.status(400).json({error:'Registre no máximo uma vez por período do hábito.'});}
    }
    if(t==='expenses'){
      const oldR=old?.payload;
      const oldLinked=oldR?.recurringId||(/^rec-.+-\d{4}-\d{2}$/.test(r.id)?r.id.slice(4,-8):null);
      if(oldR&&oldLinked&&r.date.slice(0,7)!==oldR.date.slice(0,7)){await client.query('ROLLBACK');return res.status(400).json({error:'Não é possível alterar o mês de um pagamento recorrente.'});}
      if(oldR?.recurringId&&(oldR.recurringId!==r.recurringId||oldR.competence!==r.competence)){await client.query('ROLLBACK');return res.status(400).json({error:'Vínculo de recorrência inválido.'});}
      if(!oldR&&r.recurringId){
        const {rows:[rec]}=await client.query("SELECT payload FROM finance_records WHERE usuario_id=$1 AND tipo='recurring' AND id=$2",[userId,r.recurringId]);
        if(!rec||rec.payload.status!=='active'||r.date<rec.payload.start){await client.query('ROLLBACK');return res.status(400).json({error:'Recorrência indisponível.'});}
      }else if(!oldR&&r.id.startsWith('rec-')){await client.query('ROLLBACK');return res.status(400).json({error:'Vínculo de recorrência obrigatório.'});}
      if(r.plannedItemId&&(!oldR||r.plannedItemId!==oldR.plannedItemId||r.pot!==oldR.pot||r.date.slice(0,7)!==oldR.date.slice(0,7))){
        const {rows:[cycle]}=await client.query("SELECT payload FROM finance_records WHERE usuario_id=$1 AND tipo='cycles' AND id=$2",[userId,r.date.slice(0,7)]);
        const list=cycle?.payload?.items?.[r.pot];
        if(!Array.isArray(list)||!list.some(x=>x.id===r.plannedItemId)){await client.query('ROLLBACK');return res.status(400).json({error:'Item planejado não encontrado no pote e mês selecionados.'});}
      }
    }
    if(t==='cycles'&&old?.payload.closedAt&&r.closedAt){await client.query('ROLLBACK');return res.status(400).json({error:'Reabra o ciclo antes de alterar o planejamento.'});}
    if(t==='cycles'&&r.transfers.length>(old?.payload?.transfers?.length||0)){
      const {rows:rec}=await client.query("SELECT tipo,payload FROM finance_records WHERE usuario_id=$1 AND tipo IN ('expenses','income','cycles')",[userId]);
      const {rows:[p]}=await client.query("SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo='planning'",[userId]);
      const records=k=>rec.filter(x=>x.tipo===k).map(x=>x.payload);
      const b=budgetSummary(p?.conteudo,records('cycles'),records('expenses'),records('income'),r.month,r);
      const previous=old?.payload?.transfers?.length||0;
      if(b.transferResults.slice(previous).some(x=>x.applied!==x.amount)){await client.query('ROLLBACK');return res.status(400).json({error:'A transferência ultrapassa o saldo disponível do pote.'});}
    }
    if(!old&&['income','expenses'].includes(t)&&r.date.slice(0,7)===dateToday().slice(0,7)){
      const month=r.date.slice(0,7);
      const {rows:[base]}=await client.query("SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo='planning'",[userId]);
      const p=base?.conteudo;
      if(p?.version===2){
        const cycle={id:month,month,salary:p.salaryCents,percents:p.percents||DEFAULT_PERCENT,items:{},transfers:[],carryFromPrevious:false,closedAt:null,checkin:''};
        if(validCycle(cycle))await client.query("INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,'cycles',$2,$3::jsonb) ON CONFLICT DO NOTHING",[userId,month,JSON.stringify(cycle)]);
      }
    }
    await client.query('INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,$2,$3,$4) ON CONFLICT(usuario_id,tipo,id) DO UPDATE SET payload=EXCLUDED.payload',[userId,t,r.id,JSON.stringify(r)]);
    await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }));
 app.delete('/api/finance/:type/:id',logged,wrap(async(req,res)=>{
  const t=req.params.type,expected=req.body?.expected;
  if(!types.includes(t))return res.sendStatus(404);
  if(t==='contributions'||t==='cycles')return res.status(405).json({error:'Este registro não pode ser excluído diretamente.'});
  if(!expected||expected.id!==req.params.id)return res.status(400).json({error:'Versão do registro ausente.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');await lockAccount(client,req);
    const {rows:[old]}=await client.query('SELECT payload=$4::jsonb AS matches FROM finance_records WHERE usuario_id=$1 AND tipo=$2 AND id=$3',[req.session.userId,t,req.params.id,JSON.stringify(expected)]);
    if(old&&!old.matches){await client.query('ROLLBACK');return conflict(res);}
    await client.query('DELETE FROM finance_records WHERE usuario_id=$1 AND tipo=$2 AND id=$3',[req.session.userId,t,req.params.id]);
    await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }));
}
