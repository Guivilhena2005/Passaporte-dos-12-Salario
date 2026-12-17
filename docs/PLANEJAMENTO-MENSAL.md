# Planejamento mensal integrado

Atualização incremental sobre Passaporte-SPA.zip. Instale primeiro essa atualização SPA, se ainda não estiver instalada. Extraia este ZIP na raiz do projeto, substituindo somente os arquivos correspondentes. Não substitua seu .env.

## Regras

- Orçamento previsto = salário base do ciclo + receitas extras classificadas + saldo anterior, se habilitado. Confirmar salário recebido não o adiciona novamente ao orçamento.
- Saldo em caixa = receitas registradas + saldo aproveitado − despesas realizadas. Orçamento restante = orçamento previsto − despesas realizadas.
- Receita extra pode ser proporcional, dirigida a um pote, distribuída manualmente ou ficar sem distribuição. Edite a receita para mudar seu destino; exclusões recalculam os valores.
- Cada ciclo salvo guarda salário, percentuais, itens, transferências, check-in e encerramento no PostgreSQL, na tabela existente finance_records (tipo cycles).
- Percentuais independentes limitados a 100%. Uma transferência move orçamento disponível entre potes, sem aumentar o total. Se uma receita for removida e a origem não comportar uma transferência antiga, o valor aplicado é limitado e a interface informa o ajuste.
- Itens planejados não são despesas. Registrar gasto cria uma despesa vinculada. Excluir item não apaga a despesa.
- Contribuições a metas são mostradas separadamente nos potes Quero/Sonho e não são contabilizadas como despesas.
- O saldo de um mês anterior encerrado pode ser aproveitado no ciclo imediatamente seguinte; é recalculado pelos registros efetivos. Encerrar bloqueia alterações no plano até reabrir, mas não congela receitas/despesas.
- Simulação não grava dados. Perfil define o salário base dos ciclos futuros; Alterar salário do ciclo muda apenas aquele mês.
- Cache SPA invalidado nas gravações; sem localStorage para finanças.

## Dados existentes

No primeiro acesso aos ciclos, o servidor migra os itens antigos válidos para o último ciclo conhecido (ou mês atual se nenhum existia). O JSON original permanece no banco. Itens antigos deixam de contar como gastos: para registrar despesa real, use Registrar gasto, sem duplicar registros já existentes. Receitas antigas sem tipo permanecem no caixa, mas não aumentam automaticamente o orçamento: edite/classifique cada uma em Receitas. Ciclos antigos sem percentuais históricos usam a distribuição configurada como referência; não é possível reconstruir percentuais nunca registrados.

Nenhuma tabela ou variável de ambiente nova é necessária, desde que a tabela finance_records com tipo income já esteja instalada. Faça backup do banco antes de publicar.

## Teste

1. npm test (30 testes de cálculos, orçamento, cache, sessão simulada e contratos SPA).
2. npm run dev e Ctrl+F5.
3. Confirme salário de R$ 1.500 e extra de R$ 300 automática: orçamento R$ 1.800, não R$ 3.300.
4. Teste receitas manual, pote específico, sem distribuição, edição e exclusão.
5. Registre item previsto de R$ 100 no Preciso; realizado continua zero até Registrar gasto. Editar/excluir despesa recalcula saldo.
6. Edite percentuais até 100%, simule salário, transfira entre potes, salve reflexão, encerre/reabra ciclo, copie distribuição e aproveite saldo anterior.
7. Recarregue e confirme persistência. Navegue entre Início, Receitas, Planejamento, Despesas e Metas, também pelo PWA.
8. Teste outra conta sem acesso aos registros anteriores.

Os testes automatizados não executam o PostgreSQL real nem um navegador gráfico. Valide o fluxo no seu ambiente antes da apresentação.
