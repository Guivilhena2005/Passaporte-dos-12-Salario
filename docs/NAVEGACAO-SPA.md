# Navegação SPA — Passaporte dos 12 Salários

Atualização incremental sobre os pacotes de configuração inicial/receitas e navegação rápida. Extraia o ZIP na raiz do projeto existente, substituindo os arquivos correspondentes. Não substitua `.env` nem apague as demais pastas. Não requer novas dependências ou migração SQL.

## Funcionamento

- As seis telas autenticadas mantêm suas URLs HTML, inclusive para acesso direto.
- O guard autentica e consulta a configuração inicial uma vez por documento. O tutorial, a landing e o login continuam com navegação normal.
- O router usa History API, troca somente o elemento main e mantém a sidebar (incluindo o estado recolhido). Os módulos de tela possuem mount com seletores locais.
- O pré-carregamento busca templates e módulos após a primeira tela e ao apontar para links; também aquece dados de leitura. É desativado em conexões 2G ou com economia de dados.
- Dados da API ficam somente na memória da aba por até 60 segundos para leituras reutilizáveis. Requisições simultâneas são agrupadas. A atualização em segundo plano ocorre ao revisitar, a cada 45 segundos e ao retornar à aba, respeitando formulários em uso. Se o usuário já interagiu com a tela, o conteúdo editável não é substituído automaticamente: os dados atualizados são usados ao retornar à tela.
- Gravações invalidam o cache correspondente, aguardam a API e continuam persistindo no PostgreSQL. O planejamento bloqueia a saída interna enquanto uma gravação automática estiver pendente ou com erro.
- O cabeçalho X-Passaporte-User é uma validação da sessão esperada; a autenticação continua baseada na sessão do servidor. O cache é limpo ao sair e sessões alteradas entre abas são invalidadas.
- O Service Worker não recebe autorização para armazenar respostas da API nem HTML autenticado. A versão do cache estático foi incrementada.

## Teste local

1. Execute `npm test` e `npm run dev`.
2. Entre como usuário existente; abra Início, Receitas, Planejamento, Despesas, Metas e Perfil.
3. Recolha a sidebar e navegue; ela deve permanecer recolhida. Voltar/avançar deve trocar a tela sem recarregar.
4. Abra DevTools > Network e filtre por Doc: apenas a entrada inicial e as páginas fora da SPA devem gerar navegações de documento. GET de templates em Fetch é esperado. Teste também com rede lenta.
5. Registre receita e despesa, altere o planejamento e confira saldo/realizado no Início. Aguarde a mensagem de salvamento no banco. Teste criação de metas, hábitos e seus detalhes.
6. Altere o tema no Perfil, navegue, volte ao Perfil e confirme a preferência. Teste URL com âncora (pote/jornada).
7. Teste usuário novo: cadastro/verificação de e-mail e as quatro etapas de configuração devem aparecer antes da área autenticada. Teste sair e entrar com outra conta. Não deve aparecer informação da conta anterior.
8. Se o PWA ainda carregar código antigo, feche as abas do projeto, abra novamente e faça Ctrl+F5. Se necessário, DevTools > Application > Service Workers > Update.

## Limitações

A primeira visita e requisições ainda não aquecidas dependem da rede e do banco remoto. Alterações externas não sobrescrevem um formulário que já recebeu interação. O tempo real depende da latência do servidor e deve ser medido no ambiente publicado. Os testes automatizados cobrem regras financeiras, cache, invalidação, sessão simulada e contratos de inicialização das seis telas. O ambiente de elaboração não disponibilizou um navegador Chromium executável nem acesso ao PostgreSQL do usuário; conclua a verificação visual e integrada pelos passos acima.
