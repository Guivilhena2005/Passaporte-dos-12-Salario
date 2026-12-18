import 'dotenv/config';
import express from 'express';
import bcrypt from 'bcryptjs';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import {authLimiter,csrf,mutation,validSecret,lockAccount} from './security.js';
import {initializeSchema} from './migrations.js';
import {validGoals} from './goals.js';
import {validCycle} from '../js/modules/salary/monthly-budget.js';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { emailVerificationRoutes } from './email-verification.js';
import { financeRoutes } from './finance.js';
import {accountRoutes} from './account.js';


const root = process.env.VERCEL ? process.cwd() : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!validSecret(process.env.SESSION_SECRET)) {
  throw new Error('Defina SESSION_SECRET aleatório com pelo menos 32 caracteres (não use o exemplo).');
}
const PgStore = connectPgSimple(session);
const store = new PgStore({ pool, tableName: 'session', createTableIfMissing: false });
const app = express();
let initialization;
function initializeDatabase() {
  if(!initialization)initialization=initializeSchema(pool,root,{auto:process.env.AUTO_MIGRATE!=='false'}).catch(e=>{initialization=undefined;throw e;});
  return initialization;
}
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production' || process.env.VERCEL) app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{reportOnly:process.env.CSP_REPORT_ONLY==='true',directives:{
  defaultSrc:["'self'"],scriptSrc:["'self'"],scriptSrcAttr:["'none'"],
  styleSrc:["'self'","'unsafe-inline'",'https://fonts.googleapis.com'],fontSrc:["'self'",'https://fonts.gstatic.com'],
  imgSrc:["'self'",'data:','blob:'],connectSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"],formAction:["'self'"],
  upgradeInsecureRequests:process.env.NODE_ENV==='production'?[]:null
}}}));
app.use('/api', (_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
app.use('/api', csrf);
app.use('/api', (_req,_res,next)=>initializeDatabase().then(()=>next(),next));
app.use(express.json({ limit: '256kb' }));
app.use(session({
  name: 'passaporte.sid', secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false, store,
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production' || !!process.env.VERCEL, sameSite: 'lax', maxAge: 86400000 }
}));
const limit=authLimiter(pool);
const wrap = fn => (req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
// This header only identifies the account the UI expects; session cookie is authoritative.
const sameSession=(req,res,next)=>{
 const expected=req.get('X-Passaporte-User');
 if((expected&&expected!==String(req.session.userId))||(mutation(req.method)&&req.session.userId&&!expected))
   return res.status(401).json({error:'A sessão foi alterada. Entre novamente.'});
 next();
};
const logged=(req,res,next)=>{
 if(!req.session.userId)return res.status(401).json({error:'Faça login para continuar.'});
 sameSession(req,res,()=>pool.query('SELECT id FROM usuarios WHERE id=$1 AND auth_version=$2',[req.session.userId,req.session.authVersion??0]).then(r=>{
  if(!r.rowCount)return req.session.destroy(()=>res.status(401).json({error:'Sessão encerrada.'}));
  next();
 },next));
};
const validEmail = e => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const DUMMY_HASH='$2a$12$hM5YE5ohsrvYGj3Vlo823OhgJCD8VbeFnD8EVnpoXpJC.mHFfaQam';
const publicUser = u => ({ id: String(u.id), name: u.nome, email: u.email });
const establishSession = (req, res, user, status = 200) => {
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Falha ao criar sessão.' });
    req.session.userId = String(user.id);
    req.session.authVersion=user.auth_version??0;
    req.session.save(error => error
      ? res.status(500).json({ error: 'Falha ao salvar sessão.' })
      : res.status(status).json({ user: publicUser(user) }));
  });
};

emailVerificationRoutes(app, pool, limit, wrap, establishSession, validEmail, bcrypt);

app.post('/api/auth/login', limit, wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (!validEmail(email) || typeof password !== 'string' || Buffer.byteLength(password)>72 || !password) return res.status(400).json({ error: 'Credenciais inválidas.' });
  const { rows } = await pool.query('SELECT id,nome,email,senha_hash,auth_version FROM usuarios WHERE email=$1 LIMIT 1', [email.trim().toLowerCase()]);
  const matched=await bcrypt.compare(password,rows[0]?.senha_hash||DUMMY_HASH);
  const ok=rows.length>0&&matched;
  if (!ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  establishSession(req, res, rows[0]);
}));

