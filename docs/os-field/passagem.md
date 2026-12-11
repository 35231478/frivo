# OS aberta com o Field: passagem para a fase 2

Para uma sessão nova continuar sem perder nada. Escrita em 10/12/2026, depois da aprovação do Edione, e
atualizada na tarde do mesmo dia, quando a construção parou (seção seguinte). Os
documentos da fase 1 estão nesta pasta: `README.md`, `diagnostico.md`, `proposta.md`, `perguntas.md`,
`rascunho/` e `prints/`. Em dúvida, vale a `proposta.md`.

## Situação em 11/12, à noite: Orçamentos iguais ao Field (passagem mais nova; vale esta)

Sessão dos **Orçamentos** (item 2). A OS, as Atividades e os Clientes são de outras sessões; o Calendário não muda.
Tabela de cliques: `cliques-orcamentos.md`. Prints só em 1366, dados fictícios (Polar Climatização).
Todo PR sai da master e vai para a master (nada empilhado).

| PR | Branch | O que faz | Situação |
|---|---|---|---|
| #770 | `claude/compassionate-goodall-t00cpw` | 18a: lista com Exportar Excel, Colunas, Atualizar, Novo orçamento e chips (Situações, Moeda, Cliente, Criado por) | Publicado |
| #772 | `…-p2` | 18b: orçamento por cima da lista (Geral, Itens, Anexos, Histórico; Reabrir, Mais ações, Compartilhar, X; Esc); vencido travado com aviso no rodapé | Fechado sem merge: o 18b chegou à master junto com o #774 |
| #774 | `…-p3` | 18d: aprovado (link ou escritório) gera OS e cobrança sozinho; abas Ordem de serviço e Cobrança; evento "Gerado na aprovação" | Publicado (SQL `2027-05-30_aprovacao_gera_os_cobranca.sql`) |
| #779 | `…-p4` | 18c: aba Itens em Produtos, Serviços e Despesas, com Subtotal, Desconto, ISS e Total; despesas no total, no link público, na planilha e na fatura | Aberto |
| #782 | `…-p5` | 18e: chips Marcadores (as "Etiquetas" do Field) e Contratante; os dois se definem na aba Geral. Junto, os achados da varredura: busca de clientes, ícones dos eventos | Aberto |
| #784 | `…-p6` | Esta passagem | Aberto |
| #787 | `…-p7` | Varredura de cliques de Orçamentos: `varredura-orcamentos.md` | Aberto |

SQL para rodar **antes do merge** de cada PR aberto (aditivos e idempotentes):
- #779: `prisma/sql/2027-05-31_orcamento_despesas.sql`
- #782: `prisma/sql/2027-05-31_orcamento_marcadores_contratante.sql`

O #779 e o #782 entram juntos sem conflito (conferido com `git merge-tree`), em qualquer ordem.

**Mudança de comportamento para o Edione saber:** aprovar agora cria a conta a receber (antes, Opção A da P2, não
criava). Cada passo tem chave em Configurações › Preferências › "Quando o orçamento é aprovado", ligadas de fábrica;
quem fatura pela OS ou em partes desliga a cobrança (os testes do faturamento à mão desligam as duas com
`APROVACAO_MANUAL`, de `lib/orcamentos/aprovado.ts`). A OS nasce sem técnico e sem data (fila "Sem técnico"). Sem módulo Ordens/Financeiro, não gera; o motivo fica
no Histórico. Proposta de contrato não gera nada sozinha.

**Nomes que mudam em relação ao Field:** as "Etiquetas" do orçamento são **Marcadores** (a mesma lista da OS, em
Configurações › Marcadores), porque no Frivo "Etiqueta" é o adesivo com QR (decisão de 10/12). O **Contratante** é
outro cliente cadastrado que contrata e paga (ex.: a administradora do condomínio).

