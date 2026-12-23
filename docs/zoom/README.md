# Zoom do navegador e impressão do financeiro (22/12, pedido do Edione)

Pedido: o pessoal do escritório usa o zoom do navegador em 80, 90, 110 e 125% em telas de 1366 e 1920. Nas listas,
nos relatórios, na impressão e nos PDFs do financeiro, nada pode sair cortado nem rolar para o lado.

## Como foi medido

- `zoom-medir.mjs`: abre as 35 telas do financeiro (listas, cadastros e os 17 relatórios) com dados fictícios da
  demonstração. Cobre 1366 e 1920, os zooms de 80, 90, 110 e 125%, e o menu solto (64 px) e fixo (280 px): 560 casos.
  - O zoom é emulado como no navegador: a janela tem largura / zoom px de CSS e escala igual ao zoom.
  - Conta como falha:
    - a página rolar para o lado;
    - um elemento passar da borda;
    - uma tabela rolar dentro do cartão;
    - um rótulo com reticências (título de coluna, rótulo da faixa de resumo, botão, título da página, aba).
  - O texto de uma célula da lista pode ter reticências, como no Conta Azul.
  - O resultado está em `medidas/`.
- `impressao-medir.mjs`:
  - imprime Contas a receber e Contas a pagar em A4 deitado, no padrão e com todas as colunas ligadas;
  - imprime as folhas de Extrato, Competência e Fluxo de caixa em A4 em pé, e o recibo;
  - confere no próprio PDF (pdftotext) que todos os títulos de coluna e o texto da última coluna estão na folha;
  - baixa os PDFs do servidor de oito relatórios.

## Antes (master)

- **A página rolava 37 px para o lado:** Contas a receber a 125% em 1366 com o menu fixo. O Imprimir do topo
  passava da borda.
- **5 px para o lado em todos os zooms:** a faixa de resumo de Contas a receber, Contas a pagar, Extrato, Competência
  e Medições. A área de toque da ⓘ (26 px a mais) valia também no mouse.
- **4 px em todos os zooms:** Centros de custo. A coluna de ações tinha 96 px para três ícones de 32.
- **Listas que rolavam dentro do cartão a 110 e 125%:**

  | Lista            | Rolagem (px de CSS) |
  |------------------|---------------------|
  | Contas a receber | 1120 em 763 a 979   |
  | Contas a pagar   | 900 em 763          |
  | Contas financeiras | 1162 em 713 a 1078 |
  | Custo de pessoal | 1064 em 763 a 979   |

- **Relatórios:**
  - Baixas, Posição das contas, Relação, Contratos, Orçamentos, Vendas por cliente e por vendedor e DRE por centro de
    custo rolavam a 125% com o menu fixo, de 20 a 210 px; Baixas e Posição também com o menu solto.
  - Os quatro relatórios de 12 meses rolavam a partir de 90% (1366, menu fixo) e de 110% (1920, menu fixo):
    - DRE: 1533 px;
    - Visão de caixa: 1470 px;
    - Receitas e despesas por categoria: 1378 px;
    - Análise por centro de custo: 1332 px.
- **Impressão com todas as colunas:** a tabela ficava com a largura da tela e passava da folha.
  - Contas a receber: 427 px a mais.
  - Contas a pagar: 617 px a mais.
  - O Resumo do lançamento e a Previsão saíam fora do papel.
  - A coluna presa da tela ficava por cima das outras.

## O que mudou (componentes únicos, nada por tela)

