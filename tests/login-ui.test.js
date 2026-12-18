import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../pages/login.html',import.meta.url),'utf8');
test('acesso possui botão de retorno para a landing, ícone atual e campos acessíveis',()=>{
  assert.match(html,/<a href="\/" class="back-home">/);
  assert.match(html,/<link rel="icon" type="image\/png"[^>]*href="\/assets\/icon-192.png"/);
  for(const id of ['email','password','name','confirm-password','email-code']){
    assert.ok(html.includes('for="'+id+'"'));
    assert.ok(html.includes('id="'+id+'"'));
  }
});
test('cadastro e verificação preservam os endpoints e executam os dois fluxos',async()=>{
  const prev={document:globalThis.document,location:globalThis.location,fetch:globalThis.fetch};
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  const elements=Object.fromEntries(ids.map(id=>[id,{
    value:'',textContent:'',hidden:false,disabled:false,type:'',dataset:{},attrs:{},events:{},
    addEventListener(event,handler){this.events[event]=handler;},
    setAttribute(key,value){this.attrs[key]=value;},
    removeAttribute(key){delete this.attrs[key];},
    focus(){},
    reset(){},
  }]));
  const requests=[],redirects=[];
  let signup=false;
  globalThis.document={getElementById:id=>elements[id],title:''};
  globalThis.location={search:'',replace:url=>redirects.push(url)};
  globalThis.fetch=async(path,options={})=>{
    const body=options.body?JSON.parse(options.body):null;
    requests.push({path,body});
    if(path==='/api/auth/me')return {ok:false,status:401,json:async()=>({error:'Não autenticado'})};
    if(path==='/api/auth/login')return {ok:true,status:200,json:async()=>({user:{id:'user'}})};
    if(path==='/api/auth/register'){signup=true;return {ok:true,status:202,json:async()=>({challengeId:'test-challenge'})};}
    if(path==='/api/auth/verify-email')return {ok:true,status:201,json:async()=>({user:{id:'user'}})};
    throw Error('Endpoint inesperado');
  };
  const emit=(id,event)=>elements[id].events[event]({preventDefault(){}});
  try{
    await import('../js/modules/auth/login.js?ui-test');
    elements.email.value='teste@example.com';
    elements.password.value='senha-teste';
    emit('toggle-password','click');
    assert.equal(elements.password.type,'text');
    assert.equal(elements['toggle-password'].attrs['aria-pressed'],'true');
    await emit('form','submit');
    assert.equal(redirects.at(-1),'/pages/inicio.html');
    emit('switch-mode','click');
    assert.equal(elements['name-row'].hidden,false);
    assert.equal(elements.email.value,'teste@example.com');
    assert.equal(elements.password.type,'password');
    elements.name.value='Pessoa Teste';
    elements.password.value='senha-teste-completa';
    elements['confirm-password'].value='senha-diferente';
    await emit('form','submit');
    assert.equal(signup,false);
    assert.match(elements.feedback.textContent,/não coincidem/);
    elements['confirm-password'].value=elements.password.value;
    await emit('form','submit');
    assert.equal(signup,true);
    assert.equal(elements.form.hidden,true);
    assert.equal(elements['verification-form'].hidden,false);
    assert.equal(elements.password.value,'');
    assert.equal(elements['resend-code'].disabled,true);
    elements['email-code'].value='12a3456';
    emit('email-code','input');
    assert.equal(elements['email-code'].value,'123456');
    await emit('verification-form','submit');
    assert.deepEqual(requests.find(r=>r.path==='/api/auth/verify-email').body,{challengeId:'test-challenge',code:'123456'});
    assert.equal(redirects.length,2);
  }finally{
    elements['cancel-code'].events.click?.();
    for(const [key,value] of Object.entries(prev)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
  }
});
