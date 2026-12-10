# OS aberta com o Field: passagem para a fase 2

Para uma sessão nova continuar sem perder nada. Escrita em 10/12/2026, depois da aprovação do Edione. Os
documentos da fase 1 estão nesta pasta: `README.md`, `diagnostico.md`, `proposta.md`, `perguntas.md`,
`rascunho/` e `prints/`. Em dúvida, vale a `proposta.md`.

## Onde estamos

- **Fase 1 (só documento): publicada** no PR #682 (merge em 10/12).
- **Resposta 1 do Edione (10/12, 08:22):** "Quero igual ao Field e depois iremos melhorar". Nas 15 perguntas
  vale o jeito do Field (`perguntas.md`).
- **Resposta 2 do Edione (10/12, 09:47), aos 15 pontos da lista "Para confirmar com o Edione":** "Sim concordo
  pode fazer". Ficou assim:
  - os 15 pontos ficam todos, no lugar onde a proposta os põe. Nada sai da tela;
  - o nome na OS fica **"Marcadores"** (não "Etiquetas": no Frivo, Etiqueta é o adesivo com QR);
  - os limites do Field (20 anexos por OS, 10 colaboradores por atividade) aparecem como **contador, sem
    travar**;
  - o resto segue igual ao Field. As melhorias próprias do Frivo ficam para depois.
- **Fase 2 (construção): liberada**, na ordem de PRs da `proposta.md` (seção 4), um PR por parte.
- **Prints extras do Field:** o usuário vai tirar e anexar na conversa. Servem só para olhar e **nunca** entram no
  repositório nem em PR (dados reais e tela de outra empresa). A lista do que foi pedido está no fim de
  `perguntas.md`. Eles podem mudar detalhes da parte 5 (Produtos, Serviços, Despesas, Movimentações, Orçamentos,
  Vínculos), da Classificação, dos pontos dos formulários e da comunicação externa.
