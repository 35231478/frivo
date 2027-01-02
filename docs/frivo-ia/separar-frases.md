# Separar o material da OS: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-separar-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e pessoas são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a OS e a peça prevista, compara com o estoque e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como foi medido:** 300 frases escritas por quem não viu o código. As levas 1 a 4 serviram para escrever a regra que confere o pedido. As levas 5 e 6 foram medidas antes de qualquer correção por elas: são o retrato de como a regra se sai com frase nova.

| Leva | Frases | Certas na primeira medida | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 49 | `Gás 410` não achava o fluido refrigerante R-410A. |
| 2 | 50 | 48 | `Merc b.preço fil.` caía na loja; a medida `1/4` do tubo era lida como 1º de abril. |
| 3 | 50 | 47 | Pedido com `os trezentos e dois` no meio da conversa; `tudo da loja`. Fica sem achar `mercado bon presso loja`. |
| 4 | 50 | 47 | `Bota na conta da 302`, `plca`, `mateiral`. |
| 5, cega | 50 | 44 | `Sapera`, `bloqueia`, `abastece`, `800 gramas` num produto em kg. Fica sem achar `o 1/4 da padaria`. |
| 6, cega | 50 | 40 | `Um quilo e duzentos`, `oitenta centímetros`, `prender`, `raspa`, `o que ela pede`. |

**O outro lado, o alarme falso:** consultas, recusas e pedidos de outra coisa que a regra toma por separação. Nas 100 frases parecidas usadas para escrever a regra, 2. Nas 110 de conferência, medidas antes de corrigir, 41: citar a peça já bastava para contar como pedido. Depois da correção, 1 de 210. A regra é a segunda barreira: quem escolhe a ferramenta é a IA, e nada sai do estoque sem o Confirmar.

## Resultado

