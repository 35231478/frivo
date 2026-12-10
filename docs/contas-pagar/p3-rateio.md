# P3. Rateio

Quarto PR da fase 2 (`proposta.md`, seção 7). O rateio é o do PR 3 do receber (#698): a chave **Habilitar rateio**,
as linhas de categoria com valor e %, o **Rateio de centro de custo** por linha e o "2 categorias" na lista. A regra
(`lib/financeiro/rateio.ts`) e o bloco da tela (`components/financeiro/lancamento/bloco-rateio.tsx`) são os mesmos
dos dois lados. Este PR dá ao contas a pagar as tabelas dele e liga a chave na despesa.

## O que muda na tela

| Onde | Agora |
|---|---|
| Nova despesa | A chave **Habilitar rateio**, como na Nova receita. O seletor das linhas só mostra categorias de despesa |
| Parcelado | Cada parcela é uma conta a pagar inteira e leva o rateio na proporção do valor dela. Os centavos ficam na 1ª linha, a mesma regra das parcelas |
| Editar | A conta com rateio abre com as linhas. Mudar o valor redistribui o rateio. Desligar volta a uma categoria só (a da maior linha) |
| Lista | Categoria: **"2 categorias"**, com os nomes no title. Centro: **"2 centros"** quando as linhas têm mais de um |
| Filtros Categoria e Centro de custo | Acham a conta por qualquer linha do rateio |
| Detalhe | Categoria "2 categorias (rateio)" e a seção **Rateio** (categoria, %, valor e centros) |

## Regras do servidor

- Com rateio, a conta guarda em `categoria_id` e `centro_custo_id` os da maior linha (no empate, a 1ª). Assim, fluxo
  de caixa, DRE, obra, exportações e relatórios que leem uma categoria só continuam funcionando.
- Recusa com 400 no campo "rateio" (sem gravar nada) quando:
  - a soma não fecha;
  - há uma linha só;
  - a categoria repete;
  - a categoria é de receita;
  - a categoria ou o centro é de outra empresa.
- Mudar só a categoria ou o centro de uma conta com rateio é recusado: a mudança é nas linhas.
- Valor que muda sozinho:
  - a despesa de veículo (documento com valor novo) e o reembolso de despesa de campo levam o rateio junto;
  - se o valor novo não dá para dividir, o rateio sai e fica a categoria da maior linha.
- Categoria usada só numa linha de rateio conta como uso: é inativada, não apagada (a FK é RESTRICT).

## O que fica para depois

- **Repetir com rateio**: a regra da repetição guarda uma categoria só. Repetir com o rateio ligado mostra "Repetir com
  rateio ainda não dá". Entra com o P4, a repetição no módulo comum.
- **Relatórios por categoria somando pelas linhas**: entram com a parte de relatórios (P8), como no receber.

## Banco

`prisma/sql/2027-05-21_rateio_contas_pagar.sql`, só aditivo:

- cria `conta_pagar_rateios` e `conta_pagar_rateio_centros`, iguais às do receber;
- FKs da empresa, da conta e da linha em CASCADE; da categoria e do centro em RESTRICT;
- nenhum INSERT, nenhum UPDATE.

Rodar antes do merge.

## Testes

- `rateio-contas-pagar-pg` (PostgreSQL real): criar, recusas, parcelado, editar, filtros, uso da categoria, veículo.
- `sql-rateio-contas-pagar`: o SQL rodando duas vezes, comparado com o Prisma.
- `nova-despesa-ui`: a chave na Nova despesa.
- `rateio-ui`: a despesa passa a mostrar a chave.

## Prints

| Arquivo | O quê |
|---|---|
| `prints/p3-depois-nova-{1366,390}.png` | Nova despesa com o rateio ligado |
| `prints/p3-depois-lista-{1366,390}.png` | A lista com "2 categorias" |
| `prints/p3-depois-detalhe-{1366,390}.png` | O detalhe com a seção Rateio |
