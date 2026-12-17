import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createMemoryCache} from '../js/core/memory-cache.js';

test('leituras simultâneas compartilham uma requisição e não compartilham objetos mutáveis',async()=>{
  let calls=0;
  const cache=createMemoryCache(async()=>{calls++;return {items:[{amount:100}]}});
  const [a,b]=await Promise.all([cache.read('planning'),cache.read('planning')]);
  a.items[0].amount=0;
  assert.equal(b.items[0].amount,100);
  assert.equal((await cache.read('planning')).items[0].amount,100);
  assert.equal(calls,1);
});
test('escrita invalida leitura antiga em curso e exige leitura nova',async()=>{
  let release;let calls=0;
  const cache=createMemoryCache(()=>++calls===1?new Promise(r=>release=r):Promise.resolve(2));
  const old=cache.read('expenses');await Promise.resolve();
  await cache.write('expenses',async()=>{assert.equal(cache.pending,1)});
  release(1);await old;
  assert.equal(await cache.read('expenses'),2);
  assert.equal(cache.pending,0);
});
test('limpeza de sessão não permite que resposta antiga repovoe cache',async()=>{
  let release;let calls=0;
  const cache=createMemoryCache(()=>++calls===1?new Promise(r=>release=r):Promise.resolve('nova conta'));
  const old=cache.read('planning');await Promise.resolve();
  cache.clear();release('conta anterior');await old;
  assert.equal(await cache.read('planning'),'nova conta');
});
test('refresh detecta mudança real e atualiza cache',async()=>{
  let value=1;const cache=createMemoryCache(async()=>value);
  await cache.read('x');value=2;
  assert.equal(await cache.refresh('x',{force:true}),true);
  assert.equal(await cache.read('x'),2);
  assert.equal(await cache.refresh('x',{force:true}),false);
});
test('falha não é armazenada e falha de escrita invalida cache',async()=>{
  let calls=0;const cache=createMemoryCache(async()=>{if(++calls===1)throw Error('rede');return calls});
  await assert.rejects(cache.read('x'),/rede/);assert.equal(await cache.read('x'),2);
  await assert.rejects(cache.write('x',async()=>{throw Error('rede')}),/rede/);
  assert.equal(cache.pending,0);assert.equal(await cache.read('x'),3);
});
test('cache expira',async()=>{
  let calls=0;const cache=createMemoryCache(async()=>++calls,{maxAge:0});
  assert.equal(await cache.read('x'),1);assert.equal(await cache.read('x'),2);
});
test('seis telas possuem somente guard como entrada e módulos importáveis sem DOM',async()=>{
  const pairs={inicio:'inicio',receitas:'receitas',planejamento:'planejamento',despesas:'despesas',metas:'goals/goals-page',perfil:'profile'};
  for(const [page,module] of Object.entries(pairs)){
    const html=await readFile(new URL('../pages/'+page+'.html',import.meta.url),'utf8');
    assert.match(html,/<main class="shell">/);
    assert.equal((html.match(/<script type="module"/g)||[]).length,1);
    assert.match(html,/js\/core\/guard\.js/);
    const mod=await import('../js/modules/'+module+'.js');
    assert.equal(typeof mod.mount,'function');
    if(page==='metas')assert.ok(html.indexOf('id="goal-dialog"')<html.indexOf('</main>'));
  }
});
test('API usa sessão esperada, invalida cache financeiro após alteração e não persiste em disco',async()=>{
  const original=globalThis.fetch;let value=100,calls=0;
  const {startSession,endSession}=await import('../js/core/api-cache.js');
  const {api,put}=await import('../js/core/finance.js');
  globalThis.fetch=async(path,options)=>{
    assert.equal(options.headers['X-Passaporte-User'],'123');
    assert.equal(options.cache,'no-store');
    if(options.method==='PUT'){value=200;return Response.json({data:{ok:true}})}
    calls++;return Response.json({data:[{amount:value}]});
  };
  try{
    startSession({id:'123',name:'Teste'});
    assert.equal((await api('expenses'))[0].amount,100);
    assert.equal((await api('expenses'))[0].amount,100);
    assert.equal(calls,1);
    await put('expenses',{id:'x',amount:200});
    assert.equal((await api('expenses'))[0].amount,200);
    assert.equal(calls,2);
  }finally{endSession(false);globalThis.fetch=original;}
});

test('roteamento aceita somente as seis telas internas e mantém parâmetros e âncoras',async()=>{
  const {routeFor}=await import('../js/core/router.js');
  const origin='https://passaporte.example';
  for(const name of ['inicio','receitas','planejamento','despesas','metas','perfil'])
    assert.equal(routeFor(new URL('/pages/'+name+'.html?versao=2#preciso',origin),origin),name);
  for(const path of ['/','/pages/login.html','/pages/boas-vindas.html','/pages/jornada.html','/api/finance/expenses','https://outro.example/pages/inicio.html'])
    assert.equal(routeFor(new URL(path,origin),origin),null);
});
