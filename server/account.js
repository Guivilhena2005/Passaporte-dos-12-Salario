import {randomInt,randomUUID,createHmac,timingSafeEqual} from 'node:crypto';
import nodemailer from 'nodemailer';
import {lockAccount} from './security.js';
const digest=(id,code)=>createHmac('sha256',process.env.SESSION_SECRET).update('recovery:'+id+':'+code).digest('hex');
const challenge=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const passwordValid=p=>typeof p==='string'&&p.length>=10&&Buffer.byteLength(p)<=72;
export function accountRoutes(app,pool,{logged,wrap,limit,validEmail,bcrypt}){
 app.post('/api/auth/recover',limit,wrap(async(req,res)=>{
   const email=req.body?.email;
   if(!validEmail(email))return res.status(400).json({error:'Informe um e-mail válido.'});
   if(!process.env.EMAIL_USER||!process.env.EMAIL_PASS)return res.status(503).json({error:'Envio de e-mail indisponível.'});
   const id=randomUUID(),code=String(randomInt(0,1000000)).padStart(6,'0'),normalized=email.trim().toLowerCase();
   // The same outward response is used even when email is unknown or cooldown applies.
   const {rows:[p]}=await pool.query(`INSERT INTO recuperacao_senha(email,id,codigo_hash,expira,reenviar_apos,tentativas)
     SELECT email,$2,$3,NOW()+interval '10 minutes',NOW()+interval '60 seconds',0 FROM usuarios WHERE email=$1
     ON CONFLICT(email) DO UPDATE SET id=EXCLUDED.id,codigo_hash=EXCLUDED.codigo_hash,expira=EXCLUDED.expira,reenviar_apos=EXCLUDED.reenviar_apos,tentativas=0
     WHERE recuperacao_senha.reenviar_apos<=NOW() RETURNING id`,[normalized,id,digest(id,code)]);
   if(p){
      try{
        const transport=nodemailer.createTransport({service:'gmail',auth:{user:process.env.EMAIL_USER,pass:process.env.EMAIL_PASS},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000});
        await transport.sendMail({from:{name:'Passaporte dos 12 Salários',address:process.env.EMAIL_USER},to:normalized,subject:'Redefinição de senha | Passaporte',text:'Seu código para redefinir a senha é '+code+'. Expira em 10 minutos. Se não solicitou, ignore este e-mail.'});
      }catch{await pool.query('DELETE FROM recuperacao_senha WHERE id=$1',[id]);}
   }
   res.status(202).json({challengeId:id,message:'Se houver uma conta com esse e-mail, você receberá um código.'});
 }));
 app.post('/api/auth/reset-password',limit,wrap(async(req,res)=>{
   const {challengeId,code,password}=req.body||{};
   if(!challenge(challengeId)||typeof code!=='string'||!/^\d{6}$/.test(code)||!passwordValid(password))return res.status(400).json({error:'Confira o código e a nova senha (10 caracteres, até 72 bytes).'});
   const client=await pool.connect();
   try{
     await client.query('BEGIN');
     const {rows:[lookup]}=await client.query('SELECT email FROM recuperacao_senha WHERE id=$1',[challengeId]);
     const {rows:[user]}=lookup?await client.query('SELECT id FROM usuarios WHERE email=$1 FOR UPDATE',[lookup.email]):{rows:[]};
     const {rows:[p]}=user?await client.query('SELECT * FROM recuperacao_senha WHERE id=$1 AND expira>NOW() AND tentativas<5 FOR UPDATE',[challengeId]):{rows:[]};
     if(!p){await client.query('ROLLBACK');return res.status(400).json({error:'Código inválido, expirado ou limite de tentativas atingido.'});}
     if(!timingSafeEqual(Buffer.from(p.codigo_hash,'hex'),Buffer.from(digest(challengeId,code),'hex'))){
       await client.query('UPDATE recuperacao_senha SET tentativas=tentativas+1 WHERE id=$1',[challengeId]);await client.query('COMMIT');return res.status(400).json({error:'Código inválido, expirado ou limite de tentativas atingido.'});
     }
     const hash=await bcrypt.hash(password,12);
     await client.query('UPDATE usuarios SET senha_hash=$2,auth_version=auth_version+1 WHERE id=$1',[user.id,hash]);
     await client.query("DELETE FROM session WHERE sess->>'userId'=$1",[String(user.id)]);
     await client.query('DELETE FROM recuperacao_senha WHERE id=$1',[challengeId]);
     await client.query('COMMIT');res.json({ok:true});
   }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }));
 app.get('/api/account/export',logged,wrap(async(req,res)=>{
   const id=req.session.userId,client=await pool.connect();
   try{
     await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
     const {rows:[profile]}=await client.query('SELECT nome,email,pagamento_dia,criado_em FROM usuarios WHERE id=$1',[id]);
     if(!profile){await client.query('ROLLBACK');return res.status(401).json({error:'Sessão encerrada.'});}
     const {rows:data}=await client.query('SELECT tipo,conteudo FROM dados_usuario WHERE usuario_id=$1',[id]);
     const {rows:finance}=await client.query('SELECT tipo,payload FROM finance_records WHERE usuario_id=$1 ORDER BY tipo,id',[id]);
     await client.query('COMMIT');
     res.json({data:{format:'passaporte-backup',version:1,exportedAt:new Date().toISOString(),profile,data,finance}});
   }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }));
 app.delete('/api/account',logged,limit,wrap(async(req,res)=>{
   const password=req.body?.password;if(typeof password!=='string'||!password||Buffer.byteLength(password)>72)return res.status(400).json({error:'Informe sua senha.'});
   const id=req.session.userId,client=await pool.connect();
   try{
     await client.query('BEGIN');
     await lockAccount(client,req);
     const {rows:[user]}=await client.query('SELECT email,senha_hash FROM usuarios WHERE id=$1 FOR UPDATE',[id]);
     if(!user||!await bcrypt.compare(password,user.senha_hash)){await client.query('ROLLBACK');return res.status(400).json({error:'Senha incorreta.'});}
     await client.query('DELETE FROM cadastro_pendente WHERE email=$1',[user.email]);
     await client.query("DELETE FROM session WHERE sess->>'userId'=$1",[id]);
     await client.query('DELETE FROM usuarios WHERE id=$1',[id]);
     await client.query('COMMIT');
     req.session.destroy(()=>{res.clearCookie('passaporte.sid',{path:'/',httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production'||!!process.env.VERCEL});res.json({ok:true});});
   }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 }));
}
