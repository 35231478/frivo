# Aceitar e agendar a solicitação: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-chamado-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, solicitações e pessoas são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a solicitação pendente, sugere ou confere o dia, a hora e quem vai e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como foi medido:** 300 frases escritas por quem não viu o código. As levas 1 a 4 serviram para escrever a regra que confere o pedido. As levas 5 e 6 foram medidas antes de qualquer correção por elas: são o retrato de como a regra se sai com frase nova.

| Leva | Frases | Certas na primeira medida | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 49 | O problema dito com outra palavra (`cassete fedendo`) não achava o chamado. |
| 2 | 50 | 42 | Cliente abreviado (`bom preço fil.`), `semana que vem` sem o dia e o problema que decide entre a loja e a filial. |
| 3 | 50 | 38 | `eqp alfa`, `ekipe alfa`, `anna` e a palavra com a mesma raiz (`barulhinho`, `barulhenta`). |
| 4 | 50 | 46 | `cx` por caixa e `merc` por mercado. |
| 5, cega | 50 | 38 | Ordem clara no meio de outra conversa: `reclamou de novo, aceita esse chamado`. |
| 6, cega | 50 | 43 | `ace.`, `aceiat`, `diz sim`, `pode fazer`. Fica sem achar `fil. BP`: as iniciais do nome não são lidas. |

Em 9 frases das levas 1 a 5 o erro era da empresa de teste, e não do código: ninguém tinha a competência do tipo de OS, e não havia quem sugerir.

**O outro lado, o alarme falso:** consultas, recusas e pedidos de outra coisa que a regra toma por aceite. Nas 100 frases parecidas usadas para escrever a regra, 4. Nas 110 de conferência, medidas antes de corrigir, 42. Depois da correção, 1 de 210. A regra é a segunda barreira: quem escolhe a ferramenta é a IA, e nada é gravado sem o Confirmar.

## Resultado

