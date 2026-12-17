import 'dotenv/config';
import express from 'express';
import bcrypt from 'bcryptjs';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { emailVerificationRoutes } from './email-verification.js';
import { financeRoutes } from './finance.js';
import { readFile } from 'node:fs/promises';

const root = process.env.VERCEL ? process.cwd() : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error('Defina SESSION_SECRET com pelo menos 32 caracteres no .env');
}
const PgStore = connectPgSimple(session);
const store = new PgStore({ pool, tableName: 'session', createTableIfMissing: false });
const app = express();
let initialization;
function initializeDatabase() {
  if (!initialization) {
    initialization = (async () => {
      const schema = await readFile(path.join(root, 'database/schema.sql'), 'utf8');
      const migration = await readFile(path.join(root, 'database/migrations/001-finance.sql'), 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(120012)');
        await client.query(schema);
        await client.query(migration);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    })().catch(error => { initialization = undefined; throw error; });
  }
  return initialization;
}
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
app.use('/api', (req, res, next) => initializeDatabase().then(() => next(), next));
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '100kb' }));
app.use(session({
  name: 'passaporte.sid', secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false, store,
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 86400000 }
}));
const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.' } });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// O cabeçalho identifica a sessão esperada pela SPA, não autentica o usuário.
const sameSession = (req, res, next) => {
  const expected = req.get('X-Passaporte-User');
  if (expected && expected !== String(req.session.userId))
    return res.status(401).json({error:'A sessão foi alterada. Entre novamente.'});
  next();
};
const logged = (req, res, next) => req.session.userId
  ? sameSession(req,res,next)
  : res.status(401).json({ error: 'Faça login para continuar.' });
const validEmail = e => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
const publicUser = u => ({ id: String(u.id), name: u.nome, email: u.email });
const establishSession = (req, res, user, status = 200) => {
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Falha ao criar sessão.' });
    req.session.userId = String(user.id);
    req.session.save(error => error
      ? res.status(500).json({ error: 'Falha ao salvar sessão.' })
      : res.status(status).json({ user: publicUser(user) }));
  });
};

emailVerificationRoutes(app, pool, limit, wrap, establishSession, validEmail, bcrypt);

app.post('/api/auth/login', limit, wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (!validEmail(email) || typeof password !== 'string') return res.status(400).json({ error: 'Credenciais inválidas.' });
  const { rows } = await pool.query('SELECT id,nome,email,senha_hash FROM usuarios WHERE email=$1 LIMIT 1', [email.trim().toLowerCase()]);
  const ok = rows.length > 0 && await bcrypt.compare(password, rows[0].senha_hash);
  if (!ok) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  establishSession(req, res, rows[0]);
}));

app.get('/api/auth/me', sameSession, wrap(async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Não autenticado.' });
  const { rows } = await pool.query('SELECT id,nome,email FROM usuarios WHERE id=$1', [req.session.userId]);
  if (!rows.length) return res.status(401).json({ error: 'Não autenticado.' });
  res.json({ user: publicUser(rows[0]) });
}));
app.post('/api/auth/logout', sameSession, (req, res) => req.session.destroy(err => {
  if (err) return res.status(500).json({ error: 'Não foi possível sair.' });
  res.clearCookie('passaporte.sid', { path: '/' });
  res.json({ ok: true });
}));
app.get('/api/setup', logged, wrap(async (req,res)=>{
 const {rows}=await pool.query('SELECT pagamento_dia FROM usuarios WHERE id=$1',[req.session.userId]);
 res.json({data:rows[0]?.pagamento_dia||null});
}));
app.put('/api/setup', logged, wrap(async(req,res)=>{
 const {salaryCents,day}=req.body||{};
 if(!Number.isSafeInteger(salaryCents)||salaryCents<=0||salaryCents>999999999999||!Number.isInteger(day)||day<1||day>31)return res.status(400).json({error:'Informe salário e dia válidos.'});
 const client=await pool.connect();try{await client.query('BEGIN');
 await client.query('UPDATE usuarios SET pagamento_dia=$1 WHERE id=$2',[day,req.session.userId]);
 await client.query(`INSERT INTO dados_usuario(usuario_id,tipo,conteudo) VALUES($1,'planning',$2::jsonb) ON CONFLICT(usuario_id,tipo) DO UPDATE SET conteudo=jsonb_set(dados_usuario.conteudo,'{salaryCents}',to_jsonb($3::bigint)), atualizado_em=NOW()`,[req.session.userId,JSON.stringify({version:1,salaryCents,percents:[50,20,10,10,10],items:{}}),salaryCents]);
 await client.query('COMMIT');res.json({ok:true});}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}));
app.get('/api/data/:type', logged, wrap(async (req, res) => {
  if (!['planning', 'goals'].includes(req.params.type)) return res.sendStatus(404);
  const { rows } = await pool.query('SELECT conteudo FROM dados_usuario WHERE usuario_id=$1 AND tipo=$2', [req.session.userId, req.params.type]);
  res.json({ data: rows.length ? rows[0].conteudo : null });
}));
app.put('/api/data/:type', logged, wrap(async (req, res) => {
  if (!['planning', 'goals'].includes(req.params.type)) return res.sendStatus(404);
  const value = req.body?.data;
  if (value === undefined || value === null || typeof value !== 'object' || JSON.stringify(value).length > 50000)
    return res.status(400).json({ error: 'Dados inválidos ou muito grandes.' });
  if (req.params.type === 'planning' && (!Number.isSafeInteger(value.salaryCents) || value.salaryCents <= 0 || value.salaryCents > 999999999999 ||
      !Array.isArray(value.percents) || value.percents.length !== 5 ||
      value.percents.some(n => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100) ||
      value.percents.reduce((a, b) => a + b, 0) > 100 + 1e-9))
    return res.status(400).json({ error: 'Planejamento inválido.' });
  if (req.params.type === 'goals' && (!Array.isArray(value) || value.length > 200 ||
      value.some(g => !g || typeof g.name !== 'string' || !g.name.trim() || g.name.length > 150 ||
      !Number.isFinite(g.target) || g.target <= 0 || g.target > 9999999999.99 || !Number.isFinite(g.saved) || g.saved < 0 || g.saved > 9999999999.99)))
    return res.status(400).json({ error: 'Metas inválidas.' });
  await pool.query(`INSERT INTO dados_usuario(usuario_id,tipo,conteudo) VALUES ($1,$2,$3::jsonb)
    ON CONFLICT (usuario_id,tipo) DO UPDATE SET conteudo=EXCLUDED.conteudo, atualizado_em=NOW()`,
    [req.session.userId, req.params.type, JSON.stringify(value)]);
  res.json({ ok: true });
}));
app.get('/api/status-banco', wrap(async (_req, res) => {
  const { rows } = await pool.query('SELECT current_database() AS banco');
  res.json({ conectado: true, banco: rows[0].banco });
}));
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
  console.error('Erro de API:', err);
  res.status(500).json({ error: 'Erro interno. Tente novamente.' });
});
const port = Number(process.env.PORT || 3000);

if (!process.env.VERCEL) {
  initializeDatabase().then(() => {
    app.listen(port, () => {
      console.log(`Passaporte: http://localhost:${port}`);
    });
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
    pool.end();
  });
}

export default app;
