import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryTotals,monthRecords,recentTransactions,filterExpenses,goalStatus,goalTotals,percent,sumAmounts,dateLabel,potLabel} from '../js/modules/shared/finance-view.js';
import {readFileSync} from 'node:fs';
const expenses=[
  {name:'Van',amount:10000,date:'2026-12-03',category:'Transporte',pot:'preciso'},
  {name:'Cinema',amount:4000,date:'2026-12-10',category:'Lazer',pot:'quero'},
  {name:'Ônibus',amount:2000,date:'2026-12-11',category:'Transporte',pot:'preciso'},
  {name:'Almoço',amount:3000,date:'2026-11-30',category:'Alimentação',pot:'preciso'}];
test('resumo soma apenas as despesas do mês e ordem das categorias',()=>{
  const rows=monthRecords(expenses,'2026-12');
  assert.equal(sumAmounts(rows),16000);
  assert.deepEqual(categoryTotals(rows),[{name:'Transporte',amount:12000},{name:'Lazer',amount:4000}]);
});
test('filtros combinam mês, nome, categoria e pote',()=>{
  assert.deepEqual(filterExpenses(expenses,{month:'2026-12',search:'VAN',category:'Transporte',pot:'preciso'}),[expenses[0]]);
  assert.equal(filterExpenses(expenses,{month:'2026-11'}).length,1);
  assert.equal(filterExpenses(expenses).length,4);
});
test('movimentações apresentam entradas e saídas sem misturar outros meses',()=>{
  const rows=recentTransactions([{name:'Salário',amount:120000,date:'2026-12-12'}],expenses,'2026-12',2);
  assert.deepEqual(rows.map(r=>[r.name,r.direction]),[['Salário','in'],['Ônibus','out']]);
});
test('metas diferenciam em andamento, vencidas e concluídas',()=>{
  const goals=[{saved:100,target:250,date:'2026-12-31'},{saved:0,target:50,date:'2026-12-01'},{saved:75,target:70,date:'2026-12-01'}];
  assert.deepEqual(goals.map(g=>goalStatus(g,'2026-12-18')),['active','late','complete']);
  assert.deepEqual(goalTotals(goals),{saved:17500,target:37000,active:2});
});
test('progresso visual não ultrapassa 100% e trata orçamento zerado',()=>{
  assert.equal(percent(120,100),100);assert.equal(percent(0,0),0);assert.equal(percent(100,0),100);assert.equal(percent(25,100),25);assert.equal(dateLabel('2026-12-18'),'18/12/2026');assert.equal(potLabel('preciso'),'Preciso');
});
test('atalhos do início apontam para formulários disponíveis na SPA',()=>{
  const source=readFileSync(new URL('../js/modules/inicio.js',import.meta.url),'utf8');
  for(const [page,id] of [['receitas','income-form'],['despesas','expense']]){
    assert.ok(source.includes(page+'.html#'+id));
    assert.ok(readFileSync(new URL('../js/modules/'+page+'.js',import.meta.url),'utf8').includes('id="'+id+'"'));
  }
});
