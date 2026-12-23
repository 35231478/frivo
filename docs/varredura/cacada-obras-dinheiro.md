# Caçada de defeitos: dinheiro da obra, medição e custo real (17ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: medição (criar, enviar, aprovar, recusar, cancelar), retenção, plano de recebimento, aditivo, custo real, orçado x realizado, materiais e a Margem por obra, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| O1 | O rascunho da medição guardava a retenção e a entrada antigas: a tela mostrava um valor, e o boletim, a mensagem e a conta a receber saíam por outro | Criar a medição › mudar a retenção de 5% para 10% › aprovar | Os três saem pelo valor da tela |
| O2 | Com dois rascunhos (a medição recusada volta a ser um), o aditivo só ajustava um deles | Enviar a 1ª › criar a 2ª › recusar a 1ª › aprovar um aditivo | Todos os rascunhos acompanham a planilha |
| O3 | Cancelado o aditivo, o rascunho ficava com o desconto da entrada calculado como se ele ainda valesse | Obra com entrada, rascunho aberto › cancelar o aditivo aprovado | O desconto volta ao valor vigente |
| O4 | Aprovar e cancelar a medição no mesmo instante podia deixar a medição cancelada com conta a receber viva | Duas pessoas, uma em Aprovar e outra em Cancelar | Uma espera a outra |
| O5 | A compra da obra recebida sem nota continuava "a caminho" depois de chegar, e o orçado x realizado contava o que já chegou como a receber | Pedido da obra › Receber sem nota › aba Materiais | Sai de Comprado e entra em Recebido |
| O6 | Serviço ou material fora do estoque comprado sem nota não entrava no custo da obra nem na Margem | Pedido de serviço da obra › Receber sem nota › Custo real | Conta em "Compras fora do estoque", com o frete e menos o devolvido |
| O7 | Produto que não controla estoque comprado para a obra, com nota ou sem ela, sumia do custo: ganhava a entrada no estoque, e como ninguém dá baixa dele, nunca contava | Nota com gás (Controla estoque desligado) ligada à obra › Lançar › Custo real | Conta pela compra |

Testes: `tests/unit/projetos-medicoes-contas-pg.test.ts` e `tests/unit/projetos-custo-real-pg.test.ts` (PostgreSQL real).

## O que confere depois de publicar

- Medição já aprovada ou faturada não muda. A que foi aprovada depois de uma troca de retenção ou de entrada pode ter gerado a conta com o valor antigo: conferir o valor da conta com o boletim.
- O custo real e a Margem sobem nas obras com compra recebida sem nota fora do estoque.
- A conta a pagar dessa compra deixa de aceitar a obra (ela já conta pela compra), como a conta da nota.

## Lido e sem defeito

O faturamento da medição (contas de materiais e de serviços), a liberação da retenção, o plano de recebimento, as horas da mão de obra e a comparação por capítulo.
