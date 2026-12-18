import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {randomBytes,randomUUID,createHmac} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {dateToday} from '../js/modules/goals/habit-progress.js';
import {initializeSchema} from '../server/migrations.js';
test('API e migrações em PostgreSQL embarcado: sessão, isolamento, conflitos, contribuição, exclusão', {timeout:60000}, async()=>{
 process.env.DATABASE_URL='postgresql://test:test@localhost/test';
 process.env.SESSION_SECRET=randomBytes(32).toString('hex');
 process.env.VERCEL='1';process.env.NODE_ENV='test';delete process.env.APP_ORIGIN;delete process.env.AUTO_MIGRATE;
 const db=new PGlite();await db.waitReady;
 const query=(sql,params)=>!params?.length&&sql.includes(';')?db.exec(sql):db.query(sql,params);
 const {pool}=await import('../server/db.js');
 pool.query=query;pool.connect=async()=>({query,release(){}});
 const {default:app}=await import('../server/index.js');
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port,origin=base.replace('http:','https:');
 let cookie='',user='';
 async function request(path,method='GET',body,overrides={}){
   const headers={'X-Forwarded-Proto':'https','Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:cookie}:{}),...(user?{'X-Passaporte-User':user}:{}),...overrides};
   const r=await fetch(base+'/api'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
   const data=await r.json();return {status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0],headers:r.headers};
 }
 async function login(email){
   cookie='';user='';const x=await request('/auth/login','POST',{email,password:'senha-de-teste-2026'});assert.equal(x.status,200,JSON.stringify(x.data));
   assert.match(x.headers.get('set-cookie'),/HttpOnly.*Secure.*SameSite=Lax/i);cookie=x.cookie;user=x.data.user.id;return {cookie,user};
 }
 try{
   const health=await request('/status-banco');assert.equal(health.status,200,JSON.stringify(health.data));assert.deepEqual(health.data,{conectado:true});assert.match(health.headers.get('content-security-policy'),/script-src 'self'/);
   await initializeSchema(pool,process.cwd(),{auto:false});
   const password=await bcrypt.hash('senha-de-teste-2026',4);
   await query("INSERT INTO usuarios(nome,email,senha_hash) VALUES('A','a@example.com',$1),('B','b@example.com',$1)",[password]);
   const a=await login('a@example.com');assert.equal((await request('/setup','PUT',{salaryCents:100000,day:5,expected:{day:null,salaryCents:null}},{Origin:'https://outro.example'})).status,403);
   assert.equal((await request('/setup','PUT',{salaryCents:100000,day:5,expected:{day:null,salaryCents:null}},{'X-Passaporte-User':''})).status,401);
   assert.equal((await request('/setup','PUT',{salaryCents:100000,day:5,expected:{day:null,salaryCents:null}})).status,200);
   assert.equal((await request('/setup','PUT',{salaryCents:200000,day:5,expected:{day:null,salaryCents:null}})).status,409);
   const date=dateToday(),month=date.slice(0,7),goal={id:'g',name:'Curso',target:500,saved:0,date:'2099-01-01',created:date};
   assert.equal((await request('/data/goals','PUT',{data:[goal],expected:null})).status,200);
   const contribution={id:'c',goalId:'g',amount:1500,date};
   const put=(t,r,expected=null)=>request('/finance/'+t+'/'+r.id,'PUT',{record:r,expected});
   assert.equal((await put('contributions',{...contribution,goalId:'not-found'})).status,404);
   assert.equal((await request('/finance/contributions')).data.data.length,0);
   const first=await put('contributions',contribution);assert.equal(first.status,200,JSON.stringify(first.data));assert.equal(first.data.data.goals[0].saved,15);
   assert.equal((await put('contributions',contribution)).data.data.goals[0].saved,15);
   assert.equal((await put('contributions',{...contribution,amount:2000})).status,409);
   assert.equal((await request('/data/goals','PUT',{data:[{...goal,saved:0}],expected:[goal]})).status,409);
   const invalid={id:month,month,salary:100000,transfers:{}};
   assert.equal((await put('cycles',invalid)).status,400);
   const cycle={...invalid,percents:[50,20,10,10,10],items:{preciso:[{id:'item',name:'Alimento',amount:1000}]},transfers:[],carryFromPrevious:false,closedAt:null,checkin:''};
   assert.equal((await put('cycles',cycle)).status,200);
   const expense={id:'e',name:'Alimento',date,amount:1000,category:'Alimentação',pot:'preciso',note:'',plannedItemId:'item'};
   assert.equal((await put('expenses',{...expense,plannedItemId:'invalid'})).status,400);
   assert.equal((await put('expenses',expense)).status,200);
   const edited={...expense,amount:2000};
   assert.equal((await put('expenses',edited,expense)).status,200);
   assert.equal((await put('expenses',{...expense,amount:3000},expense)).status,409);
   assert.equal((await request('/finance/expenses/e','DELETE',{expected:expense})).status,409);
   const b=await login('b@example.com');assert.notEqual(b.user,a.user);
   assert.equal((await request('/finance/expenses')).data.data.length,0);
   assert.equal((await request('/data/goals')).data.data,null);
   assert.equal((await request('/finance/expenses/e','DELETE',{expected:edited},{'X-Passaporte-User':a.user})).status,401);
   assert.equal((await request('/finance/expenses/e','DELETE',{expected:edited})).status,200);
   cookie=a.cookie;user=a.user;assert.equal((await request('/finance/expenses')).data.data.length,1);
   const backup=await request('/account/export');assert.equal(backup.status,200);assert.equal(backup.data.data.finance.length,3);assert.doesNotMatch(JSON.stringify(backup.data),/senha_hash|codigo_hash|auth_version/);
   assert.equal((await request('/account','DELETE',{password:'errada'})).status,400);
   assert.equal((await request('/account','DELETE',{password:'senha-de-teste-2026'})).status,200);
   assert.equal((await request('/auth/me')).status,401);
   cookie=b.cookie;user=b.user;assert.equal((await request('/auth/me')).status,200);
   const id=randomUUID(),code='381542',hash=createHmac('sha256',process.env.SESSION_SECRET).update('recovery:'+id+':'+code).digest('hex');
   await query("INSERT INTO recuperacao_senha(email,id,codigo_hash,expira,reenviar_apos) VALUES('b@example.com',$1,$2,NOW()+interval '10 minutes',NOW())",[id,hash]);
   assert.equal((await request('/auth/reset-password','POST',{challengeId:id,code:'000000',password:'senha-nova-de-teste'})).status,400);
   assert.equal((await request('/auth/reset-password','POST',{challengeId:id,code,password:'senha-nova-de-teste'})).status,200);
   assert.equal((await request('/auth/me')).status,401);
   assert.equal((await request('/auth/reset-password','POST',{challengeId:id,code,password:'senha-nova-de-teste'})).status,400);
   // Registration verification: insert a synthetic challenge, never send a real email.
   const signup=randomUUID(),digest=createHmac('sha256',process.env.SESSION_SECRET).update(signup+':'+code).digest('hex');
   await query("INSERT INTO cadastro_pendente(email,id,nome,senha_hash,codigo_hash,expira,reenviar_apos) VALUES('novo@example.com',$1,'Novo',$2,$3,NOW()+interval '10 minutes',NOW())",[signup,password,digest]);
   cookie='';user='';
   assert.equal((await request('/auth/verify-email','POST',{challengeId:signup,code:'000000'})).status,400);
   const verified=await request('/auth/verify-email','POST',{challengeId:signup,code});assert.equal(verified.status,201);
   assert.equal((await request('/auth/verify-email','POST',{challengeId:signup,code})).status,400);
   cookie=verified.cookie;user=verified.data.user.id;
   assert.equal((await request('/auth/me')).status,200);
   assert.equal((await request('/auth/logout','POST')).status,200);
   assert.equal((await request('/auth/me')).status,401);
 }finally{await new Promise(r=>server.close(r));await db.close();await pool.end();}
});
