# Avisar o cliente do atraso: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-avisar-atraso-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e pessoas são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a visita de hoje, calcula a previsão e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como o acerto foi medido:** em quatro levas, cada uma medida antes de corrigir. A primeira é de quem escreveu a regra. As outras três são de quem não viu o código. A tabela seguinte mostra o resultado depois das correções.

| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 55 | 54 | Nada. |
| 2, cega | 50 | 20 | A regra que confere o pedido dependia de poucos verbos. Agora vale dizer algo a alguém e falar em atraso, chegada ou hora. |
| 3, cega | 40 | 28 | Mais jeitos de dizer e mais erros de digitação. Nome com duas letras trocadas (`santa calra`) passa a ser achado. |
| 4, cega | 40 | 34 | `p/ eles`, `com eles por escrito`, `manda resposta`. |

**O outro lado:** em 70 perguntas e pedidos que não são aviso de atraso, também de quem não viu o código, a regra deixou passar 2. Nesses, quem escolhe a ferramenta é a IA, e nada sai sem o Confirmar.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 42 de 42 |
| abreviação | 37 de 38 |
| erro de digitação | 35 de 35 |
| termo comum | 38 de 38 |
| parecidos | 5 de 5 |
| falta algo | 17 de 17 |
| não confere | 10 de 10 |
| Todas | 184 de 185 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | avisa o santa clara que a gente vai atrasar quarenta minutos | OS-401 · chegada às 11:40 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 2 | voz | fala para a padaria pão quente que só chegamos às onze e meia | OS-402 · chegada às 11:30 · para contato@paoquente.exemplo |
| 3 | voz | manda um aviso para o sabor da serra que a ana vai chegar às três da tarde | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 4 | voz | o rafael está preso no trânsito avisa o hospital santa clara que ele chega meio dia | OS-401 · chegada às 12:00 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 5 | voz | avisa o cliente da quatrocentos e três que vamos atrasar uma hora | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 6 | voz | informa o mercado bom preço filial que a visita das três vai começar às quatro | OS-406 · chegada às 16:00 · para loja2@bompreco.exemplo |
| 7 | voz | diz para a padaria que chegamos daqui a cinquenta minutos | OS-402 · chegada às 10:50 · para contato@paoquente.exemplo |
| 8 | voz | avisa a clínica vida plena que a visita da tarde das quatro vai atrasar meia hora | OS-404 · chegada às 16:30 · para recepcao@vidaplena.exemplo |
| 9 | voz | comunica o atraso ao restaurante sabor da serra a previsão agora é quinze e vinte | OS-403 · chegada às 15:20 · para gerencia@sabordaserra.exemplo |
| 10 | voz | avisa a academia corpo ativo que vamos chegar às duas da tarde | OS-407 · chegada às 14:00 · para contato@corpoativo.exemplo |
| 11 | abreviação | avisa OS-401 atraso 30min | OS-401 · chegada às 11:30 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 12 | abreviação | avisa cliente os 402 chegada 11h15 | OS-402 · chegada às 11:15 · para contato@paoquente.exemplo |
| 13 | abreviação | avisar hosp sta clara q vai atrasar 1h | OS-401 · chegada às 12:00 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 14 | abreviação | manda msg p/ sabor da serra, atraso de 20 min | OS-403 · chegada às 14:20 · para gerencia@sabordaserra.exemplo |
| 15 | abreviação | avisa pão quente previsão 11h | OS-402 · chegada às 11:00 · para contato@paoquente.exemplo |
| 16 | abreviação | os403 atrasou 45 min avisa o cliente | OS-403 · chegada às 14:45 · para gerencia@sabordaserra.exemplo |
| 17 | abreviação | fala c/ o bom preço filial q chega 15h40 | OS-406 · chegada às 15:40 · para loja2@bompreco.exemplo |
| 18 | abreviação | avisa vida plena visita 13h atraso 15 min | OS-404 · chegada às 13:15 · para recepcao@vidaplena.exemplo |
| 19 | erro de digitação | avisa o santa clra que vamos atrazar 40 min | OS-401 · chegada às 11:40 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 20 | erro de digitação | avisa a padria pao quente que chegamos 11:30 | OS-402 · chegada às 11:30 · para contato@paoquente.exemplo |
| 21 | erro de digitação | fala pro sabor da sera que a ana ta atrasada chega 15h | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 22 | erro de digitação | aviza o mercado bom preso filial q vamos demorar mais 30 min | OS-406 · chegada às 15:30 · para loja2@bompreco.exemplo |
| 23 | erro de digitação | manda avizo de atrazo pra academia corpo atvo chegada 13h | OS-407 · chegada às 13:00 · para contato@corpoativo.exemplo |
| 24 | erro de digitação | avisa restaurnte sabor da serra que o tecnico atrasou 1 hora | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 25 | termo comum | avisa o pessoal do hospital que a gente só consegue chegar meio-dia e meia | OS-401 · chegada às 12:30 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 26 | termo comum | pede desculpa pro sabor da serra e fala que vamos atrasar meia hora | OS-403 · chegada às 14:30 · para gerencia@sabordaserra.exemplo |
| 27 | termo comum | estourou o horário na outra obra, avisa a padaria que o rafael chega 11h20 | OS-402 · chegada às 11:20 · para contato@paoquente.exemplo |
| 28 | termo comum | avisa o santa clara que atrasamos 40 minutos por causa do trânsito, pode dizer o motivo | OS-401 · chegada às 11:40 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 29 | termo comum | manda e-mail pro cliente da 406 falando que o técnico chega mais tarde, umas 16h30 | OS-406 · chegada às 16:30 · para loja2@bompreco.exemplo |
| 30 | termo comum | dá um toque no mercado bom preço filial que a visita vai atrasar 1h30 | OS-406 · chegada às 16:30 · para loja2@bompreco.exemplo |
| 31 | termo comum | deixa a padaria avisada que a gente chega em 1 hora | OS-402 · chegada às 11:00 · para contato@paoquente.exemplo |
| 32 | termo comum | a visita das duas vai furar o horário, avisa o cliente que chegamos 14h40 | OS-403 · chegada às 14:40 · para gerencia@sabordaserra.exemplo |
| 33 | termo comum | pode avisar a vida plena que o rafael atrasa 25 minutos na das 13h? | OS-404 · chegada às 13:25 · para recepcao@vidaplena.exemplo |
| 34 | parecidos | avisa a vida plena que vamos atrasar 20 minutos | Pergunta qual visita: OS-404, Preventiva do consultório, 15/12 às 13:00, Rafael Lima; OS-404, Preventiva do consultório, 15/12 às 16:00, Ana Costa |
| 35 | parecidos | avisa o bom preço que a gente chega 16h | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 36 | parecidos | avisa a clínica vida plena que a ana vai atrasar 30 minutos | OS-404 · chegada às 16:30 · para recepcao@vidaplena.exemplo |
| 37 | parecidos | avisa a OS 404 que atrasamos 10 min | Pergunta qual visita: 15/12 às 13:00, Rafael Lima; 15/12 às 16:00, Ana Costa |
| 38 | parecidos | o rafael vai atrasar 15 minutos, avisa o cliente | Pergunta qual visita: OS-407, Academia Corpo Ativo, Limpeza dos splits, 15/12, sem horário, Rafael Lima; OS-402, Padaria Pão Quente, Câmara fria não segura a temperatura, 15/12 às 10:30, Rafael Lima; OS-401, Santa Clara, Split da UTI sem gelar, 15/12 às 11:00, Rafael Lima; OS-404, Vida Plena, Preventiva do consultório, 15/12 às 13:00, Rafael Lima; OS-412, Escola Horizonte, Split da sala 1 pingando, 15/12 às 14:30, Rafael Lima |
| 39 | falta algo | avisa o santa clara que vamos atrasar | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 40 | falta algo | avisa a padaria do atraso | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 41 | falta algo | avisa o cliente que vamos atrasar 30 minutos | Pergunta de que visita é o atraso (o cliente ou o número da OS) |
| 42 | falta algo | avisa a academia corpo ativo que atrasamos 30 minutos | Pergunta a nova hora de chegada (a visita não tem hora marcada) |
| 43 | falta algo | manda aviso de atraso | Pergunta de que visita é o atraso (o cliente ou o número da OS) |
| 44 | falta algo | avisa o sabor da serra que atrasamos 30 minutos e chegamos às 15h | Pergunta a nova previsão de chegada: as horas ditas não conferem (15:00 ou 14:30) |
| 45 | falta algo | avisa a padaria que chegamos às 9h | Avisa: A previsão de 09:00 não é depois da hora marcada, 10:30. |
| 46 | não confere | avisa o sabor da serra que chegamos às 13h30 | Avisa: A previsão de 13:30 não é depois da hora marcada, 14:00. |
| 47 | não confere | avisa a escola horizonte que atrasamos 30 min | Avisa: O aviso não sai: o cliente não tem e-mail para avisos de OS. |
| 48 | não confere | avisa o jardim azul que vamos atrasar 20 minutos | Avisa: Condomínio Jardim Azul não tem visita em 15/12. Visitas por fazer: OS-408, 16/12 às 10:00. |
| 49 | não confere | avisa o hotel bela vista que atrasamos 15 minutos | Avisa: Hotel Bela Vista não tem visita por fazer. |
| 50 | não confere | avisa a 401 da padaria que chegamos 11h40 | Avisa: A OS-401 é de Santa Clara, e não de "padaria". |
| 51 | não confere | avisa a OS 999 que vamos atrasar 15 min | Avisa: OS 999 não encontrada. |
| 52 | não confere | avisa a oficina do zeca que vamos atrasar 15 min | Avisa: Nenhum cliente ativo encontrado com "oficina do zeca". |
| 53 | não confere | avisa o santa clara que a ana vai atrasar 20 minutos | Avisa: Nenhuma dessas visitas é de "ana". OS-401, 15/12 às 11:00: Rafael Lima. |
| 54 | não confere | avisa a OS 408 que atrasamos 30 min | Avisa: A OS-408 não tem visita nesse dia. Visitas por fazer: 16/12 às 10:00. |
| 55 | não confere | avisa a condomínio solar que a visita vai atrasar 30 min | Avisa: A visita da OS-411 já começou. A mudança é pela tela da OS. |
| 56 | voz | o rafael ficou preso no trânsito manda um recado pro hospital que ele só chega onze e meia | OS-401 · chegada às 11:30 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 57 | voz | escreve aí pra padaria que a gente vai demorar quarenta minutos além do combinado | OS-402 · chegada às 11:10 · para contato@paoquente.exemplo |
| 58 | voz | dá pra você falar com o restaurante sabor da serra que a ana vai chegar lá pelas três da tarde | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 59 | voz | ó a vida plena das treze horas vai ficar pra uma e quarenta comunica eles por favor | OS-404 · chegada às 13:40 · para recepcao@vidaplena.exemplo |
| 60 | voz | fala pra academia que o pneu furou e o rafael aparece lá só às duas da tarde | OS-407 · chegada às 14:00 · para contato@corpoativo.exemplo |
| 61 | voz | preciso que o cliente da ordem quatrocentos e cinco saiba que a ana vai atrasar meia hora | OS-405 · chegada às 12:00 · para loja1@bompreco.exemplo |
| 62 | voz | bom preço filial a visita das três passa pras quatro e quinze manda o aviso | OS-406 · chegada às 16:15 · para loja2@bompreco.exemplo |
| 63 | voz | a limpeza do cassete no sabor da serra vai começar com uma hora de atraso deixa o pessoal de lá sabendo | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 64 | voz | o santa clara tá esperando a gente às onze mas o rafael chega meio dia e dez manda um email explicando que ele ficou preso em outro atendimento | OS-401 · chegada às 12:10 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 65 | voz | tô saindo agora da oficina chego na padaria em cinquenta minutos passa isso pra eles | OS-402 · chegada às 10:50 · para contato@paoquente.exemplo |
| 66 | voz | quero que a clínica receba um email dizendo que a ana vai chegar quatro e meia em vez das quatro | OS-404 · chegada às 16:30 · para recepcao@vidaplena.exemplo |
| 67 | voz | será que você consegue mandar pra academia corpo ativo que daqui a duas horas o técnico tá lá | OS-407 · chegada às 12:00 · para contato@corpoativo.exemplo |
| 68 | abreviação | avisa o sta clara q o rafa atrasa 45min | OS-401 · chegada às 11:45 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 69 | abreviação | os 402 vai dar 11h15, manda msg p/ o cliente pf | OS-402 · chegada às 11:15 · para contato@paoquente.exemplo |
| 70 | abreviação | blz, padaria pao quente: 1h de atraso, manda email p eles | OS-402 · chegada às 11:30 · para contato@paoquente.exemplo |
| 71 | abreviação | vc manda p vida plena q a ana atrasa 20 min hj? | OS-404 · chegada às 16:20 · para recepcao@vidaplena.exemplo |
| 72 | abreviação | OS-405 ñ sai 11h30, só 12h20. informa o cli | OS-405 · chegada às 12:20 · para loja1@bompreco.exemplo |
| 73 | abreviação | rest. sabor da serra, ana chega 14h50, dá um toque neles pfv | OS-403 · chegada às 14:50 · para gerencia@sabordaserra.exemplo |
| 74 | abreviação | academia hj só às 15h30, rafael tá enrolado. email p/ eles | OS-407 · chegada às 15:30 · para contato@corpoativo.exemplo |
| 75 | abreviação | filial do bom preço vai atrasar 1h30, diz p eles q é por causa do trânsito | OS-406 · chegada às 16:30 · para loja2@bompreco.exemplo |
| 76 | abreviação | hosp sta clara: rafael chega em 1h20, comunica aí | OS-401 · chegada às 11:20 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 77 | abreviação | clin vida plena das 13h foi p/ 14h15, fala c/ eles | OS-404 · chegada às 14:15 · para recepcao@vidaplena.exemplo |
| 78 | abreviação | tem cm dizer p/ o cliente da os 406 q a gnt chega 15h45? | OS-406 · chegada às 15:45 · para loja2@bompreco.exemplo |
| 79 | erro de digitação | avias a padria que o rafael vai atrazar 35 minutos | OS-402 · chegada às 11:05 · para contato@paoquente.exemplo |
| 80 | erro de digitação | mnada email pro hopsital santa clara, previsao nova 12:30 | OS-401 · chegada às 12:30 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 81 | erro de digitação | a ana vai xegar no sabor da sera 15:20, comunika o cliente | OS-403 · chegada às 15:20 · para gerencia@sabordaserra.exemplo |
| 82 | erro de digitação | o transito ta parado, infroma a vida plna das 13h que o rafel so chega 13:50 | OS-404 · chegada às 13:50 · para recepcao@vidaplena.exemplo |
| 83 | erro de digitação | acadmia corpo ativo so vai reeceber o rafael as 16hrs, escrve pra eles | OS-407 · chegada às 16:00 · para contato@corpoativo.exemplo |
| 84 | erro de digitação | os 405 atrazo de 50 mintuos, fala pro cliete | OS-405 · chegada às 12:20 · para loja1@bompreco.exemplo |
| 85 | erro de digitação | mercado bom preco fillial, a ana vai atrazar 25 min, dispara um emial la | OS-406 · chegada às 15:25 · para loja2@bompreco.exemplo |
| 86 | erro de digitação | da pra dexar a clinca vida plena sabendo que as 16h virou 17h10? | OS-404 · chegada às 17:10 · para recepcao@vidaplena.exemplo |
| 87 | erro de digitação | ordme 402 so vai ser atendida 11:40, notifca o cliente | OS-402 · chegada às 11:40 · para contato@paoquente.exemplo |
| 88 | erro de digitação | o hospial tem que saber que chegamso la daqui 90 mintos | OS-401 · chegada às 11:30 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 89 | erro de digitação | manda e-mail falnado que deu problema no carro, ana chega 14:35 no restaraunte sabor da serra e nao as 14h | OS-403 · chegada às 14:35 · para gerencia@sabordaserra.exemplo |
| 90 | termo comum | O rapaz do ar vai se atrasar uns 30 minutos no Hospital Santa Clara, deixa eles cientes. | OS-401 · chegada às 11:30 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 91 | termo comum | Segura o pessoal da padaria: o conserto da câmara fria só começa 11h20. | OS-402 · chegada às 11:20 · para contato@paoquente.exemplo |
| 92 | termo comum | O chamado 403 foi empurrado pra 16h, passa um e-mail pro cliente. | OS-403 · chegada às 16:00 · para gerencia@sabordaserra.exemplo |
| 93 | termo comum | A manutenção da Clínica Vida Plena com o Rafael vai atrasar 55 minutos. Tem como mandar uma satisfação pra eles? | OS-404 · chegada às 13:55 · para recepcao@vidaplena.exemplo |
| 94 | termo comum | A lavagem dos ares da academia vai ficar pra 17h, manda um recadinho lá. | OS-407 · chegada às 17:00 · para contato@corpoativo.exemplo |
| 95 | termo comum | É pra botar gás na OS 405, mas a Ana não dá conta de estar lá 11h30, só 13h. Dá um alô pro dono. | OS-405 · chegada às 13:00 · para loja1@bompreco.exemplo |
| 96 | termo comum | Pede desculpa pra turma da filial do Bom Preço, o retorno de hoje vai sair com 40 min de atraso. | OS-406 · chegada às 15:40 · para loja2@bompreco.exemplo |
| 97 | termo comum | Minha técnica teve que passar no depósito pegar peça. O Sabor da Serra precisa saber que ela encosta lá 15h10. | OS-403 · chegada às 15:10 · para gerencia@sabordaserra.exemplo |
| 98 | termo comum | Não vai rolar chegar no Hospital às 11h. Em 1 hora e 45 a gente tá lá, justifica com eles dizendo que a peça não chegou. | OS-401 · chegada às 11:45 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 99 | termo comum | Vida Plena, horário das 16h: a chegada passou pra 16h40, comunica a recepção. | OS-404 · chegada às 16:40 · para recepcao@vidaplena.exemplo |
| 100 | termo comum | Quem tá esperando o conserto da geladeira grande na Pão Quente merece uma satisfação: o Rafael chega daqui a uma hora. | OS-402 · chegada às 11:00 · para contato@paoquente.exemplo |
| 101 | falta algo | avisa a padaria que o rafael vai atrasar | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 102 | falta algo | prepara um email pro hospital dizendo que a gente não chega no horário | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 103 | falta algo | Sabor da Serra vai ter que esperar mais um pouco hoje, comunica eles? | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 104 | falta algo | vamos atrasar 40 minutos, manda um e-mail pro cliente | Pergunta de que visita é o atraso (o cliente ou o número da OS) |
| 105 | falta algo | diz pro cliente que a gente só chega 15h30 por causa da chuva | Pergunta de que visita é o atraso (o cliente ou o número da OS) |
| 106 | voz | o carro da ana não quer pegar e ela só consegue estar no restaurante às três e vinte passa pra eles o novo horário | OS-403 · chegada às 15:20 · para gerencia@sabordaserra.exemplo |
| 107 | voz | hospital santa clara novo horário meio dia faz o email | OS-401 · chegada às 12:00 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 108 | voz | queria deixar o dono da padaria avisado a gente encosta lá em uma hora e dez | OS-402 · chegada às 11:10 · para contato@paoquente.exemplo |
| 109 | voz | sabe a visita das onze e meia então ela só sai meio dia e quarenta e cinco conta isso pro cliente | OS-405 · chegada às 12:45 · para loja1@bompreco.exemplo |
| 110 | voz | o cliente da quatrocentos e um precisa receber uma mensagem dizendo que vamos passar cinquenta e cinco minutos da hora | OS-401 · chegada às 11:55 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 111 | voz | na clínica vida plena o rafael não chega uma hora chega duas e vinte solta um email pra recepção | OS-404 · chegada às 14:20 · para recepcao@vidaplena.exemplo |
| 112 | voz | olha o técnico da academia só se libera no fim da tarde põe aí cinco e meia e manda pra eles | OS-407 · chegada às 17:30 · para contato@corpoativo.exemplo |
| 113 | voz | faz um favor pra mim redige um email pra filial do mercado bom preço falando que a ana chega três e cinquenta porque acabou a luz no cliente anterior | OS-406 · chegada às 15:50 · para loja2@bompreco.exemplo |
| 114 | voz | a ana vai chegar uma hora e quinze atrasada na preventiva da vida plena das quatro o pessoal de lá precisa ser informado | OS-404 · chegada às 17:15 · para recepcao@vidaplena.exemplo |
| 115 | voz | pão quente tá ligando sem parar responde por email que daqui a quarenta e cinco minutos o rafael tá na porta | OS-402 · chegada às 10:45 · para contato@paoquente.exemplo |
| 116 | abreviação | 403: nova prev 15h, e-mail p/ cliente | OS-403 · chegada às 15:00 · para gerencia@sabordaserra.exemplo |
| 117 | abreviação | msg p/ academia corpo ativo: chegamos em 3h | OS-407 · chegada às 13:00 · para contato@corpoativo.exemplo |
| 118 | abreviação | hj a OS 401 atrasa 1h10, dá p/ mandar um e-mail? | OS-401 · chegada às 12:10 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 119 | abreviação | pad. pão quente, rafa só 11h45. notifica pfvr | OS-402 · chegada às 11:45 · para contato@paoquente.exemplo |
| 120 | abreviação | bom preço filial: era 15h, agr é 15h35. manda e-mail lá | OS-406 · chegada às 15:35 · para loja2@bompreco.exemplo |
| 121 | abreviação | cli da 405 tá cobrando, fala q a ana chega 12h | OS-405 · chegada às 12:00 · para loja1@bompreco.exemplo |
| 122 | abreviação | v. plena 16h c/ ana: 35min de atraso, passa p/ recepção | OS-404 · chegada às 16:35 · para recepcao@vidaplena.exemplo |
| 123 | abreviação | sab. da serra: ana c/ 1 hr de atraso, explica p/ eles q o fornecedor demorou | Errou |
| 124 | abreviação | sta clara n vai dar 11h, qdo for 11h50 a gnt tá lá, escreve p eles | OS-401 · chegada às 11:50 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 125 | erro de digitação | esrceve pra acadamia que o rafael chega 13:30 | OS-407 · chegada às 13:30 · para contato@corpoativo.exemplo |
| 126 | erro de digitação | to com 20 minutso de atrazo na OS 406, cominica o cliente | OS-406 · chegada às 15:20 · para loja2@bompreco.exemplo |
| 127 | erro de digitação | padaira pao quente precissa saber, vamso chegar 11:10 | OS-402 · chegada às 11:10 · para contato@paoquente.exemplo |
| 128 | erro de digitação | santa calra vai ser atendido com 1 hora e 20 de atrasso, manad um email | OS-401 · chegada às 12:20 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 129 | erro de digitação | clinica vida pelna, rafael, era 13h e ficou 13h25, envai o aviso | OS-404 · chegada às 13:25 · para recepcao@vidaplena.exemplo |
| 130 | erro de digitação | pede desclupas pro retaurante sabor da serra, a ana so consege 16:20 | OS-403 · chegada às 16:20 · para gerencia@sabordaserra.exemplo |
| 131 | erro de digitação | informr o clinte da 405, ana atraza 1h e 15 | OS-405 · chegada às 12:45 · para loja1@bompreco.exemplo |
| 132 | erro de digitação | a gente so chega na fillial do bom preco 16:45, ecsreve pra eles que foi o tenporal | OS-406 · chegada às 16:45 · para loja2@bompreco.exemplo |
| 133 | erro de digitação | hosptial reclamando, dis pra eles que o rafael xega la em 1 hora e 15 minutso | OS-401 · chegada às 11:15 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 134 | termo comum | O menino que vai ver o freezer da padaria só encosta lá meio-dia. Manda um e-mail com a nova hora. | OS-402 · chegada às 12:00 · para contato@paoquente.exemplo |
| 135 | termo comum | O ar da UTI do hospital só vai ser visto 12h45. Bota isso num e-mail pra eles. | OS-401 · chegada às 12:45 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 136 | termo comum | Faxina do ar do salão no Sabor da Serra: era 14h, vai ser 15h45, passa por e-mail pra eles. | OS-403 · chegada às 15:45 · para gerencia@sabordaserra.exemplo |
| 137 | termo comum | A Ana furou o horário da Vida Plena, vai bater lá só 17h. Dá uma satisfação por e-mail. | OS-404 · chegada às 17:00 · para recepcao@vidaplena.exemplo |
| 138 | termo comum | Recarga de gás da 405 vai sair 45 minutos depois do marcado, faz esse comunicado pro cliente. | OS-405 · chegada às 12:15 · para loja1@bompreco.exemplo |
| 139 | termo comum | O pessoal que pediu a lavagem dos splits, a Academia Corpo Ativo, vai ver a gente só daqui a 4 horas. Põe num e-mail pra eles. | OS-407 · chegada às 14:00 · para contato@corpoativo.exemplo |
| 140 | termo comum | Chamado 406: minha equipe tá presa no trânsito e pisa lá às 16h. Bola um e-mail pro responsável. | OS-406 · chegada às 16:00 · para loja2@bompreco.exemplo |
| 141 | termo comum | Revisão do consultório das 13h na clínica: o rapaz vai chegar com 50 minutos de atraso, dá um jeito de eles ficarem sabendo. | OS-404 · chegada às 13:50 · para recepcao@vidaplena.exemplo |
| 142 | termo comum | Tem gente no hospital contando com a gente às 11h e não vamos cumprir. Coloca 13h no e-mail e diz que a escada quebrou. | OS-401 · chegada às 13:00 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 143 | falta algo | a academia precisa saber que o rafael não vai na hora que a gente falou, faz o email | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 144 | falta algo | os 405 vai furar o horario, comunica la | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 145 | falta algo | preciso de um email de atraso pro cliente, previsão nova 16h20 | Pergunta de que visita é o atraso (o cliente ou o número da OS) |
| 146 | voz | rafael me ligou agora a bateria da van arriou lá pra meio dia e vinte ele consegue entrar no hospital informa a recepção deles | OS-401 · chegada às 12:20 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 147 | voz | não deixa a padaria no escuro diz que a gente vai aparecer às onze e cinco | OS-402 · chegada às 11:05 · para contato@paoquente.exemplo |
| 148 | voz | me ajuda a dizer pro sabor da serra que a ana vai passar vinte e cinco minutos do horário | OS-403 · chegada às 14:25 · para gerencia@sabordaserra.exemplo |
| 149 | voz | põe num email bem educado pra vida plena que a visita da uma da tarde começa às três | OS-404 · chegada às 15:00 · para recepcao@vidaplena.exemplo |
| 150 | voz | a quatrocentos e sete ficou pra dez pras cinco manda pro cliente | OS-407 · chegada às 16:50 · para contato@corpoativo.exemplo |
| 151 | voz | mercado bom preço filial ainda vai esperar quinze minutos a mais do que o marcado dispara uma mensagem | OS-406 · chegada às 15:15 · para loja2@bompreco.exemplo |
| 152 | voz | daqui a uma hora e quarenta minutos a ana tá na quatrocentos e cinco repassa pro responsável de lá | OS-405 · chegada às 11:40 · para loja1@bompreco.exemplo |
| 153 | voz | sobre o split da uti o santa clara tem que ficar ciente que o início vai ser uma e quinze | OS-401 · chegada às 13:15 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 154 | voz | a ana vai almoçar tarde hoje e só entra na clínica vida plena às quatro e cinquenta prepara um texto pra eles | OS-404 · chegada às 16:50 · para recepcao@vidaplena.exemplo |
| 155 | voz | pode escrever pro pessoal do pão quente que tem acidente na rodovia e o rafael só chega meio dia e meia | OS-402 · chegada às 12:30 · para contato@paoquente.exemplo |
| 156 | abreviação | vida plena 13h, rafa vai c/ 40min de atraso. e-mail já | OS-404 · chegada às 13:40 · para recepcao@vidaplena.exemplo |
| 157 | abreviação | q tal um e-mail p/ filial bom preço? ana só chega 17h | OS-406 · chegada às 17:00 · para loja2@bompreco.exemplo |
| 158 | abreviação | hosp. sta clara ligou 2x, retorna p/ eles: 12h15 a gnt chega | OS-401 · chegada às 12:15 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 159 | abreviação | acad. corpo ativo, rafael chega em 2h30, diz lá | OS-407 · chegada às 12:30 · para contato@corpoativo.exemplo |
| 160 | abreviação | OS 404 das 16h mudou p/ 17h30, manda p/ cli | OS-404 · chegada às 17:30 · para recepcao@vidaplena.exemplo |
| 161 | abreviação | pfv email p/ pad pão quente, atraso de 1h15 | OS-402 · chegada às 11:45 · para contato@paoquente.exemplo |
| 162 | abreviação | n consigo ligar p restaurante agr, manda vc: ana às 14h40 | OS-403 · chegada às 14:40 · para gerencia@sabordaserra.exemplo |
| 163 | abreviação | pro cli da os 406: mais 50min além das 15h, obg | OS-406 · chegada às 15:50 · para loja2@bompreco.exemplo |
| 164 | abreviação | 405 hj: trânsito mto ruim, ana 12h10. dá p vc dizer p/ eles o pq tb? | OS-405 · chegada às 12:10 · para loja1@bompreco.exemplo |
| 165 | abreviação | rafa chega no hosp daqui 1h35, dá um oi p/ eles c/ o horário | OS-401 · chegada às 11:35 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 166 | erro de digitação | repassa pro hospitla snta clara: atrazo de 25 miuntos | OS-401 · chegada às 11:25 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 167 | erro de digitação | pessaol da academai ta aguradando, horaro do rafael ficou 14:45, manda la | OS-407 · chegada às 14:45 · para contato@corpoativo.exemplo |
| 168 | erro de digitação | qeuro um emial pra padaria pao qunte falndo que a gente chega 12:15 | OS-402 · chegada às 12:15 · para contato@paoquente.exemplo |
| 169 | erro de digitação | ana saiu trade do almoxarifado, sabro da serra so 15:25, infrome eles | OS-403 · chegada às 15:25 · para gerencia@sabordaserra.exemplo |
| 170 | erro de digitação | os 406 era as 15h mas vai se 16:10, escerva pro clinete | OS-406 · chegada às 16:10 · para loja2@bompreco.exemplo |
| 171 | erro de digitação | faiz um emeil pra vida plena, a vizita do rafael atraza meia ora | OS-404 · chegada às 13:30 · para recepcao@vidaplena.exemplo |
| 172 | erro de digitação | cheagmos na os 405 em duas hroas, manda reposta pro cliete | OS-405 · chegada às 12:00 · para loja1@bompreco.exemplo |
| 173 | erro de digitação | diz pro mercado bom perço filal que a ana vai chegra 15:55 pq quebru a furadeira | OS-406 · chegada às 15:55 · para loja2@bompreco.exemplo |
| 174 | erro de digitação | clinca vida plena 16h, ana com 1h de atarso, cominicar a rececpao | OS-404 · chegada às 17:00 · para recepcao@vidaplena.exemplo |
| 175 | termo comum | O dono da padaria vai ter que segurar as pontas até 11h50, que é quando o Rafael chega. Põe ele a par. | OS-402 · chegada às 11:50 · para contato@paoquente.exemplo |
| 176 | termo comum | O hospital vai receber nosso técnico só às 14h, formaliza isso com eles por escrito. | OS-401 · chegada às 14:00 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 177 | termo comum | Limpeza dos aparelhos da academia: o Rafael só começa 18h. Solta o comunicado pra eles. | OS-407 · chegada às 18:00 · para contato@corpoativo.exemplo |
| 178 | termo comum | O reparo da OS 401 empacou, faltou ferramenta. Vai ter 1 hora e 5 de atraso, manda uma nota pro cliente com esse motivo. | OS-401 · chegada às 12:05 · para manutencao@santaclara.exemplo, diretoria@santaclara.exemplo |
| 179 | termo comum | Mandei a Ana buscar o gás, então a OS 405 fica pra 12h50. Encaminha essa informação pro cliente. | OS-405 · chegada às 12:50 · para loja1@bompreco.exemplo |
| 180 | termo comum | Aquela volta na Filial do Bom Preço, das 15h, vai rolar só 16h20. Escreve uma mensagem pra gerente de lá. | OS-406 · chegada às 16:20 · para loja2@bompreco.exemplo |
| 181 | termo comum | Checape dos aparelhos na Vida Plena com a Ana: vai sair 45 minutos mais tarde que o marcado, dá ciência pra eles. | OS-404 · chegada às 16:45 · para recepcao@vidaplena.exemplo |
| 182 | termo comum | Hoje tá tudo enrolado: a equipe pinta lá no Sabor da Serra daqui a 4 horas e meia. Prepara o e-mail pra eles. | OS-403 · chegada às 14:30 · para gerencia@sabordaserra.exemplo |
| 183 | termo comum | Nossa van tá na fila do posto. Fala com o Pão Quente que a chegada vai ser daqui a 55 minutos. | OS-402 · chegada às 10:55 · para contato@paoquente.exemplo |
| 184 | falta algo | a ana tá enrolada e vai chegar mais tarde na filial do bom preço, escreve pra eles | Pergunta a nova previsão de chegada (a hora ou os minutos de atraso) |
| 185 | falta algo | manda o e-mail do atraso, a gente chega em 50 minutos | Pergunta de que visita é o atraso (o cliente ou o número da OS) |