Alarme falso: 1 de 210 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 45 de 45 |
| abreviação | 41 de 42 |
| erro de digitação | 42 de 42 |
| termo comum | 42 de 42 |
| falta algo | 42 de 42 |
| dúvida | 42 de 42 |
| pedido com aviso | 45 de 45 |
| Todas | 299 de 300 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | pode aceitar o chamado da padaria pão quente e marcar amanhã às nove com o rafael | OS-403 · 16/12 às 09:00 · Rafael Lima |
| 2 | voz | ó a santa clara abriu um chamado da uti que o split parou de gelar aceita e manda a ana hoje às onze | OS-401 · 15/12 às 11:00 · Ana Costa |
| 3 | voz | é sabe o restaurante sabor da terra o do cassete com cheiro ruim então assume esse aí pra gente | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 4 | voz | bota na agenda o chamado do mercado bom preço filial quinta às duas da tarde com o bruno | OS-405 · 17/12 às 14:00 · Bruno Teixeira |
| 5 | voz | aceita o quatrocentos e quatro | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 6 | voz | aquele pedido da câmara fria descongelando pega ele e põe a equipe alfa pra ir hoje ao meio-dia | OS-403 · 15/12 às 12:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 7 | voz | tem um barulho no split da recepção do hospital né confirma esse chamado o rafael que vai o horário tu vê | OS-402 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 8 | voz | marca a visita do chamado do sabor da terra pra sexta de manhã com a ana | Pergunta o horário da visita em 18/12 |
| 9 | abreviação | aceita OS-403 amh 8h c/ Rafael | OS-403 · 16/12 às 08:00 · Rafael Lima |
| 10 | abreviação | pd pegar o cham da sta clara recepção, qui 14h, Bruno | OS-402 · 17/12 às 14:00 · Bruno Teixeira |
| 11 | abreviação | conf 405 pf | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 12 | abreviação | ag. rest. Sabor da Terra seg 21/12 10h30 Ana | OS-407 · 21/12 às 10:30 · Ana Costa |
| 13 | abreviação | OS 401 hj 13h Ana e Bruno, aceitar | OS-401 · 15/12 às 13:00 · Ana Costa, Bruno Teixeira |
| 14 | abreviação | aceit. bom preço filial, manda o Rafa qdo der | OS-405 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 15 | abreviação | 404 p/ amh 10h c/ Bruno, aceite | OS-404 · 16/12 às 10:00 · Bruno Teixeira |
| 16 | erro de digitação | aceta o chamdo da padria pao quente e agenda amnha as 10 com a ana | OS-403 · 16/12 às 10:00 · Ana Costa |
| 17 | erro de digitação | pega o chamado do resturante sabor da tera | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 18 | erro de digitação | confima a OS-402 pra quinta as 15h cm o rafel | OS-402 · 17/12 às 15:00 · Rafael Lima |
| 19 | erro de digitação | manda o brno no mercdo bom preço filal, pode aceitr | OS-405 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 20 | erro de digitação | agnda a solicitaçao do split da uti q parou de gela, hoje 16:00, equipe afla | OS-401 · 15/12 às 16:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 21 | erro de digitação | aceitar chmado santa clra | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 22 | erro de digitação | respode o chamado do ar do caxa pingano, bota sabdo 9h rafael | OS-404 · 19/12 às 09:00 · Rafael Lima |
| 23 | termo comum | pega essa bronca da câmara fria aí e joga pro Bruno | OS-403 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 24 | termo comum | dá o ok no chamado do cassete fedendo e encaixa segunda 8 horas com a Ana | OS-407 · 21/12 às 08:00 · Ana Costa |
| 25 | termo comum | abraça o da UTI, a Equipe Alfa sai daqui e chega lá meio-dia e meia hoje | OS-401 · 15/12 às 12:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 26 | termo comum | Toca o chamado do Mercado Bom Preço pra dentro da agenda | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 27 | termo comum | Bate o martelo na 405: Rafael, amanhã, quatro da tarde | OS-405 · 16/12 às 16:00 · Rafael Lima |
| 28 | termo comum | pode puxar pra gente o ar da entrada que não liga | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 29 | termo comum | fecha com a padaria, o Rafael passa lá às 3 da tarde | Pergunta o dia da visita das 15:00 |
| 30 | falta algo | aceita aquele chamado que entrou | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 31 | falta algo | agenda o chamado do Hospital Santa Clara pra amanhã às 9 com o Rafael | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 32 | falta algo | Pode aceitar o do Bom Preço | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 33 | falta algo | confirma o pedido que a padaria abriu, vai a Ana, data ainda em aberto | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 34 | falta algo | OS-407 quinta às 16h, aceita aí | Pergunta quem executa a visita de 17/12 às 16:00 (o técnico ou a equipe) |
| 35 | falta algo | assume o 402 | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 36 | falta algo | atende o chamado do Sabor da Terra, quem vai é a Ana | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 37 | dúvida | dá pra aceitar o da padaria e já colocar o Rafael hoje às 14h? | OS-403 · 15/12 às 14:00 · Rafael Lima |
| 38 | dúvida | Consegue encaixar a solicitação do barulho da recepção amanhã 13h30 com o Bruno? | OS-402 · 16/12 às 13:30 · Bruno Teixeira |
| 39 | dúvida | você aceita o chamado do mercado bom preço pra mim? | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 40 | dúvida | tem como pegar o chamado da Escola Horizonte e mandar a Ana? | Avisa: Escola Horizonte não tem solicitação pendente. |
| 41 | dúvida | posso te pedir pra confirmar a OS-401 com a Equipe Alfa, hoje 15h? | OS-401 · 15/12 às 15:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 42 | dúvida | será que cê agenda o do cassete do salão com o Bruno? | OS-407 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 43 | dúvida | bota o chamado 403 pra hoje às 8 da manhã com a Ana, pode ser? | Avisa: A data e a hora já passaram. |
| 44 | pedido com aviso | aceita o chamado da padaria e avisa o cliente | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 45 | pedido com aviso | Marca a Ana no split da UTI hoje às 17h e manda mensagem pro hospital avisando | OS-401 · 15/12 às 17:00 · Ana Costa |
| 46 | pedido com aviso | agenda a 404 pra sexta 9h com Rafael e comunica o pessoal do mercado | OS-404 · 18/12 às 09:00 · Rafael Lima |
| 47 | pedido com aviso | pega o do sabor da terra, manda o bruno e já deixa o cliente sabendo | OS-407 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 48 | pedido com aviso | confirma a 402 quinta 10h equipe alfa, avisa o santa clara também | OS-402 · 17/12 às 10:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 49 | pedido com aviso | Encaixa o ar da entrada da filial na segunda e dá um toque no cliente | Pergunta o horário da visita em 21/12 |
| 50 | pedido com aviso | aceita aí e avisa que a gente vai | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 51 | voz | o bruno tá livre amanhã às oito né então põe ele no chamado do ar do caixa pingando | OS-404 · 16/12 às 08:00 · Bruno Teixeira |
| 52 | voz | aceita a solicitação da padaria pode ser o rafael mesmo | OS-403 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 53 | voz | olha só eu tô no trânsito aqui me faz um favor aceita o chamado da uti do santa clara que é urgente | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 54 | voz | quarta agora às quatro da tarde vai a ana lá no sabor da terra ver o cheiro ruim do cassete aceita o chamado | OS-407 · 16/12 às 16:00 · Ana Costa |
| 55 | voz | confirma o chamado quatro zero cinco pra sexta dez horas com a equipe alfa | OS-405 · 18/12 às 10:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 56 | voz | agenda amanhã às nove não perdão às dez e meia o barulho da recepção do santa clara vai o rafael | OS-402 · 16/12 às 10:30 · Rafael Lima |
| 57 | voz | pega o chamado do mercado lá e manda a ana amanhã duas horas | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 58 | abreviação | ok p/ OS 402, Ana, sex 15h | OS-402 · 18/12 às 15:00 · Ana Costa |
| 59 | abreviação | bom preço fil. aceitar | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 60 | abreviação | acc cham 401 eq alfa hj 11h30 | OS-401 · 15/12 às 11:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 61 | abreviação | pad. pão quente, mand Bruno tb Rafael, qua 7h30 - pd aceitar | OS-403 · 16/12 às 07:30 · Bruno Teixeira, Rafael Lima |
| 62 | abreviação | agd 407 amh 13h c/ Ana | OS-407 · 16/12 às 13:00 · Ana Costa |
| 63 | abreviação | vc assume o ch. do merc. bom preço? põe RAFAEL | OS-404 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 64 | abreviação | resp. solicit. cassete salão -> Bruno 17/12 9h | OS-407 · 17/12 às 09:00 · Bruno Teixeira |
| 65 | erro de digitação | pode aseitar o chamado da recepsão do hospital | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 66 | erro de digitação | coloka o rafal amanha 15hs na camera fria da padaria q ta descongelano, aceita o chamdo | OS-403 · 16/12 às 15:00 · Rafael Lima |
| 67 | erro de digitação | acieta OS404 e bota a equpe alfa qinta 13h | OS-404 · 17/12 às 13:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 68 | erro de digitação | assumi o chamdo do restarante pra min, tecnco bruno | OS-407 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 69 | erro de digitação | marac o split da uti pra hj as 14;30 com ana | OS-401 · 15/12 às 14:30 · Ana Costa |
| 70 | erro de digitação | comfirma o chamado da acadmia corpo em froma amanhã 10h com o rafael | Avisa: Academia Corpo em Forma não tem solicitação pendente. |
| 71 | erro de digitação | agendr chamdo bom presso filial, dexa q o sistema escolhe o dia | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 72 | termo comum | Manda ver no chamado 403 | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 73 | termo comum | deixa a Ana cuidar do pinga-pinga no ar do caixa, pode dar o aceite | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 74 | termo comum | amarra a visita do hospital, aquela da recepção barulhenta, pra quinta cedo às 8 com o Bruno | OS-402 · 17/12 às 08:00 · Bruno Teixeira |
| 75 | termo comum | põe o nome do Rafael no serviço da entrada do Bom Preço que não liga. Terça que vem, 9h. | OS-405 · 22/12 às 09:00 · Rafael Lima |
| 76 | termo comum | Cola o pessoal da alfa lá na padaria hoje 1 da tarde, chamado aceito | OS-403 · 15/12 às 13:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 77 | termo comum | libera esse chamado do fedor no cassete e bota na fila da semana | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 78 | termo comum | topa o chamado lá do santa clara, pode mandar gente | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 79 | falta algo | Aceitar chamado. | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 80 | falta algo | Bruno no chamado do caixa | OS-404 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 81 | falta algo | pode marcar às 10 pro Rafael ir ver o split da UTI | Pergunta o dia da visita das 10:00 |
| 82 | falta algo | aceita o da câmara fria, amanhã às 9h | Pergunta quem executa a visita de 16/12 às 09:00 (o técnico ou a equipe) |
| 83 | falta algo | chamado da filial: aceito | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 84 | falta algo | semana que vem a Ana atende a OS-402, pode aceitar | Pergunta o dia e a hora da visita |
| 85 | falta algo | põe o técnico no chamado do Bom Preço amanhã 11h | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 86 | dúvida | Já dá pra aceitar a 405? | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 87 | dúvida | e se o Rafael pegar o chamado da padaria quinta às 10, marca pra ele? | OS-403 · 17/12 às 10:00 · Rafael Lima |
| 88 | dúvida | Tu consegue confirmar pra mim o chamado do cheiro ruim no cassete, segunda às 14h, Equipe Alfa? | OS-407 · 21/12 às 14:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 89 | dúvida | o do mercado bom preço, pode mandar o bruno lá? | OS-404 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 90 | dúvida | não sei se é aqui que aceita chamado... queria pegar o da UTI com a Ana ao meio-dia de hoje, rola? | OS-401 · 15/12 às 12:00 · Ana Costa |
| 91 | dúvida | consegue botar a recepção do Santa Clara sábado 8h com Ana e Rafael? | OS-402 · 19/12 às 08:00 · Ana Costa, Rafael Lima |
| 92 | dúvida | dá pra encaixar o chamado 407 amanhã em algum horário? | Pergunta o horário da visita em 16/12 |
| 93 | pedido com aviso | Aceita a 401 e fala pro hospital que o chamado foi aceito | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 94 | pedido com aviso | bruno amanhã 14h na padaria pão quente, aceita o chamado e manda o zap pra eles avisando | OS-403 · 16/12 às 14:00 · Bruno Teixeira |
| 95 | pedido com aviso | agenda o barulho do split da recepção c/ a Ana e notifica o cliente | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 96 | pedido com aviso | Filial do Bom Preço: pode aceitar, sexta 11h, Rafael. Avisar o cliente do horário. | OS-405 · 18/12 às 11:00 · Rafael Lima |
| 97 | pedido com aviso | encaixa o sabor da terra quinta 15h30 com a equipe alfa e informa o restaurante | OS-407 · 17/12 às 15:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 98 | pedido com aviso | marca o chamado do ar do caixa pro dia 10/12 às 9h com a Ana e avisa o mercado | Avisa: A data e a hora já passaram. |
| 99 | pedido com aviso | confirma o chamado do Mercado Bom Preço, o Bruno vai amanhã às 17, e passa essa informação pro cliente | OS-404 · 16/12 às 17:00 · Bruno Teixeira |
| 100 | pedido com aviso | pega o chamado da padaria, e não esquece de avisar eles que alguém vai lá | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 101 | voz | então eu quero que aceite aí o do cassete do restaurante e coloque a ana e o bruno na quinta às onze | OS-407 · 17/12 às 11:00 · Ana Costa, Bruno Teixeira |
| 102 | voz | chamado da filial do bom preço vamos pegar sim manda o rafael | OS-405 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 103 | voz | pão quente abriu chamado agora há pouco da câmara fria não dá pra deixar esperando aceita logo | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 104 | voz | vê aí o chamado do caixa do mercado que tá pingando e marca com o bruno depois de amanhã às três | OS-404 · 17/12 às 15:00 · Bruno Teixeira |
| 105 | voz | hoje cinco da tarde a equipe alfa vai na uti do santa clara tá pode confirmar o chamado | OS-401 · 15/12 às 17:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 106 | voz | eu vou aceitar aquele do hospital lá o da recepção fazendo barulho | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 107 | voz | aceita o da padaria e o rafael passa lá amanhã no fim da tarde | Pergunta o horário da visita em 16/12 |
| 108 | voz | responde o chamado do hospital santa clara e manda a ana | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 109 | abreviação | 407: ok. bruno 18/12 8h30 | OS-407 · 18/12 às 08:30 · Bruno Teixeira |
| 110 | abreviação | pg cham uti sta clara, R. Lima, hj 18h | OS-401 · 15/12 às 18:00 · Rafael Lima |
| 111 | abreviação | aceitar s/ data def.: câm. fria pad. | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 112 | abreviação | mcdo bom preço ar cx pingando = Ana amh 9h15, agendar | OS-404 · 16/12 às 09:15 · Ana Costa |
| 113 | abreviação | cfm OS405 eqp alfa | OS-405 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 114 | abreviação | blz, 402 c/ Raf, 17/12, 16h, pode agdr | OS-402 · 17/12 às 16:00 · Rafael Lima |
| 115 | abreviação | B. Preço abriu cham., aceita e poe a Ana pf | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 116 | erro de digitação | qero pegar o chamado do ar da entrda do bom preco, amnhã 11hrs, tecnico brunno | OS-405 · 16/12 às 11:00 · Bruno Teixeira |
| 117 | erro de digitação | aceta ai o xamado da padaria com a anna | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 118 | erro de digitação | sollicitação OS-407 comfirmada, rafaell segunda feira as 9 | OS-407 · 21/12 às 09:00 · Rafael Lima |
| 119 | erro de digitação | ecaixa o cahmado do splt da recepçao sexta 14h a ekipe alfa | OS-402 · 18/12 às 14:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 120 | erro de digitação | assumr o pedido do hosptal da uti | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 121 | erro de digitação | atnede o mercado bo preço, quinta 8 h, ana csota | OS-404 · 17/12 às 08:00 · Ana Costa |
| 122 | erro de digitação | aceitra o chamdo da escola horizote e por o bruno quarta 15h | Avisa: Escola Horizonte não tem solicitação pendente. |
| 123 | termo comum | Segura esse 404 pra nós | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 124 | termo comum | o Rafael que se vire com o cheiro do cassete: amanhã, duas e meia. Pode aceitar. | OS-407 · 16/12 às 14:30 · Rafael Lima |
| 125 | termo comum | Embarca a Ana na câmara fria da padaria hoje 4 da tarde | OS-403 · 15/12 às 16:00 · Ana Costa |
| 126 | termo comum | passa pra agenda o barulhinho lá da recepção do Santa Clara | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 127 | termo comum | A gente pega o da entrada da filial, escala a Alfa | OS-405 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 128 | termo comum | UTI sem gelar não pode esperar! aceita e despacha o Bruno pra lá hoje às 11 | OS-401 · 15/12 às 11:00 · Bruno Teixeira |
| 129 | termo comum | crava o Bruno no ar do caixa pingando às 9 | Pergunta o dia da visita das 09:00 |
| 130 | falta algo | O chamado do split, aceita com o Rafael amanhã 10h | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 131 | falta algo | aceitar e agendar com a Ana | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 132 | falta algo | amanhã 14h no restaurante sabor da terra. aceita o chamado | Pergunta quem executa a visita de 16/12 às 14:00 (o técnico ou a equipe) |
| 133 | falta algo | o da padaria fica pra quinta com o Bruno e a Ana | Pergunta o horário da visita em 17/12 |
| 134 | falta algo | OS-401 com a Ana. Só isso por enquanto, o resto sugere. | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 135 | falta algo | pode aceitar o chamado 405, não decidi dia nem técnico | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 136 | falta algo | O ar da entrada, aquele que não liga, fica com a Ana sexta às 9h | OS-405 · 18/12 às 09:00 · Ana Costa |
| 137 | dúvida | o chamado do ar do caixa, tem jeito de já deixar aceito? | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 138 | dúvida | Rafael amanhã ao meio-dia na recepção do hospital: aceita o chamado e agenda assim? | OS-402 · 16/12 às 12:00 · Rafael Lima |
| 139 | dúvida | Posso aceitar a da padaria por aqui? Se der, Ana quinta 7h. | OS-403 · 17/12 às 07:00 · Ana Costa |
| 140 | dúvida | como faço pra pegar o da filial com o bruno? faz pra mim | OS-405 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 141 | dúvida | a 407 ainda tá sem resposta né? aceita pra segunda 15h com a equipe alfa então | OS-407 · 21/12 às 15:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 142 | dúvida | você marca o chamado da UTI pra hoje à noite com o Rafael? | Pergunta o horário da visita em 15/12 |
| 143 | dúvida | aceitaria o chamado do Mercado Bom Preço com o Rafael? | OS-404 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 144 | pedido com aviso | diz pra padaria que aceitamos o chamado e que o Bruno chega hoje às 13h | OS-403 · 15/12 às 13:00 · Bruno Teixeira |
| 145 | pedido com aviso | pega o da recepção do santa clara e avisa lá | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 146 | pedido com aviso | OS-405: Ana, quarta 23/12, 10h. Avise o cliente, por favor. | OS-405 · 23/12 às 10:00 · Ana Costa |
| 147 | pedido com aviso | aceita o ar do caixa pingando, sexta 16h com a dupla Ana e Bruno, e manda um recado pro cliente | OS-404 · 18/12 às 16:00 · Ana Costa, Bruno Teixeira |
| 148 | pedido com aviso | confirma o cassete do Sabor da Terra com a Ana, o cliente tem que ser avisado | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 149 | pedido com aviso | manda a equipe alfa na uti e avisa o hospital, chamado aceito | OS-401 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 150 | pedido com aviso | marca amanhã às 9 o chamado da câmara fria e manda mensagem pro cliente | Pergunta quem executa a visita de 16/12 às 09:00 (o técnico ou a equipe) |
| 151 | voz | faz o seguinte pega o chamado do mercado bom preço põe na segunda às oito e meia e deixa com a ana | OS-404 · 21/12 às 08:30 · Ana Costa |
| 152 | voz | a gente vai atender a uti do hospital sim pode dar como aceito e quem vai é o rafael | OS-401 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 153 | voz | aceita o do ar da entrada que não liga lá do bom preço filial daqui a duas horas o bruno chega lá | OS-405 · 15/12 às 12:00 · Bruno Teixeira |
| 154 | voz | restaurante sabor da terra chamado quatrocentos e sete equipe alfa quinta nove e quinze agenda | OS-407 · 17/12 às 09:15 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 155 | voz | a mulher da padaria já ligou duas vezes aceita o chamado dela por favor | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 156 | voz | hum o do hospital aquele do barulho bota o bruno na sexta uma da tarde | OS-402 · 18/12 às 13:00 · Bruno Teixeira |
| 157 | voz | confirma aí o chamado do bom preço pra quinta às dez com a ana | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 158 | abreviação | td certo p/ 403, pode por R. amh? melhor: Rafael 16/12 13h | OS-403 · 16/12 às 13:00 · Rafael Lima |
| 159 | abreviação | aceite OS 407 | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 160 | abreviação | hosp sta clara (recep.) - B. Teixeira - ter 22/12 - 14h - aceitar | OS-402 · 22/12 às 14:00 · Bruno Teixeira |
| 161 | abreviação | cham filial b. preço → Ana | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 162 | abreviação | ag ar cx merc hj 15h45 c/ equipe alfa | OS-404 · 15/12 às 15:45 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 163 | abreviação | uti hj 14h aceit | Pergunta quem executa a visita de 15/12 às 14:00 (o técnico ou a equipe) |
| 164 | abreviação | pode acc o 406 c/ Rafael qui 10h | Avisa: A OS-406 não é uma solicitação pendente. |
| 165 | erro de digitação | aceiyar o chamado da pdaria, rafael lma, quimta 9h | OS-403 · 17/12 às 09:00 · Rafael Lima |
| 166 | erro de digitação | me axuda a confirma o chamado q a recpção do sta clra abriu, bruno amnha 16h | OS-402 · 16/12 às 16:00 · Bruno Teixeira |
| 167 | erro de digitação | peg o chamad do merdado bom preco | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 168 | erro de digitação | cassette do salao co cheiro ruin, mada a equipe alpha | OS-407 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 169 | erro de digitação | ajenda o xamado 401 prá oje as 13:30 com o brumo | OS-401 · 15/12 às 13:30 · Bruno Teixeira |
| 170 | erro de digitação | aceit ar da etrada filial dexa a ana ir amahnã 8hs | OS-405 · 16/12 às 08:00 · Ana Costa |
| 171 | erro de digitação | aceitar o chmd do merca do bom prço filial pra segnda com rafel | Pergunta o horário da visita em 21/12 |
| 172 | termo comum | Bora pegar o da câmara fria, a Ana resolve isso hoje às 5 da tarde | OS-403 · 15/12 às 17:00 · Ana Costa |
| 173 | termo comum | Encaixa o barulho da recepção em qualquer buraco da agenda | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 174 | termo comum | dá um sim pro chamado da filial, e o Rafael corre lá amanhã meio-dia | OS-405 · 16/12 às 12:00 · Rafael Lima |
| 175 | termo comum | Solta a Alfa no mercado bom preço sábado às 7, tá aceito o chamado | OS-404 · 19/12 às 07:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 176 | termo comum | trabalho pro Bruno: cassete do salão com cheiro, aceita aí | OS-407 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 177 | termo comum | acode o pessoal da UTI, chamado aceito, vê o mais cedo que dá | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 178 | termo comum | mete a Ana no hospital quinta às 2 da tarde e fecha esse chamado que tá esperando | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 179 | falta algo | Ana e Rafael amanhã às 8h, pode aceitar | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 180 | falta algo | Assumir OS-404 sexta-feira à tarde | Pergunta o horário da visita em 18/12 |
| 181 | falta algo | o chamado da entrada que não liga, quinta 13h | Pergunta quem executa a visita de 17/12 às 13:00 (o técnico ou a equipe) |
| 182 | falta algo | pode confirmar pra padaria 9 horas | Pergunta o dia da visita das 09:00 |
| 183 | falta algo | aceita com a equipe alfa o do cheiro ruim | OS-407 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 184 | falta algo | 402 com o Rafael | OS-402 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 185 | falta algo | Aceita a solicitação da UTI, sem preferência de técnico nem de horário | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 186 | dúvida | será que o Bruno pode assumir o chamado do Sabor da Terra amanhã às 11? | OS-407 · 16/12 às 11:00 · Bruno Teixeira |
| 187 | dúvida | esse chamado do ar do caixa, a gente aceita e a Ana vai segunda às 10, pode marcar? | OS-404 · 21/12 às 10:00 · Ana Costa |
| 188 | dúvida | Cê pode dar o aceite no chamado da Padaria Pão Quente? | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 189 | dúvida | dá tempo de pôr a equipe alfa na recepção do hospital ainda hoje, 16h30? se der aceita | OS-402 · 15/12 às 16:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 190 | dúvida | e o da filial, bora aceitar com a Ana? | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 191 | dúvida | Poderia agendar a OS-401 pra segunda passada às 9h com a Ana? | Avisa: A data e a hora já passaram. |
| 192 | dúvida | quem sabe manda o rafael e a ana juntos na uti hoje às 12, tem como confirmar o chamado assim? | OS-401 · 15/12 às 12:00 · Rafael Lima, Ana Costa |
| 193 | pedido com aviso | agendar câmara fria da pão quente: Equipe Alfa, 16/12 às 7h, com aviso pro cliente | OS-403 · 16/12 às 07:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 194 | pedido com aviso | aceita o chamado do mercado bom preço e já responde o cliente que foi aceito | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 195 | pedido com aviso | põe o Rafael no chamado da filial do mercado e me avisa o cliente também | OS-405 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 196 | pedido com aviso | O restaurante tá esperando resposta: aceita, Bruno sexta às 10h, e manda o aviso pra eles | OS-407 · 18/12 às 10:00 · Bruno Teixeira |
| 197 | pedido com aviso | confirma a UTI hoje 11h15 com o Bruno, e liga o aviso pro cliente | OS-401 · 15/12 às 11:15 · Bruno Teixeira |
| 198 | pedido com aviso | aceita o do Santa Clara e avisa o cliente do dia e da hora | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 199 | pedido com aviso | recepção do santa clara, rafael, amanhã 9h45, aceita e avisa o hospital no whats | OS-402 · 16/12 às 09:45 · Rafael Lima |
| 200 | pedido com aviso | encaixa a 407 com a Ana na segunda às 16 e fala com o cliente que tá marcado | OS-407 · 21/12 às 16:00 · Ana Costa |
| 201 | voz | bom dia a padaria pão quente tá com a câmara fria descongelando aceita o chamado e manda o bruno e o rafael hoje às onze e meia | OS-403 · 15/12 às 11:30 · Bruno Teixeira, Rafael Lima |
| 202 | voz | aquele ar que não liga na entrada é da filial né pode assumir esse chamado | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 203 | voz | deixa eu ver ah o do restaurante a ana já conhece lá então aceita e deixa com ela com a ana | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 204 | voz | marca aí dia dezoito às nove da manhã rafael chamado quatrocentos e um | OS-401 · 18/12 às 09:00 · Rafael Lima |
| 205 | voz | põe a equipe alfa quarta-feira às três e meia no mercado bom preço e aceita o chamado deles | OS-404 · 16/12 às 15:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 206 | voz | tá o hospital reclamou do barulho na recepção de novo aceita esse chamado pra segunda às onze com a ana | OS-402 · 21/12 às 11:00 · Ana Costa |
| 207 | voz | aceita o chamado pra mim e coloca o bruno amanhã às dez | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 208 | voz | agenda com o rafael o chamado da uti pras quatro | Pergunta o dia da visita das 16:00 |
| 209 | abreviação | hj 12h30 Rafael pad. aceitar cham. | OS-403 · 15/12 às 12:30 · Rafael Lima |
| 210 | abreviação | 402 acc, tec: Bruno | OS-402 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 211 | abreviação | S. da Terra qua 16/12 17h eq. Alfa, conf. | OS-407 · 16/12 às 17:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 212 | abreviação | OK OS-404 | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 213 | abreviação | agd. filial B.P. qui 8h15 - Ana | OS-405 · 17/12 às 08:15 · Ana Costa |
| 214 | abreviação | uti: aceitar, mand. Ana C. hj 19h | OS-401 · 15/12 às 19:00 · Ana Costa |
| 215 | abreviação | assum. cham. uti hosp. sta. clara c/ eq. alfa hj 17h30 | OS-401 · 15/12 às 17:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 216 | erro de digitação | queto aceitar a OS-401 com o bruno teixera | OS-401 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 217 | erro de digitação | chamado do mecado bom preço fiilial: agenar sexta 15:30 anna costa | OS-405 · 18/12 às 15:30 · Ana Costa |
| 218 | erro de digitação | cofnirma o cahamdo da camara fira | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 219 | erro de digitação | resaurante sabro da terra aceitoo, rafeal dia 22 as 10 | OS-407 · 22/12 às 10:00 · Rafael Lima |
| 220 | erro de digitação | maraca o ar do caixa pimgando p/ amnhã de mnha 8:30 bruno | OS-404 · 16/12 às 08:30 · Bruno Teixeira |
| 221 | erro de digitação | o barulo do slpit da resepção, pode asumir e manda ekipe alfa quinta 16h | OS-402 · 17/12 às 16:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 222 | erro de digitação | aceitat bom preco pra amanhã 9h com o rafaek | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 223 | termo comum | Chama pra nós a 407, e a Ana que vá cheirar aquele cassete amanhã 1 da tarde | OS-407 · 16/12 às 13:00 · Ana Costa |
| 224 | termo comum | Pode botar o da padaria pra rodar | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 225 | termo comum | Dá um jeito de atender a filial do Bom Preço, encosta o Bruno lá sábado 9 da manhã | OS-405 · 19/12 às 09:00 · Bruno Teixeira |
| 226 | termo comum | o goteira do caixa é nosso, aceita e joga no colo do Rafael | OS-404 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 227 | termo comum | Tira esse chamado da UTI da fila de espera e coloca a Alfa pra resolver | OS-401 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 228 | termo comum | recepção barulhenta do hospital tá no papo, pode aceitar: Ana, amanhã, sete e meia da manhã | OS-402 · 16/12 às 07:30 · Ana Costa |
| 229 | termo comum | agarra esse serviço da câmara fria e vai o Bruno amanhã de tardezinha | Pergunta o horário da visita em 16/12 |
| 230 | falta algo | Aceitar o chamado do hospital. | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 231 | falta algo | chamado da OS-412, aceita com a Ana | Avisa: Solicitação OS-412 não encontrada. |
| 232 | falta algo | Quero agendar o do cassete pra terça que vem | Pergunta o horário da visita em 22/12 |
| 233 | falta algo | sabor da terra 15h, equipe alfa, aceita | Pergunta o dia da visita das 15:00 |
| 234 | falta algo | Padaria Pão Quente, chamado aceito, falta só escolher quem vai: sugere aí junto com a data | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 235 | falta algo | na filial vai o Rafael, pode assumir o chamado; horário ainda não sei | OS-405 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 236 | falta algo | coloca alguém no chamado da recepção do hospital amanhã às 15h | Pergunta quem executa a visita de 16/12 às 15:00 (o técnico ou a equipe) |
| 237 | dúvida | Aceitamos o chamado do Mercado Bom Preço ou deixa? Ah, aceita, com a Equipe Alfa | OS-404 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 238 | dúvida | o pessoal da padaria pode ser atendido pelo Rafael amanhã às 7? aceita e marca se puder | OS-403 · 16/12 às 07:00 · Rafael Lima |
| 239 | dúvida | Qual o jeito mais rápido de aceitar o da UTI? Faz aí: Bruno, hoje, 14h15 | OS-401 · 15/12 às 14:15 · Bruno Teixeira |
| 240 | dúvida | a ana não podia ver o ar da entrada do bom preço na quarta 23 às 14h? agenda o chamado | OS-405 · 23/12 às 14:00 · Ana Costa |
| 241 | dúvida | tem um chamado do cheiro ruim pendente, não tem? então aceita ele | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 242 | dúvida | dá pra aceitar o chamado da Academia Corpo em Forma? | Avisa: Academia Corpo em Forma não tem solicitação pendente. |
| 243 | dúvida | consegue por gentileza confirmar o chamado 402 pro dia 28 às 9h, Ana e Bruno? | OS-402 · 28/12 às 09:00 · Ana Costa, Bruno Teixeira |
| 244 | pedido com aviso | manda avisar a padaria: chamado aceito, Ana vai lá hoje às 2 da tarde | OS-403 · 15/12 às 14:00 · Ana Costa |
| 245 | pedido com aviso | O da entrada que não liga a gente pega. Equipe Alfa amanhã 10h. O cliente quer ser avisado. | OS-405 · 16/12 às 10:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 246 | pedido com aviso | aceita o cheiro ruim do cassete e dá um alô no cliente dizendo que foi aceito | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 247 | pedido com aviso | encaminha o Bruno pro barulho da recepção, confirma o chamado e manda o aviso ao hospital | OS-402 · 15/12 às 10:30 · Bruno Teixeira · sugestão do sistema |
| 248 | pedido com aviso | 404 quarta 11h30 Rafael + avisar cliente | OS-404 · 16/12 às 11:30 · Rafael Lima |
| 249 | pedido com aviso | assume a uti e avisa o santa clara que a ana chega hoje 13h15 | OS-401 · 15/12 às 13:15 · Ana Costa |
| 250 | pedido com aviso | agenda o chamado da filial com o Rafael pra ontem às 15h e avisa o cliente | Avisa: A data e a hora já passaram. |
| 251 | voz | abriu um chamado ali no painel do sabor da terra acho que é fedor no cassete bruno resolve isso quarta às duas e quinze pode dar o aceite | OS-407 · 16/12 às 14:15 · Bruno Teixeira |
| 252 | voz | hospital uti urgente aceita pelo amor de deus | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 253 | voz | deixa eu te falar a filial lá do mercado o ar da porta de entrada morreu quem podia ir era o rafael na quinta umas dez horas dez em ponto aceita então | OS-405 · 17/12 às 10:00 · Rafael Lima |
| 254 | voz | chamado quatrocentos e três a ana hoje às três e vinte fechou | OS-403 · 15/12 às 15:20 · Ana Costa |
| 255 | voz | vamos aceitar o do pinga pinga no caixa manda a dupla da alfa | OS-404 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 256 | voz | a moça do santa clara ligou de novo por causa do chamado diz que sim que a gente vai e põe o bruno amanhã cedo às oito | Pergunta qual solicitação: OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 257 | voz | amanhã antes do almoço o rafael vê a câmara fria da padaria aceita aí | Pergunta o horário da visita em 16/12 |
| 258 | abreviação | sta clara UTI ok, vai A. Costa 15/12 as 12h | OS-401 · 15/12 às 12:00 · Ana Costa |
| 259 | abreviação | ch 402 aceito p/ sab 10h Raf + Bruno | OS-402 · 19/12 às 10:00 · Rafael Lima, Bruno Teixeira |
| 260 | abreviação | pd botar 407 p/ seg? 13h30, tec Ana | OS-407 · 21/12 às 13:30 · Ana Costa |
| 261 | abreviação | ace. ch. câm fria | OS-403 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 262 | abreviação | fil. BP -> eq. alfa, ok chamado | Errou |
| 263 | abreviação | bco: 404 sim, sex 7h45, Rafael L. | OS-404 · 18/12 às 07:45 · Rafael Lima |
| 264 | abreviação | acc rest. s. terra p/ 17/12 | Pergunta o horário da visita em 17/12 |
| 265 | erro de digitação | podi asumir o xamado do caicha pinagndo q eu deixo | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 266 | erro de digitação | atendr o ospital sta clara brulho na resepçao, rafale qta 11h | OS-402 · 17/12 às 11:00 · Rafael Lima |
| 267 | erro de digitação | a padria tem q ser oje, bruon as 18 h, acieta o chamdo | OS-403 · 15/12 às 18:00 · Bruno Teixeira |
| 268 | erro de digitação | oo ar da enttrada da filia n liga, assime o chamaod, tecniica ana | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 269 | erro de digitação | confimra 401 pra equpie alfa dpois de amanha 8hs | OS-401 · 17/12 às 08:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 270 | erro de digitação | restaruante sabor d terra segnda 17h rafel e bruni aceit o cahmado | OS-407 · 21/12 às 17:00 · Rafael Lima, Bruno Teixeira |
| 271 | erro de digitação | aceiat o chamdo do meracdo, bruno | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 272 | termo comum | Esse da recepção do hospital é moleza, pega e empurra pra Ana | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 273 | termo comum | põe a 405 no bolso e agenda: Bruno, terça 22, nove e meia | OS-405 · 22/12 às 09:30 · Bruno Teixeira |
| 274 | termo comum | Alô, câmara fria não espera: Alfa na rua hoje às 11 e chamado aceito | OS-403 · 15/12 às 11:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 275 | termo comum | o catinguento do cassete é com a gente mesmo, aceita | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 276 | termo comum | encosta o Rafael no mercado bom preço amanhã duas da tarde, tá dado o sim no chamado | OS-404 · 16/12 às 14:00 · Rafael Lima |
| 277 | termo comum | Compra a briga da UTI e põe a Ana na linha de frente | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 278 | termo comum | arranca da fila de pendentes a da entrada que não liga e dá pro Rafael quinta | Pergunta o horário da visita em 17/12 |
| 279 | falta algo | Bruno pega o chamado das 9 de amanhã | Pergunta qual solicitação: OS-405, Mercado Bom Preço Filial, 13/12/2026 18:00, Ar da entrada não liga; OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim; OS-402, Santa Clara, 14/12/2026 16:10, Barulho no split da recepção; OS-401, Santa Clara, 15/12/2026 08:20, Split da UTI parou de gelar |
| 280 | falta algo | o da UTI. Aceito. Ana. | OS-401 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 281 | falta algo | diz sim pro restaurante | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 282 | falta algo | padaria quarta 10h30, pode firmar o chamado | Pergunta quem executa a visita de 16/12 às 10:30 (o técnico ou a equipe) |
| 283 | falta algo | barulho no split: aceitar, técnico e horário o sistema resolve | OS-402 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 284 | falta algo | a filial pode ser com a equipe alfa, aceita | OS-405 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 285 | falta algo | Rafael, 13h, chamado do caixa pingando | Pergunta o dia da visita das 13:00 |
| 286 | dúvida | ainda dá pra responder que sim no chamado do Mercado Bom Preço? | OS-404 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 287 | dúvida | a gente consegue atender a câmara fria dia 19 às 8h com o Rafael? se sim já aceita | OS-403 · 19/12 às 08:00 · Rafael Lima |
| 288 | dúvida | onde aperta pra aceitar a 402? pode fazer você mesmo, com a Equipe Alfa | OS-402 · 15/12 às 10:30 · Equipe Alfa (Ana Costa, Bruno Teixeira) · sugestão do sistema |
| 289 | dúvida | o Bruno serve pro cassete do salão, né? confirma o chamado com ele quinta 14h30 | OS-407 · 17/12 às 14:30 · Bruno Teixeira |
| 290 | dúvida | não era melhor pegar logo o da UTI e mandar os dois, Ana e Bruno, hoje às 16h20? | OS-401 · 15/12 às 16:20 · Ana Costa, Bruno Teixeira |
| 291 | dúvida | rola assumir aquele da entrada da filial, sexta às 8, com a Ana? | OS-405 · 18/12 às 08:00 · Ana Costa |
| 292 | dúvida | o da sala 5 pingando, dá pra aceitar com o Rafael amanhã 9h? | Pergunta qual solicitação: OS-404, Mercado Bom Preço, 14/12/2026 11:30, Ar do caixa pingando; OS-407, Restaurante Sabor da Terra, 14/12/2026 14:45, Cassete do salão com cheiro ruim |
| 293 | pedido com aviso | aceita a UTI com o Rafael e avisa o Santa Clara | OS-401 · 15/12 às 10:30 · Rafael Lima · sugestão do sistema |
| 294 | pedido com aviso | Bruno hoje às 15h10 no caixa que pinga; aceita o chamado e solta um aviso pro cliente | OS-404 · 15/12 às 15:10 · Bruno Teixeira |
| 295 | pedido com aviso | o dono do sabor da terra quer retorno: pega o chamado e comunica que foi aceito | OS-407 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 296 | pedido com aviso | 402 pode ir, Rafael segunda 8h. Ah, e avisa a cliente antes | OS-402 · 21/12 às 08:00 · Rafael Lima |
| 297 | pedido com aviso | Deixa a padaria avisada que a Equipe Alfa vai sábado às 11, e aceita o chamado | OS-403 · 19/12 às 11:00 · Equipe Alfa (Ana Costa, Bruno Teixeira) |
| 298 | pedido com aviso | Aceite o chamado da filial do bom preço e mande notificação ao cliente | OS-405 · 15/12 às 10:30 · Ana Costa · sugestão do sistema |
| 299 | pedido com aviso | 407: Ana e Rafael, 30/12, 9h, avisar o restaurante | OS-407 · 30/12 às 09:00 · Ana Costa, Rafael Lima |
| 300 | pedido com aviso | escala a ana pro chamado do bom preço e avisa o pessoal de lá | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
