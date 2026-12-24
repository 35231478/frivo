# Caçada de defeitos: número digitado com ponto ou vírgula (33ª volta)

Base de QA, com cliente e orçamento fictícios, apagados no fim. Cada tela lia o número de um jeito. Agora vale uma regra: "1.500" é mil e quinhentos, "1.500,50" é mil e quinhentos e cinquenta centavos, e "0.369" é decimal.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| N1 | Multa de rescisão em reais mil vezes menor | Novo contrato › Multa de rescisão › Valor fixo › digitar 5.000,00: o campo ficava com 5.00000, e a multa valia R$ 5,00 | Campo de dinheiro: R$ 5.000,00 |
| N2 | Quantidade do orçamento mil vezes menor | Orçamento › Quantidade › digitar 1.500 e sair do campo: virava 1,5 | 1.500 vira 1500. Vale também nos itens do contrato, nos materiais e na conferência da OS |
| N3 | Valor da ART mil vezes menor | Nova ART › Valor › 1.500: gravava R$ 1,50 | Grava R$ 1.500,00 |
| N4 | Custo da manutenção e valor do IPVA, seguro e licenciamento | Veículo › Manutenções › Custo › 1.500,50: virava 1,50 | Campo de dinheiro: R$ 1.500,50 |
| N5 | Percentual dez vezes maior no navegador em inglês | Contrato › Reajuste anual ou Multa em % › 10,5: a vírgula sumia e virava 105 | 10,5 em qualquer navegador |
| N6 | Regra de ajuste da tabela de preços em reais, e a faixa esperada das perguntas do formulário | Digitar 1.500,00: virava 1,5 | 1.500,00 |
| N7 | Decimal que começa com zero virava inteiro | Colar 0.369 na quantidade da planilha da obra ou nas medidas do técnico: virava 369 | 0,369 |

## Conferido, sem defeito

- As contas a receber e a pagar, as transferências, as compras, os cadastros de preço, a folha, as licitações e a cotação do fornecedor já liam certo.
- A rodinha do mouse sobre o campo de número não troca o valor.
- Portal do cliente: 17 telas com endereço inválido e 29 rotas com dado inválido. Nenhum erro 500, nada gravado.

## Registrado, sem mexer

- Resposta numérica do formulário da OS, no app e no escritório: "1.250" segue lido como 1,25. É leitura de instrumento, em que três casas podem ser decimais, e o módulo é da operação.
