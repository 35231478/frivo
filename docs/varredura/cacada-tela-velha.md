# Caçada, 39ª volta: a tela fica velha

O navegador guarda a página visitada. Um robô executou cada ação das telas do financeiro e das configurações e comparou
o que ficou na tela com a mesma tela recarregada. Depois repetiu saindo da tela e usando o Voltar do navegador.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| W1 | Faturou, usou o Voltar, e o orçamento ainda diz "A faturar", com o botão Faturar ativo | Orçamento aprovado, aba Cobrança, Faturar. Na fatura que abre, use o Voltar do navegador | Volta como "Faturado", com a fatura listada. O mesmo vale para a OS, a conferência, gerar OS, gerar medição, importar nota, gerar compra, nova conta financeira, nova compra, PMOC (novo, renovar, orçamento e OS da ocorrência), contagem de estoque, relatório personalizado e anexar documento |
| W2 | Configuração salva volta com o valor antigo, e o Salvar desfaz a mudança | Configurações, Retorno programado: mude os dias, Salvar, entre em Pendências e use o Voltar. Aparece o número de antes, com o Salvar à mão | Volta com o que foi salvo. São 24 telas com o mesmo formato, entre elas numeração, comissões, faturar o mês, padrões do orçamento, horário comercial, reembolso, acessos e pacote do contador, fechamento do mês, agendador de relatórios e pedido de compra |
| W3 | A fatura cancelada continua com "Emitir NFS-e" | Fatura a emitir: Mais ações, Cancelar fatura. O botão fica até recarregar a página | O quadro das notas relê quando a situação da fatura muda, e o botão sai |
| W4 | A fatura cancelada diz "A receber R$ 1.280,00" e "Líquido a receber R$ 1.280,00" | Abra qualquer fatura cancelada | "A receber R$ 0,00", e a linha do líquido não aparece. O total e o documento não mudam |

Testes: `tests/unit/tela-velha.test.ts` lê o código e trava os dois formatos (gravar e navegar sem reler; tela de
configuração que grava sem reler) e `tests/unit/nfse-emissao-ui.test.ts` cobre o W3.

## O que confere depois de publicar

- Uma configuração que voltou sozinha ao valor antigo pode ter sido o W2: alguém usou o Voltar e salvou de novo. Vale
  conferir Retorno programado, Numeração e Faturar o mês.
- O segundo Faturar do W1 não duplicava a fatura do mesmo valor inteiro: a tela é que convidava ao segundo clique.

## Conferido, e a tela fica certa

Contas a receber e a pagar (editar, dar baixa, estornar, repetir, cancelar), detalhe da conta, faturas (recebimento,
boleto, desfazer nota e boleto), contratos (suspender, retomar, renovar, encerrar), orçamento (cliente aprovou),
clientes, produtos e serviços (clonar, inativar), OS (cancelar), lista de faturas e de contratos depois do Voltar.
