import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetSummary,monthPlan,validCycle,validIncomeAllocation,validPercents,goalPot} from '../js/modules/salary/monthly-budget.js';

const month='2026-12',config={salaryCents:150000,percents:[50,20,10,10,10]};
const plan=()=>monthPlan(config,[],month);
const salary={id:'s',kind:'salary',date:'2026-12-05',amount:150000};
const extra=(distribution,allocations)=>({id:'x',kind:'extra',date:'2026-12-06',amount:30000,distribution,...(allocations?{allocations}:{})});
test('confirmar salário não duplica orçamento',()=>{
  const b=budgetSummary(config,[],[],[salary],month);assert.equal(b.budget,150000);assert.equal(b.received,150000);
  assert.equal(b.cashBalance,150000);
});
test('extra automática distribui no ciclo, não altera salário dos outros meses',()=>{
  const incomes=[salary,extra('auto')];
  const b=budgetSummary(config,[],[],incomes,month);assert.equal(b.budget,180000);assert.deepEqual(b.amounts,[90000,36000,18000,18000,18000]);
  assert.equal(budgetSummary(config,[],[],incomes,'2027-01').budget,150000);
});
test('direcionamento manual parcial e extra sem distribuição',()=>{
  const b=budgetSummary(config,[],[],[extra('manual',[0,10000,10000,0,0])],month);
  assert.equal(b.unallocated,10000);assert.deepEqual(b.amounts,[75000,40000,25000,15000,15000]);
  const none=budgetSummary(config,[],[],[extra('none')],month);assert.equal(none.unallocated,30000);
});
test('receita antiga não classificada conta no caixa mas não duplica orçamento',()=>{
  const b=budgetSummary(config,[],[],[{id:'old',date:'2026-12-01',amount:150000}],month);
  assert.equal(b.budget,150000);assert.equal(b.received,150000);assert.equal(b.unclassified,150000);
});
test('item e despesa vinculada contam uma única vez',()=>{
  const p=plan();p.items={preciso:[{id:'van',name:'Van',amount:60000}]};
  const e=[{pot:'preciso',amount:50000,date:'2026-12-03',plannedItemId:'van'}];
  const b=budgetSummary(config,[p],e,[salary],month);
  assert.equal(b.actual,50000);assert.equal(b.cashBalance,100000);assert.equal(b.byPot[0],50000);
});
test('transferência conserva total e é limitada se a receita for removida',()=>{
  const p=plan();p.transfers=[{from:'quero',to:'sonho',amount:35000}];
  const a=budgetSummary(config,[p],[],[extra('auto')],month);assert.equal(a.allocated,180000);assert.equal(a.transferResults[0].applied,35000);
  const b=budgetSummary(config,[p],[],[],month);assert.equal(b.allocated,150000);assert.equal(b.transferResults[0].applied,30000);assert.ok(b.amounts.every(x=>x>=0));
});
test('saldo anterior só é transferido com ciclo encerrado e opção ativa',()=>{
  const previous=monthPlan(config,[],'2026-11');previous.closedAt='2026-11-30T12:00:00Z';
  const p=plan();p.carryFromPrevious=true;
  const receipts=[{...salary,date:'2026-11-05'}];
  const expenses=[{pot:'preciso',amount:100000,date:'2026-11-10'}];
  const b=budgetSummary(config,[previous,p],expenses,receipts,month);assert.equal(b.carry,50000);assert.equal(b.budget,200000);assert.equal(b.allocated,200000);
  previous.closedAt=null;assert.equal(budgetSummary(config,[previous,p],expenses,receipts,month).carry,0);
});
test('ciclo salvo mantém salário histórico mesmo se perfil mudar',()=>{
  const p=plan();assert.equal(monthPlan({...config,salaryCents:200000},[p],month).salary,150000);
});
test('validação de percentuais, valores e formato do ciclo',()=>{
  assert.ok(validCycle(plan()));assert.ok(validPercents([20,20,20,20,20]));assert.ok(!validPercents([50,30,30,0,0]));
  assert.ok(!validCycle({...plan(),month:'2026-13'}));assert.ok(!validCycle({...plan(),salary:-1}));
  assert.ok(!validIncomeAllocation(extra('manual',[30001,0,0,0,0])));
  assert.ok(!validIncomeAllocation(extra('manual',[-100,0,0,0,0])));
  assert.ok(validIncomeAllocation(extra('manual',[100,0,0,0,0])));
});
test('meta com prazo até um mês vai para Quero; prazo maior para Sonho',()=>{
  assert.equal(goalPot({created:'2026-12-01',date:'2027-01-01'},'2026-12-01'),'quero');
  assert.equal(goalPot({created:'2026-12-01',date:'2027-01-02'},'2026-12-01'),'sonho');
});
