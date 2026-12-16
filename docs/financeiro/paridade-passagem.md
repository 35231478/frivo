# Passagem: financeiro, paridade com o Conta Azul (11/12, fim da segunda sessão)

Esta sessão juntou as duas frentes: o "Detalhe do lançamento" (`docs/financeiro/detalhe-do-lancamento.md` e
`detalhe-do-lancamento-passagem.md`) e a paridade das demais telas (`docs/financeiro/paridade-demais-telas.md`).
A varredura do Fluxo e do Extrato está em `docs/financeiro/varredura-fluxo-extrato.md`; a das outras telas do
financeiro, em `docs/financeiro/varredura-financeiro.md`.

## Celular nas telas de gestão (regra do dono do produto, 12/12)

Vale a partir de 12/12 e passa por cima do que este documento e os outros da pasta disserem antes.

- **Telas de gestão** são as do escritório, com todo o financeiro. Nelas:
  - **Não se desenha mais versão de celular.** Nada de layout específico para celular: sem cartões novos, sem
    menu próprio de celular, sem ajuste fino para 390.
  - **Basta não quebrar no celular:** sem rolagem lateral da página e sem botão inacessível (todo botão aparece e
    dá para tocar). Se uma tela nova quebrar, conserta-se só isso, do jeito mais simples.
  - **O que já existe de celular fica como está.** Não se apaga nem se refaz, e não se gasta mais tempo nele,
    salvo para consertar defeito (erro no console, tela que quebra).
- **Prints só em 1366.** Nada de print em 390 nas telas de gestão. Os scripts `docs/financeiro/paridade-prints.mjs`
  e `docs/financeiro/detalhe-prints.mjs` já ignoram o 390 que ainda estiver em `larguras`.
- **O que vai para o cliente continua legível no celular:** os links enviados a ele (boleto, recibo, cobrança). Isso
  não muda: confere-se no celular como antes.
- Os PRs abertos antes da regra (#759, #760 e #762) já têm prints em 390; ficam como estão.

## Situação dos PRs

Todos no master: #742 (detalhe do pagar), #743 (desconto e multa no pagamento; o SQL
`2027-05-28_pagamento_multa_desconto.sql` já está em produção), #744 (Editar empilhado no pagar), #745 (máscara de
moeda no Editar do receber), #747 (a despesa abre o painel no Extrato e na Competência), #748 (varredura do Fluxo e
do Extrato) e #749 (as seis Ações em lote do CA no Extrato). Na terceira sessão (12/12), #755 (a página
Relatórios financeiros, item 15) também entrou, e depois #756 (Importar ▾ por planilha, item 3), #759 (os 12 Mais
filtros e o Renegociar no lote do receber, item 12), #762 (Extrato, Mais filtros Baixa, Valor em aberto e Valor
pago/recebido, item 1, parte 1), #763 (a regra do celular nas telas de gestão), #766 (o pagar com "Data do
lançamento" pela competência e o filtro "Data de cadastro", item 13) e #760 (o erro de hidratação do cartão da
Competência, item 9).

Depois, #765 (os 6 Mais filtros e as 3 colunas do Extrato que olham a conta da linha, itens 1, parte 2, e 2) também
entrou. Na quarta rodada (12/12, prints do CA de 11/12 e as decisões do Edione), um PR por assunto, cada um da
master; cada um mexe nesta passagem e, ao juntar, ficam os dois lados.

Nesta rodada, #771 (o Relatórios ▾ da Competência e do pagar) já entrou. Abertos para revisar e juntar (nenhum tem
SQL):
- #773: o Editar no lote, "Forma de recebimento" e "Valor da parcela".
- #775: Esc e "Descartar edições?" no lançamento.
- O PR desta passagem (só documentação).

Os três saem da master e não mexem nos mesmos arquivos.

**Quinta rodada (11/12, pedido do Edione), um PR por item, cada um da master:**
- #777: a importação de despesas por planilha (Importar ▾ › "Por planilha manualmente"), item 4.
- #780: o Editar sobre o detalhe pergunta "Descartar edições?" no Esc, X e Voltar (item 3, "Falta").
- #783: o Vencimento original, item 6. **Tem SQL:** `prisma/sql/2027-06-01_vencimento_original.sql`, rodar antes do
  merge.
- O PR do Mensal igual ao CA (item 5).

**Sexta rodada (11/12, pedido do Edione: o bug primeiro, um PR por item, cada um da master):**
- #788 (no master): o "Saldo em aberto R$ 0,00" no Editar de uma receita A vencer **não era bug**. A conta do print
  (CR-946, Polar) foi recebida às 17:06, e o print é das 18:20; a linha que aparecia atrás do Editar era outra
  conta. As A vencer abrem o Editar com o saldo cheio (conferido no app: 2.250, 3.280, 4.850, 5.940). O PR deixa o
  teste que faltava (`detalhe-lancamento-ui`, "Editar lançamento empilhado"): a vencer mostra o saldo cheio, a
  recebida em parte mostra o que falta, e a recebida mostra 0,00.
- #789 (no master): os cards do Extrato seguem a busca e os Mais filtros. `totaisDoFiltro` (`extrato.ts`) soma as
  linhas que passam no filtro, sem o card escolhido (o card não zera os outros). Era a anotação do item 6.
