# Enviar o orçamento ao cliente: as frases de teste

Pelo chat, "manda o orçamento da padaria" monta um cartão com o orçamento, o valor, a validade, o destinatário e a mensagem inteira. O e-mail só sai no Confirmar, pela mesma regra do botão Enviar da tela (`lib/orcamentos/envio-server.ts`).

- Valor, destinatário, validade, itens ou mensagem mudou depois do cartão: nada sai, e o chat diz o que mudou.
- Dois orçamentos que servem viram pergunta. "Reenvia" fala do que já foi; "rascunho", do que ainda não foi.
- WhatsApp, outro endereço, cliente sem e-mail, orçamento aprovado, vencido ou com desconto à espera: o chat dá o motivo e o link do orçamento.

## Como foi medido

São 300 frases de pedido, em seis levas de 50, e 210 parecidas que não pedem envio. Foram escritas por quem não viu o código. O modelo é simulado: ele copia os nomes como foram ditos, e a medida é a do reconhecimento e da busca do Frivo, não a da IA de verdade.

| Leva | Primeira medida | Depois dos ajustes |
| --- | --- | --- |
| 1 (lida antes da regra) | 50 de 50 | 50 de 50 |
| 2 (lida antes da regra) | 50 de 50 | 50 de 50 |
| 3 (lida antes da regra) | 47 de 50 | 50 de 50 |
| 4 (lida antes da regra) | 48 de 50 | 49 de 50 |
| 5 (cega) | 42 de 50 | 50 de 50 |
| 6 (cega) | 40 de 50 | 48 de 50 |
| Parecidas lidas antes da regra: alarme falso | 4 de 100 | 0 de 100 |
| Parecidas cegas: alarme falso | 29 de 110 | 0 de 110 |

As levas 5 e 6 e as 110 parecidas dizem quanto a regra acerta em frase nova: 82 de 100 pedidos e 29 alarmes em 110. Depois da primeira medida elas foram lidas e usadas nos ajustes, e deixaram de ser cegas. Alarme falso não envia nada: só deixa o cartão ser montado.

As três que faltam dizem "a loja do Bom Preço". O cadastro tem Mercado Bom Preço e Mercado Bom Preço Filial, e "loja" não diz qual: o chat pergunta.

## Resultado

