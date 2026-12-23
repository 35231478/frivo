# Caçada de defeitos: Compras (12ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: Compras (lista, Nova compra, Editar, Receber, Devolver), cotação com o link do fornecedor, pedido recorrente, sugestão de compra e os relatórios de Compras, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| C1 | O frete da cotação escolhida se perdia. A comparação mostrava o total com frete, e o pedido, a previsão no fluxo de caixa e o Receber ficavam sem ele | Cotação de R$ 1.700,00 com frete de R$ 120,00 › Escolher › o pedido fica com R$ 1.700,00 | O pedido fica com R$ 1.820,00. Cotação sem frete não apaga o que a pessoa pôs no pedido |
| C2 | Se o fornecedor escolhido desistia, não havia saída: as outras cotações ficavam descartadas, sem Escolher, e o fornecedor não aparecia mais em Pedir cotação | Escolher uma cotação › Ver a descartada | A que respondeu ainda pode ser escolhida (o frete e os preços trocam). Pedir cotação de novo traz de volta a descartada |
| C3 | O fornecedor não conseguia responder pelo link quando um item entrava no pedido depois do convite: "Item que não é deste pedido", mesmo com tudo certo | Pedir cotação › incluir um item no pedido › abrir o link e enviar | A resposta entra com o item novo. Item de outro pedido continua recusado |
| C4 | Pedido que não nasceu como cotação continuava "Em cotação" depois da escolha | Pedido da OS › Pedir cotação › Escolher | Volta para Solicitado. Com parte recebida, segue Parcial |
| C5 | Duas pessoas escolhendo ao mesmo tempo podiam deixar duas cotações escolhidas, com o fornecedor de uma e os preços da outra | Duas escolhas juntas | Uma de cada vez: o pedido é sempre da última escolhida |
| C6 | "Repetir compra" ligado numa compra já lançada não criava nada, e a tela dizia que salvou | Editar uma compra recebida › Repetir compra › Salvar | Cria o pedido recorrente. O estoque e as contas não mudam |
| C7 | Os relatórios de Compras ignoravam toda compra recebida sem nota: a lista de Compras e as contas a pagar tinham o valor, o relatório não | Nova compra sem nota de R$ 1.840,00 › Relatórios › Compras por categoria | A compra entra nas quatro visões, no Exportar, no agendado e no montador, pela data da compra. O devolvido ao fornecedor sai |
| C8 | A sugestão de compra dizia "Fornecedor não identificado" para o que foi comprado sem nota e contava a compra desfeita como histórico | Duas compras sem nota › Nova compra › sugestão do estoque | Mostra o fornecedor; a compra desfeita não conta |

Testes: `tests/unit/cacada-compras-pg.test.ts` (rotas reais no PostgreSQL) e `tests/unit/compras-cotacao-ui.test.ts`.

A sugestão (C8) mostra o fornecedor só na dica do botão, por isso não tem print. C4 e C5 também não mudam a tela.

## O que confere depois de publicar

- Os relatórios de Compras passam a mostrar valores maiores nas empresas que compram sem nota. Não é conta em dobro: a compra com nota continua contando uma vez, pela nota.
- Nos relatórios, "Notas" virou "Compras" e "Nota" virou "Nota ou pedido", porque agora há compra sem nota.
- Pedido em que a cotação já foi escolhida não ganha o frete sozinho: conferir em Editar os que ainda vão ser recebidos.