- **Prints extras, primeira ronda (10/12):** uma OS de PMOC concluída (a Geral), o formulário PMOC e a aba Anexos.
  O que mostraram, descrito com as nossas palavras:
  - o número das abas é um **selo** azul e aparece **também com 0** nas abas que contam itens (Formulários,
    Vínculos, Despesas, Anexos, Orçamentos). Produtos, Serviços, Movimentações, Comentários e Histórico ficam sem
    número. A parte 1a já segue isso;
  - na Geral, a coluna larga é a da **ficha** (Resumo da OS no alto, Dados do cliente, Localização...) e a
    estreita, à direita, é a das **Atividades** ("Atividades (2/20)", Nova atividade, "Filtrar por", os cards
    com compartilhar, editar e arquivar). Na parte 1a as colunas são iguais porque a direita ainda leva o
    atendimento inteiro; a proporção do Field entra na parte 3, com os cards curtos;
  - o **limite de anexos não é fixo em 20**: numa OS com 59 anexos o aviso diz "Limite de anexos: 59/59" e lembra
    o tamanho (documentos até 10 MB, imagens e vídeos até 50 MB). O contador acompanha o total. Decisão do Edione
    mantida: contador como no Field, **sem travar** (parte 4);
  - Formulários: à esquerda, "Tipo de formulário", Responder, busca e a lista (situação, "Pontos: n", Público,
    respondido por e em, última edição por e em); à direita, "Respostas (n)", Visibilidade, Arquivar e Salvar, e
    as perguntas com foto e legenda por foto (parte 4);
  - Anexos: "Lista de anexos (n/n)", busca, "Adicionar anexo" e a grade de cards com a foto, o título ("Sem
    título" quando não há) e a data (parte 4).
- **Produtos, Serviços, Despesas, Orçamentos e Vínculos:** nas OS recentes da equipe estão vazios (não usam no
  Field). O usuário não vai tirar esses prints: seguir a estrutura vazia que a proposta já tem.

## Ordem das partes (fase 2)

Um PR por parte, a partir da master, só depois do anterior verde **e publicado**. Detalhe de cada parte na seção
de mesmo nome da `proposta.md`.

| # | Parte | Banco | Situação |
|---|---|---|---|
| 1a | As abas do Field e o topo novo (Atualizado em, Compartilhar, Exportar em PDF, Mais opções). Cada seção de hoje entra, sem mudar, na aba certa. Links antigos `?aba=` (tabela da seção 2 da proposta) | Não | Publicada (PR #687) |
| 1b | O painel por cima da lista, com o X que volta à lista como estava; `/ordens/[id]` direto continua valendo; tela inteira no celular | Não | Em PR (branch `claude/os-field-parte-1b`) |
| 2 | Geral, coluna da esquerda: Dados do cliente (copiar, documento, Ver mais detalhes), Localização (endereço e mapa), Dados da OS (Marcadores, Identificador, Prazo, Tipo, Descrição com contador, Acordo de atendimento e, separados por uma linha, os campos do Frivo), Valores | Não | A fazer |
| 3 | Geral, coluna da direita: cards curtos de atividade, filtro com "Arquivadas", Arquivar (card e Mais opções), Editar atividade em página ("Geral › Editar atividade") | Sim: `atividades_os.arquivada_em`, `arquivada_por_id` | A fazer |
| 4 | Formulários (lista com situação, pontos, visibilidade, quem respondeu e editou; Responder, Salvar, Visibilidade, Arquivar) e Anexos (grade, assinatura como card, busca, contador n/20 sem travar) | Sim: `formulario_campos.pontos`, tabela `os_formulario_estado` | A fazer |
| 5 | Produtos, Serviços, Orçamentos, Despesas, Movimentações, Vínculos (com o vínculo livre) e Cobrança. Pode virar dois PRs | Sim: tabela `os_vinculos` | A fazer (conferir os prints extras antes) |
| 6 | Comentários (interna com "Comentar para" e até 10 anexos de 2 MB; externa, que o cliente vê no Portal e recebe por e-mail; entre as equipes ao lado) e Histórico (por dia, antes e depois, envios com destinatários) | Sim: tabela `os_comentario_anexos`, `os_historico.alteracoes` | A fazer |
| 7 | Compartilhar (a OS e o link de assinatura), Exportar em PDF, Mais opções e o relatório do cliente na ordem do Field, com idioma (PT, EN, ES nos rótulos) e a linha de totais | Não | A fazer |
| 8 | Resumo da OS com IA (pronto ao abrir, refeito quando a OS muda, edição à mão preservada), Marcadores, Classificação, Tipo de OS na OS, "Visualizado em" | Sim: colunas `resumo*` e `tipo_os_id` em `ordens_servico`, tabelas `os_marcadores` e `os_marcador_vinculos`, `classificacoes_atividade`, `atividades_os.classificacao_id` e `visualizada_em` | A fazer (pode ir antes da 7) |

O SQL de cada parte está escrito na `proposta.md`, na parte correspondente.

## Regras que valem em todo PR

- Um PR pequeno por parte, a partir da master. Não abrir PR novo antes do anterior estar verde. Não fazer
  merge: avisar "PRONTO PARA PUBLICAR" num comentário do PR.
- Nenhuma função some. A tabela "Cada ação de hoje e onde fica" (seção 3 da proposta) é o mapa. Os 15 pontos
  confirmados ficam na tela.
- Os links antigos com `?aba=` continuam abrindo o lugar certo. A regra mora em `lib/os/abas.ts` e tem testes.
- Permissão conferida no servidor. Valores e Cobrança só com `financeiro.visualizar`, como hoje.
- **SQL só aditivo**, em `prisma/sql/`, e copiado no corpo do PR. UPDATE só em arquivo separado, sem rodar,
  com o OK do Edione. Sem conector Neon em produção.
- Prints 1366 e 390, antes e depois, no PR.
- Testes para as regras puras (vitest). Não rodar `tsc` e `vitest` ao mesmo tempo: a máquina fica sem memória.
- Não mexer em `components/ui/*`: é da sessão Configurações.
- Vocabulário de `docs/vocabulario.md` (Local, Fluido refrigerante, App do colaborador, Conferir, Revisar e
  enviar, Marcadores…). Sem emoji.
- Não mexer em permissão nem em dado de cliente. Exemplo: na Termofrio, o perfil "Financeiro e Auxiliar
  Administrativo" não tem Conferir materiais, e isso é decisão do Edione.
- Sem tarefas agendadas. Sem `rm`. Sem `cd` junto de heredoc.
- Falar com o Edione sempre em português. Texto de PR e de commit em português.
- Commit termina com as linhas `Co-Authored-By` e `Claude-Session` da sessão. O corpo do PR termina com a linha
  "Generated with Claude Code" e o link da sessão. Comentário no GitHub termina com o rodapé
  `_Generated by [Claude Code](https://claude.ai/code)_`. Sem nome de modelo em commit ou PR.
- GitHub só pelo `gh api` (REST): `repos/35231478/frivo/pulls`, `issues/<n>/comments`,
  `commits/<sha>/check-runs`.

## Pedidos a outras sessões (não fazer aqui)

- **Configurações:** onde se dá ponto a cada pergunta do modelo de formulário (parte 4); o cadastro de
  Marcadores e de Classificações, se for em Configurações (partes 8).
- **App do colaborador:** gravar o "Visualizado em" na primeira abertura da atividade (parte 8).

## O código de hoje (onde mexer)

- Página: `app/(dashboard)/ordens/[id]/page.tsx` monta `components/os/os-detalhe.tsx`.
- Painel por cima da lista (parte 1b): `app/(dashboard)/ordens/layout.tsx` põe a camada `@camada` junto da lista.
  Aberta pela lista, a OS vem pela rota interceptada `@camada/(.)[id]` (a mesma página da OS, embrulhada em
  `OsSobreLista`) e a lista fica montada por baixo; aberta por link, a página da OS vem no `children` e a lista
  por baixo vem de `@camada/[id]`. O painel, o X e a rolagem da lista estão em `components/os/ficha/painel-os.tsx`;
  as regras puras em `lib/os/painel.ts`; a camada (z) em `CAMADA.painelPagina` (`lib/ui/camadas.ts`), abaixo da
  gaveta e do modal.
- Atenção ao criar uma página fixa nova em `/ordens` (como `nova` ou `etapas`): o Next intercepta todo
  `/ordens/<algo>` navegado de dentro de /ordens. Ela precisa entrar em `PAGINAS_FIXAS_ORDENS` e no `FIXAS` da rota
  interceptada (que a mostra no lugar, sem painel). O teste `os-painel.test.ts` falha se faltar.
- Regra das abas e dos links: `lib/os/abas.ts` (`ABAS_OS`, `abasVisiveis`, `destinoDoLink`, `destinoPermitido`,
  `destinoDaPendencia`, `abasComPendencia`, `numeroDaAba`). Desde a parte 1a as seções e a gaveta são abas; os ids
  antigos continuam valendo. Formulários e Vínculos entram em `ABAS_OS` nas partes 4 e 5; Produtos e Serviços
  se separam na parte 5 (até lá, uma aba "Produtos e serviços").
- Cabeçalho: `components/os/ficha/cabecalho-ficha.tsx` (próxima ação em `lib/os/ficha/proxima-acao.ts`, menu
  Mais, aceite, status à mão em `status-manual.tsx`).
- Ficha e valores: `components/os/ficha/dados-ficha.tsx`, `ficha-os.tsx`, `valores-os.tsx`.
- Prazos e etapas (a única seção recolhida que sobrou, na Geral): `components/os/ficha/secoes-os.tsx`,
  `prazos-os.tsx`, `components/os/central/prazo-atendimento.tsx`, `atraso-justificado.tsx`. Previsto ×
  executado, na aba Produtos e serviços: `components/os/central/previsto-executado.tsx`.
- Atendimento: `components/os/ficha/atendimento.tsx`, `atendimento-visita.tsx`, `precisa-de-voce.tsx`,
  `components/os/os-atividades.tsx` (`ATIVIDADES_MAX = 20`), `components/os/os-visitas.tsx`; OS grande em
  `lib/os/ficha/os-grande.ts`.
- Comentários e Histórico (eram a gaveta): `components/os/ficha/comentarios-aba.tsx` (as duas conversas lado a
  lado e as não lidas), `historico-os.tsx`; regras dos canais em `lib/chat/canais.ts` (`canal` é texto: o canal
  da comunicação externa não muda o banco).
- Editar a OS: `components/os/central/editar-os.tsx`.
- Relatórios: `/relatorio/os/[token]` (cliente), `/relatorio/atividade/[id]`, `/relatorio/aceite/[token]`,
  impressão interna `/ordens/[id]/relatorio` (em `app/(impressao)/`). Portal do cliente: `app/(portal)/portal/(protegido)/chamados/[id]`.
- IA: `lib/ia/` e `/api/orcamentos/descricao-ia` (o mesmo serviço serve o "Reescrever com IA").
- Limpeza pendente: `components/os/central/cabecalho-os.tsx` está sem uso. Remover depois da parte 1b, com o OK
  do usuário.

## Como rodar e tirar prints

- Postgres local: `service postgresql start`; banco `postgresql://frivo:frivo@localhost:5432/frivo_qa`
  (`npx prisma db push` e `npx prisma generate` se o schema mudou).
- Servidor: `DATABASE_URL` e `DIRECT_URL` com o banco acima, `NEXTAUTH_SECRET` qualquer, `NEXTAUTH_URL` e
  `AUTH_TRUST_HOST=true`, depois `npx next dev -p <porta>`, em segundo plano.
- Empresa de demonstração Polar Climatização. Login `marina@polarclima.exemplo`, senha `demo-prints-polar`
  (ADMIN). OS-1220 (concluída, falta conferir) e OS-1229 (agendada) foram as dos prints de "antes".
- Prints com o Playwright que já vem instalado (`require('playwright')`), em 1366×768 e 390×844, com
  `deviceScaleFactor: 2`. Esperar sumir "Carregando o atendimento…" antes de fotografar. Para a página inteira,
  soltar os contêineres que rolam por dentro antes do `fullPage`.
- O rascunho da fase 1 gera os seus prints com `node docs/os-field/rascunho/prints.mjs`.
