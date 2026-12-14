import nodemailer from 'nodemailer';
import { randomInt, randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
const digest = (id, code) => createHmac('sha256', process.env.SESSION_SECRET).update(`${id}:${code}`).digest('hex');
export function emailVerificationRoutes(app, pool, limit, wrap, establishSession, validEmail, bcrypt) {
  app.post('/api/auth/register', limit, wrap(async (req,res) => {
    const {name,email,password}=req.body||{};
    if(typeof name!=='string'||!name.trim()||name.trim().length>80||!validEmail(email)||typeof password!=='string'||password.length<10||Buffer.byteLength(password)>72) return res.status(400).json({error:'Informe nome, e-mail válido e senha de 10 a 72 bytes.'});
    if(!process.env.EMAIL_USER||!process.env.EMAIL_PASS) return res.status(503).json({error:'Envio de e-mail ainda não configurado.'});
    const normalized=email.trim().toLowerCase();
    const id=randomUUID(), code=String(randomInt(0,1000000)).padStart(6,'0');
    const hash=await bcrypt.hash(password,12);
    const result=await pool.query(`INSERT INTO cadastro_pendente(email,id,nome,senha_hash,codigo_hash,expira,reenviar_apos,tentativas) VALUES($1,$2,$3,$4,$5,NOW()+interval '10 minutes',NOW()+interval '60 seconds',0) ON CONFLICT(email) DO UPDATE SET id=EXCLUDED.id,nome=EXCLUDED.nome,senha_hash=EXCLUDED.senha_hash,codigo_hash=EXCLUDED.codigo_hash,expira=EXCLUDED.expira,reenviar_apos=EXCLUDED.reenviar_apos,tentativas=0 WHERE cadastro_pendente.reenviar_apos<=NOW() RETURNING id`,[normalized,id,name.trim(),hash,digest(id,code)]);
    if(!result.rowCount)return res.status(429).json({error:'Aguarde 60 segundos antes de solicitar outro código.'});
    try {
      const transport = nodemailer.createTransport({service:'gmail', auth:{user:process.env.EMAIL_USER,pass:process.env.EMAIL_PASS},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000});
      await transport.sendMail({from:{name:'Passaporte dos 12 Salários',address:process.env.EMAIL_USER},to:normalized,subject:'Confirme seu e-mail | Passaporte dos 12 Salários',text:`Seu código de confirmação é ${code}. Ele expira em 10 minutos. Se você não solicitou o cadastro, ignore esta mensagem.`});
    }catch{await pool.query('DELETE FROM cadastro_pendente WHERE id=$1',[id]);return res.status(502).json({error:'Não foi possível enviar o código. Confira o e-mail e tente novamente.'});}
    res.status(202).json({challengeId:id});
  }));
  app.post('/api/auth/verify-email',limit,wrap(async(req,res)=>{
    const {challengeId,code}=req.body||{};
    if(typeof challengeId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(challengeId)||typeof code!=='string'||!/^\d{6}$/.test(code))return res.status(400).json({error:'Código inválido.'});
    const client=await pool.connect();let user;
    try{
      await client.query('BEGIN');
      const {rows:[p]}=await client.query('SELECT * FROM cadastro_pendente WHERE id=$1 AND expira>NOW() AND tentativas<5 FOR UPDATE',[challengeId]);
      if(!p){await client.query('ROLLBACK');return res.status(400).json({error:'Código expirado ou limite atingido. Solicite outro.'});}
      if(!timingSafeEqual(Buffer.from(p.codigo_hash,'hex'),Buffer.from(digest(challengeId,code),'hex'))){await client.query('UPDATE cadastro_pendente SET tentativas=tentativas+1 WHERE id=$1',[challengeId]);await client.query('COMMIT');return res.status(400).json({error:'Código incorreto.'});}
      const result=await client.query('INSERT INTO usuarios(nome,email,senha_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id,nome,email',[p.nome,p.email,p.senha_hash]);
      user=result.rows[0];await client.query('DELETE FROM cadastro_pendente WHERE id=$1',[challengeId]);await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
    if(!user)return res.status(409).json({error:'Este e-mail já está cadastrado.'});
    establishSession(req,res,user,201);
  }));
}
