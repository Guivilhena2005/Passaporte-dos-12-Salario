import {createHmac} from 'node:crypto';
export const mutation = method => !['GET','HEAD','OPTIONS'].includes(method);
export function validSecret(value){
  return typeof value==='string' && value.length>=32 && !/(troque|substitua|exemplo|placeholder|change.?me|your.?secret|seu.?segredo|segredo.?longo|gere.?um)/i.test(value) && new Set(value).size>=12;
}
export function isTrustedOrigin({origin,referer,fetchSite,expected}){
  if(fetchSite==='cross-site')return false;
  try {
    const value=origin??(referer?new URL(referer).origin:null);
    return !!value && value===new URL(expected).origin;
  } catch {return false;}
}
export function csrf(req,res,next){
  if(!mutation(req.method))return next();
  const expected=process.env.APP_ORIGIN||req.protocol+'://'+req.get('host');
  if(!isTrustedOrigin({origin:req.get('origin'),referer:req.get('referer'),fetchSite:req.get('sec-fetch-site'),expected}))
    return res.status(403).json({error:'Origem não autorizada. Abra o Passaporte diretamente e tente novamente.'});
  // req.is() returns null for requests without a body, even with Content-Type set.
  // Logout has no body; validate the declared media type instead of relying on body length.
  const mediaType=(req.get('content-type')||'').split(';',1)[0].trim().toLowerCase();
  if(mediaType!=='application/json')
    return res.status(415).json({error:'Formato de requisição inválido.'});
  next();
}
// All instances share quotas; do not store raw IPs, emails or codes.
export function authLimiter(pool){
  const policies={login:[20,10],register:[12,4],'verify-email':[30,10],'recover':[12,4],'reset-password':[30,10]};
  const key=value=>createHmac('sha256',process.env.SESSION_SECRET).update(value).digest('hex');
  return async(req,res,next)=>{
    const kind=req.path.split('/').pop(), limits=policies[kind]||[15,8];
    const email=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase().slice(0,254):null;
    const account=email||(typeof req.body?.challengeId==='string'?req.body.challengeId.slice(0,100):null);
    try{
      const bucket=Math.floor(Date.now()/900000);
      for(const [scope,identity,max] of [['ip',req.ip,limits[0]],['account',account,limits[1]]]){
        if(!identity)continue;
        const {rows:[r]}=await pool.query(`INSERT INTO auth_rate_limits(chave,expira,tentativas) VALUES($1,to_timestamp($2),1)
          ON CONFLICT(chave) DO UPDATE SET tentativas=auth_rate_limits.tentativas+1 RETURNING tentativas`,[key(kind+':'+scope+':'+identity+':'+bucket),(bucket+1)*900]);
        if(r.tentativas>max){res.set('Retry-After',String(Math.max(1,(bucket+1)*900-Math.floor(Date.now()/1000))));return res.status(429).json({error:'Muitas tentativas. Aguarde alguns minutos.'});}
      }
      // Bounded opportunistic cleanup rather than a timer per serverless instance.
      if(Math.random()<0.05){
        await pool.query('DELETE FROM auth_rate_limits WHERE expira<NOW()');
        await pool.query('DELETE FROM cadastro_pendente WHERE expira<NOW()');
        await pool.query('DELETE FROM recuperacao_senha WHERE expira<NOW()');
      }
      next();
    }catch(e){next(e);}
  };
}
export async function lockAccount(client,req){
 const result=await client.query('SELECT id FROM usuarios WHERE id=$1 AND auth_version=$2 FOR UPDATE',[req.session.userId,req.session.authVersion??0]);
 if(!result.rowCount)throw Object.assign(new Error('Sessão encerrada.'),{status:401});
}