Alarme falso: 1 de 210 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 44 de 44 |
| abreviação | 42 de 42 |
| erro de digitação | 41 de 42 |
| termo comum | 42 de 42 |
| falta algo | 41 de 42 |
| dúvida | 42 de 42 |
| quantidade | 46 de 46 |
| Todas | 298 de 300 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | separa o material da os trezentos e cinco pra mim | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 2 | voz | ó o pessoal vai na padaria amanhã ver a câmara fria já deixa separado tudo que tem lá no estoque pra essa os | OS-302 · 3 de Tubo de cobre 1/4 |
| 3 | voz | tira do estoque dois capacitores pra os da uti do santa clara | OS-301 · 2 de Capacitor 35 µF 440 V |
| 4 | voz | a preventiva da sala cinco lá da escola separa os capacitores dela | OS-303 · 3 de Capacitor 45 µF 440 V |
| 5 | voz | reserva quatro metros do tubo de três oitavos pro mercado bom preço | OS-305 · 4 de Tubo de cobre 3/8 |
| 6 | voz | separa o material do hospital | OS-301 · 2 de Capacitor 35 µF 440 V |
| 7 | voz | é pega aquele tubo de cobre um quarto e deixa guardado aí | Pergunta qual OS: OS-302, Padaria Pão Quente, Câmara fria não segura temperatura |
| 8 | abreviação | sep. mat. OS-303 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 9 | abreviação | OS 305: sep placa + R-410A | OS-305 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 10 | abreviação | pf reserv. mat. pad. pão quente | OS-302 · 3 de Tubo de cobre 1/4 |
| 11 | abreviação | 301 capac. 35 sep hj | OS-301 · 2 de Capacitor 35 µF 440 V |
| 12 | abreviação | mat esc horizonte p/ amh, sep | OS-303 · 3 de Capacitor 45 µF 440 V |
| 13 | abreviação | sep 1 placa eletr. merc. bom preço | OS-305 · 1 de Placa eletrônica universal |
| 14 | abreviação | mat OS 306 sep pf | Avisa: O material da OS-306 já está separado. |
| 15 | erro de digitação | sepra o materal da OS-302 | OS-302 · 3 de Tubo de cobre 1/4 |
| 16 | erro de digitação | resreva os capacitroes da ecola horizonte | OS-303 · 3 de Capacitor 45 µF 440 V |
| 17 | erro de digitação | separa o flido refrigerate do mercado bom preco | OS-305 · 2 de Fluido refrigerante R-410A |
| 18 | erro de digitação | dexa separdo td da instalaçao do splt da loja | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 19 | erro de digitação | tria do estoqe o capacitro da uti | OS-301 · 2 de Capacitor 35 µF 440 V |
| 20 | erro de digitação | sepaar 3 metrso do tubo de cobe 1/4 pra OS 302 | OS-302 · 3 de Tubo de cobre 1/4 |
| 21 | erro de digitação | reserva o copressor do hosptal santa clara | Avisa: Sem estoque para separar: Compressor rotativo 12.000. |
| 22 | termo comum | Já deixa a caixa pronta com as coisas da 305 | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 23 | termo comum | guarda o tubo da padaria antes que alguém pegue | OS-302 · 3 de Tubo de cobre 1/4 |
| 24 | termo comum | segura a placa pra instalação lá do Bom Preço | OS-305 · 1 de Placa eletrônica universal |
| 25 | termo comum | arruma a tralha da preventiva da sala 5 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 26 | termo comum | puxa da prateleira os capacitores do split da UTI e carimba na OS | OS-301 · 2 de Capacitor 35 µF 440 V |
| 27 | termo comum | apronta o kit da câmara fria que não segura temperatura | OS-302 · 3 de Tubo de cobre 1/4 |
| 28 | termo comum | amarra o gás 410 nessa OS do mercado bom preço | OS-305 · 2 de Fluido refrigerante R-410A |
| 29 | falta algo | Separa o material. | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-303, Escola Horizonte, Preventiva da sala 5; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura; OS-301, Santa Clara, Split da UTI sem gelar |
| 30 | falta algo | reservar capacitor 45 | Pergunta qual OS: OS-303, Escola Horizonte, Preventiva da sala 5 |
| 31 | falta algo | material do Bom Preço, separa | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 32 | falta algo | separar pra Escola Horizonte | OS-303 · 3 de Capacitor 45 µF 440 V |
| 33 | falta algo | tubo e placa, OS-305 | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal |
| 34 | falta algo | o da UTI, deixa separado | OS-301 · 2 de Capacitor 35 µF 440 V |
| 35 | falta algo | pode reservar o que precisa pra 303 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 36 | dúvida | dá pra separar o material da OS-301 agora? | OS-301 · 2 de Capacitor 35 µF 440 V |
| 37 | dúvida | Consegue reservar o tubo de cobre 3/8 pra instalação do split da loja? | OS-305 · 6 de Tubo de cobre 3/8 |
| 38 | dúvida | tem como já tirar do estoque o que a câmara fria da padaria vai usar? | OS-302 · 3 de Tubo de cobre 1/4 |
| 39 | dúvida | será que dá pra deixar os capacitores da sala 5 reservados hoje? | OS-303 · 3 de Capacitor 45 µF 440 V |
| 40 | dúvida | você separa o material do ar da secretaria da escola? | Avisa: A OS-304 não tem material previsto. |
| 41 | dúvida | posso pedir pra você separar só a placa eletrônica da 305? | OS-305 · 1 de Placa eletrônica universal |
| 42 | dúvida | o motor ventilador da padaria, dá pra reservar? | Avisa: Sem estoque para separar: Motor ventilador do evaporador. |
| 43 | quantidade | separa 2 metros de tubo de cobre 1/4 para a OS-302 | OS-302 · 2 de Tubo de cobre 1/4 |
| 44 | quantidade | Reserva 1 capacitor pra escola, na preventiva | OS-303 · 1 de Capacitor 45 µF 440 V |
| 45 | quantidade | 6 m de tubo 3/8 e 1 kg de R-410A pra 305 | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Fluido refrigerante R-410A |
| 46 | quantidade | tira cinco capacitores pra preventiva da sala 5 | Pergunta a quantidade de Capacitor 45 µF 440 V: falta separar 3 un, e não 5 un |
| 47 | quantidade | pro hospital separa só um capacitor 35 por enquanto | OS-301 · 1 de Capacitor 35 µF 440 V |
| 48 | quantidade | quero 2 kg de fluido refrigerante na OS do Mercado Bom Preço | OS-305 · 2 de Fluido refrigerante R-410A |
| 49 | quantidade | bota 8 metros do tubo 1/4 reservados pra câmara fria | Pergunta a quantidade de Tubo de cobre 1/4: há 3 m em estoque, e não 8 m |
| 50 | quantidade | 3 capacitores de 45 pra OS-303, pode separar | OS-303 · 3 de Capacitor 45 µF 440 V |
| 51 | voz | bom preparar as coisas da instalação do mercado bom preço separa aí tudo por favor | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 52 | voz | olha o bruno vai no hospital então eu preciso do capacitor reservado pra ele na os do hospital | OS-301 · 2 de Capacitor 35 µF 440 V |
| 53 | voz | separa três metros do tubo fino da padaria o de um quarto | OS-302 · 3 de Tubo de cobre 1/4 |
| 54 | voz | vai lá na os trezentos e três e reserva o material dela | OS-303 · 3 de Capacitor 45 µF 440 V |
| 55 | voz | a placa universal e um quilo e meio de gás pra trezentos e cinco | OS-305 · 1 de Placa eletrônica universal · 1,5 de Fluido refrigerante R-410A |
| 56 | voz | do restaurante sabor da terra o cassete que pinga separa os capacitores | Avisa: Capacitor 45 µF 440 V: já separado na OS-306. |
| 57 | voz | separa dois capacitores aí que o rafael vai passar pegar | Pergunta qual OS: OS-303, Escola Horizonte, Preventiva da sala 5; OS-301, Santa Clara, Split da UTI sem gelar |
| 58 | abreviação | resv. tb cobre 3/8 OS305 | OS-305 · 6 de Tubo de cobre 3/8 |
| 59 | abreviação | qdo puder sep td da 302 | OS-302 · 3 de Tubo de cobre 1/4 |
| 60 | abreviação | hosp. UTI - sep. 2 capac. | OS-301 · 2 de Capacitor 35 µF 440 V |
| 61 | abreviação | sep mat prev. sl 5 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 62 | abreviação | reserva p/ inst. split loja: fluido 2kg | OS-305 · 2 de Fluido refrigerante R-410A |
| 63 | abreviação | merc b.preço fil., sep. mat. | Avisa: Mercado Bom Preço Filial não tem OS aberta. |
| 64 | abreviação | bx do estq 1 capac 45 -> OS 303 | OS-303 · 1 de Capacitor 45 µF 440 V |
| 65 | erro de digitação | matreial do spit da uti, separra | OS-301 · 2 de Capacitor 35 µF 440 V |
| 66 | erro de digitação | rserva a plcaa eletronca da 305 | OS-305 · 1 de Placa eletrônica universal |
| 67 | erro de digitação | o tubbo de cobre da padria po quente, pode dexar separdo | OS-302 · 3 de Tubo de cobre 1/4 |
| 68 | erro de digitação | separr materail prevetiva escol horizonti | OS-303 · 3 de Capacitor 45 µF 440 V |
| 69 | erro de digitação | mercad bom preço, instlaçao, resrvar 5 mertos de tubo | OS-305 · 5 de Tubo de cobre 3/8 |
| 70 | erro de digitação | separe o mateial da os 3o4 | Avisa: A OS-304 não tem material previsto. |
| 71 | erro de digitação | deixe resevado os capasitor do hopsital | OS-301 · 2 de Capacitor 35 µF 440 V |
| 72 | termo comum | Faz o rancho da OS-305 pro pessoal sair cedo | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 73 | termo comum | encosta num canto os capacitores que são da escola | OS-303 · 3 de Capacitor 45 µF 440 V |
| 74 | termo comum | já bota na caixa do Rafael o tubo da câmara fria, três metros | OS-302 · 3 de Tubo de cobre 1/4 |
| 75 | termo comum | Carimba o capacitor da UTI, ninguém mexe nele | OS-301 · 2 de Capacitor 35 µF 440 V |
| 76 | termo comum | Junta o gás e o tubo da loja do Bom Preço | OS-305 · 2 de Fluido refrigerante R-410A · 6 de Tubo de cobre 3/8 |
| 77 | termo comum | deixa na agulha as peças do hospital santa clara | OS-301 · 2 de Capacitor 35 µF 440 V |
| 78 | termo comum | faz a mala da OS da academia | Avisa: Academia Corpo em Forma não tem OS aberta. |
| 79 | falta algo | reserva a placa | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja |
| 80 | falta algo | 303, capacitor | OS-303 · 3 de Capacitor 45 µF 440 V |
| 81 | falta algo | separa aquela lista de peças da OS de amanhã | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-303, Escola Horizonte, Preventiva da sala 5; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura; OS-301, Santa Clara, Split da UTI sem gelar |
| 82 | falta algo | O tubo da instalação. | OS-305 · 6 de Tubo de cobre 3/8 |
| 83 | falta algo | deixa tudo pronto pra padaria | OS-302 · 3 de Tubo de cobre 1/4 |
| 84 | falta algo | hospital santa clara: peças | OS-301 · 2 de Capacitor 35 µF 440 V |
| 85 | falta algo | separar um filtro secador na OS-305 | Avisa: "filtro secador" não está no material previsto da OS-305. Previsto: Tubo de cobre 3/8, Placa eletrônica universal, Fluido refrigerante R-410A. |
| 86 | dúvida | Já posso contar com os capacitores da OS-303? Se não, separa | OS-303 · 3 de Capacitor 45 µF 440 V |
| 87 | dúvida | dá pra garantir o material da UTI sem gelar? | OS-301 · 2 de Capacitor 35 µF 440 V |
| 88 | dúvida | Cê consegue reservar metade do tubo do mercado bom preço, uns 3 metros? | OS-305 · 3 de Tubo de cobre 3/8 |
| 89 | dúvida | como separo o material da padaria? pode fazer isso pra mim? | OS-302 · 3 de Tubo de cobre 1/4 |
| 90 | dúvida | e a placa eletrônica da instalação do split, separa hoje ainda? | OS-305 · 1 de Placa eletrônica universal |
| 91 | dúvida | o material da filial do Bom Preço, tem como deixar separado? | Avisa: Mercado Bom Preço Filial não tem OS aberta. |
| 92 | dúvida | será que você já tiraria o R-410A da prateleira pra 305? | OS-305 · 2 de Fluido refrigerante R-410A |
| 93 | quantidade | escola horizonte: separar 2 capacitores 45 µF | OS-303 · 2 de Capacitor 45 µF 440 V |
| 94 | quantidade | Pra OS-301, um compressor e dois capacitores | OS-301 · 2 de Capacitor 35 µF 440 V |
| 95 | quantidade | 1 metro do tubo de 1/4 já resolve na padaria, separa | OS-302 · 1 de Tubo de cobre 1/4 |
| 96 | quantidade | separa 10 metros de tubo 3/8 pra instalação do mercado bom preço | Pergunta a quantidade de Tubo de cobre 3/8: falta separar 6 m, e não 10 m |
| 97 | quantidade | Só 0,5 kg de gás pra 305, o resto fica no estoque | OS-305 · 0,5 de Fluido refrigerante R-410A |
| 98 | quantidade | quatro capacitores na OS do split da UTI | Pergunta a quantidade de Capacitor 35 µF 440 V: falta separar 2 un, e não 4 un |
| 99 | quantidade | coloca 2 m de tubo e a placa como reservados pra instalação do split da loja | OS-305 · 2 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal |
| 100 | quantidade | a câmara fria leva 2,5 m do tubo de cobre, reserva isso | OS-302 · 2,5 de Tubo de cobre 1/4 |
| 101 | voz | eu queria que separasse o que dá da os trezentos e dois o que não tiver a gente compra depois | OS-302 · 3 de Tubo de cobre 1/4 |
| 102 | voz | amanhã cedo a ana passa aí então separa pra ela o material da escola da sala cinco | OS-303 · 3 de Capacitor 45 µF 440 V |
| 103 | voz | tem uma placa eletrônica no estoque que é do mercado bom preço né separa ela pra os | OS-305 · 1 de Placa eletrônica universal |
| 104 | voz | hospital santa clara os da uti tudo que tiver na prateleira já reserva | OS-301 · 2 de Capacitor 35 µF 440 V |
| 105 | voz | separa dois quilos do quatrocentos e dez a pra trezentos e cinco | OS-305 · 2 de Fluido refrigerante R-410A |
| 106 | voz | reserva o motor ventilador do evaporador lá da câmara fria | Avisa: Sem estoque para separar: Motor ventilador do evaporador. |
| 107 | voz | seis metros de tubo três oitavos uma placa e dois quilos de fluido pro bom preço na instalação do split | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 108 | voz | deixa separado o material da filial pro bruno | Avisa: Mercado Bom Preço Filial não tem OS aberta. |
| 109 | abreviação | mat. uti sta clara, resv. p/ amh | OS-301 · 2 de Capacitor 35 µF 440 V |
| 110 | abreviação | tb 1/4 OS-302 = 3m, sep | OS-302 · 3 de Tubo de cobre 1/4 |
| 111 | abreviação | esc. horiz. capac. sep. todos | OS-303 · 3 de Capacitor 45 µF 440 V |
| 112 | abreviação | OS305 resv. gas 1kg | OS-305 · 1 de Fluido refrigerante R-410A |
| 113 | abreviação | sep pç OS 305 pf obg | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 114 | abreviação | compr. rot. 12k OS 301 sep. | Avisa: Sem estoque para separar: Compressor rotativo 12.000. |
| 115 | abreviação | sep. mat. rest. s. terra | Avisa: O material da OS-306 já está separado. |
| 116 | erro de digitação | sepaara a instalçao do splt td, os 3O5 do mercaado | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 117 | erro de digitação | reserv o tubu da camra fira | OS-302 · 3 de Tubo de cobre 1/4 |
| 118 | erro de digitação | dexa os capcitor da prevntiva separaado | OS-303 · 3 de Capacitor 45 µF 440 V |
| 119 | erro de digitação | ja peude separr as pecas do hosptial sta clra? | OS-301 · 2 de Capacitor 35 µF 440 V |
| 120 | erro de digitação | sepra 3 mtros do tuvo 3/8 pro mercdo bom prço | OS-305 · 3 de Tubo de cobre 3/8 |
| 121 | erro de digitação | 1 capacitr pra os 301 rezerva | OS-301 · 1 de Capacitor 35 µF 440 V |
| 122 | erro de digitação | sepera o maetrial da acadmia | Avisa: Academia Corpo em Forma não tem OS aberta. |
| 123 | termo comum | Pega no estoque o que é da Padaria Pão Quente e põe etiqueta | OS-302 · 3 de Tubo de cobre 1/4 |
| 124 | termo comum | Trava pra nós o fluido da 305 senão some | OS-305 · 2 de Fluido refrigerante R-410A |
| 125 | termo comum | deixa no jeito os capacitores pro Santa Clara | OS-301 · 2 de Capacitor 35 µF 440 V |
| 126 | termo comum | dá uma garimpada na prateleira e reserva o que é da sala 5 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 127 | termo comum | empacota o cobre da instalação da loja, os seis metros | OS-305 · 6 de Tubo de cobre 3/8 |
| 128 | termo comum | põe de lado um pedaço de tubo pra câmara fria, um metro e meio dá | OS-302 · 1,5 de Tubo de cobre 1/4 |
| 129 | termo comum | Adianta o material do Bom Preço aí | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 130 | falta algo | separa duas peças aí | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-303, Escola Horizonte, Preventiva da sala 5; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura; OS-301, Santa Clara, Split da UTI sem gelar |
| 131 | falta algo | a OS da padaria precisa do tubo | OS-302 · 3 de Tubo de cobre 1/4 |
| 132 | falta algo | capacitores pra visita de quinta | Pergunta qual OS: OS-303, Escola Horizonte, Preventiva da sala 5; OS-301, Santa Clara, Split da UTI sem gelar |
| 133 | falta algo | 301: reservar | OS-301 · 2 de Capacitor 35 µF 440 V |
| 134 | falta algo | Placa pro Mercado Bom Preço | OS-305 · 1 de Placa eletrônica universal |
| 135 | falta algo | reservar material da preventiva | OS-303 · 3 de Capacitor 45 µF 440 V |
| 136 | falta algo | tudo da loja do bom preço | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 137 | dúvida | o que tiver em estoque pra OS-301, você consegue deixar reservado? | OS-301 · 2 de Capacitor 35 µF 440 V |
| 138 | dúvida | Dá pra segurar só o gás da instalação do mercado bom preço? | OS-305 · 2 de Fluido refrigerante R-410A |
| 139 | dúvida | se tiver tubo de 1/4 aí, separa pra 302? | OS-302 · 3 de Tubo de cobre 1/4 |
| 140 | dúvida | posso mandar separar as peças da escola horizonte, as da preventiva? | OS-303 · 3 de Capacitor 45 µF 440 V |
| 141 | dúvida | tem jeito de já ir adiantando a separação da 305? só tubo e gás | OS-305 · 6 de Tubo de cobre 3/8 · 2 de Fluido refrigerante R-410A |
| 142 | dúvida | você reserva um capacitor pro ar da secretaria? | Avisa: Nenhuma OS com material a separar fala de "ar da secretaria". |
| 143 | dúvida | A sala 5 vai usar 3 capacitores mesmo? então separa os 3 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 144 | quantidade | Separar na OS-305: 4 m tubo 3/8, 1 placa, 1 kg fluido | OS-305 · 4 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 1 de Fluido refrigerante R-410A |
| 145 | quantidade | reserva duas placas eletrônicas pra instalação do split da loja | Pergunta a quantidade de Placa eletrônica universal: falta separar 1 un, e não 2 un |
| 146 | quantidade | dos três capacitores da escola, separa dois agora | OS-303 · 2 de Capacitor 45 µF 440 V |
| 147 | quantidade | manda 2 capacitores de 35 pra reserva da OS do hospital | OS-301 · 2 de Capacitor 35 µF 440 V |
| 148 | quantidade | na padaria põe meio metro de tubo de cobre só pra emenda | OS-302 · 0,5 de Tubo de cobre 1/4 |
| 149 | quantidade | 5 kg de R-410A pra 305, separa | Pergunta a quantidade de Fluido refrigerante R-410A: falta separar 2 kg, e não 5 kg |
| 150 | quantidade | Um metro de tubo 3/8 pro mercado bom preço já ajuda, reserva | OS-305 · 1 de Tubo de cobre 3/8 |
| 151 | voz | faz favor vai no estoque aí no sistema e reserva o capacitor de trinta e cinco da os trezentos e um | OS-301 · 2 de Capacitor 35 µF 440 V |
| 152 | voz | a equipe alfa vai instalar o split da loja do mercado bom preço quinta quero tudo separado até amanhã | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 153 | voz | o material lá da pão quente pode separar | OS-302 · 3 de Tubo de cobre 1/4 |
| 154 | voz | separa um capacitor não dois separa dois pra preventiva da escola | OS-303 · 2 de Capacitor 45 µF 440 V |
| 155 | voz | põe cinco metros do tubo e a placa na reserva da trezentos e cinco | OS-305 · 5 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal |
| 156 | voz | então separa as peças daquele serviço que a gente combinou | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-303, Escola Horizonte, Preventiva da sala 5; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura; OS-301, Santa Clara, Split da UTI sem gelar |
| 157 | voz | separa o controle remoto pra os da sala cinco | Avisa: "controle remoto" não está no material previsto da OS-303. Previsto: Capacitor 45 µF 440 V. |
| 158 | abreviação | sep. capac. p/ prev. esc. | OS-303 · 3 de Capacitor 45 µF 440 V |
| 159 | abreviação | OS 301 mat. - resv. o q tiver | OS-301 · 2 de Capacitor 35 µF 440 V |
| 160 | abreviação | p. quente cam fria, sep 2m tubo | OS-302 · 2 de Tubo de cobre 1/4 |
| 161 | abreviação | resv. 410A merc. b. preço loja | OS-305 · 2 de Fluido refrigerante R-410A |
| 162 | abreviação | b. preço inst. split, sep mat | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 163 | abreviação | sep placa e 2kg gás OS-305 | OS-305 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 164 | abreviação | sep 9 capac 45 OS 303 | Pergunta a quantidade de Capacitor 45 µF 440 V: falta separar 3 un, e não 9 un |
| 165 | erro de digitação | seprar o tbo de cobre da 302 plis | OS-302 · 3 de Tubo de cobre 1/4 |
| 166 | erro de digitação | materil da ecsola orizonte da sala 5 resrevar | OS-303 · 3 de Capacitor 45 µF 440 V |
| 167 | erro de digitação | sepra td do mercado bon presso loja | Errou |
| 168 | erro de digitação | reseva 2 capasitores ospital | OS-301 · 2 de Capacitor 35 µF 440 V |
| 169 | erro de digitação | plca universau pra istalação do splite | OS-305 · 1 de Placa eletrônica universal |
| 170 | erro de digitação | separ o mootr da camara fria da pdaria | Avisa: Sem estoque para separar: Motor ventilador do evaporador. |
| 171 | erro de digitação | matrial do casete do salao, dxa separado | Avisa: O material da OS-306 já está separado. |
| 172 | termo comum | Limpa a prateleira do que for da UTI e guarda no nome da OS | OS-301 · 2 de Capacitor 35 µF 440 V |
| 173 | termo comum | Bota na conta da 302 o tubo que sobrou aí no estoque | OS-302 · 3 de Tubo de cobre 1/4 |
| 174 | termo comum | deixa a placa quietinha num canto, é do mercado bom preço | OS-305 · 1 de Placa eletrônica universal |
| 175 | termo comum | reserva os bichinhos de 45 da preventiva da sala 5 | OS-303 · 3 de Capacitor 45 µF 440 V |
| 176 | termo comum | monta a sacola do Bruno pro hospital, com o que tem | OS-301 · 2 de Capacitor 35 µF 440 V |
| 177 | termo comum | Separa a mercadoria da instalação, quinta é dia | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 178 | termo comum | tranca 3 quilos de gás pra loja do Bom Preço | Pergunta a quantidade de Fluido refrigerante R-410A: falta separar 2 kg, e não 3 kg |
| 179 | falta algo | OS da escola, separar | OS-303 · 3 de Capacitor 45 µF 440 V |
| 180 | falta algo | tubo de cobre: reservar 3 metros | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura |
| 181 | falta algo | gás pro bom preço | OS-305 · 2 de Fluido refrigerante R-410A |
| 182 | falta algo | separa o resto do material do sabor da terra | Avisa: O material da OS-306 já está separado. |
| 183 | falta algo | Capacitores, UTI. | OS-301 · 2 de Capacitor 35 µF 440 V |
| 184 | falta algo | já pode reservar pro serviço da câmara fria | OS-302 · 3 de Tubo de cobre 1/4 |
| 185 | falta algo | OS-310: deixa reservadas as peças | Avisa: OS OS-310 não encontrada. |
| 186 | dúvida | Dá pra deixar reservado na OS-303 o que foi previsto? | OS-303 · 3 de Capacitor 45 µF 440 V |
| 187 | dúvida | sobrou tubo 3/8? queria 6 metros pro mercado bom preço, separa pra mim | OS-305 · 6 de Tubo de cobre 3/8 |
| 188 | dúvida | a gente já consegue tirar o material da câmara fria do estoque, né? tira lá | OS-302 · 3 de Tubo de cobre 1/4 |
| 189 | dúvida | você sabe separar material? então faz o do split da UTI | OS-301 · 2 de Capacitor 35 µF 440 V |
| 190 | dúvida | Quero garantir a placa da OS-305, como fica? reserva? | OS-305 · 1 de Placa eletrônica universal |
| 191 | dúvida | e pro Santa Clara, rola reservar o compressor e os capacitores? | OS-301 · 2 de Capacitor 35 µF 440 V |
| 192 | dúvida | será que já não era bom separar o gás da instalação do split? separa 1 quilo | OS-305 · 1 de Fluido refrigerante R-410A |
| 193 | quantidade | OS-303, unidades: 2. Capacitor. Separar. | OS-303 · 2 de Capacitor 45 µF 440 V |
| 194 | quantidade | tubo de 3/8, só 2 metros, pra OS do mercado bom preço | OS-305 · 2 de Tubo de cobre 3/8 |
| 195 | quantidade | Separa 1 capacitor dos 2 da UTI do hospital | OS-301 · 1 de Capacitor 35 µF 440 V |
| 196 | quantidade | preciso de 1,2 kg de fluido refrigerante separados pra 305 | OS-305 · 1,2 de Fluido refrigerante R-410A |
| 197 | quantidade | seis metros do tubo de cobre 1/4 na OS da Padaria Pão Quente | Pergunta a quantidade de Tubo de cobre 1/4: há 3 m em estoque, e não 6 m |
| 198 | quantidade | reserva 3 un. do capacitor 45 pra Escola Horizonte | OS-303 · 3 de Capacitor 45 µF 440 V |
| 199 | quantidade | Da 302 quero 1 metro e meio de tubo guardado | OS-302 · 1,5 de Tubo de cobre 1/4 |
| 200 | quantidade | a loja do bom preço vai levar 1 placa e 3 m de cobre, deixa separado | OS-305 · 1 de Placa eletrônica universal · 3 de Tubo de cobre 3/8 |
| 201 | voz | alô é pra separar o capacitor quarenta e cinco da sala cinco tá | OS-303 · 3 de Capacitor 45 µF 440 V |
| 202 | voz | o rafael pediu pra já deixar na mão as peças da trezentos e um | OS-301 · 2 de Capacitor 35 µF 440 V |
| 203 | voz | tira do estoque aí o tubo de três oitavos e o gás da instalação da loja | OS-305 · 6 de Tubo de cobre 3/8 · 2 de Fluido refrigerante R-410A |
| 204 | voz | câmara fria da padaria dois metros de tubo um quarto separa por favor | OS-302 · 2 de Tubo de cobre 1/4 |
| 205 | voz | faz a separação do mercado bom preço completa | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 206 | voz | separa aí pra secretaria da escola aquele ar que pinga o material | Avisa: A OS-304 não tem material previsto. |
| 207 | voz | ah e reserva um quilo de gás também | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja |
| 208 | voz | dois capacitores trinta e cinco e fecha a separação da uti | OS-301 · 2 de Capacitor 35 µF 440 V |
| 209 | abreviação | resv. mat. cam. fria | OS-302 · 3 de Tubo de cobre 1/4 |
| 210 | abreviação | OS 303 capac. 3un sep. | OS-303 · 3 de Capacitor 45 µF 440 V |
| 211 | abreviação | hosp sta clara sep. cap. 35uF | OS-301 · 2 de Capacitor 35 µF 440 V |
| 212 | abreviação | sep. tb+placa+gás merc bom preço | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 213 | abreviação | 305 só placa, sep. | OS-305 · 1 de Placa eletrônica universal |
| 214 | abreviação | motor vent. evap. 302 resv. 1un | Avisa: Sem estoque para separar: Motor ventilador do evaporador. |
| 215 | abreviação | sep. mat. BP | Avisa: Nenhum cliente ativo encontrado com "BP". |
| 216 | erro de digitação | mateiral da oss 302, spara | OS-302 · 3 de Tubo de cobre 1/4 |
| 217 | erro de digitação | separara os capacitorers da OS-3O1 | OS-301 · 2 de Capacitor 35 µF 440 V |
| 218 | erro de digitação | rezervar gaz r410 pra lojja do bom preso | OS-305 · 2 de Fluido refrigerante R-410A |
| 219 | erro de digitação | escolla orizonte capaciotr 2 unidds sepra | OS-303 · 2 de Capacitor 45 µF 440 V |
| 220 | erro de digitação | sapera 2 mts tbu 3/8 os305 | OS-305 · 2 de Tubo de cobre 3/8 |
| 221 | erro de digitação | dexa prontu o materiau da preventva | OS-303 · 3 de Capacitor 45 µF 440 V |
| 222 | erro de digitação | sepra o tubo pfv | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura |
| 223 | termo comum | Bloqueia o que tem da OS-302 pra ninguém vender no balcão | OS-302 · 3 de Tubo de cobre 1/4 |
| 224 | termo comum | já vai catando as peças do Santa Clara | OS-301 · 2 de Capacitor 35 µF 440 V |
| 225 | termo comum | esconde a última placa boa pra 305, hein | OS-305 · 1 de Placa eletrônica universal |
| 226 | termo comum | manda pra bancada os capacitores da preventiva, dois já serve | OS-303 · 2 de Capacitor 45 µF 440 V |
| 227 | termo comum | dá uma adiantada no cobre da padaria | OS-302 · 3 de Tubo de cobre 1/4 |
| 228 | termo comum | Abastece a OS do split da loja com tudo que foi previsto | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 229 | termo comum | deixa na mão do Rafael um quilo e meio do gás da 305 | OS-305 · 1,5 de Fluido refrigerante R-410A |
| 230 | falta algo | Bom Preço, tubo 3/8 | OS-305 · 6 de Tubo de cobre 3/8 |
| 231 | falta algo | reservar um capacitor | Pergunta qual OS: OS-303, Escola Horizonte, Preventiva da sala 5; OS-301, Santa Clara, Split da UTI sem gelar |
| 232 | falta algo | peças da UTI | OS-301 · 2 de Capacitor 35 µF 440 V |
| 233 | falta algo | deixa separado o que a Ana vai usar na escola | OS-303 · 3 de Capacitor 45 µF 440 V |
| 234 | falta algo | A 304, separa também | Avisa: A OS-304 não tem material previsto. |
| 235 | falta algo | o 1/4 da padaria | Errou |
| 236 | falta algo | separa o da instalação, menos coisa: só gás | OS-305 · 2 de Fluido refrigerante R-410A |
| 237 | dúvida | Ainda tem capacitor pra preventiva da escola? separa então | OS-303 · 3 de Capacitor 45 µF 440 V |
| 238 | dúvida | consegue puxar o material da OS-305 inteiro pra reserva? | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 239 | dúvida | e se a gente já deixasse o capacitor do hospital separado? pode fazer | OS-301 · 2 de Capacitor 35 µF 440 V |
| 240 | dúvida | Por onde reservo as peças da câmara fria? prefiro que você faça | OS-302 · 3 de Tubo de cobre 1/4 |
| 241 | dúvida | pode pôr duas mantas isolantes na separação da OS-301? | Avisa: "mantas isolantes" não está no material previsto da OS-301. Previsto: Compressor rotativo 12.000, Capacitor 35 µF 440 V. |
| 242 | dúvida | tem problema separar só 4 metros do tubo da loja? se não tiver, separa | OS-305 · 4 de Tubo de cobre 3/8 |
| 243 | dúvida | dava pra reservar o material da Academia Corpo em Forma hoje? | Avisa: Academia Corpo em Forma não tem OS aberta. |
| 244 | quantidade | Hospital Santa Clara: reservar 1 un. capacitor 35 µF | OS-301 · 1 de Capacitor 35 µF 440 V |
| 245 | quantidade | separa 1 placa, 5 metros de tubo e 2 quilos de gás na instalação do Mercado Bom Preço | OS-305 · 1 de Placa eletrônica universal · 5 de Tubo de cobre 3/8 · 2 de Fluido refrigerante R-410A |
| 246 | quantidade | três metros de cobre pra câmara fria, é o que tem né, separa | OS-302 · 3 de Tubo de cobre 1/4 |
| 247 | quantidade | 7 m do tubo 3/8 pra OS-305 | Pergunta a quantidade de Tubo de cobre 3/8: falta separar 6 m, e não 7 m |
| 248 | quantidade | Um capacitor só na sala 5, os outros ficam na prateleira | OS-303 · 1 de Capacitor 45 µF 440 V |
| 249 | quantidade | da placa separa 1 e do gás 800 gramas, OS 305 | OS-305 · 1 de Placa eletrônica universal · 0,8 de Fluido refrigerante R-410A |
| 250 | quantidade | quero dois metros e meio de tubo na reserva da OS-302 | OS-302 · 2,5 de Tubo de cobre 1/4 |
| 251 | voz | o bruno saiu sem nada da última vez então dessa vez já separa as coisas da câmara fria antes dele ir | OS-302 · 3 de Tubo de cobre 1/4 |
| 252 | voz | trezentos e um é a do hospital né reserva os dois capacitores nela | OS-301 · 2 de Capacitor 35 µF 440 V |
| 253 | voz | me faz um favor olha a preventiva lá da escola horizonte e tira do estoque o que ela pede | OS-303 · 3 de Capacitor 45 µF 440 V |
| 254 | voz | no mercado bom preço vai um split novo na loja então guarda o tubo a placa e o gás | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 255 | voz | de gás pode ser só um quilo e duzentos na trezentos e cinco reserva aí | OS-305 · 1,2 de Fluido refrigerante R-410A |
| 256 | voz | separa quatro metros do tubo da padaria | Pergunta a quantidade de Tubo de cobre 1/4: há 3 m em estoque, e não 4 m |
| 257 | voz | o que for da obra lá do fundo pode separar também | Avisa: Nenhuma OS com material a separar fala de "obra lá do fundo". |
| 258 | abreviação | mat. 303 resv. hj s/ falta | OS-303 · 3 de Capacitor 45 µF 440 V |
| 259 | abreviação | merc b preço loja: sep plc | OS-305 · 1 de Placa eletrônica universal |
| 260 | abreviação | OS302 - tb 1/4 - 1,5m - reservar | OS-302 · 1,5 de Tubo de cobre 1/4 |
| 261 | abreviação | sep. p/ Ana: pçs hosp. sta clara | OS-301 · 2 de Capacitor 35 µF 440 V |
| 262 | abreviação | resv. tb 3/8 + fluido, inst. loja | OS-305 · 6 de Tubo de cobre 3/8 · 2 de Fluido refrigerante R-410A |
| 263 | abreviação | cap. 45 resv. 2un OS306 | Avisa: Capacitor 45 µF 440 V: já separado na OS-306. |
| 264 | abreviação | pç pad. p.quente sep qdo der | OS-302 · 3 de Tubo de cobre 1/4 |
| 265 | erro de digitação | ressrva o gais da instalasao do isplit | OS-305 · 2 de Fluido refrigerante R-410A |
| 266 | erro de digitação | hospitau santa clara separ 1 capassitor so | OS-301 · 1 de Capacitor 35 µF 440 V |
| 267 | erro de digitação | dxeia o matrial da 3O3 sepradinho | OS-303 · 3 de Capacitor 45 µF 440 V |
| 268 | erro de digitação | tuvo de cobri da camera friia, guada ele | OS-302 · 3 de Tubo de cobre 1/4 |
| 269 | erro de digitação | separrar mateiral mecrado bom perço, a lja | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 270 | erro de digitação | sepaea a plca eletronca do hospitl | Avisa: "plca eletronca" não está no material previsto da OS-301. Previsto: Compressor rotativo 12.000, Capacitor 35 µF 440 V. |
| 271 | erro de digitação | plca unversal e 2 mtros de tbo, os 305, rezerva | OS-305 · 1 de Placa eletrônica universal · 2 de Tubo de cobre 3/8 |
| 272 | termo comum | Enche a caixa de ferramenta do Rafael com o que a sala 5 pede | OS-303 · 3 de Capacitor 45 µF 440 V |
| 273 | termo comum | finca uma bandeirinha nos capacitores do Santa Clara: são da UTI | OS-301 · 2 de Capacitor 35 µF 440 V |
| 274 | termo comum | Deixa o tubo fininho da câmara fria no gatilho | OS-302 · 3 de Tubo de cobre 1/4 |
| 275 | termo comum | raspa o que tiver pra OS da padaria e deixa no nome dela | OS-302 · 3 de Tubo de cobre 1/4 |
| 276 | termo comum | dá uma segurada em 1 quilo de gás pra loja do Bom Preço | OS-305 · 1 de Fluido refrigerante R-410A |
| 277 | termo comum | Já vai deixando a mudança da 305 arrumada, peça por peça | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 278 | termo comum | põe no cantinho da Ana as peças da visita dela | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja; OS-303, Escola Horizonte, Preventiva da sala 5; OS-302, Padaria Pão Quente, Câmara fria não segura temperatura; OS-301, Santa Clara, Split da UTI sem gelar |
| 279 | falta algo | material, escola | OS-303 · 3 de Capacitor 45 µF 440 V |
| 280 | falta algo | separa pra mim o de cobre, 3/8 | Pergunta qual OS: OS-305, Mercado Bom Preço, Instalação do split da loja |
| 281 | falta algo | só a placa e o tubo da instalação | OS-305 · 1 de Placa eletrônica universal · 6 de Tubo de cobre 3/8 |
| 282 | falta algo | reserva as peças do mercado | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 283 | falta algo | OS-302. Tubo. Reservar. | OS-302 · 3 de Tubo de cobre 1/4 |
| 284 | falta algo | um quilo de gás pro Bom Preço, separa | OS-305 · 1 de Fluido refrigerante R-410A |
| 285 | falta algo | o capacitor da preventiva | OS-303 · 3 de Capacitor 45 µF 440 V |
| 286 | dúvida | O estoque cobre a OS-305? cobrindo, já separa | OS-305 · 6 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 2 de Fluido refrigerante R-410A |
| 287 | dúvida | tem como prender os 3 metros de tubo que restam na OS da Pão Quente? | OS-302 · 3 de Tubo de cobre 1/4 |
| 288 | dúvida | vocês, digo, o sistema separa capacitor sozinho? senão reserva os da escola aí | OS-303 · 3 de Capacitor 45 µF 440 V |
| 289 | dúvida | se eu te pedir as peças do hospital agora, ficam reservadas? pode fazer isso | OS-301 · 2 de Capacitor 35 µF 440 V |
| 290 | dúvida | dá pra reservar o motor ventilador do evaporador na OS-302? | Avisa: Sem estoque para separar: Motor ventilador do evaporador. |
| 291 | dúvida | a secretaria da escola precisa de quê? separa um capacitor 45 pra ela | Avisa: A OS-304 não tem material previsto. |
| 292 | dúvida | será que metade do gás já resolve na 305? separa 1 kg e pronto | OS-305 · 1 de Fluido refrigerante R-410A |
| 293 | quantidade | na OS da sala 5 vão dois capacitores e não três, reserva dois | OS-303 · 2 de Capacitor 45 µF 440 V |
| 294 | quantidade | 4,5 m de tubo 3/8 e 2 kg de R-410A, Mercado Bom Preço | OS-305 · 4,5 de Tubo de cobre 3/8 · 2 de Fluido refrigerante R-410A |
| 295 | quantidade | Tira do estoque 1 un. de placa eletrônica universal pra OS-305 | OS-305 · 1 de Placa eletrônica universal |
| 296 | quantidade | oitenta centímetros de tubo 1/4 pra padaria, é só uma emendinha, separa | OS-302 · 0,8 de Tubo de cobre 1/4 |
| 297 | quantidade | três capacitores 35 µF pro split da UTI | Pergunta a quantidade de Capacitor 35 µF 440 V: falta separar 2 un, e não 3 un |
| 298 | quantidade | reserva pra instalação da loja: cobre 5 m, placa 1, gás 1,5 kg | OS-305 · 5 de Tubo de cobre 3/8 · 1 de Placa eletrônica universal · 1,5 de Fluido refrigerante R-410A |
| 299 | quantidade | Guarda 2 capacitores do 35, OS-301 | OS-301 · 2 de Capacitor 35 µF 440 V |
| 300 | quantidade | tubo 3/8: 3 metros hoje pra 305, o resto eu vejo depois | OS-305 · 3 de Tubo de cobre 3/8 |
