# Despesa dita na fala: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-despesa-frases-pg.test.ts`, contra o banco de teste. Empresa, fornecedores e valores são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido e se o valor foi dito, procura o fornecedor, a categoria, o centro de custo e a conta bancária e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como foi medido:** 250 frases escritas por quem não viu o código. As levas 1 a 4 foram medidas juntas antes de qualquer mudança e serviram para escrever a regra. A leva 5 foi medida uma vez com a regra pronta, e esse é o número que mostra como ela se sai com frase nova. O número da leva 5 pode estar alto em até 9 frases: o medidor de então contava como certa a frase que pede pergunta e não foi reconhecida. O medidor já foi corrigido, e a tabela abaixo usa o novo.

| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 15 | O pedido só valia com verbo de lançar. Agora vale o valor dito com vencimento, forma de pagamento, parcelas ou moeda. |
| 2 | 50 | 6 | O mesmo, e o vencimento em janeiro não para mais na pergunta do período. |
| 3 | 50 | 10 | Valor por extenso com centavos (`quarenta e nove e noventa`) e sem valor, que agora vira pergunta. |
| 4 | 50 | 9 | Letras trocadas em nome de conta e de centro de custo (`itua`, `obars`). |
| 5 | 50 | 42 | `quanto ao material`, `passei no crédito`, `será que dá para colocar` e valor com centavos sem outra pista. |

**O outro lado, o alarme falso:** consultas, conversas e pedidos de outra coisa que a regra toma por despesa. Nas 100 primeiras frases parecidas eram 39 antes da mudança. Nas 50 de conferência, medidas uma vez com a regra pronta, foram 7 e depois corrigidas. Passar por aqui não grava nada: quem escolhe a ferramenta é a IA, e o cartão espera o Confirmar.

## Resultado