- #791 (no master): a **DRE** (`/financeiro/relatorios/dre`), item 7. Ela é calculada pela competência. A seção vem
  do código do grupo da categoria no plano (3.01 → receita bruta, 4.01 → deduções, 4.02 → custos, 4.03 a 4.09 →
  operacionais, 3.02 e 4.10 → financeiras, outros → outras; 5.x fica fora do resultado). Tem ano, centro de custo,
  análise vertical e horizontal, Exportar e Expandir/Recolher. O motor (`dre.ts`, `dre-server.ts`) já aceita a
  base "caixa".
- #793 (no master): a **Análise de inadimplentes** (`/financeiro/relatorios/inadimplentes`), item 7.
  - Entra o que o card "Vencidos" conta, pelo saldo. O total bate com o card.
  - Tem as faixas de atraso (filtram), a busca, a tabela por cliente que abre as contas, os links (as vencidas do
    cliente e o detalhe da conta) e o Exportar.
  - É a primeira do Relatórios ▾ do receber, como no CA.
  - O banco dos prints ganhou 6 vencidas fictícias (CR-INAD-*) para o print.
- #794 (no master): **Manutenções de contratos** no grupo novo **Serviços** (depois dos grupos do CA), item 7. Aberta pela
  página, leva `?voltar=relatorios` e a seta volta para Relatórios.
- #795 (no master): **Cumprimento de prazos** no grupo Serviços, item 7.
  - A tela fica em /ordens, então o catálogo ganhou o `entrar` (a porta do middleware): só aparece para quem também
    entra nas OS.
  - O `voltar` é navegação em toda lista: não vai para os filtros lembrados, e o "Limpar filtros" o mantém.
  - #794 e #795 criam o mesmo grupo; no merge do #795 ficaram os dois (Manutenções primeiro), e o grupo só some
    sem os módulos Contratos e Relatórios.
- #798 (no master): a **Visão de caixa** (`/financeiro/relatorios/visao-de-caixa`), item 7. É a tela da DRE com `base="caixa"`.
  Entram as linhas realizadas do extrato, no mês do dinheiro, sem transferência e sem saldo inicial. O grupo fica
  depois do Fluxo de caixa. O teste no PostgreSQL confere que o total e o resultado de cada mês batem com o Fluxo
  mensal realizado.
- #799 (no master): a **varredura de cliques do resto do financeiro**, item 4 do pedido: **nenhum botão morto** em 194
  controles e 169 itens de menu de nove telas, em `docs/financeiro/varredura-financeiro.md`. Cada "nada" do script
  foi conferido à mão: ou o efeito é na própria tela, ou o item está desabilitado com o motivo, ou é o Imprimir do
  navegador. Conferir ao vivo no CA: os itens que o Frivo deixa cinza (Emitir recibo antes do recebimento, Excluir
  conta recebida) somem do menu de lá ou também ficam desabilitados?

**Para quem continuar:**
- **Regra do Edione (11/12):** um relatório novo só começa depois que o anterior estiver na master (os relatórios
  brigam no mesmo catálogo). Quando um PR do catálogo entra, junte a master no próximo da fila, um por vez, na ordem
  em que ele publica. Os cinco do item 7 já entraram; a fila está vazia.
- Os PRs do item 7 mexem no mesmo catálogo (`relatorios.ts`), no mesmo teste (`relatorios-pagina`, a contagem do
  administrador, mais 1 por relatório que entra) e na mesma tabela da doc. Ao juntar a master, fique com os dois
  lados. Com os cinco no master, a contagem do administrador é 13.
- Com os cinco relatórios do item 7 e a varredura, a sexta rodada fecha o pedido. O que sobra contra o CA está em
  "O que falta contra o Conta Azul", abaixo.

