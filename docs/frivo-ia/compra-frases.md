# Pedir a compra da peça que falta: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-compra-frases-pg.test.ts`, contra o banco de teste. Empresa, clientes, peças e fornecedores são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa a peça como foi dita, com o erro junto. O Frivo confere se houve pedido, acha a OS, calcula o que falta com a mesma conta da tela, acha a peça no cadastro e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como foi medido:** 250 frases escritas por quem não viu o código. A versão do ar não tem esta ação: nenhuma das 250 virava cartão. As levas 1 a 4 serviram para escrever a regra. A leva 5 foi medida com a regra pronta, antes de corrigir, e mostra como ela se sai com frase nova. O número da leva 5 pode estar alto em até 10 frases: o medidor de então contava como certa a frase que pede pergunta e não foi reconhecida. O medidor já foi corrigido, e a tabela abaixo usa o novo.

| Leva | Frases | Na primeira medida | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 47 | `dois capacitores de 35 e dois de 45`: a medida solta vale para a peça dita antes. |
| 2 | 50 | 46 | `tubo 1/4` era lido como 1º de abril, e a conversa perguntava o período. |
| 3 | 50 | 44 | `quatro um zero a` é o R-410A, e `de um quarto` é o tubo de 1/4. |
| 4 | 50 | 45 | `falt. os 302` e `preciso do que está em falta` não valiam como pedido. |
| 5 | 50 | 40 | Com a regra pronta. Depois: `consegue`, `manda vir`, `fecha com`, `comp. rot.`. |

As frases das levas 1 a 4 foram lidas antes de a regra ser escrita. O número que vale como previsão é o da leva 5.

**O outro lado, o alarme falso:** consultas, recados e compras já feitas que a regra toma por pedido. Nas 100 primeiras frases parecidas eram 4 na primeira medida. Nas 50 de conferência, medidas com a regra pronta, foram 6 e depois corrigidas. Passar por aqui não grava nada: o cartão espera o Confirmar.

## Resultado

