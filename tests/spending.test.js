import test from 'node:test';
import assert from 'node:assert/strict';
import { spendingSummary } from '../js/modules/salary/balance.js';
test('van de 600 deixa 400 de 1000',()=>{const s=spendingSummary({items:{preciso:[{amount:60000}]}},[],'2026-12');assert.equal(s.byPot.preciso,60000);assert.equal(100000-s.byPot.preciso,40000);assert.equal(s.total,60000)});
test('soma despesas do mes e itens, incluindo despesas sem pote no total',()=>{const s=spendingSummary({items:{preciso:[{amount:60000}]}},[{pot:'preciso',amount:10000,date:'2026-12-01'},{pot:'',amount:500,date:'2026-12-02'},{pot:'preciso',amount:900,date:'2026-11-01'}],'2026-12');assert.equal(s.byPot.preciso,70000);assert.equal(s.total,70500)});
test('editar e excluir recalcula',()=>{const p={items:{preciso:[{amount:60000}]}};p.items.preciso[0].amount=20000;assert.equal(spendingSummary(p,[],'2026-12').total,20000);p.items.preciso=[];assert.equal(spendingSummary(p,[],'2026-12').total,0)});