**Sétima rodada (11/12, pedido do Edione: depois do #795, um PR por item, da master; a passagem só no fim):**
- #801: **Nova receita e Nova despesa no desenho do CA** (prints a11 e a12 de 11/12, fora do repositório).
  - A primeira linha junta contraparte, Data de competência, Descrição e Valor. O Pedido de compra fica logo abaixo
    do fornecedor.
  - A chave "Habilitar rateio" abre a segunda linha, antes de Categoria, Centro de custo e Código de referência.
  - "Repetir lançamento?" fica no alto do cartão da Condição de pagamento.
  - Parcelamento (À vista, 1x, 2x…), Condição de pagamento, as abas e o rodapé já batiam.
  - Conferir ao vivo: o conteúdo do Salvar ▾ do CA (o a11 e o a12 não o mostram aberto). Hoje ele tem Salvar e
    clonar e Salvar e nova em branco.
  - Prints: `antes-`/`depois-nova-despesa`, `nova-despesa-condicao` e `nova-receita`, só em 1366.
- **Despesa de campo (decisão do dono do produto, 12/12), antes do resto da fila:** #803 (a aprovação gera a conta
  já paga), #804 (reembolso "Reembolso – OS nº"), #805 ("Quem pagou" no app e na OS), #806 (o comprovante na conta
  do reembolso), #807 (desaprovar estorna a conta) e #808 (o escritório exclui a despesa e a conta é estornada).
  Todos na master. A regra, as contas e o desfazer estão em `docs/despesa-campo-paga-pela-empresa.md`.
  - SQL desta leva: só o `prisma/sql/2027-06-02_despesa_campo_paga_pela_empresa.sql` (do #803). Os outros não têm SQL.
- **O que sobra da fila:**
  1. A Relação de contas a receber/pagar em PDF e o Imprimir (itens 12 e 13). Sem os prints do CA, a referência é a
     central de ajuda do CA (ajuda.contaazul.com, liberada na rede do ambiente em 12/12):
     - "Relatórios: como exportar relatórios?" (artigo 37572222269325): o PDF (Exportar › Imprimir) traz no cabeçalho
       **a logo, a razão social, o título, o período e os filtros**; data, hora e paginação vêm do rodapé. ✅ Feito no PR
       do cabeçalho da Relação: a logo da empresa (PNG ou JPG) à esquerda do título e a razão social (`nome`) no lugar
       do nome fantasia. O resto do cabeçalho (título, período, filtros, "Gerado em", "Página N de M") já batia.
     - "Relatórios financeiros: quais são e como funcionam?" (artigo 27092209971469): no CA, a "Relação de contas a
       receber/pagar" é **um relatório só**, das duas listas, com os valores a vencer, vencidos, em aberto, baixados e
       perda, por competência, vencimento ou baixa (Relatórios › Padrão › Análise financeira). As colunas e o desenho
       dele não estão na ajuda.
     - **Ainda por conferir no print do CA:** as colunas e o agrupamento da Relação (e se o Frivo junta as duas listas
       num relatório só), e o que o botão Imprimir da lista imprime. Hoje o Imprimir é a lista da tela
       (`window.print()`).
  2. ✅ O resto dos itens 12 e 13 já estava na master: a coluna Forma de recebimento, a ordenação por coluna e o
     Editar no lote do receber e do pagar (#773), a Nova despesa (#775; o "Nova despesa ▾" continua botão direto
     enquanto a IA não entra) e o Importar por planilha do pagar (próximo passo 4, abaixo). A nota antiga desta
     seção estava atrasada.
  3. ✅ #810 (cabeçalho da Relação em PDF: logo e razão social) e o PR do Importar com o modelo do CA (item 12,
     abaixo), os dois conferidos na central de ajuda do CA.
