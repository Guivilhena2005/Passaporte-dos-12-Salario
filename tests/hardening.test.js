import test from 'node:test';
import assert from 'node:assert/strict';
import {validSecret,isTrustedOrigin,csrf} from '../server/security.js';
import {validGoals,applyContribution} from '../server/goals.js';
import {periodStart,distinctCheckins,habitStreak} from '../js/modules/goals/habit-progress.js';
import {validCycle,budgetSummary,validMonth,monthPlan} from '../js/modules/salary/monthly-budget.js';
import {toCents} from '../js/modules/salary/balance.js';
test('não aceita segredo de demonstração e origens não autorizadas',()=>{
 assert.equal(validSecret('GERE_UMA_CHAVE_ALEATORIA_DE_64_CARACTERES'),false);
 assert.equal(validSecret('a'.repeat(64)),false);
 assert.equal(validSecret('aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uV'),true);
 assert.equal(isTrustedOrigin({origin:'https://app.example',expected:'https://app.example'}),true);
 assert.equal(isTrustedOrigin({origin:'https://outro.example',expected:'https://app.example'}),false);
 assert.equal(isTrustedOrigin({expected:'https://app.example'}),false);
 assert.equal(isTrustedOrigin({referer:'https://app.example/login',expected:'https://app.example'}),true);
 assert.equal(isTrustedOrigin({origin:'https://app.example',expected:'https://app.example',fetchSite:'cross-site'}),false);
});
test('metas exigem identificadores únicos, valores, datas e impedem edição direta do acumulado',()=>{
 const g={id:'x',name:'Curso',target:500,saved:0,created:'2026-12-01',date:'2027-01-01'};
 assert.equal(validGoals([g]),true);
 assert.equal(validGoals([g,g]),false);
 assert.equal(validGoals([{...g,date:'2026-02-30'}]),false);
 assert.equal(validGoals([{...g,saved:50}]),false);
 assert.equal(validGoals([{...g,saved:50}],[g]),false);
 assert.equal(applyContribution([g],{goalId:'x',amount:1234})[0].saved,12.34);
 assert.throws(()=>applyContribution([g],{goalId:'outro',amount:100}),/não encontrada/);
});
test('hábitos semanais usam segunda-feira e não contam dois dias da mesma semana',()=>{
 const h={frequency:'weekly',checkins:['2026-12-07','2026-12-08','2026-12-14']};
 assert.equal(periodStart('2026-12-13','weekly'),'2026-12-07');
 assert.deepEqual(distinctCheckins(h),['2026-12-07','2026-12-14']);
 assert.equal(habitStreak(h,'2026-12-18'),2);
 assert.equal(habitStreak(h,'2027-01-01'),0);
});
test('ciclo incompleto é rejeitado; salário antigo apenas é normalizado para leitura',()=>{
 const month='2026-12',old={id:month,month,salary:100000,transfers:{}};
 assert.equal(validCycle(old),false);
 assert.deepEqual(monthPlan({},[old],month).transfers,[]);
 assert.equal(validMonth('0099-12'),false);
 assert.throws(()=>toCents(''));
 const p=monthPlan({},[old],month);
 p.items={preciso:[{id:'x',name:'A',amount:100}],quero:[{id:'x',name:'B',amount:100}]};
 assert.equal(validCycle(p),false);
});
test('transferência não usa valor que já foi gasto',()=>{
 const month='2026-12',p=monthPlan({salaryCents:100000},[],month);
 p.transfers=[{from:'preciso',to:'quero',amount:20000}];
 const b=budgetSummary({},[p],[{amount:45000,pot:'preciso',date:month+'-01'}],[],month);
 assert.equal(b.transferResults[0].applied,5000);assert.equal(b.amounts[0],45000);
});

test('CSRF aceita logout JSON sem corpo e rejeita formato ou origem inválidos',()=>{
 const expected='https://app.example', previous=process.env.APP_ORIGIN;
 process.env.APP_ORIGIN=expected;
 try{
  const check=(method,headers)=>{
   let status=200,continued=false;
   const req={method,protocol:'https',headers,get(name){return headers[name];},is(){return null;}};
   const res={status(n){status=n;return this;},json(){}};
   csrf(req,res,()=>{continued=true;});
   return {status,continued};
  };
  const headers={origin:expected,host:'app.example','content-type':'application/json'};
  assert.deepEqual(check('POST',headers),{status:200,continued:true});
  assert.deepEqual(check('POST',{...headers,'content-type':'application/json; charset=utf-8'}),{status:200,continued:true});
  assert.deepEqual(check('DELETE',headers),{status:200,continued:true});
  assert.deepEqual(check('POST',{...headers,origin:'https://outro.example'}),{status:403,continued:false});
  assert.deepEqual(check('POST',{...headers,'content-type':'text/plain'}),{status:415,continued:false});
  assert.deepEqual(check('DELETE',{...headers,'content-type':'text/plain'}),{status:415,continued:false});
 }finally{if(previous===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=previous;}
});
