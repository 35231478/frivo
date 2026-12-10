# P2. Categorias de despesa

Terceiro PR da fase 2 (`proposta.md`, seção 7). O plano de categorias é do PR 2 do receber (#689), já no master:
tipo receita e despesa, grupos numerados, aba A classificar, Configurar categorias padrão e o seletor por tipo.
Este PR liga o lado da despesa no que faltava.

## O que já veio do PR 2 do receber

| Onde | Como ficou |
|---|---|
| Nova despesa, Editar e repetição | O seletor só mostra categorias de despesa, por grupo, e "A classificar" no fim |
| Nota de compra | O mesmo seletor, só despesa |
| Filtro Categoria da lista | Só despesa e A classificar (e a já escolhida, se for de outro lado) |
| Despesas de campo | O mapa de Configurações só oferece despesa; a categoria que o reembolso cria nasce como despesa |
| Servidor | Gravar categoria de receita (nova) ou um grupo numa conta a pagar é recusado |

## O que este PR liga

As quatro despesas que o Frivo lança sozinho passam a usar a categoria configurada em **Configurar categorias
padrão**, seção Despesas automáticas. Sem nada configurado, tudo fica como antes.

| Despesa | Ordem da categoria |
|---|---|
| Nota de compra | A aprendida do fornecedor (a da última nota dele); sem ela, **a padrão**. Entra no rascunho financeiro da nota, e a pessoa pode trocar antes de lançar |
| Despesa de campo | A escolhida na aprovação; a do mapa de Configurações; **a padrão**; a de mesmo nome; senão cria a de mesmo nome (como antes). No reembolso agrupado com tipos diferentes, **a padrão** no lugar de "Reembolsos de despesas de campo" |
| Despesa de veículo | **A padrão** (antes, sem categoria) |
| Fechamento de comissão | **A padrão** (antes, sem categoria) |

A padrão inativa, apagada ou de outra empresa não vale: a conta nasce como antes. O texto da seção na gaveta
passou de "ficam gravadas" para "a conta a pagar que o Frivo cria sozinho já nasce com esta categoria".

## Banco

Nenhuma mudança. As tabelas e colunas são as do SQL do PR 2 do receber (`2027-05-17_plano_categorias.sql`).

## Testes

- `categorias-padrao-despesas-pg`: nota de compra (padrão e aprendida), veículo (padrão, inativa, outra
  empresa), despesa de campo (mapa antes da padrão, agrupado com dois tipos, sem padrão) e a ordem da regra pura.
- `comissoes-pg`: o fechamento do mês nasce com a categoria padrão de comissão.

## Prints

| Arquivo | O quê |
|---|---|
| `prints/p2-depois-padrao-{1366,390}.png` | Configurar categorias padrão, seção Despesas automáticas com o texto novo |