Alarme falso: 0 de 150 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 55 de 57 |
| termo comum | 55 de 55 |
| abreviação | 34 de 34 |
| erro de digitação | 27 de 30 |
| valor por extenso | 31 de 31 |
| falta algo | 22 de 22 |
| dúvida | 21 de 21 |
| Todas | 245 de 250 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | pede pra mim o que tá faltando da os trezentos e um | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 2 | termo comum | Preciso do compressor da OS 301, pode pedir | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 3 | abreviação | comprar mat. faltante OS-302 | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 4 | erro de digitação | pedri 2 capacitro 35 pra estoqe | Sem OS · 2 × Capacitor 35 µF 440 V |
| 5 | valor por extenso | cinco metros de tubo de cobre um quarto pra padaria, pede na casa do cobre | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · Casa do Cobre |
| 6 | falta algo | compra um capacitor | Pergunta qual peça para "capacitor": Capacitor 35 µF 440 V; Capacitor 45 µF 440 V |
| 7 | voz | o motor ventilador da padaria pão quente tem que comprar até sexta | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 8 | termo comum | Duas placas universais na Frigelar, para deixar de reserva | Sem OS · 2 × Placa eletrônica universal · Frigelar |
| 9 | abreviação | os 302: tubo 1/4 10m, pedir | OS-302, Padaria Pão Quente · 10 × Tubo de cobre 1/4 |
| 10 | erro de digitação | copmra o compresor do hopsital que ta sem gelra na uti | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 11 | dúvida | pede o que falta da escola horizonte | Pergunta qual OS: OS-304, Corretiva, 15/12 às 08:00, Rafael Lima; OS-303, Corretiva, 15/12 às 08:00, Rafael Lima |
| 12 | voz | a gente tá sem gás quatro um zero compra dez quilos na refrigeração polar | Sem OS · 10 × Fluido refrigerante R-410A · Refrigeração Polar Peças |
| 13 | termo comum | Solicita à Polar um compressor de 18.000 | Sem OS · 1 × Compressor rotativo 18.000 · Refrigeração Polar Peças |
| 14 | valor por extenso | três capacitores de quarenta e cinco pra repor, sem pressa | Sem OS · 3 × Capacitor 45 µF 440 V |
| 15 | falta algo | pede o material que falta | Pergunta de qual OS é a peça que falta |
| 16 | voz | pro serviço da câmara fria da padaria falta peça né manda comprar tudo que falta | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 17 | abreviação | ped. compra: 20 m tubo 3/8, casa do cobre, p/ 21/12 | Sem OS · 20 × Tubo de cobre 3/8 · Casa do Cobre |
| 18 | termo comum | Uma correia nova para o ventilador, pede também um rolamento 6203 | Sem OS · 1 × Correia · 1 × Rolamento 6203 |
| 19 | erro de digitação | os 301 faltta o conpressor, pedi na friglar urgnete | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Frigelar |
| 20 | voz | compra um motor ventilador da condensadora pra mim | Sem OS · 1 × Motor ventilador da condensadora |
| 21 | valor por extenso | quatro quilos de fluido R-410A e duas placas eletrônicas, pedido avulso | Sem OS · 4 × Fluido refrigerante R-410A · 2 × Placa eletrônica universal |
| 22 | termo comum | Para a UTI do Santa Clara, encomenda o que não tem no estoque | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 23 | dúvida | pede o motor ventilador | Pergunta qual peça para "motor ventilador": Motor ventilador da condensadora; Motor ventilador do evaporador |
| 24 | abreviação | os 303 +2 capac. 45 | OS-303, Escola Horizonte · 2 × Capacitor 45 µF 440 V |
| 25 | voz | na os trezentos e quatro vou precisar de um dreno flexível cinco metros pede aí | OS-304, Escola Horizonte · 5 × Dreno flexível |
| 26 | falta algo | compra os capacitores de 35 da OS 301 | Pergunta a quantidade de Capacitor 35 µF 440 V (em estoque: 4 un) |
| 27 | termo comum | Encomendar na Casa do Cobre os tubos que faltam na OS-302 | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · Casa do Cobre |
| 28 | erro de digitação | presciso de 1 maçarcio novo, pede ai por 180 | Sem OS · 1 × Maçarcio |
| 29 | valor por extenso | um compressor doze mil a mil duzentos e cinquenta na polar, é pro hospital | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 30 | voz | me faz um pedido de compra de seis metros de tubo três oitavos e dois capacitores de trinta e cinco | Sem OS · 6 × Tubo de cobre 3/8 · 2 × Capacitor 35 µF 440 V |
| 31 | termo comum | OS-302: só o motor, o tubo eu já comprei | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 32 | abreviação | pedir faltantes os301 forn. polar prazo 17/12 | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 33 | dúvida | compra tubo de cobre, uns 15 metros | Pergunta qual peça para "tubo de cobre": Tubo de cobre 1/4; Tubo de cobre 3/8 |
| 34 | voz | o técnico falou que o split da uti precisa do compressor corre e pede pra amanhã | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 35 | erro de digitação | pade 3 plcas eletornicas universal | Sem OS · 3 × Placa eletrônica universal |
| 36 | termo comum | Encomenda 50 abraçadeiras e 2 rolos de fita isolante na Casa do Construtor | Sem OS · 50 × Abraçadeiras · 2 × Fita isolante · Casa do Construtor |
| 37 | valor por extenso | doze quilos de gás R-410A, para o dia vinte e dois | Sem OS · 12 × Fluido refrigerante R-410A |
| 38 | falta algo | o que falta da OS 303, manda pedir | Pergunta a peça a comprar: nenhum material previsto está em falta na OS-303 |
| 39 | voz | pode comprar o tubo e o motor da os da padaria | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · 1 × Motor ventilador do evaporador |
| 40 | termo comum | Hospital Santa Clara: pedir compressor e mais 1 quilo de gás R-410A | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · 1 × Fluido refrigerante R-410A |
| 41 | abreviação | 1 mot. vent. evaporador p/ os 302, frigelar | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · Frigelar |
| 42 | erro de digitação | pedir sensro de temperatura 2 unidaeds pra os 304 | OS-304, Escola Horizonte · 2 × Sensro de temperatura |
| 43 | voz | escuta tá acabando capacitor de quarenta e cinco no estoque compra dez | Sem OS · 10 × Capacitor 45 µF 440 V |
| 44 | dúvida | acho que precisa de peça pro ar da secretaria, compra o que falta | Pergunta a peça a comprar: nenhum material previsto está em falta na OS-304 |
| 45 | termo comum | Providencia a compra do que falta para a câmara fria não segurar mais o serviço, OS 302, entrega até quinta | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 46 | valor por extenso | dois compressores rotativos de dezoito mil, orçamento de mil e quinhentos cada | Sem OS · 2 × Compressor rotativo 18.000 |
| 47 | abreviação | os301 compressor urg. | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 48 | voz | faz a compra da peça que a os trezentos e um tá esperando lá na frigelar | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Frigelar |
| 49 | falta algo | pede gás pra gente na polar | Pergunta a quantidade de Fluido refrigerante R-410A (em estoque: 11,3 kg) |
| 50 | termo comum | Solicitar 8 metros de tubo de cobre 1/4, entrega até dia 23 | Sem OS · 8 × Tubo de cobre 1/4 |
| 51 | termo comum | Manda comprar o motor do evaporador da Pão Quente | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 52 | voz | ó o hospital tá com a uti parada preciso que peça o compressor hoje ainda na polar | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 53 | abreviação | 5 kg R410A, polar | Sem OS · 5 × Fluido refrigerante R-410A · Refrigeração Polar Peças |
| 54 | erro de digitação | fata peça na os 302 copmra tduo | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 55 | valor por extenso | dez metros do tubo de cobre três oitavos, na casa do cobre, até sábado | Sem OS · 10 × Tubo de cobre 3/8 · Casa do Cobre |
| 56 | falta algo | preciso de um compressor, pede | Pergunta qual peça para "compressor": Compressor rotativo 12.000; Compressor rotativo 18.000 |
| 57 | voz | sabe aquela preventiva da sala cinco da escola pede mais um capacitor de quarenta e cinco pra garantir | Errou |
| 58 | termo comum | Abre um pedido com o que está faltando na OS-301 e marca a entrega para amanhã | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 59 | abreviação | compra 4 placa univ. p/ estoque | Sem OS · 4 × Placa eletrônica universal |
| 60 | dúvida | compra o que falta pra escola e manda entregar lá | Pergunta qual OS: OS-304, Corretiva, 15/12 às 08:00, Rafael Lima; OS-303, Corretiva, 15/12 às 08:00, Rafael Lima |
| 61 | erro de digitação | pdido: 1 moto ventialdor da condensdora, frigelra | Sem OS · 1 × Motor ventilador da condensadora · Frigelar |
| 62 | voz | acabou a solda prata pede meio quilo lá na casa do cobre | Sem OS · 0,5 × Solda prata · Casa do Cobre |
| 63 | termo comum | Dois capacitores de 35 e dois de 45: faz a compra | Sem OS · 2 × Capacitor 35 µF 440 V · 2 × Capacitor 45 µF 440 V |
| 64 | valor por extenso | trinta metros de cano de PVC de vinte e cinco pra OS 304 | OS-304, Escola Horizonte · 30 × Cano de PVC de vinte e cinco |
| 65 | voz | tá faltando coisa na os da padaria então compra por favor com prazo pra segunda | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 66 | falta algo | pede uns tubos 1/4 pra deixar no estoque | Pergunta a quantidade de Tubo de cobre 1/4 (em estoque: 3 m) |
| 67 | abreviação | os 301, compressor 12k, 1 un, R$ 1.190 | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 68 | termo comum | Motor ventilador da OS-302, quero da Refrigeração Polar | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · Refrigeração Polar Peças |
| 69 | erro de digitação | maz 2 quilos de fluído refrigernte 410 | Sem OS · 2 × Fluido refrigerante R-410A |
| 70 | voz | o rafael pediu uma bomba de dreno nova pra aquela da secretaria compra uma | OS-304, Escola Horizonte · 1 × Bomba de dreno |
| 71 | valor por extenso | sete metros de tubo um quarto na obra da padaria, melhor sobrar | OS-302, Padaria Pão Quente · 7 × Tubo de cobre 1/4 |
| 72 | termo comum | Fecha com a Frigelar 1 compressor 18.000 e 3 kg de R-410A | Sem OS · 1 × Compressor rotativo 18.000 · 3 × Fluido refrigerante R-410A · Frigelar |
| 73 | dúvida | o hospital precisa de capacitor, né? compra | Pergunta a quantidade de Capacitor 35 µF 440 V (em estoque: 4 un) |
| 74 | abreviação | falt. os 302 c/ casa do cobre | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Casa do Cobre |
| 75 | voz | pede aí dois controles remotos universais e uma pilha de cada não só os dois controles | Sem OS · 2 × Controles remotos universais |
| 76 | erro de digitação | o tubo da 302 flata conprar | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 |
| 77 | termo comum | Reponha 6 capacitores 35 µF com a Polar até o dia 28 | Sem OS · 6 × Capacitor 35 µF 440 V · Refrigeração Polar Peças |
| 78 | falta algo | compra o material da OS-304 | Pergunta a peça a comprar: nenhum material previsto está em falta na OS-304 |
| 79 | valor por extenso | um compressor rotativo de doze mil, avulso mesmo, pro estoque | Sem OS · 1 × Compressor rotativo 12.000 |
| 80 | voz | vê o que precisa pra consertar a câmara fria da pão quente e já manda o pedido | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 81 | abreviação | 2 mot. vent. cond. + 1 placa eletr. | Sem OS · 2 × Motor ventilador da condensadora · 1 × Placa eletrônica universal |
| 82 | termo comum | Quero o pedido do compressor do Hospital Santa Clara com a Frigelar por 1.300 | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Frigelar |
| 83 | voz | manda buscar três metros de tubo três oitavos hoje na casa do cobre | Sem OS · 3 × Tubo de cobre 3/8 · Casa do Cobre |
| 84 | erro de digitação | comrpa 1 vaccuometro e 2 mangeira de manifold | Sem OS · 1 × Vaccuometro · 2 × Mangeira de manifold |
| 85 | dúvida | pede placa, a universal | Pergunta a quantidade de Placa eletrônica universal |
| 86 | valor por extenso | vinte capacitores, metade de trinta e cinco, metade de quarenta e cinco: dez de trinta e cinco e dez de quarenta e cinco | Sem OS · 10 × Capacitor 35 µF 440 V · 10 × Capacitor 45 µF 440 V |
| 87 | termo comum | Falta peça para o split da UTI. Pede. | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 88 | voz | pra os trezentos e três me compra um filtro de ar lavável de trinta por sessenta | OS-303, Escola Horizonte · 1 × Filtro de ar lavável de trinta por sessenta |
| 89 | abreviação | os 302 só tubo, 5m, forn. cobre casa do cobre | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · Casa do Cobre |
| 90 | termo comum | Compre um motor do ventilador do evaporador para ficar de reserva, sem OS | Sem OS · 1 × Motor ventilador do evaporador |
| 91 | erro de digitação | uregnte compresosr os 301 pra hj | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 92 | voz | compra lá na casa do construtor cem parafusos e cem buchas de oito | Sem OS · 100 × Parafusos · 100 × Buchas de oito · Casa do Construtor |
| 93 | falta algo | tubo pra OS 301, pede | Pergunta qual peça para "tubo": Tubo de cobre 1/4; Tubo de cobre 3/8 |
| 94 | valor por extenso | quinze quilos de gás quatrocentos e dez, polar, pra dia trinta | Sem OS · 15 × Fluido refrigerante R-410A · Refrigeração Polar Peças |
| 95 | termo comum | A OS 302 está parada por falta de motor ventilador; providencia | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 96 | voz | quero que peça os faltantes do santa clara e fala que é prioridade | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 97 | abreviação | 1 comp. 18000 refrig. polar 1.650 | Sem OS · 1 × Compressor rotativo 18.000 · Refrigeração Polar Peças |
| 98 | termo comum | Duas chaves de flange e um alargador para os técnicos | Sem OS · 2 × Chaves de flange · 1 × Alargador |
| 99 | voz | pede mais uma placa eletrônica universal e coloca na os trezentos e quatro | OS-304, Escola Horizonte · 1 × Placa eletrônica universal |
| 100 | dúvida | compra as peças daquele serviço de ontem | Pergunta de qual OS é a peça que falta |
| 101 | valor por extenso | oito metros do tubo de um quarto e um motor de evaporador pra trezentos e dois | OS-302, Padaria Pão Quente · 8 × Tubo de cobre 1/4 · 1 × Motor ventilador do evaporador |
| 102 | voz | eu quero fazer um pedido pra refrigeração polar é um compressor de doze mil e dois capacitores de trinta e cinco | Sem OS · 1 × Compressor rotativo 12.000 · 2 × Capacitor 35 µF 440 V · Refrigeração Polar Peças |
| 103 | termo comum | O que a OS-302 precisa e não tem, pede na Polar | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Refrigeração Polar Peças |
| 104 | abreviação | compressor p/ hosp. sta clara, polar, 18/12 | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 105 | erro de digitação | encomneda 12 mtros de tubo 3/8 | Sem OS · 12 × Tubo de cobre 3/8 |
| 106 | falta algo | falta peça na os 303? então compra | Pergunta a peça a comprar: nenhum material previsto está em falta na OS-303 |
| 107 | voz | o motor da câmara fria queimou pede outro pra padaria até quarta que é amanhã | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 108 | termo comum | Nitrogênio: 1 cilindro, pedir hoje | Sem OS · 1 × Nitrogênio |
| 109 | dúvida | pede dois compressores rotativos | Pergunta qual peça para "compressores rotativos": Compressor rotativo 12.000; Compressor rotativo 18.000 |
| 110 | abreviação | ped. avulso 3 capac 45uF frigelar | Sem OS · 3 × Capacitor 45 µF 440 V · Frigelar |
| 111 | valor por extenso | setecentos reais, uma placa eletrônica universal, pode comprar | Sem OS · 1 × Placa eletrônica universal |
| 112 | voz | lá na escola na os da secretaria o técnico quer um metro e meio de isolamento térmico compra | Errou |
| 113 | termo comum | Santa Clara sem compressor: comprar o da OS com urgência | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 114 | erro de digitação | os302 pede o qeu flata p dia 17 | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 115 | falta algo | compra capacitor de 45 | Pergunta a quantidade de Capacitor 45 µF 440 V (em estoque: 9 un) |
| 116 | voz | tá na hora de repor o estoque pede cinco capacitores de trinta e cinco cinco de quarenta e cinco e três placas universais | Sem OS · 5 × Capacitor 35 µF 440 V · 5 × Capacitor 45 µF 440 V · 3 × Placa eletrônica universal |
| 117 | termo comum | Casa do Cobre, 25 metros de tubo 1/4, entrega na segunda | Sem OS · 25 × Tubo de cobre 1/4 · Casa do Cobre |
| 118 | abreviação | os 301 pç faltante, pedir já | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 119 | valor por extenso | um motor ventilador de condensadora por quatrocentos e vinte na frigelar | Sem OS · 1 × Motor ventilador da condensadora · Frigelar |
| 120 | voz | aproveita e compra umas coisas pra preventiva da os trezentos e três quatro filtros e um litro de detergente | OS-303, Escola Horizonte · 4 × Filtros · 1 × Detergente |
| 121 | erro de digitação | o tubo de cobre da paadria, pede 5 m | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 |
| 122 | dúvida | o santa clara precisa de alguma coisa? compra mais capacitor de 35 pra lá | Pergunta a quantidade de Capacitor 35 µF 440 V (em estoque: 4 un) |
| 123 | termo comum | Inclui no pedido de compra: 1 alicate amperímetro e 1 termômetro infravermelho | Sem OS · 1 × Alicate amperímetro · 1 × Termômetro infravermelho |
| 124 | voz | a padaria tá com a câmara ruim pede só os cinco metros de tubo na casa do cobre que o motor eu vejo depois | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · Casa do Cobre |
| 125 | abreviação | 8kg fluido R-410A p/ 29/12 | Sem OS · 8 × Fluido refrigerante R-410A |
| 126 | valor por extenso | dois motores do evaporador, um é pra OS da Pão Quente e o outro fica de reserva | OS-302, Padaria Pão Quente · 2 × Motor ventilador do evaporador |
| 127 | termo comum | Comprar com a Frigelar tudo o que falta da OS 302 até sexta-feira | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Frigelar |
| 128 | falta algo | pede motor ventilador pro hospital, um só | Pergunta qual peça para "motor ventilador": Motor ventilador da condensadora; Motor ventilador do evaporador |
| 129 | voz | é pra comprar um compressor de dezoito mil igual o que a gente usou no mês passado | Sem OS · 1 × Compressor rotativo 18.000 |
| 130 | erro de digitação | sacpa presciso 1 trasnformador 24v e 1 contatro 25a | Sem OS · 1 × Trasnformador 24v · 1 × Contatro 25a |
| 131 | termo comum | Pede a peça do hospital na Polar, se possível entregando hoje | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 132 | abreviação | tubo+motor 302 | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · 1 × Motor ventilador do evaporador |
| 133 | valor por extenso | um quilo e meio de gás R-410A pro serviço da UTI | OS-301, Santa Clara · 1,5 × Fluido refrigerante R-410A |
| 134 | voz | oi pede pra mim vinte metros de cabo pp três por dois e meio lá na casa do construtor | Sem OS · 20 × Cabo pp três por dois e meio · Casa do Construtor |
| 135 | dúvida | compra o capacitor da escola | Pergunta qual OS: OS-304, Corretiva, 15/12 às 08:00, Rafael Lima; OS-303, Corretiva, 15/12 às 08:00, Rafael Lima |
| 136 | termo comum | Mais dois compressores 12.000 para o estoque, preço combinado de 1.180 cada | Sem OS · 2 × Compressor rotativo 12.000 |
| 137 | erro de digitação | qeuro 2 palcas universasi pra os 304 na polra | OS-304, Escola Horizonte · 2 × Placa eletrônica universal · Refrigeração Polar Peças |
| 138 | voz | sem aquele compressor a os trezentos e um não anda então faz o pedido pra ontem com a polar | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 139 | termo comum | Preciso do que está em falta para atender a Padaria Pão Quente, prazo dia 19 | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 140 | abreviação | 1 rolo manta térmica + 10 abraçad. inox | Sem OS · 1 × Manta térmica · 10 × Abraçad. inox |
| 141 | valor por extenso | quarenta metros de tubo três oitavos e quarenta de um quarto, casa do cobre | Sem OS · 40 × Tubo de cobre 3/8 · 40 × Tubo de cobre 1/4 · Casa do Cobre |
| 142 | falta algo | compra lá na frigelar | Pergunta a peça a comprar |
| 143 | voz | bota aí um pedido de seis metros de tubo um quarto pra mesma os da câmara fria | OS-302, Padaria Pão Quente · 6 × Tubo de cobre 1/4 |
| 144 | termo comum | Encomendar 1 motor ventilador do evaporador na Polar, avulso | Sem OS · 1 × Motor ventilador do evaporador · Refrigeração Polar Peças |
| 145 | erro de digitação | 2 capcaitor 45 e 1 capcaitor 35, pedri | Sem OS · 2 × Capacitor 45 µF 440 V · 1 × Capacitor 35 µF 440 V |
| 146 | dúvida | tem que pedir tubo pra obra nova, uns 30 m | Pergunta qual peça para "tubo": Tubo de cobre 1/4; Tubo de cobre 3/8 |
| 147 | voz | faz favor de comprar o que falta na os trezentos e um com entrega na quinta | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 148 | valor por extenso | meia dúzia de placas universais, polar, sessenta dias pra pagar | Sem OS · 6 × Placa eletrônica universal · Refrigeração Polar Peças |
| 149 | termo comum | Um kit de ferramentas de flangear para a van, até o dia 30 | Sem OS · 1 × Kit de ferramentas de flangear |
| 150 | abreviação | compressor os 301 c/ frigelar 21/12 | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Frigelar |
| 151 | termo comum | Comprar o que não temos para a OS do Santa Clara | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 152 | voz | pessoal da compra por favor seis capacitores de quarenta e cinco na polar | Sem OS · 6 × Capacitor 45 µF 440 V · Refrigeração Polar Peças |
| 153 | erro de digitação | moror ventialdor evaporadro os 302 copmrar na frigelar | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · Frigelar |
| 154 | abreviação | 15m tb cobre 1/4 casa do cobre hj | Sem OS · 15 × Tubo de cobre 1/4 · Casa do Cobre |
| 155 | falta algo | o que falta pra OS da Escola Horizonte, compra | Pergunta qual OS: OS-304, Corretiva, 15/12 às 08:00, Rafael Lima; OS-303, Corretiva, 15/12 às 08:00, Rafael Lima |
| 156 | valor por extenso | trezentos parafusos autobrocantes e cinquenta suportes de split | Sem OS · 300 × Parafusos autobrocantes · 50 × Suportes de split |
| 157 | voz | deixa comprado o compressor do hospital que o rafael vai lá na quinta | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 158 | termo comum | Um compressor 12.000 e um 18.000, ambos da Refrigeração Polar | Sem OS · 1 × Compressor rotativo 12.000 · 1 × Compressor rotativo 18.000 · Refrigeração Polar Peças |
| 159 | dúvida | compra os tubos da OS 303 | Pergunta qual peça para "tubos": Tubo de cobre 1/4; Tubo de cobre 3/8 |
| 160 | abreviação | os-302 falt. p/ 22/12 polar | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Refrigeração Polar Peças |
| 161 | erro de digitação | pede 1 kilo de gas 410 pra os 301 | OS-301, Santa Clara · 1 × Fluido refrigerante R-410A |
| 162 | voz | a obra da padaria vai precisar de mais tubo pede quinze metros de um quarto | OS-302, Padaria Pão Quente · 15 × Tubo de cobre 1/4 |
| 163 | termo comum | Solicitação: duas válvulas de expansão e uma válvula de serviço 3/8 | Sem OS · 2 × Válvulas de expansão · 1 × Válvula de serviço 3/8 |
| 164 | valor por extenso | nove metros de tubo três oitavos, trinta e dois reais o metro | Sem OS · 9 × Tubo de cobre 3/8 |
| 165 | voz | compra duas placas dessas universais que a gente tá sempre precisando | Sem OS · 2 × Placa eletrônica universal |
| 166 | falta algo | pede as placas universais com a frigelar | Pergunta a quantidade de Placa eletrônica universal |
| 167 | termo comum | Já pode pedir o motor do evaporador e o tubo da câmara fria da Padaria | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 168 | abreviação | 1 placa univ. os 301 | OS-301, Santa Clara · 1 × Placa eletrônica universal |
| 169 | erro de digitação | aompra 2 motro da condensadroa na polar | Sem OS · 2 × Motor ventilador da condensadora · Refrigeração Polar Peças |
| 170 | voz | escuta a os trezentos e dois continua sem peça manda comprar tudo e pede pra entregar lá na padaria | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 171 | dúvida | falta motor lá no estoque, pede um pra condensadora ou evaporador, não sei | Pergunta qual peça para "motor": Motor ventilador da condensadora; Motor ventilador do evaporador |
| 172 | valor por extenso | vinte quilos de fluido refrigerante R-410A, na Frigelar, para dia vinte e oito | Sem OS · 20 × Fluido refrigerante R-410A · Frigelar |
| 173 | termo comum | Para a preventiva da sala 5, peça 3 litros de bactericida | OS-303, Escola Horizonte · 3 × Bactericida |
| 174 | voz | liga o pedido na os trezentos e um é um compressor e um filtro secador | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · 1 × Filtro secador |
| 175 | abreviação | 4 capac 35 + 4 capac 45 polar 19/12 | Sem OS · 4 × Capacitor 35 µF 440 V · 4 × Capacitor 45 µF 440 V · Refrigeração Polar Peças |
| 176 | erro de digitação | pdae o qe falta da uti do hospitla | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 177 | termo comum | O compressor da OS 301 sai por 1.220 na Polar; pode comprar | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 178 | falta algo | compra dois capacitores pro serviço de amanhã | Pergunta qual peça para "capacitores": Capacitor 35 µF 440 V; Capacitor 45 µF 440 V |
| 179 | voz | preciso de uma furadeira de impacto nova encomenda na casa do construtor pra essa semana até sábado | Sem OS · 1 × Furadeira de impacto · Casa do Construtor |
| 180 | valor por extenso | dois metros e meio de tubo de um quarto, avulso | Sem OS · 2,5 × Tubo de cobre 1/4 |
| 181 | termo comum | Itens em falta da Pão Quente: pedir ainda hoje | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 182 | voz | o capacitor de quarenta e cinco da sala cinco a gente tem mas compra mais três pra não zerar | OS-303, Escola Horizonte · 3 × Capacitor 45 µF 440 V |
| 183 | abreviação | mot evap os302, 1, R$ 390 | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 184 | dúvida | o hospital tá esperando peça e a padaria também, pede a que falta | Pergunta de qual OS é a peça que falta |
| 185 | termo comum | Compressor rotativo 18.000, três unidades, para a obra do shopping | Sem OS · 3 × Compressor rotativo 18.000 |
| 186 | erro de digitação | 10 mts tubo 3/8 e 10 mts tubo 1/4 csa do cobre | Errou |
| 187 | voz | então fecha a compra do motor ventilador da padaria com a refrigeração polar e fala que é pra segunda | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · Refrigeração Polar Peças |
| 188 | valor por extenso | um controle remoto pra secretaria da escola, cinquenta reais | OS-304, Escola Horizonte · 1 × Controle remoto |
| 189 | termo comum | Pedir na Frigelar 2 compressores rotativos 12.000, com entrega até 23/12 | Sem OS · 2 × Compressor rotativo 12.000 · Frigelar |
| 190 | falta algo | abre pedido de compra pra OS 304 | Pergunta a peça a comprar |
| 191 | voz | o estoque de gás tá no osso compra trinta quilos de quatro um zero a | Sem OS · 30 × Fluido refrigerante R-410A |
| 192 | abreviação | pedir p/ sta clara: compressor + 2 capac 35 | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · 2 × Capacitor 35 µF 440 V |
| 193 | erro de digitação | faz pedidio de uma boba de vacuo na polar | Sem OS · 1 × Boba de vacuo · Refrigeração Polar Peças |
| 194 | termo comum | Me vê o tubo de 1/4 que falta para a OS 302 e pede | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 |
| 195 | voz | vou precisar de dois motores de ventilador da condensadora até o dia vinte e nove | Sem OS · 2 × Motor ventilador da condensadora |
| 196 | valor por extenso | cem metros de fita PVC e doze tubos de silicone | Sem OS · 100 × Fita PVC · 12 × Silicone |
| 197 | termo comum | Resolve a falta de material da 301 com a Refrigeração Polar | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 198 | dúvida | compra uns capacitores de 35, sei lá quantos | Pergunta a quantidade de Capacitor 35 µF 440 V (em estoque: 4 un) |
| 199 | voz | pede mais dois quilos de gás e o tubo que falta tudo na os trezentos e dois | OS-302, Padaria Pão Quente · 2 × Fluido refrigerante R-410A · 5 × Tubo de cobre 1/4 |
| 200 | abreviação | compressor 301 + obs: entregar no hosp. | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 201 | abreviação | 301 falta pç? pedir td | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 202 | voz | rafael falando aqui da casa de máquinas a câmara fria da padaria não vai subir sem o motor do evaporador vocês conseguem encomendar hoje | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador |
| 203 | termo comum | Coloque no próximo pedido à Casa do Cobre: 18 metros de tubo de cobre 3/8 e 6 varetas de solda foscoper | Sem OS · 18 × Tubo de cobre 3/8 · 6 × Varetas de solda foscoper · Casa do Cobre |
| 204 | erro de digitação | arumar compresor pro hopsital sta clara ja, polra tem | Errou |
| 205 | valor por extenso | quero sete quilos e meio do fluido R-410A, entregues no dia vinte e três | Sem OS · 7,5 × Fluido refrigerante R-410A |
| 206 | falta algo | tem que repor capacitor, encomenda uma dúzia | Pergunta qual peça para "capacitor": Capacitor 35 µF 440 V; Capacitor 45 µF 440 V |
| 207 | voz | olha abre um pedido de compra com tudo que a ordem trezentos e dois ainda não tem e coloca a refrigeração polar como fornecedor e dezoito de dezembro como data limite | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Refrigeração Polar Peças |
| 208 | termo comum | Placa eletrônica universal: uma unidade, 310 reais, Frigelar | Sem OS · 1 × Placa eletrônica universal · Frigelar |
| 209 | abreviação | req. compra: 2 comp. rot. 18000 p/ estoque, 30/12 | Sem OS · 2 × Compressor rotativo 18.000 |
| 210 | dúvida | a escola tá precisando de peça, providencia | Pergunta qual OS: OS-304, Corretiva, 15/12 às 08:00, Rafael Lima; OS-303, Corretiva, 15/12 às 08:00, Rafael Lima |
| 211 | voz | o split da uti parou de vez e o médico tá em cima consegue o compressor pra mim pra amanhã de manhã custe o que custar | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 212 | termo comum | Adquirir cinco metros de tubo 1/4 para fechar a OS 302; o motor já está a caminho | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 |
| 213 | erro de digitação | nescessito 4 capactiores de 45 uf e 1 tets de vazmento | Sem OS · 4 × Capacitor 45 µF 440 V · 1 × Tets de vazmento |
| 214 | valor por extenso | dois motores, um da condensadora e um do evaporador, para deixar na prateleira | Sem OS · 1 × Motor ventilador da condensadora · 1 × Motor ventilador do evaporador |
| 215 | falta algo | arruma tubo de três oitavos com a casa do cobre | Pergunta a quantidade de Tubo de cobre 3/8 (em estoque: 20 m) |
| 216 | voz | sabe a preventiva da sala cinco lá da escola então vou trocar os capacitores e quero dois de trinta e cinco a mais encomenda por favor | OS-303, Escola Horizonte · 2 × Capacitor 35 µF 440 V |
| 217 | termo comum | Faltou material na Pão Quente. Resolve com a Frigelar até quarta que vem, dia 23. | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Frigelar |
| 218 | abreviação | os-304: bandeja dreno 1 + mang. cristal 3m | OS-304, Escola Horizonte · 1 × Bandeja dreno · 3 × Mang. cristal |
| 219 | voz | a polar tá com promoção do compressor de doze mil a mil e cinquenta aproveita e traz três | Sem OS · 3 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 220 | dúvida | preciso de gás, só que não sei se dois ou três quilos, pede na frigelar | Pergunta a quantidade de Fluido refrigerante R-410A (em estoque: 11,3 kg) |
| 221 | erro de digitação | emcomenda o trubo e o motro da pa daria | Errou |
| 222 | termo comum | Hospital Santa Clara, split da UTI: compressor 12.000, entrega direta no cliente | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 223 | valor por extenso | vinte e quatro pilhas e seis baterias para os controles, casa do construtor | Sem OS · 24 × Pilhas · 6 × Baterias · Casa do Construtor |
| 224 | falta algo | a 303 tá sem peça? pede o que precisar | Pergunta a peça a comprar: nenhum material previsto está em falta na OS-303 |
| 225 | voz | como a gente ficou sem gás ontem no meio do serviço eu quero deixar vinte e cinco quilos de r quatrocentos e dez guardados fecha com a frigelar | Sem OS · 25 × Fluido refrigerante R-410A · Frigelar |
| 226 | termo comum | Mais um motor ventilador da condensadora, por favor | Sem OS · 1 × Motor ventilador da condensadora |
| 227 | abreviação | tubo 1/4 30m + tubo 3/8 30m + R410A 10kg, polar | Sem OS · 30 × Tubo de cobre 1/4 · 30 × Tubo de cobre 3/8 · 10 × Fluido refrigerante R-410A · Refrigeração Polar Peças |
| 228 | erro de digitação | hosptial: oque falat la? pede e poe prazo sesta | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 |
| 229 | voz | vê com a casa do cobre doze metros do tubo de um quarto pra padaria porque cinco eu acho pouco | OS-302, Padaria Pão Quente · 12 × Tubo de cobre 1/4 · Casa do Cobre |
| 230 | dúvida | traz uma placa e um compressor | Pergunta qual peça para "compressor": Compressor rotativo 12.000; Compressor rotativo 18.000 |
| 231 | valor por extenso | cento e vinte reais cada, oito capacitores de trinta e cinco, não, doze reais cada | Sem OS · 8 × Capacitor 35 µF 440 V |
| 232 | termo comum | Reposição da van do Rafael: 1 manifold digital, 1 vacuômetro e 2 kg de R-410A | Sem OS · 1 × Manifold digital · 1 × Vacuômetro · 2 × Fluido refrigerante R-410A |
| 233 | falta algo | compra os capacitores da preventiva da sala 5 | Pergunta a quantidade de Capacitor 45 µF 440 V (em estoque: 9 un) |
| 234 | voz | o cliente da secretaria reclamou da goteira de novo o técnico pediu uma bandeja nova e dois metros de mangueira pode providenciar | OS-304, Escola Horizonte · 1 × Bandeja · 2 × Mangueira |
| 235 | termo comum | OS-301. Compressor. Casa do Cobre não tem; veja na Frigelar, até segunda. | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Frigelar |
| 236 | abreviação | falt. padaria -> polar, entr. 16/12 | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 · Refrigeração Polar Peças |
| 237 | erro de digitação | 1 compreçor 18 mil pra obra do sr joao, prazu dia 28 | Sem OS · 1 × Compressor rotativo 18.000 |
| 238 | valor por extenso | meia dúzia de capacitores de quarenta e cinco e meia dúzia de trinta e cinco na polar | Sem OS · 6 × Capacitor 45 µF 440 V · 6 × Capacitor 35 µF 440 V · Refrigeração Polar Peças |
| 239 | dúvida | o motor ventilador queimou no cliente, traz um novo | Pergunta qual peça para "motor ventilador": Motor ventilador da condensadora; Motor ventilador do evaporador |
| 240 | voz | eu e o rafael contamos o estoque e acabaram as placas então queria encomendar cinco universais pra chegar antes do natal dia vinte e quatro | Sem OS · 5 × Placa eletrônica universal |
| 241 | termo comum | Itens pendentes da ordem 302, comprar sem demora | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 242 | abreviação | 1 evap ventil motor os302 R$ 405 polar | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · Refrigeração Polar Peças |
| 243 | voz | dona ana o santa clara liberou a compra do compressor pode mandar pra refrigeração polar com entrega na sexta | OS-301, Santa Clara · 1 × Compressor rotativo 12.000 · Refrigeração Polar Peças |
| 244 | falta algo | faz um pedido na polar pra OS 304 | Pergunta a peça a comprar |
| 245 | erro de digitação | qro tbo 1/4 q flta na 302 e mas 1 rolo de fita pvc | OS-302, Padaria Pão Quente · 5 × Tubo de cobre 1/4 · 1 × Fita pvc |
| 246 | termo comum | Consiga 3 compressores rotativos 18.000 a R$ 1.580 cada, entrega em 5 de janeiro | Sem OS · 3 × Compressor rotativo 18.000 |
| 247 | valor por extenso | seis metros e meio de tubo de três oitavos, só isso | Sem OS · 6,5 × Tubo de cobre 3/8 |
| 248 | voz | tem um serviço da padaria travado lá a câmara fria não segura a temperatura o que não tiver em estoque você já manda vir | OS-302, Padaria Pão Quente · 1 × Motor ventilador do evaporador · 5 × Tubo de cobre 1/4 |
| 249 | dúvida | pede uns rolamentos 6203, sei lá, o suficiente | Pergunta a quantidade de "rolamentos 6203" |
| 250 | termo comum | Uma bomba de vácuo de 12 cfm e duas recolhedoras, orçamento já aprovado | Sem OS · 1 × Bomba de vácuo de 12 cfm · 2 × Recolhedoras |
