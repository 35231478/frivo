# Custo das vendas na DRE: na compra ou na venda

Página para o Edione e o contador decidirem. Nada mudou no sistema. Data: 23/12/2026.

**A pergunta:** a peça comprada para o estoque vira custo no mês em que é comprada ou no mês em que é usada?

## Os dois jeitos

| | Na compra (Frivo hoje) | Na venda, pelo custo médio (Conta Azul) |
|---|---|---|
| Quando vira custo | No mês de competência da nota de compra, inteira | No mês em que a peça sai para a venda ou para a OS, só a quantidade que saiu |
| Quanto | O valor da conta a pagar | Quantidade × custo médio do dia ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/45753152374029)) |
| Peça parada no estoque | Já é custo | Ainda não é custo: é estoque |
| O que responde | Quanto foi comprado no mês | Quanto o serviço do mês deu de lucro |

## Exemplo

A mesma peça, vendida a 120,00. O custo já inclui frete e imposto.

| Data | Movimento | Estoque | Custo médio |
|---|---|---:|---:|
| 10/11 | Compra de 10 por 500,00 | 10 | 50,00 |
| 20/11 | Venda de 2 por 240,00 | 8 | 50,00 |
| 05/12 | Compra de 10 por 590,00 | 18 | 55,00 = (400,00 + 590,00) ÷ 18 |
| 15/12 | Venda de 6 por 720,00 | 12 | 55,00 |

| DRE | Novembro | Dezembro | Dois meses |
|---|---:|---:|---:|
| Receita | 240,00 | 720,00 | 960,00 |
| Custo **na compra** | 500,00 | 590,00 | 1.090,00 |
| Lucro bruto na compra | **−260,00** | **130,00** | **−130,00** |
| Custo **na venda** | 100,00 | 330,00 | 430,00 |
| Lucro bruto na venda | **140,00** | **390,00** | **530,00** |

A diferença de 660,00 nos dois meses é o estoque que sobrou: 12 peças a 55,00. Vendido todo o estoque, os dois jeitos
chegam ao mesmo total. O caixa é igual nos dois: a conta do fornecedor sai no dia em que é paga.

## O que muda para quem já usa

- **Mês de compra grande** deixa de aparecer com prejuízo; o mês em que a peça é usada passa a ter o custo dela.
- **DRE por competência, DRE por centro de custo e Análise de centros de custo** mudam. A nota de compra de item de estoque
  deixa de ser despesa nelas.
- **Não mudam:** Contas a pagar, Extrato, Fluxo de caixa, Visão de caixa e saldo das contas.
- **Continuam na compra:** serviço, material de consumo, item que não controla estoque e item da nota ligado direto à obra.
- **Quem não dá baixa no estoque** passa a ver um lucro maior que o real: a peça usada sem baixa nunca vira custo.
- **Quem lança a compra só em Contas a pagar, sem a nota,** não tem o custo da peça no estoque. Essa conta continua como
  despesa, e a peça não pode virar custo de novo na saída.
- **Estoque do dia da troca:** já foi lançado como despesa quando foi comprado. Sem ajuste, conta duas vezes. No exemplo,
  trocar em 01/01 sem ajuste repete 660,00 de custo no ano seguinte.

## Recomendação

Adotar o jeito do Conta Azul, **por opção de cada empresa e com data de início**, sem mudar quem já usa.

1. A empresa escolhe em Configurações; o padrão continua na compra. Empresa nova pode começar na venda.
2. A troca vale a partir do primeiro dia de um mês, de preferência janeiro. Meses anteriores não mudam.
3. Na data da troca, a tela mostra o valor do estoque, e o contador diz como tratar esse valor.
4. A DRE mostra em uma linha qual jeito está em uso.
5. A margem da OS e da obra usa hoje o custo da última compra. Na mesma entrega, passa ao custo médio, para bater com a DRE.

O Estoque já calcula o custo médio pela mesma conta do Conta Azul, com frete e imposto. Falta gravar esse custo em cada saída.

Motivo: em climatização, a peça comprada em um mês costuma ser usada em outro, e a DRE atual mistura os dois. Mudar todas as
empresas de uma vez alteraria resultado já apresentado e daria número errado a quem não dá baixa no estoque.

## O que precisa ser decidido

| Decisão | Quem | Sugestão |
|---|---|---|
| Oferecer a opção | Edione | Sim |
| Estoque existente na data da troca | Contador | Lançar como ajuste de abertura, fora do resultado do ano novo |
| Perda e diferença de inventário | Contador | Custo do mês da contagem, em linha própria |
| Compra com data anterior a uma venda já feita | Contador | Refazer o custo só de mês aberto. O Conta Azul refaz as saídas seguintes ([artigo](https://ajuda.contaazul.com/hc/pt-br/articles/8469337991565)) |

A DRE do Frivo é gerencial. A escolha não muda o imposto do Simples Nacional nem do Lucro Presumido, calculados sobre a
receita. No Lucro Real, o custo segue a escrituração do contador.
