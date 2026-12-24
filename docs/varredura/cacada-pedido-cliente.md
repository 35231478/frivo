# Caçada de defeitos: Pedido do cliente (20ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: informar, corrigir e liberar o pedido (OS, orçamento e fatura), a trava da fatura, da nota e do início da execução, o pedido enviado pelo portal, os lembretes ao comprador, o sino e Pendências, o fechamento do Desempenho e das comissões, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| C1 | Na fatura com duas OS, o pedido de uma tirava a outra de "Aguardando pedido" (lista, sino e Pendências). Qualquer nova mudança no pedido liberava a nota sem o pedido da segunda | Fatura com duas OS de um cliente que exige pedido › informar o pedido em uma delas › abrir a lista de OS com o filtro Aguardando pedido | A segunda OS continua esperando, e a fatura só segue quando as duas têm pedido |
| C2 | Registrar o pedido pela fatura trocava também o pedido da OS que já tinha o dela | Na mesma fatura › Informar pedido do cliente › conferir o pedido da primeira OS | O registro cobre só o que falta, e a nota leva os dois números |
| C3 | Corrigir o número do pedido não corrigia a fatura: a nota saía com o número errado | OS com pedido e fatura pronta para a nota › abrir o pedido › corrigir o número › ver a fatura | A fatura sem nota recebe o número certo. A que já teve nota fica como saiu |
| C4 | Liberar o orçamento sem pedido não liberava a OS que já tinha saído dele: o técnico continuava sem poder iniciar | Orçamento aprovado com OS gerada, cliente "Para executar e faturar" › liberar o orçamento sem pedido › iniciar a OS | A OS é liberada junto, com o motivo no histórico |
| C5 | Ao corrigir um pedido que cobre várias OS, a gaveta mostrava só uma, e o aviso de valor menor usava só o total dela | Pedido de duas OS › abrir pela etiqueta de uma delas | Mostra tudo o que o pedido cobre, com o total |

Testes: `tests/unit/pedido-cliente-pg.test.ts` (PostgreSQL real) e `tests/unit/pedido-cliente-ui.test.ts`.

## O que confere depois de publicar

- A lista Aguardando pedido pode crescer: voltam as OS de faturas em que só uma parte tinha pedido.
- Nota já emitida com número de pedido corrigido depois: o número da nota não muda sozinho.

## Lido e sem defeito

Pedido enviado pelo portal (dois cliques, outro cliente, item já resolvido, recusa com e-mail), lembretes (sem repetir, com e sem portal), permissão e "Ver só os próprios", fechar e reabrir o mês do Desempenho com comissão, teto e conta já paga.
