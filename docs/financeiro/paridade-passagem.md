# Passagem: financeiro, paridade com o Conta Azul (11/12, fim da segunda sessão)

Esta sessão juntou as duas frentes: o "Detalhe do lançamento" (`docs/financeiro/detalhe-do-lancamento.md` e
`detalhe-do-lancamento-passagem.md`) e a paridade das demais telas (`docs/financeiro/paridade-demais-telas.md`).
A varredura do Fluxo e do Extrato está em `docs/financeiro/varredura-fluxo-extrato.md`.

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

Aberto na terceira sessão (12/12), sem SQL: #765, os 6 Mais filtros e as 3 colunas do Extrato que olham a conta da
linha (itens 1, parte 2, e 2). Ele mexe nesta passagem; ao juntar com a master, ficam os dois lados.

**Próximo passo.** O que dependia só de código está nos PRs acima. O resto pede print do CA ou decisão do Edione,
nesta ordem:
1. **Prints do CA** (conferir e igualar):
   - item 5: o Extrato do CA mostra "Agendado" na linha?
   - item 10: o Relatórios ▾ da Visão de competência;
   - item 6: a página da Análise por categorias;
   - item 7: o "Acessar relatório avançado ▾" no Mensal;
   - itens 12 e 13: o que falta conferir no receber e no pagar (os Mais filtros do pagar, o fim do menu de lote
     depois de "Alterar conta", colunas, Nova receita/despesa, Relação em PDF, Imprimir).
2. **Decisões do Edione:**
   - item 15: os relatórios que o CA tem e o Frivo não (lista em `relatorios.md`);
   - item 1: o Vencimento original (pede SQL aditivo).

## O que falta contra o Conta Azul

Uma linha por item: o que fazer e onde fica no código. "Conferir" pede o CA aberto (ou print); o resto é código.

### Extrato

1. ✅ **Mais filtros: 15 dos 16 do CA**, em ordem alfabética como os dele. Falta só o **Vencimento original**, que
   ficou como diferença aceita: o Frivo não guarda o vencimento de antes de uma alteração, e o filtro exigiria uma
   coluna nova e um histórico. Se o Edione quiser, é SQL aditivo (`vencimento_original` no receber e no pagar,
   gravado na primeira troca de vencimento), e o filtro entra em `lancamentoPassa`.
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
5. **A linha agendada continua "Em aberto"** (no Contas a pagar ela mostra "Agendado").
   - Conferir no CA se o Extrato dele mostra "Agendado". Se mostrar, a linha `ap-` usa `situacaoPagar` com o
     `agendadoEm`, como a lista do pagar.
   - Onde: `lib/financeiro/extrato.ts` (`linhasEmAberto`) e `lib/financeiro-status.ts` (`situacaoPagar`).

### Fluxo de caixa

6. **Análise por categorias foi feita pelo rascunho.** Não há print da página aberta no CA, só do menu que leva até
   ela.
   - Conferir: o print da página no CA, e então igualar colunas, totais e cliques.
   - Onde: `components/financeiro/analise-categorias-view.tsx`, `lib/financeiro/analise-categorias.ts` e
     `app/(dashboard)/financeiro/fluxo-caixa/categorias/page.tsx`.
7. **"Acessar relatório avançado ▾" só existe no Diário.**
   - Conferir: se o Mensal do CA também tem o menu. Se tiver, é o mesmo `MenuAcoes` no Mensal.
   - Onde: `components/financeiro/fluxo-diario-view.tsx` (o menu) e a vista mensal do Fluxo
     (`app/(dashboard)/financeiro/fluxo-caixa/page.tsx`, `?visao=mensal`).
8. **Diferenças aceitas, sem fazer nada:** o Diário não tem "Gerar relatório" e o Mensal não tem "Filtrar
   relatório", porque o Frivo calcula na hora (`varredura-fluxo-extrato.md`, Diferenças).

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
10. **Relatórios ▾:** ganhou o "Relatórios financeiros", igual ao do Extrato (PR da página Relatórios).
    - Conferir: o Relatórios ▾ da Visão de competência no CA. Se não tiver o item, tirar de
      `components/financeiro/competencia-view.tsx`.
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
      - Conferir no print do CA: os nomes e a ordem dos Mais filtros do pagar (o Frivo seguiu o receber).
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
    - **Para o Edione decidir:** a lista do que o CA tem e o Frivo não (DRE, Visão de caixa, Análise de
      inadimplentes, personalizados, agendador, os de Vendas, Compras e Estoque) está em `relatorios.md`, seção
      "O que o Conta Azul tem e o Frivo não". Também se entram os relatórios do operacional que o CA não tem
      (Relatório de manutenções e Cumprimento de prazos).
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
- **Varredura:** `node docs/financeiro/varredura-cliques.mjs <saida.json> diario,mensal,categorias,extrato`. Um "nada"
  no resultado pede conferência à mão. O script não percebe:
  - a caixa de marcar que espera o Aplicar;
  - a linha que abre no lugar;
  - a rota que ainda está compilando no servidor de desenvolvimento.
- **Testes com PostgreSQL:** um arquivo por vez, com `PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_prints`.
