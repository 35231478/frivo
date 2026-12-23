# Relatórios com volume grande e situações limite

Medição de 22/12/2026 dos 23 relatórios do catálogo (`lib/financeiro/relatorios.ts`), com uma empresa fictícia de
3 anos, num banco local. Nunca em produção.

## A massa

`scripts/relatorios/semear-volume.ts` cria a empresa "Volume Fictícia Climatização Ltda" (CNPJ fictício
00.000.000/0001-91), de jan/2024 a dez/2026, com sorteio de semente fixa (rodar de novo dá os mesmos números):

- 50.000 lançamentos: 30.000 a receber e 20.000 a pagar;
  - com recebimentos e pagamentos, perdas, cancelamentos, retenções e rateios;
- 5.000 OS, com a atividade e o prazo;
- 1.500 orçamentos;
- 200 contratos com a fatura do mês;
- 1.500 clientes e 300 fornecedores;
- 12 centros de custo, 6 vendedores e 20 técnicos;
- 300 produtos com 15.000 movimentações de estoque.

Dois logins:
- `gestao@volume.exemplo`, administradora;
- `campo@volume.exemplo`, perfil só de OS, para conferir a recusa.

A massa só roda com o banco do próprio computador (`exigirBancoLocal`):

```bash
DATABASE_URL=postgresql://…@localhost/frivo_volume npx vite-node --config vitest.config.ts scripts/relatorios/semear-volume.ts
```

## Como medir

Primeiro o servidor de produção local, apontado para o banco da massa:

```bash
FRIVO_BUILD_SEM_TIPOS=1 DATABASE_URL=…/frivo_volume npx next build
DATABASE_URL=…/frivo_volume npx next start -p 3500
```

Depois os dois roteiros. Os dois recusam um endereço que não seja local.

```bash
BASE=http://localhost:3500 node scripts/relatorios/medir-volume.mjs medicao.json
BASE=http://localhost:3500 OUT=prints node scripts/relatorios/volume-navegador.mjs navegador.json
```

**`medir-volume.mjs`** (pelo servidor):
- Cada relatório em cada situação:
  - o padrão da tela;
  - 3 anos;
  - 1 ano;
  - 1 dia;
  - mês sem dado (jun/2023, antes da empresa existir);
  - um filtro que não acha nada;
  - sem permissão.
- Mede o tempo (mediana de 3) e o tamanho de cada tela, e acusa erro: status 500 ou o erro dentro da página.
- Onde há Exportar no servidor:
  - mede cada formato;
  - confere que os 5 maiores valores da tela (os totais e os cartões) estão no CSV, na planilha e no PDF.
- Sem permissão: confere que a tela recusa e que o Exportar responde 403.

**`volume-navegador.mjs`** (Playwright):
- No celular (390):
  - o tempo até a página montada;
  - a página que passa da largura da tela;
  - um print de cada relatório.
- Os CSV que a tela gera no navegador: os 5 maiores valores da tela estão no arquivo.
- Prints da lista por página e das situações limite.

## O que a massa achou e foi corrigido

1. **O Exportar de 3 anos quebrava (erro 500), e a tela de categorias de 3 anos também.**
   - **Onde:** o extrato pedia ao banco as conciliações de todos os recebimentos e pagamentos numa consulta só (42.906 ids). O PostgreSQL aceita no máximo 32.767 parâmetros por consulta.
   - **Quem era afetado:** o Exportar e a tela de "Categorias mês a mês" e a tela de "Análise por categorias" do fluxo.
   - **Correção:** as consultas com muitos ids do extrato vão em lotes de 10 mil (`lib/lotes-ids.ts`). Valem para as conciliações, o comprovante, o número da parcela e os dados do lançamento. O resultado é o mesmo.
2. **A Análise por centros de custo mostrava a despesa com menos na tela e sem o menos no arquivo.**
   - O arquivo agora segue a tabela da tela: Receitas + Despesas = Saldo, nos dois.
3. **A lista de baixas de 3 anos tinha 46 MB e levava 12,7 s para abrir no celular.**
   - O relatório mandava todas as linhas para a tela. Cinco relatórios agora mostram a lista por página (50, ou 25 e 100), como as outras listas do financeiro:
     - Pagamentos e recebimentos;
     - Margem;
     - Posição por cliente/fornecedor;
     - Vendas por cliente;
     - Situação dos orçamentos.
   - O total, os cartões, o mês a mês e o Exportar continuam com todas as linhas.
   - Trocar um filtro volta para a primeira página. Escolher uma linha da Margem fica na página em que está.
