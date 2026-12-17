import test from 'node:test';
import assert from 'node:assert/strict';
import {fillPlannedExpenseForm,makePlannedExpense,expenseValidationError} from '../js/modules/expenses/expense-record.js';
import {monthPlan,cycleValidationError,budgetSummary} from '../js/modules/salary/monthly-budget.js';
import {POTS} from '../js/config/constants.js';

const config={salaryCents:150000,percents:[50,20,10,10,10]};
const month='2026-12';
const plan=()=>monthPlan(config,[],month);
test('adiciona e registra gasto em todos os cinco potes',()=>{
  const cycle=plan(),expenses=[];
  for(const pot of POTS){
    const item={id:'item-'+pot.key,name:'Item '+pot.name,amount:10000,description:''};
    cycle.items[pot.key]=[item];assert.equal(cycleValidationError(cycle),null);
    // HTMLFormControlsCollection has an item() method: it must not be used as a field.
    const controls=Object.fromEntries(['plannedItemId','pot','name','amount','date','category'].map(k=>[k,{value:''}]));
    const form={elements:{item(){throw Error('Método item não é um campo');},namedItem:k=>controls[k]}};
    fillPlannedExpenseForm(form,item,pot.key,'2026-12-17');controls.category.value='Outros';
    const data=new FormData();for(const [key,field] of Object.entries(controls))data.append(key,String(field.value));
    const record=makePlannedExpense(Object.fromEntries(data),cycle,'expense-'+pot.key);
    assert.equal(record.plannedItemId,item.id);assert.equal(record.pot,pot.key);
    assert.equal(record.amount,10000);assert.equal(expenseValidationError(record),null);expenses.push(record);
  }
  const b=budgetSummary(config,[cycle],expenses,[],month);
  assert.deepEqual(b.byPot,[10000,10000,10000,10000,10000]);assert.equal(b.actual,50000);
});
test('gasto não pode ser vinculado a item vazio, inexistente ou de outro pote',()=>{
  const cycle=plan();cycle.items.preciso=[{id:'a',name:'Van',amount:5000}];
  const fields={name:'Van',amount:'50',date:'2026-12-17',category:'Transporte',pot:'preciso'};
  for(const bad of [{...fields,plannedItemId:''},{...fields,plannedItemId:'unknown'},{...fields,pot:'quero',plannedItemId:'a'}])
    assert.throws(()=>makePlannedExpense(bad,cycle,'expense'),/item planejado válido/);
  assert.throws(()=>makePlannedExpense({...fields,plannedItemId:'a',date:'2026-11-17'},cycle,'expense'),/data do ciclo/);
});
test('registro direto em Despesas mantém vínculo opcional',()=>{
  const record={id:'x',name:'Van',amount:5000,date:'2026-12-17',category:'Transporte',pot:'preciso',note:''};
  assert.equal(expenseValidationError(record),null);
  assert.match(expenseValidationError({...record,plannedItemId:''}),/vínculo/);
  assert.match(expenseValidationError({...record,amount:0}),/maior que zero/);
  assert.match(expenseValidationError({...record,date:'2026-02-30'}),/data válida/);
});
test('ciclo informa motivo de rejeição ao adicionar um item',()=>{
  const p=plan();
  assert.match(cycleValidationError({...p,salary:0}),/salário previsto/);
  p.items.preciso=[{id:'x',name:'Van',amount:10000,description:''}];assert.equal(cycleValidationError(p),null);
  p.items.preciso[0].amount=-1;assert.match(cycleValidationError(p),/Valor previsto inválido/);
});