O que falta (próxima sessão):
1. ~~**Varredura de cliques de Orçamentos inteira**~~ Feita em 11/12 (`varredura-orcamentos.md`, #787): nenhum
   clique com erro. Os três achados foram corrigidos no #782. Os cartões do período não seguem os chips, e isso
   fica como está (regra da casa). Ao publicar o #779 e o #782, vale repetir só a aba Itens e os chips em produção.
2. **Chip "Etiquetas do cliente"**: depende do cadastro de clientes (outra sessão).
3. Moeda: só Real (R$). Outra moeda filtra para vazio.
4. O expirado travado (aviso no rodapé e Reabrir) já está na master desde o 18b: conferido em 11/12, nada a fazer.

Para rodar: Postgres local `frivo_qa`, `npx prisma db push`, seed `npx vite-node --config vitest.config.ts
scripts/vendas/seed-demo.ts` (login marina@polarclima.exemplo / demo-prints-polar), `next dev` na porta 3100. Pasta nova
em `@camada` só aparece depois de reiniciar o `next dev`. No Playwright, use "load" e espere uns segundos (o
`networkidle` não termina por causa do polling). Dados mexidos no demo: ORC-2412 com validade vencida; ORC-2411 aprovado,
com OS-1273 e MED-1.

## Situação em 11/12, de manhã

### Decisões do dono do produto (11/12, de manhã): valem acima do resto desta passagem

1. **O Calendário do Frivo fica como está.** O dono do produto prefere o nosso ao do Field.
   - Não mudar o desenho nem o comportamento do Calendário, e ignorar o print op03.
   - Só corrigir um botão que não funcione ou um bug, sem redesenhar.
   - A paridade do operacional passa a ser: pendências da OS, Atividades e Orçamentos.
2. **Telas de gestão sem versão de celular.** Gestão é o que o escritório usa: OS, atividades, orçamentos, cadastros e
   financeiro.
   - Não desenhar layout específico para celular nem tirar print em 390.
   - Basta a tela não quebrar no celular: sem rolagem lateral e sem botão inacessível.
   - Os prints passam a ser só em 1366.
   - Continuam pensados para o celular:
     - o app do técnico, quando for mexido;
     - o portal do cliente;
     - os links enviados ao cliente (relatório, orçamento), que precisam ficar legíveis.
   - Os PRs #757, #758 e #761 já tinham prints em 390. Ficam como estão: a regra vale daqui para a frente.

O pedido do Edione desta sessão tem duas metades:
1. Terminar as pendências 5 e 6 de `cliques.md`.
2. Fazer a varredura de paridade do **operacional**, nesta ordem: Atividades (op01, op02), Calendário (op03) e Orçamentos
   (op04 a op06). Cada tela vai com a sua tabela de cliques em `cliques-operacional.md`.

Depois dessas três telas, **avisar o Edione**. Ele manda os prints de Contratos, Linha do tempo, Mapa, Clientes,
Equipamentos e Equipes. Os prints do Field ficam só como referência: não entram no repositório nem no PR.

Branches desta sessão: `claude/ecstatic-gates-q609kk`, e depois `-p2`, `-p3`… Cada uma sai da master. (Os `-p3`/`-p4`/`-p5`
antigos eram de `friendly-cannon`.)

| PR | Branch | O que faz | Situação |
|---|---|---|---|
| #757 | `claude/ecstatic-gates-q609kk` | Parte 15, **relatório do cliente**: idioma PT/EN/ES (`?idioma=`), "Ver mais" por equipamento e a seção Valores (serviços + produtos = total). Pendência 5 | Aberto. O CI falhou em 2 testes que esperavam o relatório antigo; corrigidos no commit `6544f6b`. A falha da "evaporadora, sem sinal" é instável e passa aqui |
| #758 | `…-p2` | Parte 16, **o cliente responde pelo portal** (Comentários › Comunicação externa). SQL `prisma/sql/2027-05-29_os_comentario_cliente_portal.sql` (aditivo). Pendência 6 | Aberto. O CI falhou em 3 testes; corrigidos no `b470f21`: a relação nova ganhou nome no "desfazer cadastro", o texto vazio ficou curto e o teste do portal ganhou um router de mentira |
| #761 | `…-p3` | Parte 17, **Atividades igual ao Field** (`/atividades`): lista, Ver hoje, Exportar, Otimizador de rotas, Colunas, Filtrar, Atualizar e Nova OS. Clicar na linha só marca; o Editar abre a OS por cima | Aberto |

Quando o CI de cada um ficar verde, comentar "PRONTO PARA PUBLICAR". Nunca fazer merge.

**O que falta, na ordem:**
1. **Calendário (op03): fora da paridade**, pela decisão 1 acima. Fica com o que tem hoje:
   - ‹ ›, Hoje e Atualizar;
   - Mês e Semana;
   - "+N mais", que abre o ModalDia;
   - a legenda de 5 cores e as iniciais do técnico;
   - a gaveta de Solicitações;
   - arrastar para reagendar.

   Se aparecer botão sem ação ou bug, corrigir sem redesenhar. Arquivos: `app/(dashboard)/calendario/page.tsx`,
   `components/calendario/*` e `lib/calendario/cores.ts`.
2. **Orçamentos (op04 a op06)**, a próxima tela, com prints só em 1366. Hoje: só "Novo orçamento" no alto, "Mais filtros" em menu, o clique na linha abre a página
   inteira sem abas, itens só em Serviços e Produtos, e o expirado não trava. A aprovação não gera OS nem cobrança: "Gerar
   OS" (`lib/orcamentos/gerar-os-server.ts`) e "Faturar" (`lib/faturamento/faturar-server.ts`) são passos manuais. Falta:
   - no alto: Exportar Excel, Colunas e Atualizar;
   - os filtros em chips: Situações, Moeda, Cliente, Etiquetas, Contratante e Criado por;
   - o orçamento aberto por cima da lista, com as abas Geral, Itens, Anexos e Histórico;
   - no topo do orçamento: Reabrir, Mais ações e Compartilhar;
   - os itens em Produtos, Serviços e Despesas, com Desconto, Subtotal e Total;
   - o expirado travado, com aviso no rodapé;
   - o aprovado virando OS e cobrança sem retrabalho.
3. Atualizar a lista Pendências de `cliques.md`: a 5 e a 6 estão feitas (#757 e #758). A linha foi deixada de propósito,
   para os dois PRs não brigarem.
4. Duas coisas do Field ficaram fora. O Otimizador só sugere a ordem: aplicar a ordem nos horários (reagendar em lote,
   com aviso ao técnico) não entra, porque o Calendário fica como está. Reagendar continua no Calendário e na OS. As atividades não têm "Em deslocamento" nem "Pausada" como situação
   própria, porque o enum `StatusAtividade` só tem Agendada, Em andamento, Concluída e Cancelada (a pausa é registro à
   parte).

**Cuidados desta sessão:**
- Uma tela nova **dentro** de `/ordens` não serve para uma lista com filtros: todo `/ordens/<algo>` navegado de dentro
  de /ordens cai na rota interceptada, e a lista fica duplicada. Por isso as Atividades moram em `/atividades`, com o
  layout e a camada próprios. `@camada/(..)ordens/[id]` reexporta a rota interceptada da lista de OS.
- O endereço fora do mapa `ROTA_MODULO` (`lib/permissoes.ts`) não passa pelo portão do middleware. A página confere a
  permissão sozinha, e o item do menu leva `modulo`/`acao`. Assim `lib/permissoes.ts` não muda.
- `inicioDiaBR(ano, mes, dia)` recebe o **mês começando em 0**.
- Pasta de camada nova (`@camada`) só aparece depois de reiniciar o `next dev`.
- Os testes de "despoluição" recusam texto de tela com 110 caracteres ou mais (ele vai para a ⓘ) e recusam "você".
- O teste "quem pode desfazer cada cadastro" lê o Prisma gerado. Depois de trocar de branch com outro schema, rodar
  `npx prisma generate`.
- Para o banco local, o servidor de desenvolvimento e os prints, ver "Como rodar aqui". Os roteiros de print desta
  sessão estavam no scratchpad e somem com ele: o da lista de Atividades entra, marca a linha, clica em Ver hoje, abre
  o Editar, sai com Esc, abre o Otimizador e o Filtrar, e chama o Exportar.

## Situação em 11/12, de madrugada (passagem anterior)

Os prints fl-01 a fl-04 do Field (lista de OS, gaveta Filtros, Colunas, OS por cima da lista) chegaram. Os PRs:

| PR | Branch | O que faz | Situação |
|---|---|---|---|
| #750 | `claude/friendly-cannon-0uoox7` | Parte 11, **lista de OS igual ao Field**. No alto: Colunas, Filtrar, Atualizar, Exportar e Nova OS. A gaveta Filtros tem pesquisa, cartões e favoritos por estrela (guardados em `filtros:<tela>`). Filtros na ordem do Field: Número, Descrição, Tipo, Marcador, Abertura, Estado, Cliente, Localização, CEP; depois os do Frivo. Colunas com pesquisa, "Todas as colunas" e Restaurar; colunas Localização, Endereço, Descrição, Marcadores e Editar (lápis) | Publicado |
| #751 | `…-p2` | Parte 12, **Configurações › Marcadores e Classificações da atividade** no cadastro padrão. Criar, editar, inativar e reativar. Excluir só sem uso (`POST /api/cadastros/[entidade]/[id]/excluir`, `excluivel` no registro). Nome repetido é recusado | Publicado |
| #752 | `…-p6` | Parte 13, **Esc no menu Mais opções** (`components/ui/menu-acoes`, vale para todo menu ⋮): fecha só o menu, com o foco em qualquer lugar | Publicado |
| (novo) | `…-p7` (base master) | Parte 14, **"Visualizado em" gravado pelo app**: a operação `visualizada` na fila do aparelho, na 1ª abertura da atividade. O servidor grava só a 1ª, e só se for do técnico da atividade | Aberto |

`…-p3`, `…-p4` e `…-p5` são nomes de branches antigas, já publicadas: não reaproveitar (daria force-push).

**O que falta:**

1. Pendências 5 e 6 de `cliques.md`:
   - relatório do cliente: idioma PT/EN/ES, "Ver mais" dos formulários e linha de totais (hoje não mostra valores);
   - responder pelo portal.
   As outras (1 a 4) estão feitas.
2. A despesa paga pela empresa continua sem lançamento no caixa até o Edione responder (`aprovarDespesa` decide,
   para o app e para o escritório).
3. A lista de OS do Field tem filtros que o Frivo não tem cadastro para fazer: campo customizado e etiqueta do
   cliente. Estão anotados em `cliques.md`, "Sem par no Frivo".

**Cuidados que valeram nesta sessão:**

- Os testes que comparam a fila do app item a item ignoram a `visualizada` (helper `fila()` de cada arquivo). Um teste
  novo do app que leia `banco.fila()` direto precisa fazer o mesmo.
- Os testes de banco (`-pg`) disputam o mesmo Postgres: rodar com `--no-file-parallelism` quando forem vários.
- Login de técnico no banco local: `rafael@polarclima.exemplo`, com a mesma senha de demonstração.

## Situação em 11/12, à noite (passagem anterior)

**Publicado antes:** partes 1 a 8a do plano (`igual-ao-field.md`), nos PRs #715, #716, #724, #726 e #732. O painel
comum "Detalhe do lançamento" entrou pelo #731 (sessão do financeiro).

**PRs desta sessão:**

| PR | Branch | O que faz | Situação |
|---|---|---|---|
| #734 | `claude/friendly-cannon-0uoox7` | Parte 9a, **Movimentações** igual ao Field: "Filtrar por" Depósito/Inventário com contagem, busca, lista com o que cada movimento fez, vazio com o 0. Frivo no alto: "Conferir materiais" e "Solicitar compra". Rota `GET /api/ordens/[id]/movimentacoes`, só leitura | Publicado |
| #735 | `…-p2` | Parte 9b, **Orçamentos** igual ao Field: "Orçamentos (n)", "Adicionar orçamento", "Vincular existente", vazio com o 0, "Remover da OS" só desfaz a ligação | Publicado |
| #736 | `…-p3` | Parte 9c, **Cobrança** com o painel comum do #731; o link da própria OS no painel fecha o painel | Vai dentro do #741 (o Edione fecha o #736) |
| #741 | `…-p4` (base master) | Parte 9d, **varredura** da OS e da lista (Esc fecha a OS, "Registrar uso do produto", motivos nos desabilitados, tabela da Lista de OS). Traz o master (#737, #739, #742): o conflito em `contas-receber-vinculadas.tsx` foi resolvido mantendo o painel comum (props `painel`, `onAbrirPainel`, `onFecharPainel` do master) e o embrulho do link da própria OS | CI verde, PRONTO PARA PUBLICAR |
| #746 | `…-p5` (base `…-p4`) | Parte 10, **"Adicionar despesa"** pelo escritório (pendência 1): a janela do Field + Dia e Quem pagou; entra "a aprovar" e segue o caminho da despesa do app (`lancarDespesaEscritorio` em `lib/execucao/despesas.ts`, `POST /api/ordens/[id]/despesas-campo`); o app mostra "Lançada pelo escritório" e não corrige; o selo da aba acompanha | Aberto; publicar depois do #741 |

Nenhum SQL nesta sessão. A despesa paga pela empresa **continua** sem lançamento no caixa (a lançada pelo
escritório também): a pergunta está com o Edione e não se muda até ele responder.

**Prints do Field que não chegaram:** o pedido falava em 30 prints, com fl-01 a fl-10 (lista de OS, filtros, colunas,
OS por cima da lista, Despesas com o modal "Adicionar despesa", Movimentações, Orçamentos, Produtos). Só chegaram 20
(as telas da OS 335347/335331/335377). Movimentações, Orçamentos e Produtos foram feitos pela descrição do pedido.

### O que falta, na ordem

1. **Quando os prints fl-01 a fl-10 chegarem:** comparar a lista de OS (filtros, colunas, ordem, paginação) e a OS
   por cima da lista com o Field, e corrigir cada diferença. A tabela da lista já está em `cliques.md`.
2. ~~Despesas, "Adicionar despesa"~~: feito no #746. Quando o Edione responder sobre a despesa paga pela empresa,
   a mudança vale para as duas (app e escritório): é a aprovação (`aprovarDespesa`) que decide.
3. **Pendências 2 a 6 de `cliques.md`**, na ordem sugerida: tela de Marcadores e Classificações em Configurações
   (renomear e desativar; hoje só cria pela OS); idioma, "Ver mais" e totais no relatório do cliente; responder pelo
   portal; "Visualizado em" gravado pelo app (sessão do app); Esc no menu Mais opções (`components/ui`, fora do
   escopo desta frente).
4. **Testes de banco locais:** `PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run
   tests/unit/os-despesa-escritorio-pg` (o usuário `frivo` cria e apaga o schema de teste).

### Como rodar aqui

- Banco local: `service postgresql start` (cai quando a máquina reinicia). Criar o usuário e a base se não
  existirem (usuário `frivo`, senha `frivo`, base `frivo_qa`), depois `npx prisma db push` e a semente
  `npx vite-node --config vitest.config.ts scripts/vendas/seed-demo.ts`. Login `marina@polarclima.exemplo` /
  `demo-prints-polar`. OS de demonstração: OS-1270 (com itens) e OS-1220 (abas vazias).
- A semente não traz movimentações de estoque: para ver a aba Movimentações cheia, inserir à mão no banco local
  umas linhas em `movimentacoes_estoque` (origem OS, `ref_id` = id da OS) e uma em `estoque_transferencias`
  (`ordem_servico_id`).
- Servidor: `npx next dev -p 3217` com `DATABASE_URL`, `DIRECT_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` e
  `AUTH_TRUST_HOST=true`. Em segundo plano, dar tempo longo (o padrão de 30 minutos derruba o servidor). Parar o
  servidor antes do typecheck (falta memória). Não rodar tsc e vitest juntos.
- Playwright: `networkidle` nunca assenta na OS; esperar por seletor (`[data-abas-os]`). Em `.mjs`, carregar com
  `createRequire(import.meta.url)("playwright")`. O servidor de desenvolvimento leva 1,5 a 3 s para abrir a OS de
  novo depois do X: não é defeito.

## Situação em 10/12, à tarde: construção parada, refazer bem igual ao Field

**A construção da OS parou depois das partes 1a e 1b.** O Edione viu a tela publicada e disse (10/12, 15:07):

> "a tela da ordem de serviço não ficou igual ao Field, muito diferente; a ideia era seguir exatamente como
> estamos fazendo no Conta Azul; quero bem igual e depois começamos as melhorias; o que temos a mais podemos
> deixar da melhor forma"

Uma sessão nova vai refazer a tela da OS **bem igual ao Field**. O que isso quer dizer, pelo jeito que o
financeiro está sendo feito com o Conta Azul (`docs/contas-receber/proposta.md`, "Regra desta fase", e
`docs/contas-pagar/README.md`):

- a **mesma ordem, os mesmos campos, o mesmo caminho e as mesmas opções** do Field, tela por tela. O que muda é só
  a casca: componentes, cores e identidade do Frivo, sem a marca e sem os textos de ajuda deles;
- **não se inventa** nada que o Field não tenha na tela;
- **não se tira** o que o Frivo tem a mais e o Field não: fica, mas "da melhor forma", sem tomar o lugar dos
  blocos do Field (por exemplo, recolhido, num menu ou no fim);
- onde o Frivo não tem como fazer igual, a diferença fica escrita, com o motivo;
- melhorias próprias do Frivo só depois de a tela estar igual;
- prints do Field nunca entram no repositório nem em PR.

O erro das partes 1a e 1b foi **encaixar a tela de hoje dentro das abas do Field**: as abas e o topo ficaram
parecidos, mas o conteúdo continuou sendo o do Frivo. A lista "O que a tela publicada tem de diferente do
Field", abaixo, é o ponto de partida para refazer.

### O que já está na master

| Parte | PR | O que entrou |
|---|---|---|
| Fase 1 (documento) | #682 | `README.md`, `diagnostico.md`, `proposta.md`, `perguntas.md`, `rascunho/`, `prints/` |
| Passagem | #685 | Este arquivo |
| 1a: abas e topo | #687 | Barra de abas (Geral, Produtos e serviços, Despesas, Movimentações, Anexos, Orçamentos, Comentários, Histórico e, separada, Cobrança), com selo de número também com 0 nas abas que contam itens. Topo com número, prioridade, "Atualizado em", Compartilhar (aceite e Relatórios da OS), Exportar em PDF e Mais opções. Links antigos `?aba=` caem na aba certa (`lib/os/abas.ts`). A gaveta "Conversa e histórico" virou as abas Comentários e Histórico |
| 1b: painel por cima da lista | #693 | A OS aberta pela lista vem num painel por cima da lista, com o X (a lista volta como estava). Link direto `/ordens/[id]` abre o mesmo painel com a lista por baixo. No celular, tela inteira e o X no lugar da seta |

### Em andamento e não publicado

Nada. Não há branch com trabalho da OS por publicar: `claude/os-field-parte-1` e `claude/os-field-parte-1b`
entraram na master. Esta passagem vai no branch `claude/os-field-passagem-2`. As partes 2 a 8 não começaram.
A limpeza de `components/os/central/cabecalho-os.tsx` (sem uso) não foi feita: esperava o OK do usuário.

### O que a tela publicada tem de diferente do Field

Comparado com os prints do Field descritos neste arquivo e no `diagnostico.md`:

- **Topo:** o Field tem número, "Atualizado em" e os botões. A nossa tem a mais, embaixo, a frase da situação
  ("Concluída em sex, 04/12 · falta conferir"), a trilha de etapas, a próxima ação ("Conferir e faturar") e o
  "Também falta". Isso é do Frivo e ocupa o lugar de destaque.
- **Abas:** faltam Formulários e Vínculos. Produtos e Serviços estão juntos numa aba só. Cobrança é a mais (do
  Frivo).
- **Geral, esquerda:** o Field mostra Resumo da OS, Dados do cliente (copiar, documento, Ver mais detalhes),
  Localização (endereço e mapa) e Dados da OS (Marcadores, Identificador, Prazo, Tipo, Descrição, Acordo de
  atendimento). A nossa mostra os cartões do Frivo: Ficha (Cliente, Local, Responsável, Aberta, Data prevista,
  Prazo), Descrição, Valores e "Prazos e etapas" recolhido.
- **Geral, direita:** o Field tem uma coluna estreita (cerca de 24rem) com "Atividades (n/20)", Nova atividade,
  "Filtrar por" e cards curtos com compartilhar, editar e arquivar. A nossa tem colunas iguais e, à direita, o
  atendimento inteiro do Frivo (visitas com equipamentos, fotos, adicionais, envio ao cliente, quem estava,
  resumo do formulário).
- **Comentários:** o Field tem a comunicação interna e a externa. A nossa mostra as duas conversas do Frivo (da
  OS e entre as equipes) lado a lado.
- **Histórico, Anexos, Produtos e serviços, Orçamentos, Despesas, Movimentações:** o conteúdo é o componente do
  Frivo de antes, só mudado de lugar. Nenhum segue ainda a lista, os campos e os botões do Field.
- **Painel:** o Field abre a OS por cima da lista; a nossa também. Clicar fora não fecha (só o X); confirmar no
  Field.

### Arquivos principais da tela (hoje)

- `app/(dashboard)/ordens/[id]/page.tsx`: carrega a OS no servidor (permissão e escopo aqui) e monta
  `components/os/os-detalhe.tsx`.
- `components/os/os-detalhe.tsx`: abas, Geral (coluna da ficha e coluna do atendimento) e o conteúdo de cada aba.
- `components/os/ficha/cabecalho-ficha.tsx`: o topo (número, Atualizado em, Compartilhar, Exportar em PDF, Mais
  opções, situação, trilha, próxima ação) e a barra de abas por baixo.
- `lib/os/abas.ts`: as abas, quem vê cada uma, os links antigos `?aba=`, o número de cada aba.
- `components/os/ficha/painel-os.tsx`, `lib/os/painel.ts`, `app/(dashboard)/ordens/layout.tsx` e
  `app/(dashboard)/ordens/@camada/`: o painel por cima da lista (detalhes em "O código de hoje", abaixo).
- `components/os/ficha/comentarios-aba.tsx`, `historico-os.tsx`, `ficha-os.tsx`, `valores-os.tsx`,
  `atendimento.tsx`, `secoes-os.tsx`, `prazos-os.tsx`: o conteúdo das abas e da Geral.
- Testes: `tests/unit/os-central-ui.test.ts` (a tela no DOM), `os-ficha-secoes.test.ts`, `os-painel.test.ts`,
  `leva2-telas-ui.test.ts`, `r3-previsto-ui.test.ts`, `os-central.test.ts`, `filtros-lembrados-ui.test.ts`.

### Cuidados que o painel deixou (valem para quem refizer)

- O Next intercepta todo `/ordens/<algo>` navegado de dentro de /ordens. Página fixa nova em /ordens precisa
  entrar em `PAGINAS_FIXAS_ORDENS` (`lib/os/painel.ts`) e no `FIXAS` de `@camada/(.)[id]/page.tsx`.
- Com o painel aberto, o endereço é o da OS. A lista por baixo fica parada (`useFiltrosLembrados` com `pausado`
  e os atalhos de teclado desligados fora de `/ordens`). Qualquer coisa nova na lista que leia o endereço
  precisa do mesmo cuidado.
- O painel tem a sua camada (`CAMADA.painelPagina`, z 50, em `lib/ui/camadas.ts`), abaixo de gaveta e modal.
- O teste `pontas-soltas-pr1.test.ts` lê as páginas do painel como o Next: `@camada` não entra no endereço e
  `(.)[id]` é o mesmo `[id]`.

### Decisões do Edione (todas)

1. **10/12, 08:22:** "Quero igual ao Field e depois iremos melhorar".
2. **10/12, 09:47**, aos 15 pontos: "Sim concordo pode fazer". O nome na OS é **"Marcadores"**. Os limites do
   Field (anexos, 10 colaboradores por atividade) aparecem como **contador, sem travar**. O resto igual ao Field.
3. **Prints extras (10/12):** o limite de anexos acompanha o total (59/59): contador como no Field, sem travar.
   Produtos, Serviços, Despesas, Orçamentos e Vínculos estão vazios nas OS recentes da Termofrio: seguir a
   estrutura vazia, sem esperar prints.
4. **10/12, 15:07:** a tela publicada ficou muito diferente do Field. Refazer **bem igual**, como está sendo feito
   com o Conta Azul; melhorias depois; o que o Frivo tem a mais fica "da melhor forma".
5. Continua valendo: na Termofrio, o perfil "Financeiro e Auxiliar Administrativo" não tem Conferir materiais;
   não mexer em permissão nem em dado (decisão do Edione).

## Onde estamos (registro da manhã de 10/12)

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

A ordem abaixo era a do primeiro plano. Com a decisão de 10/12 às 15:07, a sessão nova revê as partes para
ficarem bem iguais ao Field antes de construir.

Um PR por parte, a partir da master, só depois do anterior verde **e publicado**. Detalhe de cada parte na seção
de mesmo nome da `proposta.md`.

| # | Parte | Banco | Situação |
|---|---|---|---|
| 1a | As abas do Field e o topo novo (Atualizado em, Compartilhar, Exportar em PDF, Mais opções). Cada seção de hoje entra, sem mudar, na aba certa. Links antigos `?aba=` (tabela da seção 2 da proposta) | Não | Publicada (PR #687) |
| 1b | O painel por cima da lista, com o X que volta à lista como estava; `/ordens/[id]` direto continua valendo; tela inteira no celular | Não | Publicada (PR #693) |
| 2 | Geral, coluna da esquerda: Dados do cliente (copiar, documento, Ver mais detalhes), Localização (endereço e mapa), Dados da OS (Marcadores, Identificador, Prazo, Tipo, Descrição com contador, Acordo de atendimento e, separados por uma linha, os campos do Frivo), Valores | Não | Parada (refazer bem igual) |
| 3 | Geral, coluna da direita: cards curtos de atividade, filtro com "Arquivadas", Arquivar (card e Mais opções), Editar atividade em página ("Geral › Editar atividade") | Sim: `atividades_os.arquivada_em`, `arquivada_por_id` | Parada (refazer bem igual) |
| 4 | Formulários (lista com situação, pontos, visibilidade, quem respondeu e editou; Responder, Salvar, Visibilidade, Arquivar) e Anexos (grade, assinatura como card, busca, contador n/20 sem travar) | Sim: `formulario_campos.pontos`, tabela `os_formulario_estado` | Parada (refazer bem igual) |
| 5 | Produtos, Serviços, Orçamentos, Despesas, Movimentações, Vínculos (com o vínculo livre) e Cobrança. Pode virar dois PRs | Sim: tabela `os_vinculos` | Parada (refazer bem igual) |
| 6 | Comentários (interna com "Comentar para" e até 10 anexos de 2 MB; externa, que o cliente vê no Portal e recebe por e-mail; entre as equipes ao lado) e Histórico (por dia, antes e depois, envios com destinatários) | Sim: tabela `os_comentario_anexos`, `os_historico.alteracoes` | Parada (refazer bem igual) |
| 7 | Compartilhar (a OS e o link de assinatura), Exportar em PDF, Mais opções e o relatório do cliente na ordem do Field, com idioma (PT, EN, ES nos rótulos) e a linha de totais | Não | Parada (refazer bem igual) |
| 8 | Resumo da OS com IA (pronto ao abrir, refeito quando a OS muda, edição à mão preservada), Marcadores, Classificação, Tipo de OS na OS, "Visualizado em" | Sim: colunas `resumo*` e `tipo_os_id` em `ordens_servico`, tabelas `os_marcadores` e `os_marcador_vinculos`, `classificacoes_atividade`, `atividades_os.classificacao_id` e `visualizada_em` | Parada (refazer bem igual) |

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