4. **O CSV de Inadimplentes não tinha os totais da tela.**
   - Agora tem, no fim, o "Total" e o total de cada faixa de atraso (os cartões da tela). O CSV da aba Resolvidas também ganhou o "Total".
5. **A Margem de 3 anos pedia ao banco 27 mil ids numa consulta só**, perto do mesmo limite do item 1.
   - Agora vai nos mesmos lotes.

## O que ficou igual, de propósito

- **Retenções na fonte** exporta só a planilha: as três abas no formato do relatório de impostos do Conta Azul.
- **Cumprimento de prazos** exporta só o PDF: é o documento que vai ao cliente, com a permissão Relatórios › Exportar.
- **Relação de contas**:
  - a tela e o PDF somam por dia;
  - o CSV e a planilha têm uma linha por parcela, para filtrar na planilha;
  - o "Total geral" é o mesmo nos três.
- **Situação dos contratos**: o cartão "Pago" é a soma das linhas com a situação Pago. O arquivo traz as linhas; a soma bate (73 contratos, 1.909.537,00).
- **Inadimplentes**: o total de cada cliente não vem no CSV, que tem uma linha por parcela, com o cliente em cada linha (a soma por cliente sai do filtro da planilha). O total geral e os das faixas vêm.

## O que ainda é lento

**O Fluxo de caixa** (diário e mensal), a Visão de caixa e as duas análises por categoria levam de 2 a 3 s, mesmo para um mês.
- O saldo do fluxo soma todo o realizado desde o saldo inicial da conta: com 3 anos, cerca de 45 mil movimentos a cada abertura. O tempo vai quase todo em ler e montar esses movimentos, não no banco (0,4 s).
- **O caminho:** guardar o saldo do fim de cada mês fechado e somar só o mês aberto. Isso pede uma tabela nova, então fica como proposta, sem SQL neste PR.

**A Posição por cliente/fornecedor** abre por padrão em "Todo o período" e soma todas as parcelas em aberto e baixadas (cerca de 3 s com 3 anos). Com um ano, 0,9 s.

**Inadimplentes** (5,8 MB com cerca de 4 mil parcelas vencidas) e **Cumprimento de prazos** (4,5 MB em 3 anos) ainda mandam a lista inteira para a tela.
- Os dois filtram na própria tela: faixa de atraso, busca e aba.
- Paginar pede levar esses filtros para o servidor. Fica para um PR próprio.

**O PDF de 3 anos de baixas** (25 mil linhas) tem cerca de 6 MB e leva 12 s para gerar.

## Resultado

Antes: a master (08063384c). Depois: esta branch. Mesmo servidor, mesma massa, mesmo roteiro, um logo depois do
outro. Tempo da tela pelo servidor (a página inteira, mediana de 3). Diferenças abaixo de uns 25% nos relatórios que
o PR não muda são variação entre as rodadas.

### Tempo e tamanho, antes → depois

