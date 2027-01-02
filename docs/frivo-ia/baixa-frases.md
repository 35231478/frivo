# Pagamento e recebimento ditos na fala: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-baixa-frases-pg.test.ts`, contra o banco de teste. Empresa, clientes e valores são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido e se cada valor foi dito, acha a conta, calcula juros, multa e desconto pela regra da tela e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como foi medido:** 250 frases escritas por quem não viu o código. As levas 1 a 4 foram medidas antes de qualquer mudança e serviram para escrever a regra. A leva 5 foi medida com a regra pronta, antes de corrigir, e mostra como ela se sai com frase nova. O número da leva 5 pode estar alto em até 8 frases: o medidor de então contava como certa a frase que pede pergunta e não foi reconhecida. O medidor já foi corrigido, e a tabela abaixo usa o novo.

| Leva | Frases | Certas na versão do ar | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 12 | O cartão não recebia multa, desconto nem do que é a conta. |
| 2 | 50 | 13 | `rec.`, `pg`, `deu`, `transferi`, `quitou` e `acertei` não valiam como pedido de baixa. |
| 3 | 50 | 10 | Nome com duas letras trocadas (`posot avenida`, `casa do corbe`) e `sta` por `santa`. |
| 4 | 50 | 13 | Só o valor, sem dizer de quem, virava cartão. Agora vira pergunta. |
| 5 | 50 | 8 | Com a regra pronta foram 41. Depois: `polar ok, pix`, `compensou`, dúvida dita (`não lembro se foi 100 ou 150`) e o mês do que falta. |

Cerca de um terço dos erros da versão do ar vem de multa, desconto e descrição, que o cartão ainda não recebia.

**Respostas corrigidas:** em 7 frases o que se esperava mudou, e não o código. Em 5 há juros, multa ou desconto sobre várias contas juntas: a tela também lança um por vez, então o certo é perguntar em qual conta. Em 2, `bom preço` com R$ 890,00 só serve a uma conta, a da filial.

**O outro lado, o alarme falso:** consultas, promessas e pedidos de outra coisa que a regra toma por baixa. Nas 100 primeiras frases parecidas eram 33 antes da mudança. Nas 50 de conferência, medidas com a regra pronta, foram 7 e depois corrigidas. Passar por aqui não grava nada: o cartão espera o Confirmar.

## Resultado