- **Relação de contas a receber/pagar como a do CA (prints r01 a r06 de 13/12, só referência, fora do repo):**
  - ✅ #843: um relatório só, em tabela dinâmica (Filtrar período por, o mês, Data › Descrição › Nome, as seis colunas,
    o pagar negativo, Total geral, o chip "A pagar ou a receber", Expandir/Recolher e tela cheia). Saíram os dois PDFs
    da página Relatórios.
  - ✅ PR do Exportar (Imprimir em PDF, CSV, XLS).
  - ✅ Os três que faltavam, um por PR (o #846 entrou antes do #845):
    1. ✅ #845: os Relatórios ▾ do Contas a receber, do Contas a pagar e da Competência abrem esta tela
       (`hrefRelacaoDaTela`: `lados=receber`, `lados=pagar`, `filtro=competencia&mes=`, no mês em que começa o
       período da tela de origem). Saíram as rotas `/api/contas-receber/relatorios/relacao` e
       `/api/contas-pagar/relatorios/relacao`, com o PDF e o modelo delas, e o "Qual relação?" da Competência.
       O filtro em texto do Imprimir da lista ficou;
    2. ✅ #846: os chips Origem do lançamento, Categoria e Centro de custo, com a mesma lista do chip dos lados
       (Selecionar tudo, Pesquisar, Cancelar, Aplicar). A origem segue a regra do Extrato, e a conta com rateio entra
       quando qualquer valor dela está marcado. Vão na URL (`origens=`, `categorias=`, `centros=`, `sem` para o
       vazio) e no Exportar;
    3. ✅ #847: a engrenagem de cada nível, com ordem de A a Z ou de Z a A e a lista dos
       valores do nível. Vai na URL (`ordemN=za`, `ocultarN=`) e no Exportar. O nível com filtro ou Z a A mantém o
       título e a engrenagem mesmo sem linha aberta nele, para poder desfazer.
  - **Regra do Edione (13/12): PR sempre com base na master, nunca em outra branch.** Quando um PR depende de
    outro, espera o primeiro entrar e sai da master atualizada; se dois mexem no mesmo trecho, quem entra depois
    junta a master e resolve.
  - Diferença aceita: a conta com rateio entra inteira (o valor não é dividido pelo rateio), como já estava em
    `relatorios.md`.
  - Suíte local: o Postgres do ambiente precisa de `max_locks_per_transaction` alto (1024) para a suíte inteira em
    paralelo. Com o padrão, cerca de 96 arquivos `-pg` falham por "out of shared memory", sem relação com o código.
  - O menu de lote do receber já estava fechado (Alterar conta, Editar, Excluir: confirmado pelo Edione em 13/12).
  - Tudo em `docs/financeiro/relatorios.md`, seção "Relação de contas a receber/pagar".
- **A sessão parou aqui (13/12), depois dos três PRs da Relação (#845, #846, #847).** A Relação de contas não tem
  item pendente da lista de 13/12.
- Parada anterior (13/12, limite de contexto), depois do PR do Exportar.
- **Parada anterior (12/12, limite de contexto).** O que segue nos itens 12 e 13 depende de print do CA (a
  ajuda não mostra): as colunas e o agrupamento da Relação, o que o Imprimir da lista imprime, e o fim do menu de
  lote depois de "Alterar conta" no receber (o print de 11/12 mostrou Editar e Excluir, já feitos no #773). Para
  consultar a ajuda do CA: `https://ajuda.contaazul.com/api/v2/help_center/articles/search.json?query=...&locale=pt-br`
  (o host está liberado na rede do ambiente frivo). O teste `fotos-fora-do-banco-ia-pg` é instável e conhecido
  (decisão do Edione, 12/12: sem PR por enquanto).
- Os prints do CA desta sessão (a01 a d03) estão só nesta conversa, fora do repositório: o a11 e o a12 são a Nova
  despesa (o formulário e o Parcelamento aberto).

**Prints do CA de 11/12 (referência, não entram no repo) e o que decidiram:**
- Item 5: o Extrato do CA só mostra Pago, Recebido, Transferido e Em Aberto (e não havia linha agendada em
  dezembro): **fica "Em aberto"**.
- Item 6: a Análise por categorias não abriu no CA (abre em outra janela): **fica o rascunho**.
- Item 7: o "Acessar relatório avançado ▾" só existe no Diário e só tem "Análise por categorias" (como o Frivo). O
  **Mensal do CA** tem: Diário|Mensal, o ano, "Filtrar por conta", "Previsto e Realizado" ▾, o botão "Filtrar
  relatório", Exportar, o gráfico (barras de recebimentos e pagamentos previstos e realizados, linhas de saldo
  previsto e realizado) e "Expandir/Recolher" numa tabela por categoria com Previsto e Realizado em cada mês
  (linhas: Saldo do mês anterior, Total de recebimentos com os grupos 3.01…, Saldo inicial, Total de pagamentos com
  os grupos 4.01…). **Igualar o Mensal a isso** (a diferença aceita do item 8 sobre "Filtrar relatório" cai).
- Item 10: o Relatórios ▾ da Competência tem "Relação de contas a receber/pagar" e "Relatórios financeiros".
- Item 12 (receber): o lote termina em Alterar conta, **Editar** e Excluir (antes: Download de cobrança,
  Renegociar, Definir como recebido, Definir como em aberto, Alterar vencimento e/ou previsão, Alterar valor). As
  colunas terminam em Situação e **Forma de recebimento**.
- Item 13 (pagar): Relatórios ▾ = "Gráfico de despesas por categoria", "Relação de contas a receber/pagar",
  "Relatórios financeiros". Importar ▾ = "Com ajuda da IA" e "Por planilha manualmente". Mais filtros, nesta
  ordem: Fornecedor, Categoria, Centro de custo, Data do lançamento, Forma de pagamento, Origem do lançamento,
  Previsão de pagamento, Pagamento, Recorrência, Situação, Situação do agendamento, Vinculado a boleto, Valor da
  parcela, Data de cadastro (o Frivo já está nessa ordem). Lote = Definir como pago, Definir como em aberto,
  Marcar como agendado, Desmarcar como agendado, Alterar vencimento e/ou previsão, Alterar valor, Alterar conta,
  **Editar**, Excluir. Colunas = Vencimento, Pagamento, Resumo, Total, A pagar, Situação e o + (igual). Nova
  despesa ▾ = "Preencher com a ajuda da IA" e "Preencher manualmente"; o formulário tem Parcelamento (À vista, 1x,
  2x…), e o Esc pergunta "Descartar edições?" ("Voltar à edição" / "Descartar edições").
- O "com ajuda da IA" (Importar e Nova despesa) **fica fora por enquanto**.

**Decisões do Edione (12/12), regra de igual ao CA:**
1. **Vencimento original entra**, com SQL aditivo em `prisma/sql` (`vencimento_original` no receber e no pagar,
   gravado na primeira alteração de vencimento). Ele aplica o SQL antes do merge.
2. **A página Relatórios ganha** a DRE, a Visão de caixa e a Análise de inadimplentes, calculadas dos registros
   reais, e os do operacional (Manutenções e Cumprimento de prazos). Personalizados e agendador ficam para a fase
   de melhorias. Os de Vendas, Compras e Estoque só onde o Frivo já tem os dados.

**Próximo passo, na ordem (um PR pequeno cada, da master):**
1. ✅ Relatórios ▾ da Competência e do pagar (itens 10 e 13; PR do Relatórios ▾).
2. ✅ Os acertos pequenos do receber e do pagar (PR #773): a coluna "Forma de recebimento" no receber, "Valor da
   parcela" sem "(de / até)" no pagar, e o **Editar** no lote dos dois. O Editar é o penúltimo, antes do Cancelar
   (o Excluir do CA): com 1 marcada, abre o Editar dela (`?painel=editar`); com 2 ou mais, fica apagado com
   "marque 1 conta". É a prop `onEditar` de `AcoesLote`, e não uma ação do servidor.
3. ✅ A Nova despesa (PR #775). O Parcelamento (À vista, 1x… 48x) já existia. O Esc na página é o Voltar, e a
   pergunta de sair com alteração passou a "Descartar edições?" (`TEXTO_DESCARTAR_EDICOES`, prop `texto` do
   `ProtegerSaida`) na Nova receita, na Nova despesa e no Editar despesa.
   - ✅ O Editar empilhado no detalhe (`?painel=editar`, receber e pagar): com alteração não salva, Esc, X e Voltar
     perguntam "Descartar edições?" ("Você perderá todas as edições feitas.", "Voltar à edição" / "Descartar
     edições", as palavras do CA); sem alteração, fecham direto. É o `useDescartarEdicoes`
     (`components/financeiro/detalhe/use-descartar-edicoes.ts`), que devolve o `sair` no lugar do `onFechar` do
     painel e do `onVoltar` do formulário. Conta o que é digitado ou mudado no formulário (como o `ProtegerSaida`);
     no receber, também o estado do formulário (cliente escolhido por clique, rateio). O voltar do navegador
     continua fechando sem perguntar.
   - O "Nova despesa ▾" continua botão direto enquanto a IA não entra (o menu teria um item só).
4. ✅ Importar ▾ do pagar › "Por planilha manualmente" (PR da importação de despesas, sem SQL). O molde foi a de
   receitas:
   - Regras puras em `lib/importacao/despesas.ts`: a chave por fornecedor (opcional; sem ele, "-"), código e
     vencimento, ou descrição, vencimento e valor; o fornecedor da linha pelo CNPJ/CPF **ou pelo nome** de um
     fornecedor ativo; os motivos do desfazer (pagamento de fora, agendado, boleto informado, cancelada).
   - Servidor em `lib/importacao/despesas-server.ts`. Grava pelo caminho da Nova despesa: `criarDespesa` em
     `lib/financeiro/nova-despesa-server.ts`, cujos campos (`dadosDaNovaDespesa`) a rota `POST /api/contas-pagar`
     passou a usar. Com `data_do_pagamento`, paga pelo valor inteiro com `registrarPagamentoPagar` (o "Informar
     pagamento").
   - Desfazer: estorna o pagamento da própria planilha e **cancela** a despesa, com o motivo e o evento CANCELADA. É
     o Excluir do pagar; a conta a pagar não tem `excluidaEm`.
   - Página: `/financeiro/contas-pagar/importar`, com a permissão da Nova despesa (Financeiro › Fluxo de caixa).
   - O Importar ▾ do pagar tem "Por planilha manualmente" e "Nota de compra (XML)". O "Com ajuda da IA" fica fora.
   - Testes: `importar-despesas.test.ts` e `importar-despesas-pg.test.ts`.
   - Prints: `antes-`/`depois-pagar-importar-1366.png`, `depois-pagar-importar-pagina-1366.png` e
     `depois-pagar-importar-previa-1366.png`.
5. ✅ O Fluxo de caixa mensal igual ao do CA (item 7).
   - A barra é a do CA (d02): Diário|Mensal, o ano, "Filtrar por conta", "Previsto e Realizado" ▾, **"Filtrar
     relatório"** e Exportar. Ano, conta e o Mostrar ficam escolhidos e só valem no "Filtrar relatório".
   - A tabela é a do CA (d03): Total de recebimentos › os grupos do plano (3.01…, em ordem de código, com a soma) › as
     categorias, e o mesmo para os pagamentos (4.01…). `gruposDoMensal` e `parDoGrupo` ficam em `fluxo-mensal.ts`, e o
     Expandir tudo abre os grupos também. A categoria sem grupo (as "A classificar") vai para "Sem grupo", no fim. Se
     nenhuma categoria daquele lado tem grupo, as categorias aparecem direto. O Exportar (CSV) segue a mesma árvore.
   - Nos prints, as 6 categorias da empresa fictícia foram classificadas no plano padrão (banco local), para os
     grupos aparecerem.
6. ✅ O Vencimento original (decisão 1). **SQL: `prisma/sql/2027-06-01_vencimento_original.sql`** (só ADD COLUMN
   `vencimento_original` DATE em `contas_receber` e `contas_pagar`; rodar antes do merge).
   - Grava o vencimento de antes da PRIMEIRA troca (`vencimentoOriginalAoTrocar`, `lib/financeiro/vencimento-original.ts`).
     Vale para o Editar e o lápis do receber e do pagar (rotas PUT), o lote "Alterar vencimento", o "Alterar vencimento"
     do boleto (`boleto-server`) e o "esta e as próximas" da despesa recorrente. As trocas seguintes não mexem nele.
   - A renegociação cria contas novas (as antigas ficam canceladas): não é troca de vencimento. As contas de medição e
     de contrato, que o sistema ajusta sozinho (`financeiro-server`), também não contam.
   - O filtro é o 16º Mais filtros do Extrato (`vencOrigDe`/`vencOrigAte`, em `lancamentoPassa`). A conta que nunca
     mudou vale pelo próprio vencimento.
   - Para a varredura: os cards do Extrato eram os totais do período e não acompanhavam nenhum dos Mais filtros.
     **Feito na sexta rodada (#789):** agora seguem a busca e os Mais filtros.
   - Os Mais filtros do pagar já estavam na ordem do CA, com "Situação do agendamento" e "Vinculado a boleto", e com
     teste (`lista-pagar-pg`, `relatorios-pagar-pg`). Não precisaram de PR.
7. Os relatórios da decisão 2, um PR cada: DRE, Visão de caixa, Análise de inadimplentes, Manutenções e
   Cumprimento de prazos (catálogo em `lib/financeiro/relatorios.ts`, lista em `relatorios.md`). **Sexta rodada:**
   ✅ Os cinco no master: #791 (DRE), #793 (Inadimplentes), #798 (Visão de caixa), #794 (Manutenções) e #795
   (Cumprimento de prazos).

## O que falta contra o Conta Azul

Uma linha por item: o que fazer e onde fica no código. "Conferir" pede o CA aberto (ou print); o resto é código.

### Extrato

1. ✅ **Mais filtros: os 16 do CA** (o Vencimento original entrou com a decisão 1; "Próximo passo" 6; antes
   era diferença aceita, porque o Frivo não guardava o vencimento de antes de uma alteração).
   - Parte 1 (#762): **Baixa** (`baixaDe`/`baixaAte`: só as realizadas, pelo dia), **Valor em aberto**
     (`abertoMin`/`abertoMax`: só as em aberto) e **Valor pago/recebido** (`pagoMin`/`pagoMax`: só as realizadas). A
     transferência fica de fora dos três (`PARAMS_FAIXA_EXTRATO`).
   - Parte 2 (PR dos filtros do lançamento): **Data de cadastro** (`cadDe`/`cadAte`, o dia de Brasília do
     `criadoEm`), **Forma de pagamento** (`forma`), **Origem do lançamento** (`origem`: as 7 do receber e as 7 do
     pagar, sem repetir "Lançamento manual" e "Repetição", 12 ao todo), **Previsão de pagamento/recebimento**
     (`prevDe`/`prevAte`: só as contas com previsão gravada), **Recorrência** (`recorrencia` SIM/NAO) e **Situação do
     agendamento** (`agendamento` AGENDADO/NAO_AGENDADO: Agendado é só a despesa em aberto marcada; o pagamento feito
     não é mais agendamento). Os mesmos nomes de parâmetro das listas do receber e do pagar
     (`PARAMS_LANCAMENTO_EXTRATO`).
   - Como o dado chega: `lib/financeiro/extrato-lancamento-server.ts` (`marcarDadosDoLancamento`) busca à parte,
     só da empresa, as contas das linhas e preenche `LinhaExtrato.lancamento`. A origem é a das listas
     (`origemFiltroDaConta` e `origemPagarDaConta`). O realizado do Fluxo e o saldo das contas não mudam: com um
     desses filtros o extrato marca todas as linhas antes de filtrar; sem eles, a página marca só as da página
     (as colunas).
2. ✅ **Colunas: as 14 do CA**, na ordem dele. Origem do lançamento, Recorrência ("Sim"/"Não") e Forma de pagamento
   entraram desmarcadas no menu "Colunas" (PR dos filtros do lançamento).
3. ✅ **Importar ▾** (PR do Importar). O print do CA (11/12) mostrou "Com ajuda da IA" e "Por planilha
   manualmente", e não OFX. Feito o "Por planilha manualmente" no Extrato (depois do Imprimir) e na Competência
   (entre Relatórios e Exportar): leva à importação de receitas (`hrefImportarReceitas` em
   `lib/importacao/receitas.ts`), que volta para a tela de origem (`?de=`).
   - **Para o Edione decidir:** a importação de despesas por planilha (o Frivo só importa receitas) e o "Com ajuda
     da IA". Detalhe em `varredura-fluxo-extrato.md`, Diferenças.
4. ✅ **Relatórios ▾ › "Relatórios financeiros"**: feito no PR da página Relatórios (`docs/financeiro/relatorios.md`),
   no Extrato, na Competência, no Contas a receber e no Contas a pagar.
5. ✅ **A linha agendada continua "Em aberto"** (no Contas a pagar ela mostra "Agendado"). Conferido no CA (11/12):
   o Extrato dele só mostra Pago, Recebido, Transferido e Em Aberto. Fica assim.

### Fluxo de caixa

6. **Análise por categorias foi feita pelo rascunho.** No CA ela não abriu na aba (abre em outra janela): fica o
   rascunho (decisão de 12/12). Ela também é o destino do "Gráfico de despesas por categoria" do pagar (o período da
   lista, pelo previsto, aberta em `#despesas`).
   - Onde: `components/financeiro/analise-categorias-view.tsx`, `lib/financeiro/analise-categorias.ts` e
     `app/(dashboard)/financeiro/fluxo-caixa/categorias/page.tsx`.
7. ✅ **O Mensal igual ao do CA** ("Próximo passo" 5). O "Acessar relatório avançado ▾" fica só no Diário, como no
   CA.
   - Onde: a vista mensal do Fluxo (`app/(dashboard)/financeiro/fluxo-caixa/page.tsx`, `?visao=mensal`) e
     `lib/financeiro/fluxo-mensal.ts`.
8. **Diferença aceita, sem fazer nada:** o Diário não tem "Gerar relatório", porque o Frivo calcula na hora
   (`varredura-fluxo-extrato.md`, Diferenças). O "Filtrar relatório" do Mensal já entrou (item 7).

### Competência

9. ✅ **Erro de hidratação do React no cartão do celular.** Não era data nem fuso: era um `<a>` dentro de outro
   `<a>`. O cartão inteiro era um link (abre o lançamento), e o link da origem (contrato, OS…), que vem no
   `extra` do `ResumoLancamento`, ficava dentro dele. O HTML não permite isso, então o navegador desmontava o
   aninhamento e o React acusava a diferença.
   - Feito: o link do cartão agora cobre o cartão por baixo do conteúdo (`data-abrir-cartao`), e não fica mais em
     volta dele. O conteúdo deixa o toque passar; só o link da origem, a caixa de marcar e o ⋮ pegam o toque. A
     aparência não muda (prints `competencia-cartao`).
   - Conferido em 390, na demonstração: o console fica sem erro; o toque no cartão abre o painel; o toque na
     origem leva ao contrato; a caixa marca sem abrir o painel; o ⋮ abre o menu.
   - O Extrato, o Contas a receber e o Contas a pagar no celular já estavam sem erro no console: os cartões do
     Extrato não levam o link da origem. Se a origem entrar neles (item 2), usar o mesmo desenho.
   - Onde: `components/financeiro/competencia-view.tsx` (os `cartoes`).
10. ✅ **Relatórios ▾ como o do CA** (PR do Relatórios ▾): "Relação de contas a receber/pagar" e "Relatórios
    financeiros"; saiu o "Fluxo de caixa mensal". A relação abre a pergunta "Qual relação?" (Contas a receber ou a
    pagar) e baixa o PDF das contas com data do lançamento no período da tela (`hrefRelacaoDaCompetencia`:
    `periodo=todos&lancDe=&lancAte=`). Os outros filtros da Competência não passam (as listas os chamam de outro
    jeito). Prints: `antes-`/`depois-competencia-relatorios-1366.png` e `antes-`/`depois-competencia-relacao-1366.png`.
    - Onde: `components/financeiro/competencia-view.tsx` e `lib/financeiro/relatorios.ts`.
11. **Diferença aceita (decisão 3 da paridade):** não há editar em lote na Competência, só Excluir.

### Contas a receber

12. **Ainda por conferir no CA** (marcadas "conferir ao vivo" na varredura, `detalhe-do-lancamento.md`, tabela de
    diferenças): as colunas e a ordenação da lista, os campos e o parcelamento da Nova receita, a Relação de
    contas a receber (PDF), o Importar por planilha e o Imprimir.
    - ✅ **Mais filtros** (os 12 do CA, nomes e ordem) e **Ações em lote** (Renegociar em 2º, "Alterar vencimento
      e/ou previsão"), pelos prints do CA de 11/12. Detalhes e a tabela dos cliques em `detalhe-do-lancamento.md`,
      seção "Mais filtros e Ações em lote do receber". O fim do menu de lote do CA ficou fora do print: conferir o
      que vem depois de "Alterar conta".
    - "Data do lançamento" (`lancDe`) agora é a competência (ou o vencimento); a data de criação virou "Data de
      cadastro" (`cadDe`).
    - ✅ **Importar por planilha, com o modelo do CA** (receber e pagar; referência: ajuda.contaazul.com, "Lançamentos
      financeiros: como preencher a planilha modelo?", 45671579196685). A planilha baixada do CA entra sem renomear
      colunas: "Data de Pagamento" e "CNPJ/CPF Cliente/Fornecedor" viraram apelidos (as outras já casavam); nas
      despesas, o sinal de menos da saída ("-154,00") é aceito e some; nas receitas, a linha negativa é recusada
      ("importe essa linha nas despesas"); e, como no CA, a data de pagamento ou recebimento **não pode ser futura**.
      A coluna "Cliente/Fornecedor" (o nome) do CA fica de fora: o Frivo acha o cliente e o fornecedor pelo CNPJ/CPF
      (no pagar, o nome só vale na coluna `fornecedor` do modelo do Frivo). Diferenças que ficam: o CA cadastra na
      hora a categoria, o centro e a pessoa que não existem; o Frivo pede o cadastro antes. Testes:
      `importar-receitas` e `importar-despesas` ("a planilha modelo do Conta Azul").
    - Fazer: comparar com prints do CA e igualar o que divergir.
    - Onde: `components/financeiro/contas-receber-view.tsx` (lista, filtros, Relatórios, Importar),
      `lib/financeiro/acoes-lote.ts` (`ACOES_DA_LISTA`, a ordem do lote) e `components/financeiro/acoes-lote.tsx`.

### Contas a pagar

13. **As mesmas conferências do receber** (lista, Mais filtros, Nova despesa, Ações em lote, Relação de contas a
    pagar, Importar, Imprimir). O lote do pagar já segue a ordem do print de 10/12 (P7).
    - ✅ Mais filtros do pagar, como no receber: "Data do lançamento" (`lancDe`/`lancAte`) é a competência (sem
      ela, o vencimento) e a data de criação virou **Data de cadastro** (`cadDe`/`cadAte`), no fim da lista (PR do
      item 13; `lib/listas/filtros.ts`, o `where` do pagar, e o texto da Relação em `lib/financeiro/relacao-pagar.ts`).
      Ao vivo: dezembro pelo lançamento dá 7 das 27 despesas (antes, as 27, todas cadastradas em dezembro).
      Prints (só 1366): `antes-`/`depois-pagar-filtros-1366.png` e `antes-`/`depois-pagar-lancamento-1366.png`.
      - Conferido no print do CA (11/12): os 14 nomes e a ordem batem; só o rótulo "Valor da parcela (de / até)"
        perde o "(de / até)" (próximo passo 2).
    - ✅ **Relatórios ▾** (PR do Relatórios ▾): "Gráfico de despesas por categoria" (a Análise por categorias no
      período da lista, pelo previsto, aberta nas despesas; só com o fluxo de caixa, como a página pede),
      "Relação de contas a receber/pagar" (o mesmo PDF de antes, com o nome do CA; no receber também) e
      "Relatórios financeiros". Ao vivo: dezembro dá R$ 20.700,00 nas despesas previstas, o mesmo total do
      período da lista. Prints: `antes-`/`depois-pagar-relatorios-1366.png`.
    - O resto do print (lote com Editar, Nova despesa, Importar por planilha): próximos passos 2 a 4.
    - Onde: `components/financeiro/contas-pagar-view.tsx`, `lib/financeiro/acoes-lote.ts` e
      `components/financeiro/acoes-lote.tsx`.

### Detalhe do lançamento (receber e pagar)

14. **Nada de código aberto.** O que difere do CA ficou como decisão, com o motivo em `detalhe-do-lancamento.md`
    (Decisões e Diferenças):
    - "Tipo de receita = Venda": o Frivo não tem venda;
    - "Editar recebimento" é estornar e informar de novo;
    - "Enviar cobrança" é aviso de pendência;
    - o lançamento parcelado não se edita inteiro;
    - "Desfazer conciliação" é "Estornar";
    - o "Visualizar lançamento" da parcela do pagar não existe;
    - não há DDA.

    Se alguma decisão mudar, o detalhe fica em `components/financeiro/detalhe/` (`detalhe-conta-receber.tsx`,
    `detalhe-conta-pagar.tsx`) e as ações em `components/financeiro/conta-receber-acoes.tsx` e
    `conta-pagar-acoes.tsx`.

### Página "Relatórios financeiros"

15. ✅ **Feita** (PR da página Relatórios): `/financeiro/relatorios`, no desenho do CA (abas Favoritos e Padrão,
    grupos que abrem e fecham, estrela), só com os 8 relatórios que o Frivo tem e abrem de verdade. Tudo em
    `docs/financeiro/relatorios.md`, com a tabela dos cliques.
    - **Decidido (12/12, decisão 2 acima):** entram a DRE, a Visão de caixa, a Análise de inadimplentes e os do
      operacional (Manutenções e Cumprimento de prazos), dos registros reais; personalizados e agendador ficam
      para depois; Vendas, Compras e Estoque só onde o Frivo já tem os dados (próximo passo 7).
    - **Onde:** a página em `app/(dashboard)/financeiro/relatorios/page.tsx`; a tela em
      `components/financeiro/relatorios-view.tsx`; o catálogo (relatório novo entra aqui) em
      `lib/financeiro/relatorios.ts`.

## Decisões desta sessão

- **Despesa no Extrato e na Competência:** vai em `?despesa=ID` (`PARAM_DESPESA`), e a receita continua em
  `?conta=ID`. Nessas telas, o id sozinho não diz a lista. O `painel` de cima é o mesmo.
- **Ações › Editar lançamento** (Extrato e Competência, receita e despesa): abre o detalhe e, por cima, o Editar.
  Voltar cai no detalhe. Quando a conta não se edita (a despesa paga), o Editar mostra o motivo.
- **Editar do pagar:** usa o mesmo formulário da página (`EditarDespesa` no modo `noPainel`), e não um formulário novo.
- **Máscara de moeda:** todo campo de dinheiro usa `InputDinheiro`. O #745 trocou os três que restavam em
  `conta-receber-acoes.tsx`.
- **"Só mês" da BarraPeriodo:** o rótulo é texto, e não botão, porque o menu de atalhos não existe nesse modo.
- **Ações em lote do Extrato (#749):**
  - são as seis do CA, na ordem dele;
  - o agendado usa o lote do Contas a pagar;
  - ao quitar sem conta escolhida, o lançamento sem conta aparece de fora já no resumo (pergunta 7);
  - o "Pagar pelo CA de Bolso" não entra.

## Como conferir (servidor local)

- **Banco e login:**
  - banco `frivo_prints` (usuário frivo/frivo), com o seed da demonstração e o SQL do #743 aplicado;
  - login marina@polarclima.exemplo / demo-prints-polar;
  - se o PostgreSQL estiver parado: `service postgresql start`.
- **Servidor:** `NODE_OPTIONS=--max-old-space-size=3072 npx next dev -p 3300`. Pare o servidor antes da suíte inteira.
- **Prints (só 1366; ver "Celular nas telas de gestão"):**
  - `docs/financeiro/detalhe-prints.mjs`, para o detalhe;
  - `docs/financeiro/paridade-prints.mjs`, para a paridade (as telas estão no objeto `TELAS`; as últimas são
    `extrato-lote` e `extrato-lote-agendar`).
- **Varredura:** `node docs/financeiro/varredura-cliques.mjs <saida.json> diario,mensal,categorias,extrato`. As outras
  telas do financeiro são as chaves seguintes de `TELAS` (competencia, receber, pagar, relatorios …). Rode contra
  um build de produção (`next build` e `next start -p 3301`, com `E2E_BASE_URL=http://localhost:3301`): no
  servidor de desenvolvimento cada clique leva uns 70 s, e uma navegação lenta sai como "nada". Um "nada"
  no resultado pede conferência à mão. O script não percebe:
  - a caixa de marcar que espera o Aplicar;
  - a linha que abre no lugar;
  - a rota que ainda está compilando no servidor de desenvolvimento.
- **Testes com PostgreSQL:** um arquivo por vez, com `PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_prints`.
