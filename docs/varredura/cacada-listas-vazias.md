# Caçada de defeitos: listas vazias, categoria em uso e endereço antigo (31ª volta)

Base de QA, com cliente, orçamento, categoria e conta fictícios, apagados no fim. Ponto de partida: o "Limpar filtros" novo das listas vazias.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| L1 | Nos relatórios prontos, "Limpar filtros" levava a "Página não encontrada" | Relatórios › Total de vendas por mês › período sem venda › Limpar filtros. Igual nos 9 relatórios prontos testados | O relatório continua aberto, com as colunas e a base escolhidas. Sem filtro para limpar, o botão não aparece |
| L2 | Lista filtrada só pelo tipo dizia que nada foi cadastrado | Faturas › Todo o período › Tipo: Fatura única: "Nenhuma fatura emitida", com 5 faturas na base. Igual em Orçamentos e Compras | "Nenhum resultado com estes filtros", com Limpar filtros. Nos extratos (financeiro e do produto) e nas Notas de compra, o botão agora também tira o tipo e a data |
| L3 | Excluir a categoria escolhida numa venda ou numa compra ainda sem conta a apagava de vez | Orçamento com categoria de receita, sem faturar › Categorias financeiras › Excluir: "Ela ainda não foi usada e sai de vez". O orçamento ficava sem categoria | A janela diz "1 orçamento" (ou "1 compra") e pede a nova categoria, que passa para eles. Excluir direto só inativa |
| L4 | O mesmo com a conta financeira | Orçamento ou compra com a conta escolhida › excluir a conta: saía, e a venda ficava sem conta | "Excluir bloqueado: 1 orçamento recebe nela. Inative para tirá-la dos lançamentos novos." |
| L5 | Endereço com valor que não existe derrubava a tela ("Página indisponível") | Abrir `/ordens/etapas?status=PENDENTE`, `/clientes?segmento=X`, `/equipamentos?tipos=X`, `/contratos?frequencia=X`, `/calendario?ano=-5` ou `/contratos/relatorio?ano=-5` | A lista abre sem aquele filtro; mês e ano fora da faixa viram os de hoje |

## Testado ao vivo, sem defeito

- 63 listas e relatórios abertos sem resultado, com o clique em Limpar filtros: todos continuam na mesma tela.
- 224 telas do painel abertas com valor inválido em todos os filtros do endereço (situação, tipo, data, página): 6 davam erro (L5), nenhuma agora.

## Lido, sem defeito

- Desfazer a conciliação: a receita pede Contas a receber; a despesa segue o Fluxo de caixa, que as rotas já exigem.
- Excluir centro de custo: a conferência lê todas as ligações do banco, com orçamento e compra.
- Encerrar a conta, reativar, exportar os dados e baixar a exportação: só o administrador, só a própria empresa.
- Desfazer importação: o que passou a ser usado depois fica, com o motivo.
