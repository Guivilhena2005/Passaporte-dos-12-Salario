import {expenseValidationError} from '../js/modules/expenses/expense-record.js';
import {validCycle,cycleValidationError,validIncomeAllocation,DEFAULT_PERCENT,validPercents,validMoney,validMonth,KEYS} from '../js/modules/salary/monthly-budget.js';
import {pool} from './db.js';
const types=['expenses','recurring','habits','contributions','awards','cycles','income'];
const money=v=>Number.isSafeInteger(v)&&v>0&&v<=999999999999;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const name=v=>typeof v==='string'&&v.trim().length>0&&v.length<=150;
const pots=['','preciso','quero','sonho','protejo','cresco'];
const cats=['Alimentação','Moradia','Transporte','Saúde','Educação','Lazer','Outros'];
export function validRecord(t,r){if(!r||!name(r.id))return false;switch(t){case 'income':return name(r.name)&&money(r.amount)&&date(r.date)&&validIncomeAllocation(r);case 'expenses':return expenseValidationError(r)===null;case 'recurring':return (r.pot===undefined||pots.includes(r.pot))&&name(r.name)&&money(r.amount)&&date(r.start)&&Number.isInteger(r.day)&&r.day>=1&&r.day<=31&&cats.includes(r.category)&&['active','paused','closed'].includes(r.status);case 'habits':return (r.end===undefined||(date(r.end)&&r.end>=r.start))&&name(r.name)&&date(r.start)&&['daily','weekly'].includes(r.frequency)&&['active','paused','closed'].includes(r.status)&&Array.isArray(r.checkins)&&r.checkins.every(d=>date(d)&&d>=r.start)&&new Set(r.checkins).size===r.checkins.length;case 'contributions':return name(r.goalId)&&money(r.amount)&&date(r.date);case 'awards':return name(r.name)&&date(r.date);case 'cycles':return validCycle(r);default:return false;}}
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
    const data={id:month,month,salary:last?.salary||old.salaryCents,percents:validPercents(old.percents)?old.percents:DEFAULT_PERCENT,items:Object.fromEntries(KEYS.map(k=>[k,(Array.isArray(old.items?.[k])?old.items[k]:[]).filter(x=>x&&typeof x.name==='string'&&x.name.trim()&&validMoney(x.amount)).slice(0,100).map((x,i)=>({id:typeof x.id==='string'&&x.id.length&&x.id.length<=150?x.id:k+'-legacy-'+i,name:x.name.slice(0,150),amount:x.amount,description:typeof x.description==='string'?x.description.slice(0,300):'',...(validMoney(x.target)?{target:x.target}:{})}))])),transfers:[],carryFromPrevious:false,closedAt:null,checkin:''};
    if(!last?.percents&&validCycle(data))await client.query("INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,'cycles',$2,$3) ON CONFLICT(usuario_id,tipo,id) DO UPDATE SET payload=EXCLUDED.payload",[userId,month,JSON.stringify(data)]);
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
  const {rows}=await pool.query('SELECT payload FROM finance_records WHERE usuario_id=$1 AND tipo=$2 ORDER BY id',[req.session.userId,t]);
  res.json({data:rows.map(r=>r.payload)});
 }));
 app.put('/api/finance/:type/:id',logged,wrap(async(req,res)=>{
  const t=req.params.type,r=req.body,userId=req.session.userId;
  if(!types.includes(t)||r?.id!==req.params.id)return res.status(400).json({error:'Tipo ou identificador do registro inválido.'});
  if(!validRecord(t,r)){
    const error=t==='expenses'?expenseValidationError(r):t==='cycles'?cycleValidationError(r):null;
    return res.status(400).json({error:error||'Registro inválido.'});
  }
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT id FROM usuarios WHERE id=$1 FOR UPDATE',[userId]);
    if(t==='income'&&r.kind==='salary'){
      const {rows}=await client.query("SELECT id FROM finance_records WHERE usuario_id=$1 AND tipo='income' AND id<>$2 AND payload->>'kind'='salary' AND left(payload->>'date',7)=$3",[userId,r.id,r.date.slice(0,7)]);
      if(rows.length){await client.query('ROLLBACK');return res.status(409).json({error:'Já existe um salário confirmado neste mês. Edite o registro existente.'});}
    }
    await client.query('INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,$2,$3,$4) ON CONFLICT(usuario_id,tipo,id) DO UPDATE SET payload=EXCLUDED.payload',[userId,t,r.id,JSON.stringify(r)]);
    await client.query('COMMIT');res.json({ok:true});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }));
 app.delete('/api/finance/:type/:id',logged,wrap(async(req,res)=>{
  if(!types.includes(req.params.type))return res.sendStatus(404);
  await pool.query('DELETE FROM finance_records WHERE usuario_id=$1 AND tipo=$2 AND id=$3',[req.session.userId,req.params.type,req.params.id]);res.json({ok:true});
 }));
}