- **TabelaPro encolhe antes de tirar coluna**:
  - Arquivos: `lib/listagem/caber.ts`, `largurasQueCabem` e `pisoDaColuna`.
  - Sem espaço, cada coluna cede o que tem acima do piso dela, na proporção do que tem para ceder, até a soma caber.
  - Piso de uma coluna de texto: o título em duas linhas, a palavra mais longa inteira, 96 px (uma data) e 55% da
    largura de desenho.
  - Piso de um valor: 112 px (cabe 1.234.567,89) e 70% da largura.
  - O título da coluna quebra em até duas linhas em vez de sair com reticências.
  - Só quando nem encolhendo cabe é que sai a coluna da ordem `saiSemEspaco`, e o menu Colunas mostra o que saiu:
    - Contas a receber: Forma, depois Recebimento.
    - Contas a pagar: Pagamento.
    - Contas financeiras: Tipo, depois Conciliações.
    - Competência: Origem.
    - Custo de pessoal: Custo-hora, Benefícios, Adicionais e Encargos.
  - Lista sem ordem declarada tem corte automático (`ordemDeSaida`), e a ordem declarada vem antes dele:
    - saem as colunas opcionais de texto, da direita para a esquerda, e as de valor por último;
    - nunca saem a fixa, a obrigatória, a sem título e a 1ª coluna de dados;
    - vale para toda lista da TabelaPro: no financeiro, Extrato, Histórico, Faturas, Faturamento de contratos, Fluxo
      diário e Notas.
    - Prova fora da matriz: a 150 e 175% em 1366 com o menu fixo, as 12 listas do financeiro cabem.
  - A escolha de colunas da pessoa continua valendo.
- **Topo de Contas a receber e Contas a pagar:** sem espaço, os botões descem para a linha de baixo. Antes empurravam
  a página ou cortavam o título.
- **Faixa de resumo:**
  - O rótulo quebra linha em vez de "Total do período (…".
  - A área de toque da ⓘ só cresce no dedo (`pointer: coarse`).
- **Ações dos cadastros:** a coluna tem 32 px por ícone, mais 16 de respiro.
- **Relatórios do financeiro** (`app/(dashboard)/financeiro/relatorios/layout.tsx` marca a página, regras em
  `app/globals.css`):
  - Abaixo de 1920 px de CSS:
    - menos respiro entre as colunas de valor;
    - o título da coluna quebra linha;
    - a descrição (1ª coluna) quebra linha com 11rem.
  - Mais apertado (até 1300 px com o menu solto, até 1560 px com o menu fixo):
    - respiro de 6 px;
    - a 1ª coluna com 8rem;
    - o texto da célula quebra linha.
  - Valores e datas nunca quebram.
- **Impressão das listas** (`@media print` em `app/globals.css`):
  - a tabela ocupa a largura da folha e se ajusta ao conteúdo;
  - o texto truncado e o título quebram linha;
  - a coluna presa vira coluna comum.

## Depois

- **Zoom:** 546 de 560 casos sem nada cortado, sem rolagem para o lado, sem rótulo com reticências e sem página de erro.
  A medida foi refeita depois de juntar a master, com o banco local sincronizado. Em nenhum caso a
  página rola para o lado. As listas cabem em todos os casos.
- **Impressão:** Contas a receber (12 colunas) e Contas a pagar (14 colunas) com todas as colunas na folha. Extrato,
  Competência, Fluxo de caixa e recibo sem mudança e sem corte.
- **PDFs do servidor:** sem mudança. Já saíam em A4 deitado, com a tabela larga continuada em blocos ("colunas 1 de 2"),
  sem corte.
- **Prints:** `prints/tela/antes-*` e `prints/tela/depois-*` (1366 a 125%, menu fixo); `prints/antes-papel-*` e
  `prints/depois-papel-*` (impressão); `prints/depois-pdf-*` (1ª página dos PDFs).

## Relatórios de 12 meses a 110 e 125% em 1366

Decisão do Edione (23/12): como no Conta Azul. Os meses ficam todos na mesma tabela, com centavos, e a rolagem para o
lado é só dentro da tabela; a página não rola. A 1ª coluna fica presa à esquerda e a do Total, à direita (com Previsto e
Realizado, as duas do Total). Vale para DRE, DRE por centro de custo, Visão de caixa, Análise por categorias e Análise
por centros de custo (`data-total-preso`, regra em `app/globals.css`). No celular só a 1ª coluna fica presa, porque as
duas cobririam a tabela.

Treze colunas de valor com centavos (12 meses e o total) pedem cerca de 1180 px; a 125% com o menu fixo sobram 763. Por
isso os 14 casos da medida com rolagem dentro da tabela são esperados.