Alarme falso: 0 de 150 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 50 de 50 |
| abreviação | 38 de 38 |
| erro de digitação | 34 de 35 |
| termo comum | 50 de 52 |
| valor por extenso | 35 de 35 |
| falta algo | 24 de 26 |
| dúvida | 14 de 14 |
| Todas | 245 de 250 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | abasteci a strada agora no posto avenida deu duzentos e dez reais paguei no pix | Já paga · Posto Avenida · abastecimento da strada · R$ 210,00 · 15/12/2026 · Banco Inter |
| 2 | abreviação | lança bol casa do cobre 740, venc 22/12, conexões | Em aberto · Casa do Cobre · conexões · R$ 740,00 · 22/12/2026 · Banco Inter |
| 3 | erro de digitação | despeza de almoso da equipe 86,50 paga hj no dinhero do caixa da loja | Já paga · não informado · almoço da equipe · R$ 86,50 · 15/12/2026 · Caixa da loja |
| 4 | termo comum | comprei uma escada nova, 390 pila, já tá paga | Já paga · não informado · escada · R$ 390,00 · 15/12/2026 · Banco Inter |
| 5 | valor por extenso | chegou a conta de água, cento e trinta e dois reais, vence sexta | Em aberto · não informado · conta de água · R$ 132,00 · 18/12/2026 · Banco Inter |
| 6 | voz | o toninho trocou a embreagem da fiorino ficou mil e cem reais é pra pagar dia vinte e três | Em aberto · Oficina do Toninho · troca da embreagem da fiorino · R$ 1.100,00 · 23/12/2026 · Banco Inter |
| 7 | abreviação | pgto feito ontem: 58,90 estacionamento, itaú | Já paga · não informado · estacionamento · R$ 58,90 · 14/12/2026 · Itaú |
| 8 | falta algo | lança aí a conta da internet que vence dia 20 | Pergunta o valor da despesa |
| 9 | termo comum | 3 brocas de widea na casa do construtor, 75 conto, dinheiro do caixa da loja | Já paga · Casa do Construtor · 3 brocas de widea · R$ 75,00 · 15/12/2026 · Caixa da loja |
| 10 | voz | anota uma despesa de quatrocentos e vinte reais de uniforme vence no dia trinta | Em aberto · não informado · uniforme · R$ 420,00 · 30/12/2026 · Banco Inter |
| 11 | erro de digitação | fatrua da vivo 189,90 vecimento 28/12 categria internet e telefone | Em aberto · não informado · fatura da vivo · R$ 189,90 · 28/12/2026 · Banco Inter |
| 12 | valor por extenso | dois mil e seiscentos de gás pra frigelar em duas vezes, a primeira dia 10 de janeiro | Em aberto · Frigelar · gás · R$ 2.600,00 · 2, R$ 1.300,00 em 10/01/2027; R$ 1.300,00 em 10/02/2027 · Banco Inter |
| 13 | abreviação | DAS nov 1.845,20 venc 21/12 comp 11/2026 cat impostos | Em aberto · não informado · DAS · R$ 1.845,20 · 21/12/2026 · Banco Inter |
| 14 | termo comum | o contador manda a mensalidade dele todo mês, 650, lança 12 vezes começando 5 de janeiro | Em aberto · não informado · mensalidade do contador · R$ 650,00 em cada conta · 12 vezes, uma por mês, de 05/01/2027 a 05/12/2027 · Banco Inter |
| 15 | voz | paguei o motoboy trinta e cinco reais saiu do itaú hoje cedo | Já paga · não informado · motoboy · R$ 35,00 · 15/12/2026 · Itaú |
| 16 | falta algo | gastei no posto avenida hoje, registra pra mim | Pergunta o valor da despesa |
| 17 | erro de digitação | parafuzo e bucha na casa do contrutor 48 reias pago no pixx | Já paga · Casa do Construtor · parafuso e bucha · R$ 48,00 · 15/12/2026 · Banco Inter |
| 18 | termo comum | Aluguel de andaime pra obra do shopping, R$ 560, boleto pro dia 19, centro de custo Obras | Em aberto · não informado · aluguel de andaime · R$ 560,00 · 19/12/2026 · Banco Inter |
| 19 | valor por extenso | mil e oitocentos de peças na refrigeração polar, vence daqui a uma semana | Em aberto · Refrigeração Polar Peças · peças · R$ 1.800,00 · 22/12/2026 · Banco Inter |
| 20 | abreviação | 4x 250 furadeira bosch, 1ª 15/01, cartão | Em aberto · não informado · furadeira bosch · R$ 1.000,00 · 4, R$ 250,00 em 15/01/2027; R$ 250,00 em 15/02/2027; R$ 250,00 em 15/03/2027; R$ 250,00 em 15/04/2027 · Banco Inter |
| 21 | voz | sabe o lanche do pessoal na obra foi sessenta e dois reais eu passei no cartão do itaú ontem | Já paga · não informado · lanche do pessoal na obra · R$ 62,00 · 14/12/2026 · Itaú |
| 22 | dúvida | acho que foi uns trezentos e pouco de pneu, lança? já paguei | Pergunta o valor da despesa |
| 23 | termo comum | Pedágio de ida e volta pra Anápolis, 27,60, pago | Já paga · não informado · pedágio de ida e volta pra Anápolis · R$ 27,60 · 15/12/2026 · Banco Inter |
| 24 | erro de digitação | materil de limpesa 112,30 vence amnha | Em aberto · não informado · material de limpeza · R$ 112,30 · 16/12/2026 · Banco Inter |
| 25 | valor por extenso | quinhentos e cinquenta pro toninho pela revisão da van, vence segunda | Em aberto · Oficina do Toninho · revisão da van · R$ 550,00 · 21/12/2026 · Banco Inter |
| 26 | voz | bota no sistema o seguro da strada são dez parcelas de cento e noventa reais a primeira vence dia cinco de janeiro | Em aberto · não informado · seguro da strada · R$ 1.900,00 · 10, de R$ 190,00, de 05/01/2027 a 05/10/2027 · Banco Inter |
| 27 | abreviação | iptu loja 2.340 venc 10/02 cc administrativo | Em aberto · não informado · iptu loja · R$ 2.340,00 · 10/02/2027 · Banco Inter |
| 28 | falta algo | 890 reais de conserto do elevador de carga, lança pra mim | Pergunta o vencimento ou se já foi paga |
| 29 | termo comum | Impressora sem tinta de novo: 145 de cartucho de impressora, paguei sábado no débito | Já paga · não informado · cartucho de impressora · R$ 145,00 · 12/12/2026 · Banco Inter |
| 30 | voz | a gente contratou um caçamba pra tirar o entulho trezentos e vinte transferi pelo inter | Já paga · não informado · caçamba pra tirar o entulho · R$ 320,00 · 15/12/2026 · Banco Inter |
| 31 | erro de digitação | enel da filal nova 312,45 vensimento 29/12 | Em aberto · Enel Energia · conta de luz da filial nova · R$ 312,45 · 29/12/2026 · Banco Inter |
| 32 | valor por extenso | novecentos e oitenta e sete e cinquenta centavos de manutenção do site, pra dia 8 de janeiro | Em aberto · não informado · manutenção do site · R$ 987,50 · 08/01/2027 · Banco Inter |
| 33 | termo comum | Comprei um multímetro novo pro Rafael. 230 reais, pix, sai da categoria ferramentas. | Já paga · não informado · multímetro · R$ 230,00 · 15/12/2026 · Banco Inter |
| 34 | abreviação | frigelar 1.480 R410A bol 28/12 | Em aberto · Frigelar · R410A · R$ 1.480,00 · 28/12/2026 · Banco Inter |
| 35 | voz | combustível da semana quatrocentos e cinco no posto avenida vou pagar na quinta | Em aberto · Posto Avenida · combustível da semana · R$ 405,00 · 17/12/2026 · Banco Inter |
| 36 | falta algo | tem uma despesa nova da casa do cobre, 615 reais de tubo, ainda não paguei | Pergunta o vencimento |
| 37 | termo comum | O chaveiro cobrou 90 pra abrir a van, paguei em dinheiro, tirei do caixa da loja. | Já paga · não informado · chaveiro pra abrir a van · R$ 90,00 · 15/12/2026 · Caixa da loja |
| 38 | erro de digitação | trasnferi 700 pro pintro da fachda pelo itau sesta passada | Já paga · não informado · pintor da fachada · R$ 700,00 · 11/12/2026 · Itaú |
| 39 | valor por extenso | três mil e quatrocentos de aluguel do depósito novo pra imobiliária central, vencimento dia 5 do mês que vem | Em aberto · Imobiliária Central · aluguel do depósito novo · R$ 3.400,00 · 05/01/2027 · Banco Inter |
| 40 | dúvida | é pra lançar o boleto do seguro? chegou aqui 1.100, não vi a data | Pergunta o vencimento ou se já foi paga |
| 41 | voz | diarista da loja cento e vinte toda semana por oito semanas começando sexta | Em aberto · não informado · diarista da loja · R$ 120,00 em cada conta · 8 vezes, uma por semana, de 18/12/2026 a 05/02/2027 · Banco Inter |
| 42 | abreviação | curso NR35 3 func. 1.350 tot, pg hj pix inter | Já paga · não informado · curso NR35 · R$ 1.350,00 · 15/12/2026 · Banco Inter |
| 43 | termo comum | Café, açúcar e copo descartável: 74,20. Quitado ontem. | Já paga · não informado · café, açúcar e copo descartável · R$ 74,20 · 14/12/2026 · Banco Inter |
| 44 | falta algo | pode registrar que comprei marmita pra equipe ontem? | Pergunta o valor da despesa |
| 45 | erro de digitação | tonhinho mandou a conta do freio, 480 rias, venc 23/12, manutençao de veiculos | Em aberto · Oficina do Toninho · conserto do freio · R$ 480,00 · 23/12/2026 · Banco Inter |
| 46 | valor por extenso | duzentos contos de tinta e rolo na casa do construtor, já acertei no pix | Já paga · Casa do Construtor · tinta e rolo · R$ 200,00 · 15/12/2026 · Banco Inter |
| 47 | voz | olha só a licença do sistema de gestão é anual mil quatrocentos e quarenta vence doze de janeiro | Em aberto · não informado · licença do sistema de gestão · R$ 1.440,00 · 12/01/2027 · Banco Inter |
| 48 | abreviação | cheque 2.100 p/ serralheiro, compensa 30/12, suporte condensadoras | Em aberto · não informado · suporte condensadoras (serralheiro) · R$ 2.100,00 · 30/12/2026 · Banco Inter |
| 49 | falta algo | nota da polar chegou, 2 capacitores e uma placa, 430 | Pergunta o vencimento ou se já foi paga |
| 50 | termo comum | Frete da transportadora com os splits, 265 reais, vence no Natal | Em aberto · não informado · frete dos splits (transportadora) · R$ 265,00 · 25/12/2026 · Banco Inter |
| 51 | termo comum | Chegou o boleto do plano de saúde, 2.980 reais, vencimento dia 10 de janeiro | Em aberto · não informado · plano de saúde · R$ 2.980,00 · 10/01/2027 · Banco Inter |
| 52 | voz | joga aí no contas a pagar mil duzentos e trinta do escritório de contabilidade pra dia vinte e oito | Em aberto · não informado · escritório de contabilidade · R$ 1.230,00 · 28/12/2026 · Banco Inter |
| 53 | abreviação | pg estac. 24,00 hj din. caixa da loja | Já paga · não informado · estacionamento · R$ 24,00 · 15/12/2026 · Caixa da loja |
| 54 | erro de digitação | comprie 2 capacetes e luva 156,80 no crtao onte | Já paga · não informado · 2 capacetes e luva · R$ 156,80 · 14/12/2026 · Banco Inter |
| 55 | valor por extenso | setecentos e trinta de óleo e filtro da hilux no toninho, acerto com ele dia 22 | Em aberto · Oficina do Toninho · óleo e filtro da hilux · R$ 730,00 · 22/12/2026 · Banco Inter |
| 56 | falta algo | entrou uma conta do aluguel da impressora, vence quarta que vem | Pergunta o valor da despesa |
| 57 | termo comum | Multa de trânsito da van, R$ 195,23, vence 04/01 | Em aberto · não informado · multa de trânsito da van · R$ 195,23 · 04/01/2027 · Banco Inter |
| 58 | voz | então a casa do cobre me vendeu uns tubos de três oitavos oitocentos e sessenta reais em duas vezes primeira no dia trinta | Em aberto · Casa do Cobre · tubos de três oitavos · R$ 860,00 · 2, R$ 430,00 em 30/12/2026; R$ 430,00 em 30/01/2027 · Banco Inter |
| 59 | abreviação | desp. aliment. 48,00 restaurante visita anápolis, pix, cat alimentação | Já paga · não informado · restaurante visita anápolis · R$ 48,00 · 15/12/2026 · Banco Inter |
| 60 | dúvida | o moço da calha cobrou 400 ou 450, não lembro, já paguei ele | Pergunta o valor da despesa |
| 61 | termo comum | Vale-transporte de dezembro: 612 reais, saiu da conta do Inter hoje | Já paga · não informado · vale-transporte de dezembro · R$ 612,00 · 15/12/2026 · Banco Inter |
| 62 | erro de digitação | gasolna 150 no posto avnida, paguie agora no itua | Já paga · Posto Avenida · gasolina · R$ 150,00 · 15/12/2026 · Itaú |
| 63 | valor por extenso | um milhar e meio de ferramenta nova, paguei à vista no pix ontem | Já paga · não informado · ferramenta nova · R$ 1.500,00 · 14/12/2026 · Banco Inter |
| 64 | voz | o dedetizador vem todo trimestre mas só lança essa de agora cento e oitenta reais pagamento na sexta | Em aberto · não informado · dedetizador · R$ 180,00 · 18/12/2026 · Banco Inter |
| 65 | abreviação | frigelar nf 7712, 3.150, 3x, 1ª 14/01, compressores | Em aberto · Frigelar · NF 7712, compressores · R$ 3.150,00 · 3, R$ 1.050,00 em 14/01/2027; R$ 1.050,00 em 14/02/2027; R$ 1.050,00 em 14/03/2027 · Banco Inter |
| 66 | termo comum | Paguei o eletricista que arrumou o quadro da oficina. 340 reais por transferência. | Já paga · não informado · eletricista, quadro da oficina · R$ 340,00 · 15/12/2026 · Banco Inter |
| 67 | falta algo | 275 reais na gráfica, cartões de visita, tá em aberto ainda | Pergunta o vencimento |
| 68 | voz | internet do galpão cento e quarenta e nove e noventa por mês doze meses primeira em dez de janeiro | Em aberto · não informado · internet do galpão · R$ 149,90 em cada conta · 12 vezes, uma por mês, de 10/01/2027 a 10/12/2027 · Banco Inter |
| 69 | erro de digitação | ipvva da fiorino 1.420 em 3 veses, primera 20/01, impstos | Em aberto · não informado · ipva da fiorino · R$ 1.420,00 · 3, R$ 473,34 em 20/01/2027; R$ 473,33 em 20/02/2027; R$ 473,33 em 20/03/2027 · Banco Inter |
| 70 | valor por extenso | oitenta e cinco reais e quarenta de correio, debitado do itaú hoje | Já paga · não informado · correio · R$ 85,40 · 15/12/2026 · Itaú |
| 71 | termo comum | Aquele ajudante que chamei no sábado levou 180 em dinheiro do caixa da loja | Já paga · não informado · ajudante de sábado · R$ 180,00 · 15/12/2026 · Caixa da loja |
| 72 | abreviação | enel medidor 2 R$ 228,10 venc 24/12 cc manutenção | Em aberto · Enel Energia · medidor 2 · R$ 228,10 · 24/12/2026 · Banco Inter |
| 73 | voz | preciso lançar o material que peguei na refrigeração polar ontem novecentos e dez boleto pra dia catorze de janeiro | Em aberto · Refrigeração Polar Peças · material · R$ 910,00 · 14/01/2027 · Banco Inter |
| 74 | falta algo | põe uma despesa de manutenção do portão eletrônico, paga no pix | Pergunta o valor da despesa |
| 75 | termo comum | Comprei cesta de Natal pros funcionários, 8 cestas, deu 1.040 no total, cartão, já foi | Já paga · não informado · 8 cestas de Natal pros funcionários · R$ 1.040,00 · 15/12/2026 · Banco Inter |
| 76 | erro de digitação | casa do construttor: ciemnto e areai 219,90 vence 17/12 cento de custo obras | Em aberto · Casa do Construtor · cimento e areia · R$ 219,90 · 17/12/2026 · Banco Inter |
| 77 | valor por extenso | dois e quinhentos pro marceneiro das prateleiras, metade não, tudo, dia 21 | Em aberto · não informado · marceneiro das prateleiras · R$ 2.500,00 · 21/12/2026 · Banco Inter |
| 78 | voz | o rapaz do extintor fez a recarga de seis ficou trezentos e sessenta paguei com cheque do itaú | Já paga · não informado · recarga de seis extintores · R$ 360,00 · 15/12/2026 · Itaú |
| 79 | abreviação | honor. advog. 1.700 venc 05/01 comp 12/2026 administrativo | Em aberto · não informado · honorários advocatícios · R$ 1.700,00 · 05/01/2027 · Banco Inter |
| 80 | dúvida | é 89 ou 98 a mensalidade do rastreador? deixa lançado pra dia 20 | Pergunta o valor da despesa |
| 81 | termo comum | Água mineral, seis galões, 72 reais, pago no dinheiro do Caixa da loja | Já paga · não informado · água mineral, seis galões · R$ 72,00 · 15/12/2026 · Caixa da loja |
| 82 | voz | lava jato das duas vans noventa reais tá pago | Já paga · não informado · lava jato das duas vans · R$ 90,00 · 15/12/2026 · Banco Inter |
| 83 | erro de digitação | bolteo telefoinca 236,70 vnece dia 27 | Em aberto · não informado · telefônica · R$ 236,70 · 27/12/2026 · Banco Inter |
| 84 | valor por extenso | cento e dez reais de pedra e areia que comprei semana passada na casa do construtor e vence hoje | Em aberto · Casa do Construtor · pedra e areia · R$ 110,00 · 15/12/2026 · Banco Inter |
| 85 | termo comum | A Imobiliária Central mandou a taxa de condomínio separada: R$ 385, dia 20 | Em aberto · Imobiliária Central · taxa de condomínio · R$ 385,00 · 20/12/2026 · Banco Inter |
| 86 | abreviação | 6x 320 compressor de ar p/ oficina, 1a 28/12, cartão | Em aberto · não informado · compressor de ar p/ oficina · R$ 1.920,00 · 6, de R$ 320,00, de 28/12/2026 a 28/05/2027 · Banco Inter |
| 87 | falta algo | quinhentos reais de bateria nova da van no toninho | Pergunta o vencimento ou se já foi paga |
| 88 | voz | tira do itaú duzentos e setenta que eu usei pra pagar o guincho domingo | Já paga · não informado · guincho · R$ 270,00 · 13/12/2026 · Itaú |
| 89 | termo comum | O café da manhã com o cliente novo saiu 64 reais, passei no cartão, joga em Alimentação | Já paga · não informado · café da manhã com o cliente novo · R$ 64,00 · 15/12/2026 · Banco Inter |
| 90 | erro de digitação | licensa do antvirus 299 anaul venc 03/01 | Em aberto · não informado · licença anual do antivírus · R$ 299,00 · 03/01/2027 · Banco Inter |
| 91 | valor por extenso | mil trezentos e vinte de andaime, quatro parcelas iguais, começa dia 18 de janeiro | Em aberto · não informado · andaime · R$ 1.320,00 · 4, R$ 330,00 em 18/01/2027; R$ 330,00 em 18/02/2027; R$ 330,00 em 18/03/2027; R$ 330,00 em 18/04/2027 · Banco Inter |
| 92 | voz | a faxineira do escritório recebeu hoje cento e cinquenta via pix do banco inter | Já paga · não informado · faxineira do escritório · R$ 150,00 · 15/12/2026 · Banco Inter |
| 93 | abreviação | FGTS 2.215,60 venc 07/01 cat impostos | Em aberto · não informado · FGTS · R$ 2.215,60 · 07/01/2027 · Banco Inter |
| 94 | falta algo | o posto avenida fechou a semana, lança com vencimento pro dia 22 | Pergunta o valor da despesa |
| 95 | termo comum | Troca de óleo da moto, 55 reais, tirei do bolso e já me devolvi do Inter | Já paga · não informado · troca de óleo da moto · R$ 55,00 · 15/12/2026 · Banco Inter |
| 96 | voz | fita isolante abraçadeira e estanho quarenta e três e vinte pago categoria peças e materiais | Já paga · não informado · fita isolante, abraçadeira e estanho · R$ 43,20 · 15/12/2026 · Banco Inter |
| 97 | erro de digitação | vidracero 480 pra simana que vem dia 23 tranferencia | Em aberto · não informado · vidraceiro · R$ 480,00 · 23/12/2026 · Banco Inter |
| 98 | dúvida | tem como você pôr 1.900 da reforma do banheiro? o pedreiro não falou quando quer receber | Pergunta o vencimento ou se já foi paga |
| 99 | valor por extenso | trinta e oito reais de motoboy pra levar a placa até a polar, dinheiro, caixa da loja | Já paga · não informado · motoboy pra levar a placa até a polar · R$ 38,00 · 15/12/2026 · Caixa da loja |
| 100 | termo comum | Assinatura do Canva: R$ 35 por mês, são 12 meses, primeira cobrança 20/12 no cartão | Em aberto · não informado · assinatura do Canva · R$ 35,00 em cada conta · 12 vezes, uma por mês, de 20/12/2026 a 20/11/2027 · Banco Inter |
| 101 | abreviação | nf 3391 casa do cobre 1.275,00 bol 15/01 | Em aberto · Casa do Cobre · NF 3391 · R$ 1.275,00 · 15/01/2027 · Banco Inter |
| 102 | voz | ontem eu almocei com os meninos da obra deu cento e dezoito reais saiu do inter pode lançar | Já paga · não informado · almoço com os meninos da obra · R$ 118,00 · 14/12/2026 · Banco Inter |
| 103 | termo comum | Sabe a conta de gás de cozinha da copa? 125 reais, já acertado | Já paga · não informado · gás de cozinha da copa · R$ 125,00 · 15/12/2026 · Banco Inter |
| 104 | erro de digitação | retroesvacadera 1 dia, 950, venciemnto 26/12, obars | Em aberto · não informado · retroescavadeira, 1 dia · R$ 950,00 · 26/12/2026 · Banco Inter |
| 105 | valor por extenso | mil e duzentos do mecânico da hilux, pago hoje pelo itaú | Já paga · não informado · mecânico da hilux · R$ 1.200,00 · 15/12/2026 · Itaú |
| 106 | falta algo | compra de peça na frigelar, boleto pro dia 30, lança | Pergunta o valor da despesa |
| 107 | voz | esse mês o contador veio com a guia do iss quatrocentos e setenta e três e dez vencimento dia dezoito | Em aberto · não informado · guia do ISS · R$ 473,10 · 18/12/2026 · Banco Inter |
| 108 | abreviação | pneu 2un fiorino 760 2x 1ª 17/01 oficina do toninho | Em aberto · Oficina do Toninho · 2 pneus fiorino · R$ 760,00 · 2, R$ 380,00 em 17/01/2027; R$ 380,00 em 17/02/2027 · Banco Inter |
| 109 | termo comum | Tô com a nota de 92,35 da papelaria aqui, paguei no débito do Itaú | Já paga · não informado · papelaria · R$ 92,35 · 15/12/2026 · Itaú |
| 110 | dúvida | lança 300 do frete... ou foi 330? paguei hoje | Pergunta o valor da despesa |
| 111 | erro de digitação | abasteicmento caminonete 285 rs posto avendia pgo cartao | Já paga · Posto Avenida · abastecimento da caminhonete · R$ 285,00 · 15/12/2026 · Banco Inter |
| 112 | valor por extenso | quatro mil de adiantamento da obra elétrica pro eletricista, dia 19, transferência | Em aberto · não informado · adiantamento da obra elétrica · R$ 4.000,00 · 19/12/2026 · Banco Inter |
| 113 | voz | faz um lançamento pra mim de setenta reais de flores pro velório do pai do cliente paguei por pix | Já paga · não informado · flores pro velório do pai do cliente · R$ 70,00 · 15/12/2026 · Banco Inter |
| 114 | termo comum | Renovação do certificado digital: 210 reais, vence 22 de dezembro, centro de custo Administrativo | Em aberto · não informado · renovação do certificado digital · R$ 210,00 · 22/12/2026 · Banco Inter |
| 115 | abreviação | sal. ajudante temp. 1.100 p/ 30/12 cc obras | Em aberto · não informado · salário ajudante temporário · R$ 1.100,00 · 30/12/2026 · Banco Inter |
| 116 | falta algo | a oficina do toninho me passou 670 do serviço na suspensão | Pergunta o vencimento ou se já foi paga |
| 117 | voz | três bobinas de cobre a novecentos cada não espera novecentos é o total vence na segunda casa do cobre | Em aberto · Casa do Cobre · três bobinas de cobre · R$ 900,00 · 21/12/2026 · Banco Inter |
| 118 | erro de digitação | siguro da hilux 12 vezs de 215 primera dia 05/01 | Em aberto · não informado · seguro da hilux · R$ 2.580,00 · 12, de R$ 215,00, de 05/01/2027 a 05/12/2027 · Banco Inter |
| 119 | termo comum | Deixei 50 pila de caixinha pro porteiro do hospital, tirado do caixa da loja | Já paga · não informado · caixinha pro porteiro do hospital · R$ 50,00 · 15/12/2026 · Caixa da loja |
| 120 | valor por extenso | mil e cem da gráfica dos adesivos da van, cinquenta dias? não, dia 29 mesmo | Em aberto · não informado · gráfica, adesivos da van · R$ 1.100,00 · 29/12/2026 · Banco Inter |
| 121 | abreviação | refri polar: 4 capacit. + 2 contator, 318,40, pix inter, hj | Já paga · Refrigeração Polar Peças · 4 capacitores e 2 contatores · R$ 318,40 · 15/12/2026 · Banco Inter |
| 122 | voz | vou ter que pagar o vistoriador do bombeiro no dia vinte e quatro são seiscentos e cinquenta reais | Em aberto · não informado · vistoriador do bombeiro · R$ 650,00 · 24/12/2026 · Banco Inter |
| 123 | falta algo | pago no pix agora há pouco, conserto do notebook, registra | Pergunta o valor da despesa |
| 124 | termo comum | Ração do cachorro que vigia o galpão, 139 reais, paguei sexta | Já paga · não informado · ração do cachorro do galpão · R$ 139,00 · 11/12/2026 · Banco Inter |
| 125 | erro de digitação | compra de gaz r22 na friglar 1.190 vencmento 11/01 categria peças e materais | Em aberto · Frigelar · gás R22 · R$ 1.190,00 · 11/01/2027 · Banco Inter |
| 126 | valor por extenso | sessenta e sete e noventa de uber pro aeroporto, cartão | Já paga · não informado · uber pro aeroporto · R$ 67,90 · 15/12/2026 · Banco Inter |
| 127 | abreviação | locação munck 1.650 venc 20/12 obras | Em aberto · não informado · locação munck · R$ 1.650,00 · 20/12/2026 · Banco Inter |
| 128 | voz | tem o jardineiro que vem toda quinzena mas registra só o de hoje cem reais paguei em dinheiro do caixa da loja | Já paga · não informado · jardineiro · R$ 100,00 · 15/12/2026 · Caixa da loja |
| 129 | termo comum | Mandei fazer uma placa nova pra fachada. 1.980, três parcelas, a primeira vence 15 de janeiro. | Em aberto · não informado · placa nova pra fachada · R$ 1.980,00 · 3, R$ 660,00 em 15/01/2027; R$ 660,00 em 15/02/2027; R$ 660,00 em 15/03/2027 · Banco Inter |
| 130 | dúvida | quanto foi mesmo o sindicato, 240 e alguma coisa? vence 20/12, lança aí | Pergunta o valor da despesa |
| 131 | erro de digitação | pagmento do treinamneto daikin 890 foi dia 10 por tranferencia do itau | Já paga · não informado · treinamento daikin · R$ 890,00 · 10/12/2026 · Itaú |
| 132 | valor por extenso | cinco mil e duzentos de ar comprimido, quer dizer, do compressor da oficina, vence em 30 de janeiro | Em aberto · não informado · compressor da oficina · R$ 5.200,00 · 30/01/2027 · Banco Inter |
| 133 | termo comum | Hospedagem do pessoal em Catalão, duas diárias, 340 no total, paga no Inter | Já paga · não informado · hospedagem do pessoal em Catalão, duas diárias · R$ 340,00 · 15/12/2026 · Banco Inter |
| 134 | voz | energia da sala alugada também é na enel duzentos e sete e trinta vence no dia vinte e sete | Em aberto · Enel Energia · energia da sala alugada · R$ 207,30 · 27/12/2026 · Banco Inter |
| 135 | abreviação | mat. escritório 133 venc 18/12 | Em aberto · não informado · material de escritório · R$ 133,00 · 18/12/2026 · Banco Inter |
| 136 | falta algo | tô devendo 180 pro moço da calha, anota | Pergunta o vencimento |
| 137 | termo comum | Aluguel da vaga da van, 250 por mês, 6 meses, primeiro dia 2 de janeiro | Em aberto · não informado · aluguel da vaga da van · R$ 250,00 em cada conta · 6 vezes, uma por mês, de 02/01/2027 a 02/06/2027 · Banco Inter |
| 138 | erro de digitação | alicat de crimapr e chave filips 164,90 casa do constutor pg pix | Já paga · Casa do Construtor · alicate de crimpar e chave philips · R$ 164,90 · 15/12/2026 · Banco Inter |
| 139 | valor por extenso | cento e noventa e cinco reais da consulta do médico do trabalho, débito do itaú, foi ontem | Já paga · não informado · consulta do médico do trabalho · R$ 195,00 · 14/12/2026 · Itaú |
| 140 | voz | ô anota aí solda foscoper e acetileno quinhentos e dez reais na casa do cobre pra pagar na quarta dia vinte e três | Em aberto · Casa do Cobre · solda foscoper e acetileno · R$ 510,00 · 23/12/2026 · Banco Inter |
| 141 | abreviação | crea anual 612,30 venc 31/01 comp 01/2027 impostos | Em aberto · não informado · CREA anual · R$ 612,30 · 31/01/2027 · Banco Inter |
| 142 | termo comum | Gelo, refri e carne da confraternização: 485 reais, paguei com cartão no sábado | Já paga · não informado · gelo, refri e carne da confraternização · R$ 485,00 · 12/12/2026 · Banco Inter |
| 143 | falta algo | combustível da hilux hoje, posto avenida, cartão, pode pôr | Pergunta o valor da despesa |
| 144 | voz | o pessoal da refrigeração polar parcelou pra gente quatro de trezentos e vinte e cinco a primeira no dia vinte e oito é uma placa inverter | Em aberto · Refrigeração Polar Peças · placa inverter · R$ 1.300,00 · 4, R$ 325,00 em 28/12/2026; R$ 325,00 em 28/01/2027; R$ 325,00 em 28/02/2027; R$ 325,00 em 28/03/2027 · Banco Inter |
| 145 | erro de digitação | mutla do detram 130,16 pgaa hoje | Já paga · não informado · multa do detran · R$ 130,16 · 15/12/2026 · Banco Inter |
| 146 | valor por extenso | setecentos reais de pintura do galpão, acerto em 22 de dezembro, no dinheiro | Em aberto · não informado · pintura do galpão · R$ 700,00 · 22/12/2026 · Banco Inter |
| 147 | termo comum | Joga em Manutenção de veículos: lanterna traseira da van, 118 reais, já quitada | Já paga · não informado · lanterna traseira da van · R$ 118,00 · 15/12/2026 · Banco Inter |
| 148 | abreviação | dominio + hosped. site 96,00 pg itaú 12/12 | Já paga · não informado · domínio e hospedagem do site · R$ 96,00 · 12/12/2026 · Itaú |
| 149 | dúvida | me ajuda a lançar isso? peguei 860 de material fiado na casa do construtor | Pergunta o vencimento |
| 150 | voz | paga e registrada tá a limpeza da caixa d'água duzentos e quarenta só falta lançar no sistema saiu do itaú | Já paga · não informado · limpeza da caixa d'água · R$ 240,00 · 15/12/2026 · Itaú |
| 151 | valor por extenso | trezentos e noventa e nove reais do plano da tim, vence dia 2 de janeiro | Em aberto · não informado · plano da tim · R$ 399,00 · 02/01/2027 · Banco Inter |
| 152 | termo comum | Aquele reboque que usei ontem custou 220, foi pix pelo Itaú | Já paga · não informado · reboque · R$ 220,00 · 14/12/2026 · Itaú |
| 153 | voz | comprei duas bombas de vácuo na frigelar três mil e seiscentos no total seis parcelas a primeira cai no dia quinze de janeiro | Em aberto · Frigelar · duas bombas de vácuo · R$ 3.600,00 · 6, de R$ 600,00, de 15/01/2027 a 15/06/2027 · Banco Inter |
| 154 | abreviação | comb. fiorino 95,00 posto avenida din caixa da loja | Já paga · Posto Avenida · combustível fiorino · R$ 95,00 · 15/12/2026 · Caixa da loja |
| 155 | erro de digitação | lancsa 1.065 de alugel de betonera venc 21/12 cc obra | Em aberto · não informado · aluguel de betoneira · R$ 1.065,00 · 21/12/2026 · Banco Inter |
| 156 | falta algo | a casa do construtor vai cobrar dia 4 de janeiro as tintas, anota a despesa | Pergunta o valor da despesa |
| 157 | termo comum | Exame admissional do técnico novo, R$ 95, paguei na hora com cartão | Já paga · não informado · exame admissional do técnico novo · R$ 95,00 · 15/12/2026 · Banco Inter |
| 158 | voz | o consórcio da van é oitocentos e quarenta por mês lança os próximos dez meses vencendo sempre dia quinze começa em janeiro | Em aberto · não informado · consórcio da van · R$ 840,00 em cada conta · 10 vezes, uma por mês, de 15/01/2027 a 15/10/2027 · Banco Inter |
| 159 | valor por extenso | vinte e dois reais de cópia de chave, paguei hoje | Já paga · não informado · cópia de chave · R$ 22,00 · 15/12/2026 · Banco Inter |
| 160 | abreviação | INSS nov 1.322,48 venc 18/12 comp 11/2026 | Em aberto · não informado · INSS de novembro · R$ 1.322,48 · 18/12/2026 · Banco Inter |
| 161 | erro de digitação | bataria pro controel e pilah 31,80 pagoo | Já paga · não informado · bateria pro controle e pilha · R$ 31,80 · 15/12/2026 · Banco Inter |
| 162 | dúvida | o valor do conserto da lavadora era 560 mas ele ia dar desconto, não sei quanto ficou, vence 20/12 | Pergunta o valor da despesa |
| 163 | termo comum | Reforma do letreiro ficou em 1.450 e o cara aceitou receber dia 8 de janeiro | Em aberto · não informado · reforma do letreiro · R$ 1.450,00 · 08/01/2027 · Banco Inter |
| 164 | voz | registra que eu dei quarenta reais de gorjeta pro pessoal da carga do caixa da loja | Já paga · não informado · gorjeta pro pessoal da carga · R$ 40,00 · 15/12/2026 · Caixa da loja |
| 165 | valor por extenso | nove mil e seiscentos da carreta de condensadoras, frete, em três vezes, 20 de janeiro a primeira | Em aberto · não informado · frete da carreta de condensadoras · R$ 9.600,00 · 3, R$ 3.200,00 em 20/01/2027; R$ 3.200,00 em 20/02/2027; R$ 3.200,00 em 20/03/2027 · Banco Inter |
| 166 | falta algo | 1.280 de equipamento de proteção, comprado hoje a prazo | Pergunta o vencimento |
| 167 | abreviação | casa do cobre 455 fluxo+vareta venc 16/12 manutenção | Em aberto · Casa do Cobre · fluxo e vareta · R$ 455,00 · 16/12/2026 · Banco Inter |
| 168 | termo comum | Conta de luz do apartamento dos técnicos, Enel, 178,60, vencimento 26/12 | Em aberto · Enel Energia · conta de luz do apartamento dos técnicos · R$ 178,60 · 26/12/2026 · Banco Inter |
| 169 | erro de digitação | dentadura da serar circular e discos 142 rial casa do construdor pix | Já paga · Casa do Construtor · discos e lâmina da serra circular · R$ 142,00 · 15/12/2026 · Banco Inter |
| 170 | voz | paguei o curso do rafael de vrf oitocentos reais na sexta passada foi transferência | Já paga · não informado · curso de VRF do rafael · R$ 800,00 · 11/12/2026 · Banco Inter |
| 171 | valor por extenso | dois mil cento e cinquenta de conserto do motor da hilux no toninho, dividido em cinco, primeira dia 28 | Em aberto · Oficina do Toninho · conserto do motor da hilux · R$ 2.150,00 · 5, de R$ 430,00, de 28/12/2026 a 28/04/2027 · Banco Inter |
| 172 | termo comum | Boleto da associação comercial: 88 reais, dia 29 | Em aberto · não informado · associação comercial · R$ 88,00 · 29/12/2026 · Banco Inter |
| 173 | abreviação | almoço 3 pax 97,50 hj cartão inter alimentação | Já paga · não informado · almoço 3 pessoas · R$ 97,50 · 15/12/2026 · Banco Inter |
| 174 | falta algo | coloca uma despesa paga de ontem, foi no itaú, estacionamento do shopping | Pergunta o valor da despesa |
| 175 | voz | cento e sessenta do cara que desentupiu o dreno do banheiro acertei ontem em dinheiro do caixa da loja | Já paga · não informado · desentupimento do dreno do banheiro · R$ 160,00 · 14/12/2026 · Caixa da loja |
| 176 | erro de digitação | iternet fibra novaa 209,90 vnec 05/01, 12 mesess | Em aberto · não informado · internet fibra nova · R$ 209,90 em cada conta · 12 vezes, uma por mês, de 05/01/2027 a 05/12/2027 · Banco Inter |
| 177 | termo comum | Peguei mais óleo de compressor na Refrigeração Polar, 264 reais, ficou pro dia 30 | Em aberto · Refrigeração Polar Peças · óleo de compressor · R$ 264,00 · 30/12/2026 · Banco Inter |
| 178 | valor por extenso | quinze mil do telhado novo, cinco parcelas, 10 de janeiro começa | Em aberto · não informado · telhado novo · R$ 15.000,00 · 5, de R$ 3.000,00, de 10/01/2027 a 10/05/2027 · Banco Inter |
| 179 | dúvida | paguei duzentos e pouquinho de peça pro portão, pode lançar? | Pergunta o valor da despesa |
| 180 | abreviação | adiant. vendedor 500 itaú transf hj | Já paga · não informado · adiantamento vendedor · R$ 500,00 · 15/12/2026 · Itaú |
| 181 | voz | o imposto da nota de serviço novecentos e trinta e quatro reais categoria impostos é pra dia vinte | Em aberto · não informado · imposto da nota de serviço · R$ 934,00 · 20/12/2026 · Banco Inter |
| 182 | termo comum | Tá faltando lançar a serra copo que comprei semana passada, 84 reais, paga no Inter | Já paga · não informado · serra copo · R$ 84,00 · 15/12/2026 · Banco Inter |
| 183 | erro de digitação | freitas advocasia 1.250 mensla venc 30/12 | Em aberto · não informado · mensalidade (freitas advocasia) · R$ 1.250,00 · 30/12/2026 · Banco Inter |
| 184 | falta algo | vence sexta o boleto da manutenção do elevador, bota no sistema | Pergunta o valor da despesa |
| 185 | valor por extenso | mil novecentos e noventa de notebook, dez vezes sem juros, primeira em 9 de janeiro | Em aberto · não informado · notebook · R$ 1.990,00 · 10, de R$ 199,00, de 09/01/2027 a 09/10/2027 · Banco Inter |
| 186 | abreviação | 10x 89,90 celular téc. cartão 1ª 12/01 | Em aberto · não informado · celular técnico · R$ 899,00 · 10, de R$ 89,90, de 12/01/2027 a 12/10/2027 · Banco Inter |
| 187 | voz | sobre a obra do mercado a gente alugou uma plataforma elevatória dois mil e oitocentos por boleto dia vinte e oito centro de custo obras | Em aberto · não informado · plataforma elevatória, obra do mercado · R$ 2.800,00 · 28/12/2026 · Banco Inter |
| 188 | termo comum | Remédio pro kit de primeiros socorros, 57 conto, foi no meu cartão do Itaú hoje | Já paga · não informado · kit de primeiros socorros · R$ 57,00 · 15/12/2026 · Itaú |
| 189 | erro de digitação | comsumo de agua da obar 76,45 venc 19/12 | Em aberto · não informado · consumo de água da obra · R$ 76,45 · 19/12/2026 · Banco Inter |
| 190 | falta algo | 2.400 pra imobiliária central, caução da sala, lança | Pergunta o vencimento ou se já foi paga |
| 191 | voz | quero lançar a limpeza dos uniformes lavanderia setenta e cinco toda semana quatro semanas a partir de sexta agora | Em aberto · não informado · lavanderia dos uniformes · R$ 75,00 em cada conta · 4 vezes, uma por semana, de 18/12/2026 a 08/01/2027 · Banco Inter |
| 192 | valor por extenso | quarenta e nove e noventa do streaming de música da loja, cartão, já caiu | Já paga · não informado · streaming de música da loja · R$ 49,90 · 15/12/2026 · Banco Inter |
| 193 | abreviação | vist. veicular 2 vans 260 pg 11/12 pix inter | Já paga · não informado · vistoria veicular 2 vans · R$ 260,00 · 11/12/2026 · Banco Inter |
| 194 | termo comum | Os panfletos ficaram prontos, 350 reais, pago pro rapaz na entrega que é quinta | Em aberto · não informado · panfletos · R$ 350,00 · 17/12/2026 · Banco Inter |
| 195 | voz | joga no sistema trezentos e oitenta e cinco de gasolina do mês da moto posto avenida vencimento cinco de janeiro | Em aberto · Posto Avenida · gasolina do mês da moto · R$ 385,00 · 05/01/2027 · Banco Inter |
| 196 | erro de digitação | juroz do checke especal 63,20 dezconto no itau honte | Já paga · não informado · juros do cheque especial · R$ 63,20 · 14/12/2026 · Itaú |
| 197 | dúvida | 700 por mês ou 700 no total, o vigia não explicou... lança pra dia 5/1 | Pergunta o valor da despesa |
| 198 | valor por extenso | oitocentos e dez de toalha, sabonete e papel pros banheiros, atacado, vence 22 | Em aberto · não informado · toalha, sabonete e papel pros banheiros · R$ 810,00 · 22/12/2026 · Banco Inter |
| 199 | termo comum | Anuidade do software de orçamento, 1.188 por ano, 3 anos, primeira em 20 de janeiro | Em aberto · não informado · anuidade do software de orçamento · R$ 1.188,00 em cada conta · 3 vezes, uma por ano, de 20/01/2027 a 20/01/2029 · Banco Inter |
| 200 | abreviação | chq 980 pedreiro, itaú, pg hj | Já paga · não informado · pedreiro · R$ 980,00 · 15/12/2026 · Itaú |
| 201 | abreviação | uber 32 pago | Já paga · não informado · uber · R$ 32,00 · 15/12/2026 · Banco Inter |
| 202 | voz | a minha esposa passou na farmácia e pegou a caixa de máscara e álcool pra oficina deu cinquenta e quatro reais ela já pagou no débito do inter | Já paga · não informado · caixa de máscara e álcool pra oficina · R$ 54,00 · 15/12/2026 · Banco Inter |
| 203 | termo comum | Contabiliza pra mim a anuidade do conselho, R$ 518,00, com vencimento no último dia deste mês | Em aberto · não informado · anuidade do conselho · R$ 518,00 · 31/12/2026 · Banco Inter |
| 204 | erro de digitação | sinhora da limpesa trose a nota dos produtos, 97,60, acrtei com ela anteonte | Já paga · não informado · produtos de limpeza · R$ 97,60 · 13/12/2026 · Banco Inter |
| 205 | valor por extenso | o sobrinho do dono pintou as três portas e cobrou seiscentos e vinte, combinei de acertar na véspera de Natal | Em aberto · não informado · pintura das três portas · R$ 620,00 · 24/12/2026 · Banco Inter |
| 206 | falta algo | o rapaz da dedetização vem receber depois de amanhã, já deixa apontado | Errou |
| 207 | voz | débito do itaú hoje de manhã setenta e nove e noventa foi a assinatura do programa de ponto | Já paga · não informado · assinatura do programa de ponto · R$ 79,90 · 15/12/2026 · Itaú |
| 208 | termo comum | Tive que substituir o para-brisa da Hilux. O vidraceiro fez em 4 vezes de R$ 285, e a primeira só cai em 20 de janeiro. | Em aberto · não informado · para-brisa da Hilux · R$ 1.140,00 · 4, R$ 285,00 em 20/01/2027; R$ 285,00 em 20/02/2027; R$ 285,00 em 20/03/2027; R$ 285,00 em 20/04/2027 · Banco Inter |
| 209 | abreviação | casa do construtor - lona 8x5 - 168,00 - pix feito | Já paga · Casa do Construtor · lona 8x5 · R$ 168,00 · 15/12/2026 · Banco Inter |
| 210 | voz | aqui é a renata do financeiro chegou uma cobrança da frigelar de duas latas de nitrogênio não perdão de óleo sintético no valor de trezentos e doze reais para pagamento em vinte e nove de dezembro | Em aberto · Frigelar · óleo sintético · R$ 312,00 · 29/12/2026 · Banco Inter |
| 211 | dúvida | será que dá pra colocar uns cem reais ou cento e vinte de gelo pra obra? paguei hoje | Pergunta o valor da despesa |
| 212 | erro de digitação | apota ai taxi 43 reias dinhiro do caxa da loja | Já paga · não informado · táxi · R$ 43,00 · 15/12/2026 · Caixa da loja |
| 213 | termo comum | Patrocínio do time de futebol do bairro: quinhentinhos, prometi entregar dia 19 | Errou |
| 214 | valor por extenso | sete mil reais de sinal do elevador novo, cai no boleto de quatorze de janeiro | Em aberto · não informado · sinal do elevador novo · R$ 7.000,00 · 14/01/2027 · Banco Inter |
| 215 | abreviação | posto avenida arla 32 20L 110,00 cc manutenção venc 21/12 | Em aberto · Posto Avenida · arla 32 20L · R$ 110,00 · 21/12/2026 · Banco Inter |
| 216 | voz | olha eu tô na estrada e o pneu estourou o borracheiro cobrou oitenta e cinco eu fiz o pix dele aqui mesmo | Já paga · não informado · borracheiro · R$ 85,00 · 15/12/2026 · Banco Inter |
| 217 | falta algo | R$ 1.340 pelo projeto elétrico do galpão | Pergunta o vencimento ou se já foi paga |
| 218 | termo comum | Debita do Itaú a passagem do Rafael pra Brasília, comprada ontem por 214 reais | Já paga · não informado · passagem do Rafael pra Brasília · R$ 214,00 · 14/12/2026 · Itaú |
| 219 | erro de digitação | mensaldiade da camara de dirigntes lojsitas 145 vnce dia 23 | Em aberto · não informado · mensalidade da câmara de dirigentes lojistas · R$ 145,00 · 23/12/2026 · Banco Inter |
| 220 | voz | o galpão do lado vai alugar pra gente guardar as condensadoras são oitocentos por mês durante cinco meses e o primeiro pagamento é no dia sete de janeiro | Em aberto · não informado · aluguel do galpão do lado · R$ 800,00 em cada conta · 5 vezes, uma por mês, de 07/01/2027 a 07/05/2027 · Banco Inter |
| 221 | valor por extenso | dezoito reais e setenta de fotocópia, saiu da gaveta, quer dizer, do caixa da loja | Já paga · não informado · fotocópia · R$ 18,70 · 15/12/2026 · Caixa da loja |
| 222 | termo comum | Energia | Errou |
| 223 | abreviação | toninho: pastilha + disco fiorino 690, 2x, 1ª 05/01 | Em aberto · Oficina do Toninho · pastilha e disco fiorino · R$ 690,00 · 2, R$ 345,00 em 05/01/2027; R$ 345,00 em 05/02/2027 · Banco Inter |
| 224 | voz | tem um vale que eu dei pro ajudante de duzentos reais ontem no fim do expediente transferi do inter aponta aí como despesa | Já paga · não informado · vale do ajudante · R$ 200,00 · 14/12/2026 · Banco Inter |
| 225 | termo comum | O rapaz do toldo termina amanhã e quer receber na hora: 940 reais | Em aberto · não informado · toldo · R$ 940,00 · 16/12/2026 · Banco Inter |
| 226 | dúvida | uma parte do jantar com o arquiteto é minha, o resto é da empresa, lança aí, já paguei | Pergunta o valor da despesa |
| 227 | erro de digitação | refirgeração polar mandou chave de serivço e vavulas 377,80 pra 04/01 cateogria peças e materiais | Em aberto · Refrigeração Polar Peças · chave de serviço e válvulas · R$ 377,80 · 04/01/2027 · Banco Inter |
| 228 | valor por extenso | dois mil e oitenta de rescisão do ajudante, tem que sair até sexta por transferência | Em aberto · não informado · rescisão do ajudante · R$ 2.080,00 · 18/12/2026 · Banco Inter |
| 229 | voz | quanto ao material de escritório que a secretária comprou pela internet foram cento e sessenta e sete e quarenta no cartão e já foi pago no dia nove | Já paga · não informado · material de escritório · R$ 167,40 · 09/12/2026 · Banco Inter |
| 230 | abreviação | licenciamento 2 vans 342,00 quit. 11/12 itaú impostos | Já paga · não informado · licenciamento 2 vans · R$ 342,00 · 11/12/2026 · Itaú |
| 231 | termo comum | Ó, o dentista do convênio dos funcionários: 48 por cabeça, somos dez, então 480 redondos, vence dia 30 | Em aberto · não informado · convênio odontológico dos funcionários · R$ 480,00 · 30/12/2026 · Banco Inter |
| 232 | falta algo | a gente fechou com a empresa de monitoramento, primeiro pagamento em 10 de janeiro, deixa no contas a pagar | Errou |
| 233 | voz | a imobiliária central cobrou à parte o conserto da fechadura do galpão noventa e oito reais eu liquidei agorinha pelo itaú | Já paga · Imobiliária Central · conserto da fechadura do galpão · R$ 98,00 · 15/12/2026 · Itaú |
| 234 | erro de digitação | oculos de protesão 12 un 198 reiais pagto dia 22/12 csa do construtor obras | Errou |
| 235 | termo comum | Retirei 65 reais do caixa da loja pra comprar o bolo do aniversário da Ana | Já paga · não informado · bolo do aniversário da Ana · R$ 65,00 · 15/12/2026 · Caixa da loja |
| 236 | valor por extenso | três mil e trezentos do estande na feira, competência janeiro, vencimento em 15 de janeiro | Em aberto · não informado · estande na feira · R$ 3.300,00 · 15/01/2027 · Banco Inter |
| 237 | abreviação | tarifa pacote serviços itaú 59,00 debitada hj | Já paga · não informado · tarifa pacote de serviços · R$ 59,00 · 15/12/2026 · Itaú |
| 238 | voz | meu irmão emprestou a betoneira mas quebrou a correia aí eu mandei arrumar na oficina do toninho vai custar cento e cinquenta e cinco e eu acerto segunda que vem | Em aberto · Oficina do Toninho · conserto da correia da betoneira · R$ 155,00 · 21/12/2026 · Banco Inter |
| 239 | termo comum | Seguro de vida em grupo, 12 prestações de R$ 96,50, começando no dia 28 | Em aberto · não informado · seguro de vida em grupo · R$ 1.158,00 · 12, de R$ 96,50, de 28/12/2026 a 28/11/2027 · Banco Inter |
| 240 | falta algo | deu ruim no notebook da Ana, troquei a tela, passei no crédito | Pergunta o valor da despesa |
| 241 | erro de digitação | enle sala 3 R$ 154,22 vencto 30.12 | Em aberto · Enel Energia · conta de luz da sala 3 · R$ 154,22 · 30/12/2026 · Banco Inter |
| 242 | voz | reserva aí no contas a pagar a parcela única do alvará de funcionamento quatrocentos e doze reais até o dia vinte e dois de janeiro | Em aberto · não informado · alvará de funcionamento · R$ 412,00 · 22/01/2027 · Banco Inter |
| 243 | valor por extenso | cento e trinta e cinco pra lavar os tapetes do showroom, paga, dinheiro, caixa da loja | Já paga · não informado · lavagem dos tapetes do showroom · R$ 135,00 · 15/12/2026 · Caixa da loja |
| 244 | termo comum | Foi-se embora mais um celular de técnico: 1.099 do aparelho novo, pago no Pix pelo Inter nesta manhã | Já paga · não informado · celular novo de técnico · R$ 1.099,00 · 15/12/2026 · Banco Inter |
| 245 | dúvida | 2.500 do consultor, mas tem imposto retido e não sei se entra cheio ou líquido, vence dia 20 | Pergunta o valor da despesa |
| 246 | abreviação | casa do cobre / niple + luva + curva / 284,90 / bol 08-01 | Em aberto · Casa do Cobre · niple, luva e curva · R$ 284,90 · 08/01/2027 · Banco Inter |
| 247 | voz | quinta eu tenho que entregar o cheque de mil trezentos e setenta do rapaz que fez o piso da recepção | Em aberto · não informado · piso da recepção · R$ 1.370,00 · 17/12/2026 · Banco Inter |
| 248 | termo comum | Joga no Administrativo a renovação da caixa postal nos Correios, 176 reais, já paga na sexta | Já paga · não informado · renovação da caixa postal nos Correios · R$ 176,00 · 11/12/2026 · Banco Inter |
| 249 | erro de digitação | 850 di frete da maquina pra Rio Verde, o caminhoeniro recebe na entrga dia 18 | Em aberto · não informado · frete da máquina pra Rio Verde · R$ 850,00 · 18/12/2026 · Banco Inter |
| 250 | falta algo | sobrou pra mim pagar o conserto da cerca do vizinho, 530 | Pergunta o vencimento ou se já foi paga |