Alarme falso: 0 de 210 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 44 de 44 |
| abreviação | 41 de 42 |
| erro de digitação | 42 de 42 |
| termo comum | 41 de 42 |
| falta algo | 42 de 42 |
| dúvida | 42 de 42 |
| pedido de outra pessoa | 45 de 46 |
| Todas | 297 de 300 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | manda o orçamento da padaria pão quente pro e-mail deles | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 2 | voz | envia pro cliente o orçamento quinhentos e quatro | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 3 | voz | aquele orçamento da troca do compressor da uti já pode mandar pro hospital | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 4 | voz | ó o da cortina de ar lá da filial tá pronto manda pra eles | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 5 | voz | reenvia o do hospital que eles não acharam | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 6 | voz | manda no whatsapp da padaria o orçamento da câmara fria | Avisa: O envio do ORC-503 por WhatsApp é pela tela do orçamento. |
| 7 | voz | envia aí o orçamento da escola horizonte | Avisa: Nenhum orçamento de Escola Horizonte. |
| 8 | abreviação | env. orç. 505 p/ cliente | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 9 | abreviação | orc merc bom preço, mand por email pf | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 10 | abreviação | ORC-503 enviar | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 11 | abreviação | hosp sta clara orc 1.850 reenv. | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 12 | abreviação | mandar orç. instal. 2 splits | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 13 | abreviação | orc comp. UTI -> cliente, hj | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 14 | abreviação | env orç rest. sabor da terra | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 15 | erro de digitação | mnada o orçameto da pdaria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 16 | erro de digitação | envai o orcamento 501 pro clinte | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 17 | erro de digitação | manda prro mercado bom presso filial o orçamnto da cortna | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 18 | erro de digitação | o orçamnto dos dois splts, pod envia | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 19 | erro de digitação | reevia a igienização dos splits | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 20 | erro de digitação | emvia o orcametno da acadmia por imeil | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 21 | erro de digitação | mamda o ORC 503 pra pao qente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 22 | termo comum | Solta o orçamento da câmara fria pro cliente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 23 | termo comum | dispara o 504 | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 24 | termo comum | despacha pra filial do bom preço a proposta deles | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 25 | termo comum | Toca pra frente o orçamento do compressor, o hospital tá esperando | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 26 | termo comum | faz chegar na mão do cliente o da higienização outra vez | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 27 | termo comum | bota o orçamento da padaria na caixa de entrada deles | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 28 | termo comum | Joga pro Bom Preço o orçamento que tá parado | Pergunta qual orçamento: ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00 |
| 29 | falta algo | manda o orçamento | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 30 | falta algo | Envia o orçamento do Hospital Santa Clara | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 31 | falta algo | orçamento da filial: enviar | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 32 | falta algo | o de 7.900 | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 33 | falta algo | pode mandar pro cliente o dos splits da instalação | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 34 | falta algo | manda o rascunho do hospital | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 35 | falta algo | envia o 502 | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 36 | dúvida | dá pra enviar o orçamento da padaria agora? | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 37 | dúvida | Consegue mandar pro mercado bom preço o orçamento de R$ 5.300? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 38 | dúvida | o orçamento da cortina já pode ir pro cliente? manda então | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 39 | dúvida | você manda de novo o da higienização pro Santa Clara? | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 40 | dúvida | tem como enviar o orçamento da UTI por e-mail? | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 41 | dúvida | dá pra mandar o orçamento do hospital pra compras@santaclara.example.com? | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 42 | dúvida | será que dá pra você encaminhar pro cliente o ORC-505? | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 43 | pedido de outra pessoa | a dona da padaria pediu o orçamento, manda pra ela | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 44 | pedido de outra pessoa | O patrão falou pra enviar hoje o do mercado bom preço | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 45 | pedido de outra pessoa | o gerente da filial tá cobrando o orçamento da cortina de ar, envia | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 46 | pedido de outra pessoa | O Rafael disse que o hospital quer ver o preço do compressor, manda o orçamento pra eles | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 47 | pedido de outra pessoa | o pessoal do santa clara perdeu a proposta da higienização e pediu de novo, reenvia | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 48 | pedido de outra pessoa | a menina do restaurante quer receber o orçamento da coifa | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 49 | pedido de outra pessoa | Chefe mandou despachar o 503 pro cliente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 50 | pedido de outra pessoa | cliente ligou pedindo o orçamento, envia pra ele | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 51 | voz | o orçamento de quatro mil e duzentos do hospital pode enviar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 52 | voz | é então a padaria da reforma da câmara fria manda o orçamento pra eles por e-mail | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 53 | voz | quinhentos e cinco envia pro cliente por favor | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 54 | voz | lembra do mercado bom preço que pediu dois splits então manda o orçamento | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 55 | voz | manda outra vez pro santa clara aquele de higienização que foi dia dez | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 56 | voz | eu preciso que esse orçamento chegue no cliente ainda hoje | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 57 | voz | envia pra academia o da recarga de gás | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 58 | abreviação | pd env o 504? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 59 | abreviação | orç. pad. R$7.900 env. | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 60 | abreviação | reenv orç. higien. hosp | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 61 | abreviação | mercado BP filial - orç cortina - mandar p/ cliente | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 62 | abreviação | orc501 email cliente, pf | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 63 | abreviação | m/ orç p/ padaria vlw | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 64 | abreviação | env orc 503 zap | Avisa: O envio do ORC-503 por WhatsApp é pela tela do orçamento. |
| 65 | erro de digitação | manad o orçamwnto do compresor pro hosptal | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 66 | erro de digitação | encia pra filal o orçamento da cortin de ar | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 67 | erro de digitação | por faovr envir a propsta da camra fria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 68 | erro de digitação | orçameto 5o4 mandr pro cleinte | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 69 | erro de digitação | mada o do hopital d novo, akele da limpesa | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 70 | erro de digitação | envie o orçmento do mercdo bom prço de 5300 | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 71 | erro de digitação | mannda o orçamneto do bon preço | Avisa: Nenhum cliente ativo encontrado com "bon preço". |
| 72 | termo comum | Chuta pro cliente o orçamento da reforma lá da padaria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 73 | termo comum | desengaveta o rascunho do Santa Clara e manda | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 74 | termo comum | Dá um gás no orçamento da filial, põe no e-mail deles | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 75 | termo comum | libera o orçamento do Mercado Bom Preço pro cliente ver | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 76 | termo comum | Passa o preço da higienização pro hospital mais uma vez | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 77 | termo comum | o 501 tá redondo, pode soltar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 78 | termo comum | Taca o orçamento da coifa no e-mail do cliente | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 79 | falta algo | enviar o orçamento por e-mail | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 80 | falta algo | Padaria: envia. | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 81 | falta algo | o da cortina | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 82 | falta algo | manda os preços pro hospital | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 83 | falta algo | esse de 1.850, de novo pro cliente | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 84 | falta algo | enviar pro Mercado Bom Preço | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 85 | falta algo | rascunho da UTI, pode mandar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 86 | dúvida | já terminei o orçamento da padaria, você envia? | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 87 | dúvida | como mando o orçamento 505 pro cliente? pode mandar por mim? | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 88 | dúvida | dá pra reenviar o ORC-502? disseram que não chegou | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 89 | dúvida | e o orçamento do Bom Preço dos dois splits, consegue enviar? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 90 | dúvida | posso te pedir pra mandar o orçamento de 4.200 pro cliente? | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 91 | dúvida | tem como mandar pra Escola Horizonte o orçamento da preventiva? | Avisa: Nenhum orçamento de Escola Horizonte. |
| 92 | dúvida | O hospital tem dois orçamentos, né? manda o que ainda não foi | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 93 | pedido de outra pessoa | O Seu Antônio da padaria quer o orçamento no e-mail, envia lá | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 94 | pedido de outra pessoa | minha sócia pediu pra mandar logo o do compressor da UTI pro cliente | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 95 | pedido de outra pessoa | o dono autorizou: orçamento da filial pode ir | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 96 | pedido de outra pessoa | O comprador do mercado bom preço pediu a proposta da instalação por escrito, envia | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 97 | pedido de outra pessoa | a recepcionista do hospital pediu pra mandar outra vez a proposta da higienização | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 98 | pedido de outra pessoa | o Edu da academia quer o orçamento dele, manda | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 99 | pedido de outra pessoa | a gestora falou que o orçamento da câmara fria sai hoje sem falta, manda pro cliente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 100 | pedido de outra pessoa | O financeiro do santa clara pediu o orçamento | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 101 | voz | faz assim envia o orçamento pra filial do mercado bom preço de dois mil e quatrocentos | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 102 | voz | tá pronto o da instalação dos splits manda pro cliente no e-mail | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 103 | voz | pega o orçamento quinhentos e três e encaminha pra dona da padaria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 104 | voz | o hospital tá esperando o orçamento da troca do compressor faz uma semana envia isso logo | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 105 | voz | manda de novo o quinhentos e dois | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 106 | voz | envia o orçamento do sabor da terra | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 107 | voz | pode mandar aí o do bom preço | Pergunta qual orçamento: ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00 |
| 108 | voz | encaminha pro restaurante não pra padaria o orçamento da reforma | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 109 | abreviação | orç câm fria: env ao cli. | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 110 | abreviação | reenv 502 sta clara | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 111 | abreviação | fil. b. preço, env orçam. | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 112 | abreviação | env. p/ hosp. o rasc. UTI | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 113 | abreviação | mbp loja: mandar orç 504 c/ urg. | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 114 | abreviação | env. orc hosp. | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 115 | abreviação | orç 980 academia, mandar | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 116 | erro de digitação | ennvia o orcamneto de 7900 pro cliente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 117 | erro de digitação | podi mandar o oçamento da istalação dos 2 split | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 118 | erro de digitação | renvia pro sta clra o da hijienização | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 119 | erro de digitação | mandar orlamento corina de ar p clente | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 120 | erro de digitação | otçamento 501 enciar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 121 | erro de digitação | mnda o orçamento da padraia pelo watsap | Avisa: O envio do ORC-503 por WhatsApp é pela tela do orçamento. |
| 122 | erro de digitação | eniva a propotsa do mercadoo bom preçoo | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 123 | termo comum | Bota pra voar o orçamento da cortina | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 124 | termo comum | Crava o envio do 503 | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 125 | termo comum | entrega pro hospital o papel do compressor, por e-mail mesmo | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 126 | termo comum | Manda bala no orçamento do mercado bom preço | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 127 | termo comum | dá mais uma cutucada no Santa Clara mandando de novo a higienização | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 128 | termo comum | tira do forno e manda o orçamento da pão quente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 129 | termo comum | despeja esse orçamento no cliente logo | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 130 | falta algo | orçamento pro cliente, por e-mail, hoje | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 131 | falta algo | o de dois splits pro mercado | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 132 | falta algo | Filial do Bom Preço, orçamento | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 133 | falta algo | reenviar hospital | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 134 | falta algo | manda aquele de 4200 | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 135 | falta algo | A reforma. Pode enviar. | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 136 | falta algo | envia o ORC-506 pro cliente | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 137 | dúvida | O orçamento da padaria tá em rascunho ainda? então manda | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 138 | dúvida | consegue fazer o da filial chegar neles hoje? | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 139 | dúvida | você consegue enviar o 504 pro e-mail do cliente? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 140 | dúvida | o santa clara disse que não recebeu o de higienização, dá pra enviar outra vez? | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 141 | dúvida | sabe o orçamento do compressor? dá pra mandar? | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 142 | dúvida | a academia não teria como receber a proposta da recarga? | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 143 | dúvida | qual botão envia o orçamento da câmara fria? ou envia você | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 144 | pedido de outra pessoa | a síndica... digo, a diretora do hospital quer o orçamento do compressor no e-mail dela, envia | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 145 | pedido de outra pessoa | O gerente do Mercado Bom Preço pediu pra receber o orçamento ainda de manhã | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 146 | pedido de outra pessoa | meu pai mandou avisar que é pra enviar o da padaria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 147 | pedido de outra pessoa | o encarregado da filial pediu o valor da cortina por escrito, manda o orçamento | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 148 | pedido de outra pessoa | o hospital pediu segunda via do orçamento de 1.850 | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 149 | pedido de outra pessoa | a diretora da escola quer o orçamento no e-mail | Avisa: Nenhum orçamento de Escola Horizonte. |
| 150 | pedido de outra pessoa | O Bruno falou com o dono da padaria, ele quer o orçamento em padeiro@example.com | Avisa: O e-mail do cadastro é contato@paoquente.exemplo. Para enviar o ORC-503 a outro endereço, altere o contato do cliente. |
| 151 | voz | olha terminei agora o orçamento do mercado bom preço são dois splits pode enviar pro cliente | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 152 | voz | tem um rascunho lá do santa clara que ainda não saiu manda pro cliente | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 153 | voz | o da padaria de sete mil e novecentos manda lá | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 154 | voz | bom preço filial cortina de ar orçamento enviar por e-mail | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 155 | voz | a higienização dos splits já foi uma vez mas manda de novo | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 156 | voz | manda o orçamento que eu fiz ontem | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 157 | voz | quero que você mande pro zap do hospital o orçamento do compressor | Avisa: O envio do ORC-501 por WhatsApp é pela tela do orçamento. |
| 158 | abreviação | orç 2.400 env cliente | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 159 | abreviação | pf mand orç compr. hosp sta clara | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 160 | abreviação | 503 ok p/ env. | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 161 | abreviação | reenv p/ hosp pls | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 162 | abreviação | orç. inst. splits m. bom preço env. e-mail | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 163 | abreviação | env orç BP hj | Avisa: Nenhum cliente ativo encontrado com "BP". |
| 164 | abreviação | orc 507 env. | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 165 | erro de digitação | manda a reformma da camera fria pro clinte | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 166 | erro de digitação | orçamnto do mercado bm preco, evniar | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 167 | erro de digitação | eniar pro hspital o orçameno da trca do compresssor | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 168 | erro de digitação | cortna de ar da filiaal, mande o orsamento | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 169 | erro de digitação | dinovo o orçamento do santa claraa, higenizaçao | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 170 | erro de digitação | mand o orçamnto do ospital | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 171 | erro de digitação | envvia orc-5O5 por emaill | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 172 | termo comum | Empurra o orçamento da loja do Bom Preço pro cliente | Errou |
| 173 | termo comum | a proposta da padaria tá criando teia, manda embora | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 174 | termo comum | Põe o orçamento do compressor no colo do hospital | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 175 | termo comum | faz o favor de botar na rua o 505 | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 176 | termo comum | Repete o envio da higienização | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 177 | termo comum | larga esse orçamento dos dois splits no e-mail do homem | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 178 | termo comum | Fecha a gaveta do restaurante: manda o orçamento deles | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 179 | falta algo | e-mail pro cliente com o orçamento da reforma | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 180 | falta algo | 503, cliente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 181 | falta algo | envia os orçamentos pendentes | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 182 | falta algo | manda o do Santa Clara | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 183 | falta algo | Cortina de ar, envia. | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 184 | falta algo | mercado bom preço, pode ir | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 185 | falta algo | falta mandar o da troca do compressor | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 186 | dúvida | Será que você consegue encaminhar o orçamento da filial pra eles? | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 187 | dúvida | o hospital pode receber de novo o orçamento que já mandamos? | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 188 | dúvida | está tudo certo com o 501? se estiver, envia pro cliente | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 189 | dúvida | dá pra enviar pra padaria com cópia? se não der, manda só pra ela | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 190 | dúvida | e os R$ 5.300 dos splits, envia pro cliente hoje? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 191 | dúvida | Consegue enviar o da padaria pro meu e-mail, dono@gelobom.example.com? | Avisa: O e-mail do cadastro é contato@paoquente.exemplo. Para enviar o ORC-503 a outro endereço, altere o contato do cliente. |
| 192 | dúvida | ainda cabe mandar o orçamento da higienização pro Santa Clara outra vez? | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 193 | pedido de outra pessoa | a padaria ligou agora querendo o orçamento, envia antes do almoço | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 194 | pedido de outra pessoa | Meu sócio mandou enviar o 504 sem mexer em mais nada | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 195 | pedido de outra pessoa | o engenheiro do hospital pediu a proposta da troca do compressor, pode mandar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 196 | pedido de outra pessoa | A filial pediu o orçamento por e-mail pra passar pra diretoria | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 197 | pedido de outra pessoa | a Ana avisou que o santa clara não achou o orçamento de 1850, manda de novo | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 198 | pedido de outra pessoa | O rapaz da Academia Corpo em Forma quer o preço da recarga, envia o orçamento | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 199 | pedido de outra pessoa | o dono pediu pra enviar o orçamento da escola | Avisa: Nenhum orçamento de Escola Horizonte. |
| 200 | pedido de outra pessoa | o moço da reforma da câmara fria tá pedindo os valores, manda o orçamento pra ele | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 201 | voz | oi então eu tava vendo aqui o orçamento da cortina de ar e tá certo pode enviar | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 202 | voz | manda pro mercado bom preço o de cinco mil e trezentos | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 203 | voz | o orçamento do hospital não o da higienização o outro do compressor manda esse | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 204 | voz | envia por e-mail pra pão quente o orçamento deles | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 205 | voz | reenvia o orçamento da limpeza dos splits do santa clara | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 206 | voz | quinhentos e seis manda pro cliente | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 207 | voz | lá do santa clara manda o orçamento pro cliente por favor | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 208 | voz | orçamento quinhentos e um hospital troca de compressor enviar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 209 | abreviação | orç filial p/ e-mail do cli | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 210 | abreviação | env. padaria orç. ref. câm. fria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 211 | abreviação | hosp: reenv. orç limp. splits | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 212 | abreviação | ORC 504 - ok - env | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 213 | abreviação | env. rasc. sta clara | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 214 | abreviação | orç esc. horizonte mand | Avisa: Nenhum orçamento de Escola Horizonte. |
| 215 | abreviação | mand 505 wpp | Avisa: O envio do ORC-505 por WhatsApp é pela tela do orçamento. |
| 216 | erro de digitação | enviiar orçamento dda padria pao kente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 217 | erro de digitação | o orçmanto do compresor de 4200 podee mandar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 218 | erro de digitação | mandda pro mercado bom preço o orçemento dos splis | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 219 | erro de digitação | reemvia orc 502 | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 220 | erro de digitação | manda o orçaemnto da filail do bom preço plo email | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 221 | erro de digitação | evia o orçamentto pro clienti | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 222 | erro de digitação | pode envirar o orçamento da acadimia corpo em forma | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 223 | termo comum | Abre a porteira e manda o orçamento da padaria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 224 | termo comum | Põe o da instalação no correio eletrônico do mercado bom preço | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 225 | termo comum | o orçamento da filial já pode ganhar o mundo | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 226 | termo comum | cola de novo no hospital com a proposta da higienização | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 227 | termo comum | desenrola o envio do compressor da UTI pro cliente | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 228 | termo comum | Vira e manda o 503 pra dona lá | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 229 | termo comum | passa pro bom preço o orçamento, já deu o tempo | Pergunta qual orçamento: ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00 |
| 230 | falta algo | Enviar orçamento de 5300. | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 231 | falta algo | pro cliente, o 505 | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 232 | falta algo | câmara fria, orçamento, mandar | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 233 | falta algo | o segundo do hospital, o da UTI, envia | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 234 | falta algo | manda de novo o que já foi pro hospital | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 235 | falta algo | envia aquela proposta do cliente novo | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 236 | falta algo | orçamento, e-mail, hospital | Pergunta qual orçamento: ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00; ORC-501, Santa Clara, Troca do compressor da UTI, R$ 4.200,00 |
| 237 | dúvida | Já dá pra liberar pro cliente o orçamento da instalação dos dois splits? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 238 | dúvida | você pode mandar o orçamento pra padaria ou tem que ser pela tela? se puder, manda | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 239 | dúvida | o 502 se perdeu no caminho, consegue mandar outra vez? | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 240 | dúvida | O valor da cortina é 2.400, né? envia pra filial então | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 241 | dúvida | e se você enviasse logo o orçamento do compressor pro Santa Clara? pode ir | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 242 | dúvida | dá pra enviar o da coifa de novo pro restaurante? | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 243 | dúvida | tem jeito do mercado bom preço receber o orçamento ainda hoje por e-mail? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 244 | pedido de outra pessoa | o marido da dona da padaria quer ver o orçamento também, envia pro e-mail do cadastro | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 245 | pedido de outra pessoa | a Ana pediu pra eu mandar o 501, faz isso | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 246 | pedido de outra pessoa | O supervisor do mercado bom preço cobrou a proposta dos splits, manda pra ele | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 247 | pedido de outra pessoa | o pessoal da filial do bom preço tá pedindo o orçamento desde sexta | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 248 | pedido de outra pessoa | o setor de compras do hospital quer de novo o orçamento da higienização | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 249 | pedido de outra pessoa | A moça da padaria prefere no WhatsApp, manda o orçamento lá | Avisa: O envio do ORC-503 por WhatsApp é pela tela do orçamento. |
| 250 | pedido de outra pessoa | ordem do patrão: reforma da câmara fria vai pro cliente agora, orçamento de 7900 | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 251 | voz | a cortina de ar eu já conferi o valor tá certo manda pra filial do bom preço | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 252 | voz | acabei de fechar o preço da padaria já pode encaminhar o orçamento | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 253 | voz | eles do hospital apagaram sem querer aquele da higienização envia de novo | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 254 | voz | pode soltar o quinhentos e quatro no e-mail do pessoal lá | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 255 | voz | sabe a uti então o compressor de quatro mil e duzentos manda a proposta por e-mail | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 256 | voz | o moço ficou de responder hoje manda o orçamento dele | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 257 | voz | ó na academia a recarga de gás manda o orçamento pro rapaz | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
| 258 | abreviação | orç. ar cortina fil. -> env. | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 259 | abreviação | S. Clara, orç. compr. 4.200, mand. | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 260 | abreviação | 502 dnv p/ cli pf | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 261 | abreviação | env. prop. M. Bom Preço (loja) | Errou |
| 262 | abreviação | ref. cam. fria 7,9 mil - env. cliente | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 263 | abreviação | orç S. Terra env. email | Avisa: O ORC-506 já está aprovado. O pedido de venda é enviado pela tela dele. |
| 264 | abreviação | fil. bom preço orç whats | Avisa: O envio do ORC-505 por WhatsApp é pela tela do orçamento. |
| 265 | erro de digitação | poede encaminar o orsamento da padoca pao qunte | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 266 | erro de digitação | manda 1 vez mas o orçmt da igienisação pro ospitau | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 267 | erro de digitação | orcamneto da istalaçao, 2 splti, envai | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 268 | erro de digitação | evniar orc 5O1 ao cliente | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 269 | erro de digitação | ennviar o da corrtina d ar por emial | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 270 | erro de digitação | mnde pra escla horizomte o orçamento | Avisa: Nenhum orçamento de Escola Horizonte. |
| 271 | erro de digitação | o orçametno pro santa crala manda hj | Avisa: Nenhum cliente ativo encontrado com "santa crala". |
| 272 | termo comum | Bota o selo e manda: orçamento da padaria | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 273 | termo comum | a proposta do compressor tá mofando, faz ela chegar no Santa Clara | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 274 | termo comum | Dá um repeteco no envio do 502 | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 275 | termo comum | pinga o orçamento dos splits no e-mail do mercado bom preço | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 276 | termo comum | arremessa o da cortina pra filial antes que esfrie | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 277 | termo comum | faz a entrega do orçamento da câmara fria, o homem tá ansioso | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 278 | termo comum | Sapeca um e-mail pro Bom Preço com o orçamento | Pergunta qual orçamento: ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00 |
| 279 | falta algo | o 504, e-mail | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 280 | falta algo | Reforma da câmara fria: cliente aguarda envio. | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 281 | falta algo | manda o outro orçamento também | Pergunta qual orçamento: ORC-507, Academia Corpo em Forma, Recarga de gás, R$ 980,00; ORC-505, Mercado Bom Preço Filial, Cortina de ar da entrada, R$ 2.400,00; ORC-504, Mercado Bom Preço, Instalação de dois splits, R$ 5.300,00; ORC-503, Padaria Pão Quente, Reforma da câmara fria, R$ 7.900,00; ORC-502, Santa Clara, Higienização dos splits, R$ 1.850,00 |
| 282 | falta algo | hospital, rascunho, enviar | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 283 | falta algo | o de 2.400 vai pro cliente | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 284 | falta algo | reenvio pro Santa Clara | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 285 | falta algo | proposta do mercado bom preço, a loja | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 286 | dúvida | o que falta pra mandar o orçamento da filial? se nada, envia | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 287 | dúvida | Você tem o e-mail da padaria aí, né? envia o orçamento pra eles | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 288 | dúvida | dá pra fazer o hospital receber a proposta do compressor ainda de manhã? | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 289 | dúvida | se eu pedir pra reenviar a limpeza dos splits, vai pro mesmo e-mail? então reenvia | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 290 | dúvida | consegue disparar o orçamento dos dois splits pra loja do bom preço? | ORC-504 · R$ 5.300,00 · para loja@bompreco.exemplo |
| 291 | dúvida | rola mandar o 503 pra financeiro@paoquente.example.com? | Avisa: O e-mail do cadastro é contato@paoquente.exemplo. Para enviar o ORC-503 a outro endereço, altere o contato do cliente. |
| 292 | dúvida | o cliente da cortina de ar tá na linha, consegue enviar o orçamento enquanto eu falo com ele? | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 293 | pedido de outra pessoa | o filho do dono da padaria passou aqui pedindo o orçamento, envia pra eles | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 294 | pedido de outra pessoa | A chefia quer o orçamento da UTI no cliente até meio-dia | ORC-501 · R$ 4.200,00 · para compras@santaclara.exemplo |
| 295 | pedido de outra pessoa | o Rafael prometeu pro gerente da loja do bom preço que o orçamento ia hoje, envia | Errou |
| 296 | pedido de outra pessoa | a enfermeira chefe do santa clara pediu a higienização de novo, trocaram o computador | ORC-502 · R$ 1.850,00 · para compras@santaclara.exemplo |
| 297 | pedido de outra pessoa | minha mulher falou que o da filial ainda não saiu, manda pro cliente | ORC-505 · R$ 2.400,00 · para filial@bompreco.exemplo |
| 298 | pedido de outra pessoa | O arquiteto da padaria quer ver a proposta da reforma, envia pro cliente por e-mail | ORC-503 · R$ 7.900,00 · para contato@paoquente.exemplo |
| 299 | pedido de outra pessoa | o diretor do hospital pediu o orçamento dele no WhatsApp, o da UTI | Avisa: O envio do ORC-501 por WhatsApp é pela tela do orçamento. |
| 300 | pedido de outra pessoa | O Bruno disse que o sócio da academia tá atrás do orçamento, envia | Avisa: O ORC-507 não sai por e-mail. Destinatário sem e-mail. |