app.get('/api/auth/me', sameSession, wrap(async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Não autenticado.' });
  const { rows } = await pool.query('SELECT id,nome,email FROM usuarios WHERE id=$1 AND auth_version=$2', [req.session.userId,req.session.authVersion??0]);
  if (!rows.length) return res.status(401).json({ error: 'Não autenticado.' });
  res.json({ user: publicUser(rows[0]) });
}));
app.post('/api/auth/logout', sameSession, (req, res) => req.session.destroy(err => {
  if (err) return res.status(500).json({ error: 'Não foi possível sair.' });
  res.clearCookie('passaporte.sid',{path:'/',httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production'||!!process.env.VERCEL});
  res.json({ ok: true });
}));
app.get('/api/setup', logged, wrap(async (req,res)=>{
 const {rows}=await pool.query('SELECT pagamento_dia FROM usuarios WHERE id=$1',[req.session.userId]);
 res.json({data:rows[0]?.pagamento_dia||null});
}));
app.put('/api/setup', logged, wrap(async(req,res)=>{
 const {salaryCents,day,expected}=req.body||{};
 if(!Number.isSafeInteger(salaryCents)||salaryCents<=0||salaryCents>999999999999||!Number.isInteger(day)||day<1||day>31)return res.status(400).json({error:'Informe salário e dia válidos.'});
 const client=await pool.connect();try{await client.query('BEGIN');
 await lockAccount(client,req);
 const {rows:[u]}=await client.query('SELECT pagamento_dia FROM usuarios WHERE id=$1 FOR UPDATE',[req.session.userId]);
 const {rows:[p]}=await client.query("SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo='planning'",[req.session.userId]);
 if(!expected||expected.day!==(u.pagamento_dia||null)||expected.salaryCents!==(p?.conteudo?.salaryCents??null)){await client.query('ROLLBACK');return res.status(409).json({error:'Configuração alterada. Recarregue a página antes de salvar.'});}
 // Preserve the current cycle before changing the base for future months.
 if(p?.conteudo?.version===2&&p.conteudo.salaryCents>0&&u.pagamento_dia&&p.conteudo.salaryCents!==salaryCents){
   const month=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7);
   const plan={id:month,month,salary:p.conteudo.salaryCents,percents:p.conteudo.percents||[50,20,10,10,10],items:{},transfers:[],carryFromPrevious:false,closedAt:null,checkin:''};
   if(validCycle(plan))await client.query("INSERT INTO finance_records(usuario_id,tipo,id,payload) VALUES($1,'cycles',$2,$3::jsonb) ON CONFLICT DO NOTHING",[req.session.userId,month,JSON.stringify(plan)]);
 }
 await client.query('UPDATE usuarios SET pagamento_dia=$1 WHERE id=$2',[day,req.session.userId]);
 await client.query(`INSERT INTO dados_usuario(usuario_id,tipo,conteudo) VALUES($1,'planning',$2::jsonb) ON CONFLICT(usuario_id,tipo) DO UPDATE SET conteudo=jsonb_set(dados_usuario.conteudo,'{salaryCents}',to_jsonb($3::bigint)), atualizado_em=NOW()`,[req.session.userId,JSON.stringify({version:2,salaryCents,percents:[50,20,10,10,10],items:{}}),salaryCents]);
 await client.query('COMMIT');res.json({ok:true});}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}));
app.get('/api/data/:type', logged, wrap(async (req, res) => {
  if (!['planning', 'goals'].includes(req.params.type)) return res.sendStatus(404);
  const { rows } = await pool.query('SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo=$2', [req.session.userId, req.params.type]);
  res.json({ data: rows.length ? rows[0].conteudo : null });
}));
app.put('/api/data/:type', logged, wrap(async (req,res)=>{
 if(req.params.type!=='goals')return res.status(405).json({error:'Altere o salário base pela configuração e o orçamento pelo ciclo.'});
 const value=req.body?.data, expected=req.body?.expected;
 if(expected===undefined||!Array.isArray(value)||JSON.stringify(value).length>50000)
   return res.status(400).json({error:'Dados inválidos ou versão ausente. Atualize o aplicativo.'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await lockAccount(client,req);
  const {rows:[old]}=await client.query("SELECT conteudo,conteudo=$2::jsonb AS matches FROM dados_usuario WHERE usuario_id=$1 AND tipo='goals'",[req.session.userId,JSON.stringify(expected)]);
  if((old&&!old.matches)||(!old&&expected!==null)){await client.query('ROLLBACK');return res.status(409).json({error:'As metas mudaram em outro dispositivo. Recarregue antes de editar.'});}
  if(!validGoals(value,old?.conteudo||[])){await client.query('ROLLBACK');return res.status(400).json({error:'Metas inválidas. Confira prazo, valores e identificadores. Registre o saldo por meio de contribuições.'});}
  // The UI explicitly confirms deletion of a goal and its contribution history.
  const removed=(old?.conteudo||[]).filter(g=>!value.some(x=>x.id===g.id)).map(g=>g.id);
  if(removed.length)await client.query("DELETE FROM finance_records WHERE usuario_id=$1 AND tipo='contributions' AND payload->>'goalId'=ANY($2::text[])",[req.session.userId,removed]);
  await client.query("INSERT INTO dados_usuario(usuario_id,tipo,conteudo) VALUES($1,'goals',$2::jsonb) ON CONFLICT(usuario_id,tipo) DO UPDATE SET conteudo=EXCLUDED.conteudo,atualizado_em=NOW()",[req.session.userId,JSON.stringify(value)]);
  await client.query('COMMIT');res.json({ok:true,data:value});
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}));
app.get('/api/status-banco',wrap(async(_req,res)=>{await pool.query('SELECT 1');res.json({conectado:true});}));
accountRoutes(app,pool,{logged,wrap,limit,validEmail,bcrypt});
financeRoutes(app,logged,wrap);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.get(['/', '/index.html'], (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(root,'pages','landing.html')));
const legacyPages = { 'configuracoes': 'perfil', 'jornada': 'inicio', 'conquistas': 'metas' };
for (const [oldPage, target] of Object.entries(legacyPages)) {
  app.get('/pages/' + oldPage + '.html', (_req, res) => res.redirect('/pages/' + target + '.html'));
}
app.get(['/pages/inicio.html', '/pages/planejamento.html', '/pages/despesas.html', '/pages/metas.html', '/pages/perfil.html', '/pages/receitas.html', '/pages/boas-vindas.html'], (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (!req.session.userId) return res.redirect('/pages/login.html');
  next();
});
app.get('/sw.js', (_req,res)=>res.set('Cache-Control','no-store').sendFile(path.join(root,'assets','sw.js')));
for (const dir of ['pages', 'css', 'js', 'assets']) {
  app.use('/' + dir, express.static(path.join(root, dir), { dotfiles: 'deny', index: false, maxAge: 0, setHeaders(res) { if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'no-cache, must-revalidate'); } }));
}
app.use((err, _req, res, _next) => {
  const status=[400,401,404,409,413,415,429].includes(err.status)?err.status:500;
  if(status===500)console.error('Erro de API:',{code:typeof err.code==='string'&&/^[A-Z0-9_]+$/.test(err.code)?err.code:'INTERNAL'});
  res.status(status).json({error:status===413?'Dados muito grandes.':status===400?'Requisição inválida.':status===409?'Conflito de dados. Atualize e tente novamente.':status===404?'Registro não encontrado.':status===401?'Sessão encerrada.':'Erro interno. Tente novamente.'});
});
const port = Number(process.env.PORT || 3000);

if (!process.env.VERCEL) {
  initializeDatabase().then(() => {
    app.listen(port, () => {
      console.log(`Passaporte: http://localhost:${port}`);
    });
  }).catch(error => {
    console.error('Falha ao iniciar:',error.code||error.name);
    process.exitCode = 1;
    pool.end();
  });
}

export default app;
