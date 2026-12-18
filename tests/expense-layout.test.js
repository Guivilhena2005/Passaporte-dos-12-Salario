import test from 'node:test';
import assert from 'node:assert/strict';
import {expenseCategorySegments} from '../js/modules/despesas.js';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../js/modules/despesas.js',import.meta.url),'utf8');
test('gráfico de categorias soma valores e distribui segmentos sem lacunas',()=>{
  const result=expenseCategorySegments([{category:'Transporte',amount:100},{category:'Alimentação',amount:200},{category:'Transporte',amount:100},{category:'Lazer',amount:100}]);
  assert.equal(result.length,3);
  assert.equal(result[0].start,0);
  assert.equal(result[0].end,result[1].start);
  assert.equal(result[1].end,result[2].start);
  assert.equal(result[2].end,100);
  assert.equal(result.reduce((s,r)=>s+r.amount,0),500);
  assert.equal(new Set(result.map(r=>r.color)).size,3);
});
test('gráfico sem despesas não gera divisão por zero',()=>{
  assert.deepEqual(expenseCategorySegments([]),[]);
  assert.deepEqual(expenseCategorySegments([{category:'Lazer',amount:0}]),[]);
});
test('formulários ficam em diálogos e atalho anterior continua reconhecido',()=>{
  assert.match(src,/<dialog[^>]+id="expense-dialog"[^>]*>[\s\S]*?<form id="expense"/);
  assert.match(src,/<dialog[^>]+id="recurring-dialog"[^>]*>[\s\S]*?<form id="recurring"/);
  assert.ok(src.includes("context.url?.hash==='#expense'"));
  assert.ok(src.includes('dialog.showModal()'));
});
test('potes do início usam a ilustração original, não a inicial do nome',()=>{
  const home=readFileSync(new URL('../js/modules/inicio.js',import.meta.url),'utf8');
  const css=readFileSync(new URL('../css/pages/finance.css',import.meta.url),'utf8');
  assert.ok(home.includes('class="fin-pot-icon"'));
  assert.ok(!home.includes('p.name.slice(0,1)'));
  assert.ok(css.includes('.pot-card h3:before,.fin-pot-icon:before'));
});
