# Caçada, 40ª volta: valores extremos

Em cada tela que grava, um robô pegou o envio de verdade e o repetiu trocando um campo por vez: número gigante, número
negativo, data que não existe, texto enorme, lista vazia e registro de outra empresa. Foram 35 gravações diferentes e
3.797 envios. Outro robô digitou 999999999999 nos campos numéricos, como uma pessoa que esbarra no teclado.

Nada de outra empresa foi gravado. O que apareceu foi a recusa sem explicação: o número não cabia no banco, a gravação
caía com erro 500 e a tela só dizia "Não foi possível salvar. Tente de novo.". Tentar de novo não resolvia.

Um terceiro robô fez o servidor recusar a gravação em 36 telas, em 1440 e 390, e mediu se a mensagem ficava à vista.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
| --- | --- | --- | --- |
| VE-1 | Orçamento, contrato e pedido de compra: quantidade ou valor grande demais dava erro 500, sem dizer o campo | Editar o orçamento, quantidade 999999999999, Salvar | O campo fica marcado: "Quantidade alta demais. Confira os números digitados." |
| VE-2 | Cada linha cabia, mas a soma das linhas não: mesmo erro 500 | Orçamento com quantidade 50.000 e valor R$ 1.000.000,00 | A tela diz que o total passou do limite |
| VE-3 | Fatura: quantidade ou valor grande demais dizia só "Dados inválidos. Confira os campos e tente de novo." | Editar a fatura, quantidade 999999999999, Salvar | "Limpeza de evaporadora: Quantidade alta demais.", com o nome da linha |
| VE-4 | Desconto em R$ da fatura e valor da ART: número grande demais dava erro 500 | Fatura com desconto 999999999999 | Diz que o desconto (ou o valor) está alto demais |
| VE-5 | Renegociação: juros ou multa grande demais dava erro 500 | Renegociar uma conta com juros de R$ 99.999.999.999,00 | "Valor alto demais. Confira os números digitados." |
| VE-6 | Transferência: valor grande demais respondia "Informe um valor maior que zero.", e R$ 9.999.999.999,00 passava | Transferência de R$ 999.999.999.999,00 | Diz que o valor está alto demais; o limite é o mesmo dos outros lançamentos |
| VE-7 | Veículo: o ano aceitava qualquer número (20266, 999999999999) | Editar o veículo, ano 20266, Salvar | "Ano de fabricação: informe os quatro números, como 2022." |
| VE-8 | Veículo aberto no painel: salvar gravava e mesmo assim perguntava "Descartar edições?" | Mudar qualquer campo do veículo e salvar | Grava e fecha |
| VE-9 | Pagamento de conta, contato, local, equipe e manutenção do veículo diziam só "Dados inválidos", sem o campo | Pagar uma conta com multa grande demais | A tela mostra a mensagem do campo |
| VE-10 | No servidor, data que não existe (30/02) ou quilometragem gigante dava erro 500 em colaborador, veículo, equipamento, orçamento e contrato | Só fora da tela: o campo de data já recusava | O servidor recusa com a mensagem do campo |
| VE-11 | A recusa aparecia fora da vista: no fim do formulário, Salvar parecia não fazer nada. Visto em ART, licitação, fatura, veículo, impressão da OS, portal, QR Code e retorno programado | Editar a fatura no celular, rolar até o fim, quantidade 999999999999, Salvar | A tela rola até a mensagem. A correção está em 44 arquivos com a mesma faixa de erro |

## Conferido e certo

- Produto, serviço, tabela de preço, compra recorrente, folha, horários e configurações do portal já recusavam bem.
- Conta a receber e conta a pagar já tinham limite no valor.
- Registro de outra empresa trocado no envio: recusado. Só passou no campo que a edição de itens usa para comparar o antes, que não é gravado.

## O que fica

- Um registro gravado antes com ano errado continua como está: a tela pede a correção na próxima edição.
- O total da vigência inteira do contrato (valor do mês vezes os meses) ainda pode passar do limite; nenhum caso real chega perto.