| Relatório | Padrão | 3 anos | 1 ano | Maior página | Celular 390 (página montada) |
|---|---|---|---|---|---|
| DRE | 1,4 s → 1,1 s | – | 1,2 s → 1,1 s | 218 KB → 218 KB | 1,9 s → 2,1 s |
| DRE por centro de custo | 168 ms → 157 ms | 3,1 s → 3,0 s | 1,0 s → 941 ms | 214 KB → 214 KB | 5,3 s → 5,0 s |
| Fluxo de caixa diário | 2,9 s → 2,9 s | – | – | 239 KB → 239 KB | 6,6 s → 5,1 s |
| Fluxo de caixa mensal | 2,7 s → 2,3 s | – | 1,8 s → 1,6 s | 292 KB → 292 KB | 3,0 s → 2,7 s |
| Visão de caixa | 2,4 s → 2,4 s | – | 1,9 s → 1,6 s | 217 KB → 217 KB | 3,6 s → 3,7 s |
| Inadimplentes | 701 ms → 596 ms | – | – | 5,7 MB → 5,7 MB | 1,2 s → 2,2 s |
| Pagamentos e recebimentos | 265 ms → 107 ms | 6,8 s → 1,8 s | 2,1 s → 579 ms | 45,2 MB → 214 KB | 12,7 s → 3,9 s |
| Análise por categorias | 2,7 s → 2,1 s | erro → 2,7 s | 1,7 s → 1,7 s | 223 KB → 223 KB | 4,0 s → 5,0 s |
| Categorias mês a mês | 2,6 s → 2,4 s | erro → 2,8 s | 1,8 s → 1,7 s | 165 KB → 165 KB | 4,3 s → 4,1 s |
| Análise por centros de custo | 1,3 s → 1,1 s | 3,5 s → 3,1 s | 1,2 s → 1,1 s | 255 KB → 255 KB | 5,0 s → 5,6 s |
| Relação de contas | 356 ms → 404 ms | – | – | 881 KB → 881 KB | 463 ms → 568 ms |
| Posição por cliente/fornecedor | 4,0 s → 3,1 s | 3,4 s → 2,8 s | 1,2 s → 1,1 s | 2,2 MB → 186 KB | 4,2 s → 4,5 s |
| Retenções na fonte | 240 ms → 277 ms | – | 224 ms → 261 ms | 1,0 MB → 1,0 MB | 504 ms → 346 ms |
| Margem | 1,5 s → 1,5 s | 4,6 s → 3,7 s | 1,7 s → 1,3 s | 4,1 MB → 248 KB | 6,2 s → 5,8 s |
| Vendas por cliente | 892 ms → 518 ms | 1,7 s → 1,3 s | 841 ms → 502 ms | 2,3 MB → 189 KB | 2,3 s → 1,9 s |
| Vendas por vendedor | 546 ms → 472 ms | 1,5 s → 1,3 s | 526 ms → 414 ms | 118 KB → 118 KB | 1,7 s → 1,8 s |
| Faturamento de contratos | 83 ms → 69 ms | – | – | 213 KB → 213 KB | 163 ms → 193 ms |
| Situação dos contratos | 1,5 s → 1,2 s | 4,0 s → 3,3 s | 1,2 s → 1,1 s | 415 KB → 415 KB | 4,5 s → 5,1 s |
| Situação dos orçamentos | 118 ms → 58 ms | 265 ms → 101 ms | 136 ms → 63 ms | 1,8 MB → 176 KB | 352 ms → 226 ms |
| Custo de pessoal | 84 ms → 85 ms | – | – | 308 KB → 308 KB | 175 ms → 173 ms |
| Posição de estoque | 136 ms → 146 ms | – | – | 527 KB → 527 KB | 296 ms → 269 ms |
| Manutenções | 49 ms → 47 ms | – | – | 110 KB → 110 KB | 130 ms → 138 ms |
| Cumprimento de prazos | 175 ms → 180 ms | 553 ms → 466 ms | 461 ms → 431 ms | 4,5 MB → 4,5 MB | 761 ms → 812 ms |

- "erro": a tela quebrava (o item 1 acima).
- A Análise por categorias no celular abre 3 anos: antes era a página de erro, que abre mais rápido.
- Celular 390: tempo no navegador até a página montada (o evento `load`). Nenhuma página passou da largura da tela, antes ou depois.

### Situações limite, depois (tempo da tela)

