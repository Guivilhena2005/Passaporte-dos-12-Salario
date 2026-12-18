# Passaporte dos 12 Salários — pacote de estabilidade e segurança

Data: 18/12/2026. Base: cópia integrada que inclui os últimos ajustes de login,
Despesas, Início, Metas, potes, planejamento e SPA. O ZIP contém somente
arquivos novos/modificados. Não inclui .env real, credenciais, node_modules nem
um dump do banco. As migrações adicionam estruturas; não apagam contas.

## 1. Antes de instalar

1. Faça uma cópia local da pasta do projeto e um backup do PostgreSQL **antes**
   de alterar qualquer estrutura. Use um dump seguro/painel do provedor e teste
   a restauração em outro banco, nunca diretamente em produção.
2. Extraia o ZIP sobre a raiz do seu projeto, confirme a substituição dos
   arquivos correspondentes e preserve o arquivo .env que já existe.
3. A URL de conexão do banco foi compartilhada anteriormente. Na Render,
   rotacione a senha do banco/usuário (ou crie uma nova credencial e revogue a
   antiga). Atualize DATABASE_URL no .env local e na Vercel com a URL externa
   completa. Confira também o histórico do GitHub. Nunca cole a URL real em chat,
   logs, arquivo versionado ou commit. Se houver vazamento no Git, revogar a
   credencial é a primeira ação; apagar um arquivo do último commit não basta.
4. Gere um SESSION_SECRET diferente para cada ambiente:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Copie o resultado para SESSION_SECRET no .env e nas variáveis da Vercel.
   A troca encerra sessões antigas e invalida códigos de e-mail pendentes.
5. EMAIL_USER: conta Gmail usada para enviar os códigos.
   EMAIL_PASS: senha de aplicativo dessa conta, não a senha normal. Verifique a
   autenticação em duas etapas e as configurações da conta Google. Revogue
   senhas antigas se tiverem sido expostas. Não envie as credenciais ao chat.