Alarme falso: 1 de 150 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 55 de 55 |
| termo comum | 53 de 53 |
| abreviação | 35 de 35 |
| valor por extenso | 38 de 38 |
| erro de digitação | 28 de 30 |
| falta algo | 22 de 22 |
| dúvida | 17 de 17 |
| Todas | 248 de 250 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | paguei a enel agora pelo aplicativo do inter | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 640,00 |
| 2 | termo comum | A padaria acertou os 450 da limpeza, caiu no Itaú ontem | Informar recebimento · CR-203 · 14/12/2026 · Itaú · R$ 450,00 |
| 3 | abreviação | baixa cp-101, 1.250, pix, hj | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.250,00 |
| 4 | valor por extenso | o posto avenida eu paguei trezentos e oitenta e sete e cinquenta no cartão | Informar pagamento · CP-106 · 15/12/2026 · Banco Inter · R$ 387,50 |
| 5 | voz | a escola horizonte pagou mil cento e cinquenta eu dei cinquenta de desconto | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.150,00 · Desconto: R$ 50,00 |
| 6 | erro de digitação | rcebi da acadmeia 1.500 no pixx | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.500,00 |
| 7 | termo comum | Quitei a Casa do Cobre com 12 reais de juros por causa do atraso | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 512,00 · Juros: R$ 12,00 |
| 8 | falta algo | paguei a frigelar hoje cedo | Pergunta qual conta: CP-104, Frigelar, R$ 1.300,00, vence 08/12/2026; CP-105, Frigelar, R$ 980,00, vence 22/12/2026 |
| 9 | valor por extenso | mercado bom preço depositou dois mil setecentos e cinquenta na conta do itaú | Informar recebimento · CR-205 · 15/12/2026 · Itaú · R$ 2.750,00 |
| 10 | abreviação | sta clara nov 3.200 receb. sexta TED | Informar recebimento · CR-201 · 11/12/2026 · Banco Inter · R$ 3.200,00 |
| 11 | voz | o aluguel do galpão já foi viu transferi quatro mil e quinhentos pra imobiliária | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 4.500,00 |
| 12 | termo comum | O restaurante mandou só 300 por enquanto | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 300,00 · Em aberto: R$ 280,00 (antes: R$ 580,00) |
| 13 | dúvida | entrou 3.200 do hospital santa clara, dá baixa | Pergunta qual conta: CR-201, Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-202, Santa Clara, R$ 3.200,00, vence 28/12/2026 |
| 14 | erro de digitação | paugei a polar com 30 de multa e 15 de juos | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.295,00 · Juros: R$ 15,00 · Multa: R$ 30,00 |
| 15 | voz | a filial do bom preço pagou oitocentos e noventa em dinheiro botei no caixa da loja | Informar recebimento · CR-206 · 15/12/2026 · Caixa da loja · R$ 890,00 |
| 16 | termo comum | Tubos de cobre da Frigelar: dei mais 600 hoje | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 600,00 · Em aberto: R$ 700,00 (antes: R$ 1.300,00) |
| 17 | abreviação | enel + posto pg hj itaú | Informar pagamento de 2 contas · CP-102, CP-106 · 15/12/2026 · Itaú · R$ 1.027,50 |
| 18 | valor por extenso | recebi novecentos e vinte do mercado bom preço filial, trinta é de juros | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 920,00 · Juros: R$ 30,00 |
| 19 | falta algo | caiu 450 aqui na conta, marca como recebido | Pergunta qual conta: CR-203, Padaria Pão Quente, R$ 450,00, vence 01/12/2026 |
| 20 | voz | a casa do cobre me deu vinte reais de desconto então paguei quatrocentos e oitenta no pix ontem | Informar pagamento · CP-107 · 14/12/2026 · Banco Inter · R$ 480,00 · Desconto: R$ 20,00 |
| 21 | termo comum | Pode baixar o gás R-410A da Frigelar, 980 no boleto | Informar pagamento · CP-105 · 15/12/2026 · Banco Inter · R$ 980,00 |
| 22 | erro de digitação | escolla horizonte pagu os 1200 em chque | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.200,00 |
| 23 | voz | o pessoal da academia me passou setecentos e cinquenta metade da recarga de gás | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 750,00 · Em aberto: R$ 750,00 (antes: R$ 1.500,00) |
| 24 | dúvida | recebi do bom preço 890 ou foi da filial, sei lá | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 25 | abreviação | cr-205 rec. 2.700 c/ desc 50 pix inter | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.700,00 · Desconto: R$ 50,00 |
| 26 | termo comum | Acertei as duas da Frigelar de uma vez, 2.280, transferência do Itaú | Informar pagamento de 2 contas · CP-104, CP-105 · 15/12/2026 · Itaú · R$ 2.280,00 |
| 27 | valor por extenso | quinhentos e vinte pra casa do cobre, sendo dez de multa e dez de juros, na segunda | Informar pagamento · CP-107 · 14/12/2026 · Banco Inter · R$ 520,00 · Juros: R$ 10,00 · Multa: R$ 10,00 |
| 28 | voz | dá baixa na mensalidade de dezembro do santa clara eles adiantaram | Informar recebimento · CR-202 · 15/12/2026 · Banco Inter · R$ 3.200,00 |
| 29 | falta algo | paguei 1.400 na polar | Avisa: CP-101 tem R$ 1.250,00 em aberto, e o valor dito passa R$ 150,00. Foi juros ou multa? |
| 30 | termo comum | Hospital pagou novembro atrasado: 3.264 no total, com 64 de multa | Informar recebimento · CR-201 · 15/12/2026 · Banco Inter · R$ 3.264,00 · Multa: R$ 64,00 |
| 31 | erro de digitação | pagmento do posot avenida feito dia 13 no itau 387,50 | Informar pagamento · CP-106 · 13/12/2026 · Itaú · R$ 387,50 |
| 32 | voz | da enel eu só consegui pagar quatrocentos hoje o resto fica pra semana que vem | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 400,00 · Em aberto: R$ 240,00 (antes: R$ 640,00) |
| 33 | abreviação | padaria+escola receb. hj pix | Informar recebimento de 2 contas · CR-203, CR-204 · 15/12/2026 · Banco Inter · R$ 1.650,00 |
| 34 | termo comum | Perdoei 80 reais do restaurante e ele quitou a câmara fria | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 500,00 · Desconto: R$ 80,00 |
| 35 | valor por extenso | mil trezentos e dez foi o que saiu pra refrigeração polar, com sessenta de juros dentro | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.310,00 · Juros: R$ 60,00 |
| 36 | voz | ô o aluguel saiu quatro mil quatrocentos e cinquenta porque a imobiliária abateu cinquenta | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 4.450,00 · Desconto: R$ 50,00 |
| 37 | falta algo | o boleto foi pago ontem, pode dar baixa | Pergunta qual conta a pagar: o fornecedor, o valor ou o número |
| 38 | erro de digitação | recbi 1.000 da acadmia corpo em froma, falta o resot | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.000,00 · Em aberto: R$ 500,00 (antes: R$ 1.500,00) |
| 39 | termo comum | Mercado Bom Preço quitou a instalação com 110 de juros, tudo via boleto | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.860,00 · Juros: R$ 110,00 |
| 40 | abreviação | cp-102 e cp-103 quitadas 15/12 transf inter | Informar pagamento de 2 contas · CP-102, CP-103 · 15/12/2026 · Banco Inter · R$ 5.140,00 |
| 41 | voz | a padaria pão quente pagou quatrocentos e sessenta e cinco tem quinze de juros aí | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 465,00 · Juros: R$ 15,00 |
| 42 | dúvida | acho que paguei uns mil pra frigelar semana passada, baixa lá | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 43 | valor por extenso | entrou quinhentos e oitenta do sabor da terra no itaú, tá quitado | Informar recebimento · CR-207 · 15/12/2026 · Itaú · R$ 580,00 |
| 44 | termo comum | Paguei o combustível da quinzena tirando do caixa da loja, em dinheiro | Informar pagamento · CP-106 · 15/12/2026 · Caixa da loja · R$ 387,50 |
| 45 | erro de digitação | cassa do cobre quitda com desocnto de 25 | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 475,00 · Desconto: R$ 25,00 |
| 46 | voz | ontem de noite caiu mil e duzentos da escola da preventiva | Informar recebimento · CR-204 · 14/12/2026 · Banco Inter · R$ 1.200,00 |
| 47 | abreviação | luz dez pg 652,80 (12,80 juros) itaú | Informar pagamento · CP-102 · 15/12/2026 · Itaú · R$ 652,80 · Juros: R$ 12,80 |
| 48 | termo comum | A parcela do compressor rotativo foi paga sábado, Pix pelo Itaú | Informar pagamento · CP-101 · 12/12/2026 · Itaú · R$ 1.250,00 |
| 49 | falta algo | recebi do santa clara, vê aí | Pergunta qual conta: CR-201, Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-202, Santa Clara, R$ 3.200,00, vence 28/12/2026 |
| 50 | valor por extenso | o bom preço da filial me deu oitocentos redondo e eu abri mão dos noventa | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 800,00 · Desconto: R$ 90,00 |
| 51 | termo comum | Liquidei a conta de luz, 640, débito no Inter | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 640,00 |
| 52 | abreviação | rec. academia 1.545 c/ 30 multa 15 juros, TED itaú | Informar recebimento · CR-208 · 15/12/2026 · Itaú · R$ 1.545,00 · Juros: R$ 15,00 · Multa: R$ 30,00 |
| 53 | voz | sabe aquele dinheiro que o mercado bom preço devia da instalação então eles pagaram hoje tudo certinho | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.750,00 |
| 54 | erro de digitação | dei bixa? nao, dá bixa no gas da frigelra, paguie 980 onte | Informar pagamento · CP-105 · 14/12/2026 · Banco Inter · R$ 980,00 |
| 55 | valor por extenso | transferi mil duzentos e trinta pra refrigeração polar, eles tiraram vinte | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.230,00 · Desconto: R$ 20,00 |
| 56 | falta algo | anota que a imobiliária recebeu 4.700 hoje | Avisa: CP-103 tem R$ 4.500,00 em aberto, e o valor dito passa R$ 200,00. Foi juros ou multa? |
| 57 | voz | a menina da escola trouxe os mil e duzentos em dinheiro guardei no caixa da loja | Informar recebimento · CR-204 · 15/12/2026 · Caixa da loja · R$ 1.200,00 |
| 58 | termo comum | Posto Avenida: paguei 200 agora e o que falta pago sexta | Informar pagamento · CP-106 · 15/12/2026 · Banco Inter · R$ 200,00 · Em aberto: R$ 187,50 (antes: R$ 387,50) |
| 59 | abreviação | cr-203, cr-206 e cr-207 receb. hj | Informar recebimento de 3 contas · CR-203, CR-206, CR-207 · 15/12/2026 · Banco Inter · R$ 1.920,00 |
| 60 | valor por extenso | setenta reais de juros em cima do aluguel, paguei quatro mil quinhentos e setenta no dia catorze | Informar pagamento · CP-103 · 14/12/2026 · Banco Inter · R$ 4.570,00 · Juros: R$ 70,00 |
| 61 | voz | o hospital santa clara acertou a mensalidade de novembro mas eu tirei duzentos por causa daquela visita que a gente furou | Informar recebimento · CR-201 · 15/12/2026 · Banco Inter · R$ 3.000,00 · Desconto: R$ 200,00 |
| 62 | erro de digitação | pagamneto casa do corbe 500 conto pix itua | Informar pagamento · CP-107 · 15/12/2026 · Itaú · R$ 500,00 |
| 63 | dúvida | a frigelar descontou 50, tá paga | Pergunta qual conta: CP-104, Frigelar, R$ 1.300,00, vence 08/12/2026; CP-105, Frigelar, R$ 980,00, vence 22/12/2026 |
| 64 | termo comum | Entrou na conta do Itaú: 2.860 do Mercado Bom Preço, com 55 de multa e 55 de juros | Informar recebimento · CR-205 · 15/12/2026 · Itaú · R$ 2.860,00 · Juros: R$ 55,00 · Multa: R$ 55,00 |
| 65 | voz | a padaria deu duzentos reais hoje e falou que o resto vem dia vinte | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 200,00 · Em aberto: R$ 250,00 (antes: R$ 450,00) |
| 66 | abreviação | compressor polar quitado 10/12 bol | Informar pagamento · CP-101 · 10/12/2026 · Banco Inter · R$ 1.250,00 |
| 67 | valor por extenso | oitocentos e noventa e oito e noventa da filial do bom preço, oito e noventa foi juros | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 898,90 · Juros: R$ 8,90 |
| 68 | falta algo | pagaram a mensalidade do santa clara, 3.200 | Pergunta qual conta: CR-201, Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-202, Santa Clara, R$ 3.200,00, vence 28/12/2026 |
| 69 | termo comum | Tirei do Caixa da loja 387,50 pro Posto Avenida, conta encerrada | Informar pagamento · CP-106 · 15/12/2026 · Caixa da loja · R$ 387,50 |
| 70 | voz | paguei a enel e a casa do cobre juntas mil cento e quarenta no total saiu do inter | Informar pagamento de 2 contas · CP-102, CP-107 · 15/12/2026 · Banco Inter · R$ 1.140,00 |
| 71 | erro de digitação | resturante sabor da tera pagou 580 no ccartão | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 580,00 |
| 72 | valor por extenso | oitocentos da academia, falta setecentos, caiu ontem no pix | Informar recebimento · CR-208 · 14/12/2026 · Banco Inter · R$ 800,00 · Em aberto: R$ 700,00 (antes: R$ 1.500,00) |
| 73 | termo comum | Negociei os tubos com a Frigelar: paguei 1.200 e eles perdoaram os 100 finais | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 1.200,00 · Desconto: R$ 100,00 |
| 74 | abreviação | pg cp-107 510 (10 multa) 15/12 | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 510,00 · Multa: R$ 10,00 |
| 75 | voz | o aluguel e a luz do mês tão pagos eu fiz os dois na sexta passada pelo itaú | Informar pagamento de 2 contas · CP-102, CP-103 · 11/12/2026 · Itaú · R$ 5.140,00 |
| 76 | falta algo | recebi um pix de 1.200, dá baixa aí | Pergunta qual conta: CR-204, Escola Horizonte, R$ 1.200,00, vence 15/12/2026 |
| 77 | erro de digitação | o mercdo bom preço filal depositou 890 hj cedoo | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 890,00 |
| 78 | valor por extenso | três mil trezentos e vinte do hospital referente a novembro, cento e vinte são juros | Informar recebimento · CR-201 · 15/12/2026 · Banco Inter · R$ 3.320,00 · Juros: R$ 120,00 |
| 79 | termo comum | Gás R-410A: paguei metade, 490 | Informar pagamento · CP-105 · 15/12/2026 · Banco Inter · R$ 490,00 · Em aberto: R$ 490,00 (antes: R$ 980,00) |
| 80 | voz | fiz um desconto de trinta pra padaria e ela me pagou quatrocentos e vinte no pix | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 420,00 · Desconto: R$ 30,00 |
| 81 | abreviação | escola 1.200 rec dom pix | Informar recebimento · CR-204 · 13/12/2026 · Banco Inter · R$ 1.200,00 |
| 82 | dúvida | paguei a conta do cobre, aquela lá, 500 ou 1.300, não lembro | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 83 | termo comum | A Polar cobrou 25 de multa no compressor, mas já paguei tudo no cartão | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.275,00 · Multa: R$ 25,00 |
| 84 | valor por extenso | dois mil da instalação do mercado bom preço entraram hoje, o saldo ele paga em janeiro | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.000,00 · Em aberto: R$ 750,00 (antes: R$ 2.750,00) |
| 85 | voz | tá quitado o combustível da quinzena com sete e cinquenta de desconto paguei trezentos e oitenta | Informar pagamento · CP-106 · 15/12/2026 · Banco Inter · R$ 380,00 · Desconto: R$ 7,50 |
| 86 | erro de digitação | imobilaria centrla 4500 paga no itau, trasnferencia | Informar pagamento · CP-103 · 15/12/2026 · Itaú · R$ 4.500,00 |
| 87 | falta algo | o bom preço pagou ontem, baixa pra mim | Pergunta qual conta: CR-205, Mercado Bom Preço, R$ 2.750,00, vence 20/10/2026; CR-206, Mercado Bom Preço Filial, R$ 890,00, vence 05/12/2026 |
| 88 | termo comum | Baixa as duas mensalidades do Santa Clara, caiu 6.400 hoje | Informar recebimento de 2 contas · CR-201, CR-202 · 15/12/2026 · Banco Inter · R$ 6.400,00 |
| 89 | abreviação | cp-104 parcial 700 pix inter | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 700,00 · Em aberto: R$ 600,00 (antes: R$ 1.300,00) |
| 90 | valor por extenso | da enel foram seiscentos e cinquenta e cinco, tem quinze de multa, paguei agora | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 655,00 · Multa: R$ 15,00 |
| 91 | voz | a câmara fria do restaurante tá paga caiu quinhentos e cinquenta e eu dispensei os trinta | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 550,00 · Desconto: R$ 30,00 |
| 92 | termo comum | Foram 1.500 em cheque da Academia Corpo em Forma, recebidos na segunda | Informar recebimento · CR-208 · 14/12/2026 · Banco Inter · R$ 1.500,00 |
| 93 | erro de digitação | paguie as conexoes da casa do crobre com 5 de juro | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 505,00 · Juros: R$ 5,00 |
| 94 | dúvida | a padaria mandou 500, mas era 450, baixa como? | Avisa: CR-203 tem R$ 450,00 em aberto, e o valor dito passa R$ 50,00. Foi juros ou multa? |
| 95 | voz | recebi da escola e da academia dois mil e setecentos tudo junto por transferência | Informar recebimento de 2 contas · CR-204, CR-208 · 15/12/2026 · Banco Inter · R$ 2.700,00 |
| 96 | abreviação | frigelar tubos 1.326 pg, 26 multa | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 1.326,00 · Multa: R$ 26,00 |
| 97 | termo comum | Mandei pra imobiliária 2.500 do aluguel, a outra parte sai dia 20 | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 2.500,00 · Em aberto: R$ 2.000,00 (antes: R$ 4.500,00) |
| 98 | valor por extenso | novecentos e cinquenta encerrou o gás da frigelar, desconto de trinta à vista | Informar pagamento · CP-105 · 15/12/2026 · Banco Inter · R$ 950,00 · Desconto: R$ 30,00 |
| 99 | voz | registra que o posto recebeu com juros de quatro reais e cinquenta foi pelo itaú no dia catorze | Informar pagamento · CP-106 · 14/12/2026 · Itaú · R$ 392,00 · Juros: R$ 4,50 |
| 100 | falta algo | quitei um boleto da frigelar pelo inter | Pergunta qual conta: CP-104, Frigelar, R$ 1.300,00, vence 08/12/2026; CP-105, Frigelar, R$ 980,00, vence 22/12/2026 |
| 101 | valor por extenso | mil e quinhentos da corpo em forma na mão, menos cem que eu abati, então mil e quatrocentos | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.400,00 · Desconto: R$ 100,00 |
| 102 | termo comum | Saiu hoje do Itaú o pagamento da Refrigeração Polar | Informar pagamento · CP-101 · 15/12/2026 · Itaú · R$ 1.250,00 |
| 103 | voz | pode tirar a enel da lista que eu já paguei ontem no pix | Informar pagamento · CP-102 · 14/12/2026 · Banco Inter · R$ 640,00 |
| 104 | abreviação | receb cr-201 3.200 + cr-206 890 itaú hj | Informar recebimento de 2 contas · CR-201, CR-206 · 15/12/2026 · Itaú · R$ 4.090,00 |
| 105 | erro de digitação | restuarante pagouu 590, 10 de jruos | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 590,00 · Juros: R$ 10,00 |
| 106 | falta algo | dá baixa em 980 da frigelar? paguei dos dois um pouco | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 107 | termo comum | Hoje a escola só pagou 700 dos 1.200 | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 700,00 · Em aberto: R$ 500,00 (antes: R$ 1.200,00) |
| 108 | voz | a casa do cobre deixou por quatrocentos e cinquenta eram quinhentos paguei em dinheiro do caixa da loja | Informar pagamento · CP-107 · 15/12/2026 · Caixa da loja · R$ 450,00 · Desconto: R$ 50,00 |
| 109 | valor por extenso | quatrocentos e cinquenta reais da padaria na conta, foi na sexta, transferência | Informar recebimento · CR-203 · 11/12/2026 · Banco Inter · R$ 450,00 |
| 110 | abreviação | aluguel galpão pg 4.590: 45 multa 45 juros | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 4.590,00 · Juros: R$ 45,00 · Multa: R$ 45,00 |
| 111 | termo comum | Dois meses do Santa Clara caíram juntos, com 90 de juros por causa de novembro | Avisa: Juros, multa e desconto entram em uma conta por vez. Em qual delas, e quanto? |
| 112 | voz | o mercado bom preço quitou com cheque no valor de dois mil seiscentos e cinquenta dei cem de abatimento | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.650,00 · Desconto: R$ 100,00 |
| 113 | erro de digitação | ja paguie o pstoto avenida no catrao | Errou |
| 114 | dúvida | paguei 700 da enel hoje, confere pra mim? | Avisa: CP-102 tem R$ 640,00 em aberto, e o valor dito passa R$ 60,00. Foi juros ou multa? |
| 115 | termo comum | Dos tubos da Frigelar faltavam 1.300. Mandei 1.300 agora. | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 1.300,00 |
| 116 | valor por extenso | mil novecentos e quarenta do bom preço filial? não, oitocentos e quarenta, com cinquenta de desconto | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 840,00 · Desconto: R$ 50,00 |
| 117 | voz | quem pagou hoje foi a academia caiu no inter mil e quinhentos e vinte sendo vinte de multa | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.520,00 · Multa: R$ 20,00 |
| 118 | abreviação | cp-105 quitada 12/12 pix itaú | Informar pagamento · CP-105 · 12/12/2026 · Itaú · R$ 980,00 |
| 119 | falta algo | santa clara depositou 1.600, metade da mensalidade | Pergunta qual conta: CR-201, Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-202, Santa Clara, R$ 3.200,00, vence 28/12/2026 |
| 120 | termo comum | A conta de luz eu paguei com 6,40 de juros | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 646,40 · Juros: R$ 6,40 |
| 121 | erro de digitação | recbeido da padria pao qeunte 440 com 10 de descoto | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 440,00 · Desconto: R$ 10,00 |
| 122 | voz | dei mil reais pra polar hoje e combinei de pagar os duzentos e cinquenta que faltam na outra semana | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.000,00 · Em aberto: R$ 250,00 (antes: R$ 1.250,00) |
| 123 | valor por extenso | trezentos e noventa e cinco e cinquenta no posto avenida, oito de multa, saiu do itaú | Informar pagamento · CP-106 · 15/12/2026 · Itaú · R$ 395,50 · Multa: R$ 8,00 |
| 124 | termo comum | O pessoal do Sabor da Terra veio aqui e quitou os 580 no dinheiro; está no caixa da loja | Informar recebimento · CR-207 · 15/12/2026 · Caixa da loja · R$ 580,00 |
| 125 | abreviação | enel, posto, casa do cobre: td pago ontem inter | Informar pagamento de 3 contas · CP-102, CP-106, CP-107 · 14/12/2026 · Banco Inter · R$ 1.527,50 |
| 126 | voz | a mensalidade de novembro do hospital entrou com cem reais de multa e sessenta de juros foi um ted no itaú | Informar recebimento · CR-201 · 15/12/2026 · Itaú · R$ 3.360,00 · Juros: R$ 60,00 · Multa: R$ 100,00 |
| 127 | dúvida | recebemos do mercado, 2.800, baixa | Pergunta qual conta: CR-205, Mercado Bom Preço, R$ 2.750,00, vence 20/10/2026; CR-206, Mercado Bom Preço Filial, R$ 890,00, vence 05/12/2026 |
| 128 | termo comum | Paguei o gás e os tubos, as duas contas da Frigelar, com 30 reais de desconto no total | Avisa: Juros, multa e desconto entram em uma conta por vez. Em qual delas, e quanto? |
| 129 | valor por extenso | dois mil da imobiliária já foram, paguei dia onze, falta o restante | Informar pagamento · CP-103 · 11/12/2026 · Banco Inter · R$ 2.000,00 · Em aberto: R$ 2.500,00 (antes: R$ 4.500,00) |
| 130 | erro de digitação | escoal horizonet: 1.210 caiu, 10 é juros, pxi | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.210,00 · Juros: R$ 10,00 |
| 131 | voz | o compressor tá pago mil duzentos e cinquenta no boleto foi no dia dez | Informar pagamento · CP-101 · 10/12/2026 · Banco Inter · R$ 1.250,00 |
| 132 | falta algo | recebi hoje em dinheiro, deixei no caixa da loja, dá baixa | Pergunta qual conta a receber: o cliente, o valor ou o número |
| 133 | abreviação | bom preço filial: 500 parc., pix | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 500,00 · Em aberto: R$ 390,00 (antes: R$ 890,00) |
| 134 | termo comum | Encerrei o assunto com a Casa do Cobre ontem: 530, já com 30 de juros e multa? Não, só juros. | Informar pagamento · CP-107 · 14/12/2026 · Banco Inter · R$ 530,00 · Juros: R$ 30,00 |
| 135 | voz | o dono da padaria passou aqui e deixou cento e cinquenta reais hoje por conta do que deve | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 150,00 · Em aberto: R$ 300,00 (antes: R$ 450,00) |
| 136 | valor por extenso | mercado bom preço, mil trezentos e setenta e cinco, é metade da dívida, entrou no itaú | Informar recebimento · CR-205 · 15/12/2026 · Itaú · R$ 1.375,00 · Em aberto: R$ 1.375,00 (antes: R$ 2.750,00) |
| 137 | erro de digitação | iomboliaria 4.480 com descnto de 20 trasnferi hj | Errou |
| 138 | termo comum | As conexões e o compressor foram pagos no Pix hoje | Informar pagamento de 2 contas · CP-101, CP-107 · 15/12/2026 · Banco Inter · R$ 1.750,00 |
| 139 | dúvida | o gás foi pago, mas não sei se com o desconto de 30 ou 50 que a frigelar prometeu | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 140 | voz | recebi da academia mil quatrocentos e oitenta perdoei os vinte foi no cartão | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.480,00 · Desconto: R$ 20,00 |
| 141 | abreviação | sta clara dez antecip. 3.100 desc 100 hj | Informar recebimento · CR-202 · 15/12/2026 · Banco Inter · R$ 3.100,00 · Desconto: R$ 100,00 |
| 142 | termo comum | Transferi 640 pra Enel no domingo | Informar pagamento · CP-102 · 13/12/2026 · Banco Inter · R$ 640,00 |
| 143 | valor por extenso | cento e oitenta do restaurante, é parte da câmara fria, pix de ontem | Informar recebimento · CR-207 · 14/12/2026 · Banco Inter · R$ 180,00 · Em aberto: R$ 400,00 (antes: R$ 580,00) |
| 144 | falta algo | bom preço mandou o comprovante de 600 | Pergunta qual conta: CR-205, Mercado Bom Preço, R$ 2.750,00, vence 20/10/2026; CR-206, Mercado Bom Preço Filial, R$ 890,00, vence 05/12/2026 |
| 145 | voz | paga a polar e a imobiliária já paguei as duas cinco mil setecentos e cinquenta do itaú | Informar pagamento de 2 contas · CP-101, CP-103 · 15/12/2026 · Itaú · R$ 5.750,00 |
| 146 | erro de digitação | tubsos da firgelar quitados 1.345 (45 jruos) | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 1.345,00 · Juros: R$ 45,00 |
| 147 | termo comum | A preventiva da escola foi recebida com desconto de 120 | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.080,00 · Desconto: R$ 120,00 |
| 148 | abreviação | cr-207 e cr-208 receb. 2.080 itaú 14/12 | Informar recebimento de 2 contas · CR-207, CR-208 · 14/12/2026 · Itaú · R$ 2.080,00 |
| 149 | voz | o posto avenida fechou a quinzena em trezentos e cinquenta com desconto de trinta e sete e cinquenta já passei o pix | Informar pagamento · CP-106 · 15/12/2026 · Banco Inter · R$ 350,00 · Desconto: R$ 37,50 |
| 150 | valor por extenso | novecentos e dez, vinte de multa, da filial do mercado bom preço, recebido hoje | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 910,00 · Multa: R$ 20,00 |
| 151 | voz | terminei de pagar a frigelar aquela dos tubos hoje de manhã | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 1.300,00 |
| 152 | termo comum | Pão Quente em dia: pagou por transferência no Itaú | Informar recebimento · CR-203 · 15/12/2026 · Itaú · R$ 450,00 |
| 153 | abreviação | pg polar 1.275 (25 juros) bol itaú | Informar pagamento · CP-101 · 15/12/2026 · Itaú · R$ 1.275,00 · Juros: R$ 25,00 |
| 154 | valor por extenso | a escola me deve mil e duzentos, deu novecentos agora | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 900,00 · Em aberto: R$ 300,00 (antes: R$ 1.200,00) |
| 155 | erro de digitação | hopsital sta clara qitou novembro com 50 de desocnto | Informar recebimento · CR-201 · 15/12/2026 · Banco Inter · R$ 3.150,00 · Desconto: R$ 50,00 |
| 156 | falta algo | baixa as contas que eu paguei ontem | Pergunta qual conta a pagar: o fornecedor, o valor ou o número |
| 157 | voz | seguinte a imobiliária recebeu o aluguel com noventa reais de multa porque eu confundi a data | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 4.590,00 · Multa: R$ 90,00 |
| 158 | termo comum | Recebido da Academia: 1.500, no cartão, sexta-feira passada | Informar recebimento · CR-208 · 11/12/2026 · Banco Inter · R$ 1.500,00 |
| 159 | abreviação | cp-106 387,50 pg din caixa da loja | Informar pagamento · CP-106 · 15/12/2026 · Caixa da loja · R$ 387,50 |
| 160 | valor por extenso | três mil do mercado bom preço, duzentos e cinquenta de juros pela demora | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 3.000,00 · Juros: R$ 250,00 |
| 161 | voz | a luz eu paguei seiscentos e vinte a enel tirou vinte porque o medidor tava errado | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 620,00 · Desconto: R$ 20,00 |
| 162 | dúvida | a padaria ou a escola pagou, só vi que entrou pix, baixa aí | Pergunta qual conta a receber: o cliente, o valor ou o número |
| 163 | erro de digitação | casa do cobrre 300 pago, flata 200 | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 300,00 · Em aberto: R$ 200,00 (antes: R$ 500,00) |
| 164 | termo comum | Zerou a conta do Sabor da Terra, caiu o Pix de 580 no domingo | Informar recebimento · CR-207 · 13/12/2026 · Banco Inter · R$ 580,00 |
| 165 | voz | recebi as três ó a padaria a escola e o restaurante dois mil duzentos e trinta no total no inter | Informar recebimento de 3 contas · CR-203, CR-204, CR-207 · 15/12/2026 · Banco Inter · R$ 2.230,00 |
| 166 | abreviação | r410a frigelar pg 1.009,40 c/ 29,40 juros+0 multa | Informar pagamento · CP-105 · 15/12/2026 · Banco Inter · R$ 1.009,40 · Juros: R$ 29,40 |
| 167 | valor por extenso | mil cento e noventa da refrigeração polar, sessenta a menos que eles me deram, no dia nove | Informar pagamento · CP-101 · 09/12/2026 · Banco Inter · R$ 1.190,00 · Desconto: R$ 60,00 |
| 168 | falta algo | recebi 3.500 do santa clara de novembro | Avisa: CR-201 tem R$ 3.200,00 em aberto, e o valor dito passa R$ 300,00. Foi juros ou multa? |
| 169 | termo comum | O Mercado Bom Preço Filial pagou 890 pelo Itaú no sábado | Informar recebimento · CR-206 · 12/12/2026 · Itaú · R$ 890,00 |
| 170 | voz | anota aí que o combustível e a luz foram pagos no cartão hoje | Informar pagamento de 2 contas · CP-102, CP-106 · 15/12/2026 · Banco Inter · R$ 1.027,50 |
| 171 | erro de digitação | acadmia depsoitou 600 honte no itaú | Informar recebimento · CR-208 · 14/12/2026 · Itaú · R$ 600,00 · Em aberto: R$ 900,00 (antes: R$ 1.500,00) |
| 172 | termo comum | Dez reais de multa e cinco de juros na Casa do Cobre, mas está quitada | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 515,00 · Juros: R$ 5,00 · Multa: R$ 10,00 |
| 173 | valor por extenso | quatro mil e trezentos pra imobiliária central e ela deu duzentos de desconto por pagar antes | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 4.300,00 · Desconto: R$ 200,00 |
| 174 | abreviação | cr-203 480: 20 multa 10 juros pix | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 480,00 · Juros: R$ 10,00 · Multa: R$ 20,00 |
| 175 | voz | aquele compressor rotativo que tava vencido resolvi hoje paguei em cheque do itaú | Informar pagamento · CP-101 · 15/12/2026 · Itaú · R$ 1.250,00 |
| 176 | dúvida | frigelar paga, 1.300... ou foram os 980? | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 177 | termo comum | Hospital Santa Clara pagou 1.000 por conta da mensalidade de novembro | Informar recebimento · CR-201 · 15/12/2026 · Banco Inter · R$ 1.000,00 · Em aberto: R$ 2.200,00 (antes: R$ 3.200,00) |
| 178 | erro de digitação | psoto avendia 400, 12,50 foi juos | Informar pagamento · CP-106 · 15/12/2026 · Banco Inter · R$ 400,00 · Juros: R$ 12,50 |
| 179 | voz | o restaurante e a filial do bom preço pagaram ontem por pix | Informar recebimento de 2 contas · CR-206, CR-207 · 14/12/2026 · Banco Inter · R$ 1.470,00 |
| 180 | valor por extenso | mil e cem da escola horizonte com cem de desconto, entrou hoje no itaú | Informar recebimento · CR-204 · 15/12/2026 · Itaú · R$ 1.100,00 · Desconto: R$ 100,00 |
| 181 | falta algo | a polar me cobrou a mais, paguei 1.300 ontem | Avisa: CP-101 tem R$ 1.250,00 em aberto, e o valor dito passa R$ 50,00. Foi juros ou multa? |
| 182 | termo comum | Entrega do aluguel feita em duas partes; hoje foram 3.000 | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 3.000,00 · Em aberto: R$ 1.500,00 (antes: R$ 4.500,00) |
| 183 | abreviação | sta clara nov+dez 6.300 desc 100 ted | Avisa: Juros, multa e desconto entram em uma conta por vez. Em qual delas, e quanto? |
| 184 | voz | o gás da frigelar eu acertei ontem com vinte e cinco de multa saiu do inter | Informar pagamento · CP-105 · 14/12/2026 · Banco Inter · R$ 1.005,00 · Multa: R$ 25,00 |
| 185 | valor por extenso | quatrocentos da padaria, e os cinquenta eu deixei pra lá, pode quitar | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 400,00 · Desconto: R$ 50,00 |
| 186 | erro de digitação | mercado bmo preço pagou a instlaação 2.750 por bolteo | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.750,00 |
| 187 | termo comum | Dívida da academia resolvida: 1.400 entraram no Inter e dei 100 de desconto | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.400,00 · Desconto: R$ 100,00 |
| 188 | dúvida | caiu 890 do bom preço, dá baixa na certa | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 890,00 |
| 189 | voz | paguei tudo que tava vencido da polar e da casa do cobre com quarenta reais de juros no total | Avisa: Juros, multa e desconto entram em uma conta por vez. Em qual delas, e quanto? |
| 190 | abreviação | enel 320 parcial 15/12 itaú pix | Informar pagamento · CP-102 · 15/12/2026 · Itaú · R$ 320,00 · Em aberto: R$ 320,00 (antes: R$ 640,00) |
| 191 | valor por extenso | setecentos e cinquenta da filial do bom preço, ainda fica devendo cento e quarenta | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 750,00 · Em aberto: R$ 140,00 (antes: R$ 890,00) |
| 192 | termo comum | Foi pago no débito automático do Itaú o boleto da Casa do Cobre, 500, dia 12 | Informar pagamento · CP-107 · 12/12/2026 · Itaú · R$ 500,00 |
| 193 | erro de digitação | resaturante pagou a camra fira com 18 de mutla | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 598,00 · Multa: R$ 18,00 |
| 194 | falta algo | pagamento feito pelo itaú, 500 reais | Pergunta qual conta: CP-107, Casa do Cobre, R$ 500,00, vence 12/12/2026 |
| 195 | voz | sobre a corretiva da filial do mercado bom preço recebi novecentos e cinco tem quinze de multa e foi no pix | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 905,00 · Multa: R$ 15,00 |
| 196 | abreviação | tubos frigelar 1.250 desc. 50 din cx? não, pix inter | Informar pagamento · CP-104 · 15/12/2026 · Banco Inter · R$ 1.250,00 · Desconto: R$ 50,00 |
| 197 | termo comum | O condomínio? Não, foi o aluguel do galpão que paguei ontem, 4.500, TED do Inter | Informar pagamento · CP-103 · 14/12/2026 · Banco Inter · R$ 4.500,00 |
| 198 | valor por extenso | dois mil quinhentos e cinquenta do mercado bom preço, abati duzentos, cheque | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.550,00 · Desconto: R$ 200,00 |
| 199 | voz | a escola horizonte depositou hoje com doze reais de juros por conta de uma confusão do banco | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.212,00 · Juros: R$ 12,00 |
| 200 | dúvida | recebi da academia 1.600, acho que mandaram errado | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 201 | abreviação | polar ok, pix | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.250,00 |
| 202 | voz | aqui é a renata acabei de ver no extrato do itaú um depósito de quatrocentos e cinquenta da padaria pão quente datado do dia onze pode encerrar essa cobrança | Informar recebimento · CR-203 · 11/12/2026 · Itaú · R$ 450,00 |
| 203 | termo comum | O dono do restaurante passou no escritório, chorou um desconto de 30 reais e deixou 550 em dinheiro, que foi pro caixa da loja | Informar recebimento · CR-207 · 15/12/2026 · Caixa da loja · R$ 550,00 · Desconto: R$ 30,00 |
| 204 | erro de digitação | liquidie a emel hj de maha | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 640,00 |
| 205 | valor por extenso | sobre o compressor rotativo: foram mil duzentos e noventa e cinco, porque a polar meteu vinte de multa e vinte e cinco de juros | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 1.295,00 · Juros: R$ 25,00 · Multa: R$ 20,00 |
| 206 | falta algo | o santa clara quitou uma das mensalidades | Pergunta qual conta: CR-201, Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-202, Santa Clara, R$ 3.200,00, vence 28/12/2026 |
| 207 | voz | fui no banco anteontem e fiz a transferência dos quatro e quinhentos do aluguel do galpão | Informar pagamento · CP-103 · 13/12/2026 · Banco Inter · R$ 4.500,00 |
| 208 | termo comum | Casa do Cobre: saldo zerado. Saíram 515 do Itaú, 15 de multa. | Informar pagamento · CP-107 · 15/12/2026 · Itaú · R$ 515,00 · Multa: R$ 15,00 |
| 209 | abreviação | cr-208 500 parc. 1, pix, 11/12 | Informar recebimento · CR-208 · 11/12/2026 · Banco Inter · R$ 500,00 · Em aberto: R$ 1.000,00 (antes: R$ 1.500,00) |
| 210 | valor por extenso | a diretora da escola horizonte mandou mil e duzentos e pediu o recibo, pode dar como recebido | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.200,00 |
| 211 | voz | eu tinha falado que ia pagar o posto na sexta mas já resolvi agora passei o cartão lá trezentos e oitenta e sete e cinquenta | Informar pagamento · CP-106 · 15/12/2026 · Banco Inter · R$ 387,50 |
| 212 | erro de digitação | mercaod bom preço acretou a intalação, 2.750 menso 250 de desocnto = 2.500 | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.500,00 · Desconto: R$ 250,00 |
| 213 | dúvida | passou 980 no débito, acho que é o gás da frigelar ou a câmara fria, baixa? | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 214 | termo comum | Quitação dos tubos de cobre junto à Frigelar por R$ 1.300,00, cheque do Itaú, em 09/12 | Informar pagamento · CP-104 · 09/12/2026 · Itaú · R$ 1.300,00 |
| 215 | voz | a filial do mercado bom preço depositou novecentos e trinta e cinco a gente tinha combinado quarenta e cinco de juros então fecha certinho | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 935,00 · Juros: R$ 45,00 |
| 216 | abreviação | enel -> pago 648 (8 multa) inter | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 648,00 · Multa: R$ 8,00 |
| 217 | valor por extenso | recebi só cem reais da padaria, devagar e sempre | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 100,00 · Em aberto: R$ 350,00 (antes: R$ 450,00) |
| 218 | falta algo | acertei aquele fornecedor das conexões ou dos tubos, 500 reais | Pergunta qual conta: CP-107, Casa do Cobre, R$ 500,00, vence 12/12/2026 |
| 219 | termo comum | O Hospital Santa Clara compensou novembro hoje pela manhã, sem juros, no Inter | Informar recebimento · CR-201 · 15/12/2026 · Banco Inter · R$ 3.200,00 |
| 220 | voz | deixa eu te contar o que saiu hoje da conta do itaú saiu a luz e saiu o combustível da quinzena dá mil e vinte e sete e cinquenta | Informar pagamento de 2 contas · CP-102, CP-106 · 15/12/2026 · Itaú · R$ 1.027,50 |
| 221 | erro de digitação | imobliaria centarl: 4.500 + 60 jurso, toal 4.560, boelto | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 4.560,00 · Juros: R$ 60,00 |
| 222 | valor por extenso | oitocentos e cinquenta encerram a corretiva da filial do bom preço, os quarenta de diferença eu dei de desconto | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 850,00 · Desconto: R$ 40,00 |
| 223 | termo comum | Parte do compressor: mandei 450 pra Polar e combinei o resto pra janeiro | Informar pagamento · CP-101 · 15/12/2026 · Banco Inter · R$ 450,00 · Em aberto: R$ 800,00 (antes: R$ 1.250,00) |
| 224 | dúvida | entrou um ted de 3.290, imagino que seja do hospital | Pergunta qual conta: CR-201, Santa Clara, R$ 3.200,00, vence 10/11/2026; CR-202, Santa Clara, R$ 3.200,00, vence 28/12/2026 |
| 225 | voz | a academia finalmente pagou foram mil quinhentos e sessenta trinta de multa e trinta de juros e o dinheiro caiu no itaú ontem à noite | Informar recebimento · CR-208 · 14/12/2026 · Itaú · R$ 1.560,00 · Juros: R$ 30,00 · Multa: R$ 30,00 |
| 226 | abreviação | r-410a + tubos frigelar 2.280 pg ontem ted | Informar pagamento de 2 contas · CP-104, CP-105 · 14/12/2026 · Banco Inter · R$ 2.280,00 |
| 227 | termo comum | A Casa do Cobre aceitou 470, abateu os outros 30 e deu por encerrado | Informar pagamento · CP-107 · 15/12/2026 · Banco Inter · R$ 470,00 · Desconto: R$ 30,00 |
| 228 | erro de digitação | recbeido do sbaor da terra 280 no pxi, fica devneod 300 | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 280,00 · Em aberto: R$ 300,00 (antes: R$ 580,00) |
| 229 | valor por extenso | seiscentos e dez na conta de luz, trinta a menos, a enel reconheceu o erro | Informar pagamento · CP-102 · 15/12/2026 · Banco Inter · R$ 610,00 · Desconto: R$ 30,00 |
| 230 | voz | pode marcar como pagas as contas cento e um e cento e sete eu fiz as duas no pix ontem | Informar pagamento de 2 contas · CP-101, CP-107 · 14/12/2026 · Banco Inter · R$ 1.750,00 |
| 231 | termo comum | Santa Clara, dezembro: pagaram antes do vencimento, 3.200, em cheque | Informar recebimento · CR-202 · 15/12/2026 · Banco Inter · R$ 3.200,00 |
| 232 | falta algo | o bom preço acertou 890 em dinheiro | Informar recebimento · CR-206 · 15/12/2026 · Banco Inter · R$ 890,00 |
| 233 | abreviação | cr-204 1.224 c/ 24 juros rec. hj | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 1.224,00 · Juros: R$ 24,00 |
| 234 | voz | sabe o que eu fiz peguei trezentos e oitenta e sete e cinquenta do caixa da loja e levei lá no posto avenida em dinheiro então essa tá morta | Informar pagamento · CP-106 · 15/12/2026 · Caixa da loja · R$ 387,50 |
| 235 | termo comum | Câmara fria do Sabor da Terra: recebidos 600, sendo 20 de juros, via cartão | Informar recebimento · CR-207 · 15/12/2026 · Banco Inter · R$ 600,00 · Juros: R$ 20,00 |
| 236 | erro de digitação | trasnferi 900 do galapo pra imobilira, prmeira parte do alguel | Informar pagamento · CP-103 · 15/12/2026 · Banco Inter · R$ 900,00 · Em aberto: R$ 3.600,00 (antes: R$ 4.500,00) |
| 237 | valor por extenso | o mercado bom preço mandou dois mil oitocentos e cinco por pix, cinquenta e cinco são da multa | Informar recebimento · CR-205 · 15/12/2026 · Banco Inter · R$ 2.805,00 · Multa: R$ 55,00 |
| 238 | dúvida | paguei a polar com desconto, mas não lembro se foi 100 ou 150 | A pessoa está em dúvida sobre a conta, o valor ou a data. Não prepare: pergunte. |
| 239 | termo comum | Recebimentos de sábado: Padaria 450 e Filial do Bom Preço 890, tudo no Inter | Informar recebimento de 2 contas · CR-203, CR-206 · 12/12/2026 · Banco Inter · R$ 1.340,00 |
| 240 | voz | o gás r quatrocentos e dez da frigelar foi pago com dez por aí de juros não dez certinho total novecentos e noventa | Informar pagamento · CP-105 · 15/12/2026 · Banco Inter · R$ 990,00 · Juros: R$ 10,00 |
| 241 | abreviação | baixar cp-103 desc. 150 pg 4.350 ted itaú | Informar pagamento · CP-103 · 15/12/2026 · Itaú · R$ 4.350,00 · Desconto: R$ 150,00 |
| 242 | termo comum | Ontem o Hospital Santa Clara abateu 1.500 da mensalidade de novembro | Informar recebimento · CR-201 · 14/12/2026 · Banco Inter · R$ 1.500,00 · Em aberto: R$ 1.700,00 (antes: R$ 3.200,00) |
| 243 | valor por extenso | quatrocentos e noventa pra casa do cobre, dez de desconto, na quinta passada | Informar pagamento · CP-107 · 10/12/2026 · Banco Inter · R$ 490,00 · Desconto: R$ 10,00 |
| 244 | falta algo | pagou! pode baixar | Pergunta se é pagamento ou recebimento, e de quem |
| 245 | voz | a escola pagou quatrocentos agora de entrada e vai mandar o restante quando sair a verba | Informar recebimento · CR-204 · 15/12/2026 · Banco Inter · R$ 400,00 · Em aberto: R$ 800,00 (antes: R$ 1.200,00) |
| 246 | erro de digitação | tubso da frigelra: pagei 1.270 com decsonto de 30, itua | Informar pagamento · CP-104 · 15/12/2026 · Itaú · R$ 1.270,00 · Desconto: R$ 30,00 |
| 247 | termo comum | Mensalidades do Santa Clara, as duas, com 64 de multa: entraram 6.464 no Itaú | Avisa: Juros, multa e desconto entram em uma conta por vez. Em qual delas, e quanto? |
| 248 | abreviação | academia 1.350 desc 150 cheque | Informar recebimento · CR-208 · 15/12/2026 · Banco Inter · R$ 1.350,00 · Desconto: R$ 150,00 |
| 249 | dúvida | mandei 1.000 pra enel, será que foi a mais? baixa aí | Avisa: CP-102 tem R$ 640,00 em aberto, e o valor dito passa R$ 360,00. Foi juros ou multa? |
| 250 | voz | fechei a padaria ela pagou quinhentos eram quatrocentos e cinquenta mais vinte de multa e trinta de juros | Informar recebimento · CR-203 · 15/12/2026 · Banco Inter · R$ 500,00 · Juros: R$ 30,00 · Multa: R$ 20,00 |
