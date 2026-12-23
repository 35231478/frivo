# Caçada de defeitos: relatórios que a empresa monta e personaliza (14ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: os modelos do montador e os relatórios livres (vendas, itens, contas a pagar e a receber, caixa e compras), a edição, os Personalizados, a exportação e o envio agendado, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| R1 | "Abrir sempre no período atual", que já vem marcado, apagava também o atalho. O relatório salvo em Todo o período ou Últimos 12 meses reabria só no mês de hoje | Receitas e despesas por vencimento, por mês › Todo o período › Editar › Salvar › abrir em Personalizados | O atalho fica e anda com o calendário. O mês aberto vira "este mês". A lista diz qual é: "Período: todo o período" |
| R2 | Caixa por categoria ou por centro: a conta dividida ia inteira para uma linha "Peças, Escritório", e a soma de cada categoria não batia com a DRE por caixa | Conta paga de R$ 1.000 dividida em 70% e 30% › Lançamentos do caixa agrupado por Categoria | R$ 700 em uma e R$ 300 na outra. Sem agrupar, continua uma linha por lançamento, como no Extrato |
| R3 | A coluna Lançamentos mostrava 0 em contas a pagar e a receber | Lançamentos financeiros › agrupar por Categoria › coluna Lançamentos | Conta cada lançamento uma vez, mesmo dividido entre categorias |
| R4 | Nota ou documento com número no formato 2026-12 virava "dez/2026" na tela e nos arquivos | Compra com a nota 2026-12 › coluna Nota | Sai como foi digitado. Só a coluna de mês é escrita como mês |
| R5 | Ordenar de Z a A punha "Sem vendedor" e "Sem categoria" no topo | Vendas por vendedor › clicar duas vezes no título da coluna | O vazio fica no fim nas duas ordens |

Testes: `tests/unit/cacada-montados-pg.test.ts` (relatórios reais no PostgreSQL) e os de `relatorios-personalizados`, atualizados.

## O que confere depois de publicar

- Relatório personalizado já salvo em Todo o período ou Últimos 12 meses perdeu o atalho quando foi gravado e não há como saber qual era. Abrir, escolher o período e salvar com o mesmo nome acerta.
- O total do caixa por categoria não muda. Muda a divisão entre as linhas, para quem usa rateio.

## Conferido e sem defeito

- Na base de QA, no ano inteiro: vencimento e competência fecham em R$ 192.563,45 de receitas e R$ 74.829,20 de despesas nos modelos por data, categoria e centro; o caixa dá o mesmo total agrupado por categoria, por conta, por centro e em lista.
- O envio agendado de um personalizado usa o período do agendamento e respeita todos os filtros salvos.
- A tela Visão geral, as notificações do sino, a contagem de estoque e as rotas de Configurações.