| Relatório | 1 dia | Mês sem dado | Filtro que zera | Sem permissão: tela / Exportar | Exportar do maior período | Os 5 maiores da tela no arquivo |
|---|---|---|---|---|---|---|
| DRE | – | 105 ms | 1,1 s (id que não existe: ignorado, mostra tudo) | recusa / – | – | todos (CSV gerado no navegador) |
| DRE por centro de custo | 69 ms | 67 ms | – | recusa / 403 | PDF 3,0 s · planilha 3,0 s · CSV 2,9 s | todos |
| Fluxo de caixa diário | – | 2,0 s | – | recusa / 403 | CSV 2,1 s | todos |
| Fluxo de caixa mensal | – | 252 ms | – | recusa / 403 | CSV 1,8 s | todos |
| Visão de caixa | – | 281 ms | 2,5 s (id que não existe: ignorado, mostra tudo) | recusa / – | – | todos (CSV gerado no navegador) |
| Inadimplentes | – | – | 322 ms (pesquisa sem resultado) | recusa / – | – | todos (CSV gerado no navegador) |
| Pagamentos e recebimentos | 83 ms | 57 ms | 105 ms (id que não existe: ignorado, mostra tudo) | recusa / 403 | PDF 12,8 s · planilha 2,3 s · CSV 1,8 s | todos |
| Análise por categorias | 881 ms | 253 ms | – | recusa / 403 | CSV 3,4 s | todos |
| Categorias mês a mês | 983 ms | 278 ms | – | recusa / 403 | PDF 2,6 s · planilha 2,4 s · CSV 2,5 s | todos |
| Análise por centros de custo | 63 ms | 63 ms | 1,2 s (id que não existe: ignorado, mostra tudo) | recusa / 403 | PDF 3,5 s · planilha 3,7 s · CSV 3,7 s | todos |
| Relação de contas | – | 63 ms | – | recusa / 403 | PDF 1,4 s · planilha 246 ms · CSV 256 ms | ver nota |
| Posição por cliente/fornecedor | 62 ms | 56 ms | 3,2 s (pesquisa sem resultado) | recusa / 403 | PDF 3,6 s · planilha 2,9 s · CSV 2,9 s | todos |
| Retenções na fonte | – | 64 ms | – | recusa / 403 | planilha 93 ms | todos |
| Margem | 89 ms | 77 ms | 1,4 s (id que não existe: ignorado, mostra tudo) | recusa / 403 | PDF 4,6 s · planilha 3,4 s · CSV 4,0 s | todos |
| Vendas por cliente | 75 ms | 60 ms | – | recusa / 403 | PDF 2,0 s · planilha 1,3 s · CSV 1,3 s | todos |
| Vendas por vendedor | 59 ms | 44 ms | – | recusa / 403 | PDF 1,4 s · planilha 1,3 s · CSV 1,3 s | todos |
| Faturamento de contratos | – | 49 ms | – | recusa / – | – | sem Exportar |
| Situação dos contratos | 64 ms | 49 ms | – | recusa / 403 | PDF 3,4 s · planilha 3,4 s · CSV 3,1 s | ver nota |
| Situação dos orçamentos | 50 ms | 44 ms | – | recusa / 403 | PDF 567 ms · planilha 104 ms · CSV 100 ms | todos |
| Custo de pessoal | – | 75 ms | – | recusa / – | – | sem Exportar |
| Posição de estoque | – | – | 54 ms (pesquisa sem resultado) | recusa / – | – | sem Exportar |
| Manutenções | – | 47 ms | – | recusa / – | – | sem Exportar |
| Cumprimento de prazos | 170 ms | 149 ms | – | recusa / 403 | PDF 194 ms | todos |

Notas:
- **Sem permissão**:
  - o perfil "Só OS" é mandado para fora em todas as telas;
  - todo Exportar responde 403.
- **Filtro que zera**:
  - onde o relatório tem pesquisa, ela não acha nada e a tela mostra a frase de lista vazia;
  - onde o filtro é um cadastro (conta, centro, item), um id que não existe é ignorado e a tela mostra tudo, como nas outras listas.
- **Mês sem dado**: a tela mostra zero, ou a frase de lista vazia, e os cartões em 0,00. O arquivo sai com o cabeçalho e o total zero.
- **A Margem** mostra o custo "–": a massa lança a receita das OS, mas não o material, a mão de obra nem a despesa de campo. A medição cobre o caminho da receita.
- **"ver nota"**: a Relação de contas e a Situação dos contratos estão explicadas em "O que ficou igual".
- **Impressão**:
  - o PDF é a impressão dos relatórios;
  - o Fluxo de caixa diário tem a página de imprimir própria, conferida igual ao arquivo.
- **Sem Exportar**: Faturamento de contratos, Custo de pessoal e Manutenções são telas de trabalho que o catálogo abre. A Posição de estoque tem o "Exportar para o Excel" do cadastro (importação), fora desta medição.

### Prints (empresa fictícia da massa)

- Pagamentos e recebimentos de 3 anos, com a lista por página: [1440](../prints/relatorios-volume/1440-baixas-rodape.png), [390](../prints/relatorios-volume/390-baixas-rodape.png)
- Posição por cliente/fornecedor, com a lista por página: [1440](../prints/relatorios-volume/1440-posicao-rodape.png)
- Mês sem dado: [Análise por centros](../prints/relatorios-volume/1440-mes-sem-dado-centros.png), [Pagamentos e recebimentos](../prints/relatorios-volume/1440-mes-sem-dado-baixas.png)
- Um dia: [Margem por OS](../prints/relatorios-volume/1440-um-dia-margem.png)
- Filtro que zera: [Posição](../prints/relatorios-volume/1440-zera-posicao.png)
- Celular 390:
  - [DRE](../prints/relatorios-volume/390-dre.png)
  - [Fluxo diário](../prints/relatorios-volume/390-fluxo-diario.png)
  - [Inadimplentes](../prints/relatorios-volume/390-inadimplentes.png)
  - [Margem](../prints/relatorios-volume/390-margem.png)
  - [Situação dos contratos](../prints/relatorios-volume/390-situacao-contratos.png)
  - [Cumprimento de prazos](../prints/relatorios-volume/390-cumprimento-prazos.png)

