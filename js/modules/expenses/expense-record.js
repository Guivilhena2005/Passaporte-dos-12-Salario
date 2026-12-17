import {POTS} from '../../config/constants.js';
import {toCents} from '../salary/balance.js';

export const EXPENSE_CATEGORIES=['Alimentação','Moradia','Transporte','Saúde','Educação','Lazer','Outros'];
const keys=POTS.map(p=>p.key);
const nonempty=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
export function expenseValidationError(r){
  if(!r||!nonempty(r.id,150))return 'Identificador da despesa inválido.';
  if(!nonempty(r.name,150))return 'Informe uma descrição de até 150 caracteres.';
  if(!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>999999999999)return 'Informe um valor de despesa maior que zero e válido.';
  if(typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date)return 'Informe uma data válida para a despesa.';
  if(!EXPENSE_CATEGORIES.includes(r.category))return 'Selecione uma categoria válida.';
  if(r.pot!==''&&!keys.includes(r.pot))return 'Selecione um pote válido.';
  if(typeof r.note!=='string'||r.note.length>500)return 'A observação deve ter até 500 caracteres.';
  if(r.plannedItemId!==undefined&&!nonempty(r.plannedItemId,150))return 'O vínculo com o item planejado está inválido. Abra novamente o item e tente registrar o gasto.';
  return null;
}

// Access form controls by name explicitly; "item" collides with the DOM collection method.
export function fillPlannedExpenseForm(form,item,pot,date){
  if(!item||!nonempty(item.id,150)||!keys.includes(pot))throw Error('Item planejado não encontrado. Abra o pote novamente.');
  for(const [key,value] of Object.entries({plannedItemId:item.id,pot,name:item.name,amount:item.amount/100,date})){
    const field=form.elements.namedItem(key);
    if(!field)throw Error('Formulário desatualizado. Atualize a página e tente novamente.');
    field.value=value;
  }
}
export function makePlannedExpense(fields,cycle,id){
  const pot=fields.pot,plannedItemId=fields.plannedItemId;
  if(!keys.includes(pot)||!nonempty(plannedItemId,150)||!cycle.items?.[pot]?.some(x=>x.id===plannedItemId))throw Error('Selecione um item planejado válido antes de registrar o gasto.');
  if(typeof fields.date!=='string'||!fields.date.startsWith(cycle.month+'-'))throw Error('Escolha uma data do ciclo.');
  if(typeof fields.amount!=='string'||!fields.amount.trim())throw Error('Informe o valor da despesa.');
  const record={id,name:String(fields.name??'').trim(),amount:toCents(fields.amount),date:fields.date,category:fields.category,pot,note:'',plannedItemId};
  const error=expenseValidationError(record);
  if(error)throw Error(error);
  return record;
}
