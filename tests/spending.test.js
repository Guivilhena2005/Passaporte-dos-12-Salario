import test from 'node:test';
import assert from 'node:assert/strict';
import {spendingSummary} from '../js/modules/salary/balance.js';

test('item previsto não é gasto efetivo',()=>{
  const plan={items:{preciso:[{amount:60000}]}};
  assert.equal(spendingSummary(plan,[],'2026-12').total,0);
  const s=spendingSummary(plan,[{pot:'preciso',amount:60000,date:'2026-12-01'}],'2026-12');
  assert.equal(s.byPot.preciso,60000);
  assert.equal(100000-s.byPot.preciso,40000);
});
test('soma somente despesas do mês, inclusive sem pote, sem duplicar itens',()=>{
  const s=spendingSummary({items:{preciso:[{amount:60000}]}},[{pot:'preciso',amount:10000,date:'2026-12-01'},{pot:'',amount:500,date:'2026-12-02'},{pot:'preciso',amount:900,date:'2026-11-01'}],'2026-12');
  assert.equal(s.byPot.preciso,10000);assert.equal(s.total,10500);
});
test('editar e excluir despesa recalcula',()=>{
  const e=[{pot:'preciso',amount:60000,date:'2026-12-01'}];e[0].amount=20000;
  assert.equal(spendingSummary(null,e,'2026-12').total,20000);
  assert.equal(spendingSummary(null,[],'2026-12').total,0);
});