6. Em localhost, NODE_ENV=development. Na Vercel, NODE_ENV=production.
   APP_ORIGIN, opcional, deve ser a origem exata do aplicativo (por exemplo,
   https://seu-projeto.vercel.app, sem caminho). Se houver múltiplos domínios
   legítimos/Preview, deixe ausente até definir a política de origem; o servidor
   verifica a origem da requisição pelo host/protocolo confiável. Não copie
   o domínio de exemplo literalmente. A aplicação mantém validação TLS.

## 2. Executar localmente

Terminal PowerShell na pasta que contém package.json:

```powershell
npm ci
npm test
npm run migrate
npm run dev
```

Abra http://localhost:3000 e teste com uma conta de teste. As migrações
schema.sql, 001-finance.sql e 002-hardening.sql passam a ser registradas em
schema_migrations, com advisory lock e transação. Em um banco antigo sem
histórico, elas são aplicadas uma vez. O servidor ainda inicializa de forma
automática por padrão; depois de executar npm run migrate em cada banco,
configure AUTO_MIGRATE=false se quiser desativar DDL no runtime. Nesse modo
certifique-se de que a conta de runtime pode ler schema_migrations e usar as
tabelas/sequências necessárias. Use uma conta de migração separada com
privilégios adequados se for reduzir permissões. Não execute migrações
destrutivas nem use banco de clientes para testes.

## 3. Publicação

Revise as alterações antes de fazer commit:

```powershell
git status
git check-ignore .env
git ls-files .env
git add .
git diff --cached --stat
git commit -m "fix: reforca seguranca e consistencia financeira"
git push origin main
```

git ls-files .env **não deve mostrar nada**. Se mostrar, pare: tire o arquivo
do controle de versão sem apagá-lo do computador (git rm --cached .env) e
trate as credenciais como expostas. Não use push --force para resolver
conflitos. A Vercel deve criar um novo deploy a partir do commit do GitHub.
Confira as variáveis de ambiente do projeto e o log de build. Se alterar
variáveis, faça um novo deploy. O endpoint /api/status-banco agora retorna
apenas {"conectado":true}; não mostra o nome do banco.

Se uma versão antiga do PWA persistir, feche todas as janelas do aplicativo,
abra novamente e use Ctrl+Shift+R. A versão do cache estático foi atualizada.
Não limpe os dados do PostgreSQL para resolver cache do navegador.

## 4. O que foi implementado

| Auditoria | Situação nesta atualização |
|---|---|
| S01 | Incluído Nodemailer e lockfile; npm ci e npm audit. |
| S02 | Rotação de credenciais depende do responsável pelo ambiente. |
| S03 | Segredo demonstrativo/fraco evidente rejeitado; geração e rotação manual. |
| S04 | Logs de erro sanitizados; erro de JSON inválido/limite com status apropriado. |
| S05 | Sessão esperada obrigatória em mutações autenticadas; tutorial usa cliente comum; comparação de versão da configuração. |
| S06 | Rate limit persistente no PostgreSQL por IP/conta e tipo de operação; janela fixa de 15 min. Não substitui proteção de borda e monitoramento. |
| S07 | CSP aplicada, scripts da própria origem, estilos inline necessários ao frontend e fontes explicitamente permitidas. Validação no navegador real pendente. CSP_REPORT_ONLY=true pode ajudar em diagnóstico temporário, não é o modo final. |
| S08 | Validação de Origin/Referer e tipo JSON nas mutações; cookie HttpOnly, Secure em produção, SameSite Lax. |
| S09 | Comparação bcrypt com hash fictício para conta inexistente. |
| S10 | Expiração, limpeza oportunística, limite por IP/identificador e proteção contra reutilização de código. Envio Gmail real pendente de teste. A recuperação retorna mensagem genérica, mas tempos de SMTP podem variar. |
| S11 | Validação de campos financeiros, limite de tamanho e 2.000 registros por tipo/conta para novas inserções; índice e consulta opcional por mês nas APIs de fluxo. Paginação completa das telas ainda pendente. Dados existentes não são truncados. |
| S12 | Status do banco sem nome do DB. |
| S13 | Verifica existência/versão de sessão, exclusão da conta com senha e revogação das sessões vinculadas. |
| F01 | Validação completa de ciclo, IDs únicos, normalização defensiva de leitura e rejeição de rascunho inválido. Ciclos legados inconsistentes precisam ser revisados sem exclusão automática. |
| F02 | Aporte e saldo da meta em uma transação, ID idempotente e rollback. Aportes antigos possivelmente inconsistentes exigem reconciliação manual. |
| F03 | Comparação otimista do snapshot no banco para registros, metas e configuração; conflito 409. No planejamento, descartar rascunho e recarregar em caso de conflito; não há merge automático. |
| F04 | Validação de meta nova, ID, prazo e acumulado imutável fora de aporte. Exclusão da meta exige confirmação e apaga suas contribuições na mesma transação; exportar antes. |
| F05 | Pagamento recorrente com ID determinístico, competência/vínculo e bloqueio da alteração de mês. Contas a pagar continuam mostrando o mês atual, independentemente do filtro do histórico (rótulo explícito). |
| F06 | Hábito semanal considera segunda-feira a domingo; check-ins e marcos por períodos distintos. Dados legados duplicados são preservados; novas duplicatas não podem ser geradas. |
| F07 | Salário do ciclo corrente preservado antes de alterar base e ao registrar primeira movimentação; meses antigos sem ciclo persistido ainda são estimativas. Política mantida: saldo real/transportado recalcula mesmo após encerramento. |
| F08 | Inicio/Planejamento mostram aportes do mês e caixa após aportes separadamente. Aporte não vira despesa; não equivale a saldo total reservado ao longo de todos os meses. Não alterei automaticamente a regra de disponibilidade por pote. |
| F09 | Transferência limitada ao valor disponível após gastos; backend valida novos movimentos. Transferências anteriores podem ser ajustadas no cálculo se gastos/receitas forem alterados. |
| F10 | Migração não marca versão quando não conseguiu criar ciclo válido; preserva JSON anterior. Dados antigos inconsistentes requerem diagnóstico a partir do backup, sem reparo destrutivo automático. |
| F11 | Novo vínculo de gasto com item precisa existir no pote/mês/conta; itens excluídos preservam despesas históricas. |
| F12 | Rejeita dinheiro em branco e restringe anos suportados. |
| U01 | Atualização em segundo plano diferencia interação simples de edição e evita substituir formulários/diálogos. Salvar/cancelar principais fluxos limpa estado. |
| U02 | Hook para atalho de despesa na mesma rota, inclusive histórico do navegador. |
| U03 | Logout voluntário retorna à landing; sessão expirada vai para login. |
| U04 | Somente 401 significa falta de login; falha de disponibilidade mostra erro e tentativa de recuperação. |
| U05 | Seletores de privacidade ampliados. Ocultar valores visualmente não protege contra acesso ao DOM, leitor de tela, DevTools ou ao dispositivo. Revisão visual completa pendente. |
| U06 | Pré-carrega templates/módulos, dados só por intenção, menos chamadas iniciais; índice e API de mês. Paginação, resumos agregados e benchmarks reais permanecem pendentes. |
| U07 | Migrações versionadas, comando separado e AUTO_MIGRATE=false opcional. Operação/roles de produção dependem do responsável. |
| U08 | Recuperação de senha, exclusão de conta e exportação JSON; ajuste de salário/dia pelo link de Perfil preservado. Importação segura ainda não implementada. |
| U09 | README complementado sem apagar o planejamento original; módulos legados não removidos sem validação do grupo. |
| U10 | Proteção de acesso ao storage de sessão; preferências permanecem por dispositivo. |
| U11 | Novos testes de domínio, integração com PGlite (motor PostgreSQL embarcado) e CI. Não equivalem a teste SMTP real, PostgreSQL remoto multi-instância, concorrência de carga ou teste de navegador real. |

### Decisões importantes

- Saldo inicial de **nova** meta começa em zero; informe valores acumulados por
  contribuição registrada. Metas antigas conservam o saldo já salvo.
- Se uma contribuição apresentar erro de rede, repita com exatamente o mesmo
  valor na mesma tela para reutilizar o identificador. Antes de reiniciar a
  aplicação, confira o histórico para não lançar duas vezes. Não há persistência
  local financeira.
- Ao excluir uma meta, a confirmação especifica a exclusão de aportes
  vinculados. Se preferir arquivamento em vez de exclusão definitiva, alinhe a
  regra com o grupo antes de alterar o fluxo.
- Backup JSON contém dados financeiros e pessoais, portanto mantenha em local
  privado. Exportação não inclui hash de senha, sessão ou códigos. Esse formato
  é somente exportação nesta versão; restauração deve ser planejada.
- Códigos de cadastro/recuperação reais são enviados pelo Gmail configurado.
  O teste automatizado insere desafios sintéticos no banco de teste, não
  envia e-mails para endereços reais.

## 5. Checklist que precisa ser feito em seu navegador/serviços

- [ ] Confirmar backup e rotação de DATABASE_URL e SESSION_SECRET.
- [ ] Configurar/testar Gmail: cadastro novo, código incorreto, reenvio após
      60 s, código expirado, código reutilizado, recuperação e senha nova.
- [ ] Criar duas contas de teste: em duas abas, editar o mesmo registro e
      confirmar 409; trocar conta enquanto o tutorial está aberto e confirmar
      que a conta errada não é alterada.
- [ ] Registrar uma receita, uma despesa vinculada a um dos cinco potes,
      pagar recorrência e verificar realizado, saldo e competência.
- [ ] Criar meta com prazo, contribuir, conferir histórico e excluir apenas
      uma meta de teste; criar hábito semanal e tentar repetir no mesmo período.
- [ ] Registrar despesa pelo atalho em Início; trocar entre páginas, confirmar
      sidebar persistente, voltar/avançar, salvar e testar atualização externa.
- [ ] Testar modo claro/escuro, mobile, PWA instalado, link de retorno e logout.
- [ ] Exportar dados e excluir somente uma conta de teste; verificar novo login.
- [ ] Medir latência real no DevTools (Network) e na Vercel/Render; ajustar
      região e dimensionamento conforme necessário. Comparar p50/p95,
      registros históricos grandes e cold starts.
- [ ] Verificar dados legados inconsistentes com backup, sem recalcular saldo
      antigo que possa ter sido informado manualmente.

## 6. Verificação técnica realizada

- npm ci (instalação limpa), npm audit --package-lock-only.
- 52 testes via npm test (46 originais, 5 novos de domínio e 1 integração
  com múltiplas requisições Express/SQL: migrações, autenticação, bloqueio
  de origem, isolamento, controle de versão, aporte idempotente, backup,
  exclusão, cadastro e redefinição).
- Validação de sintaxe JS.
- A tentativa de testar a interface com Chromium não pôde iniciar por falta
  do executável do navegador. A UI real, a latência remota, a entrega SMTP e
  a implantação na Vercel não foram confirmadas. Nenhum banco de produção
  foi usado.
