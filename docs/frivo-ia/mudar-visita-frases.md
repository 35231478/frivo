# Remarcar a visita e trocar o técnico: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-mudar-visita-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e pessoas são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a visita e quem vai e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como o acerto foi medido:** em quatro levas de frases, cada uma medida antes de corrigir. Quem escreveu as frases também escreveu a regra. A tabela seguinte mostra o resultado depois das correções.

| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 66 | 58 | A regra que confere o pedido não conhecia `seg`, `p/` e alguns erros de digitação. |
| 2 | 26 | 12 | A regra dependia de uma lista de verbos: `bota` e `joga` valiam, `leva` e `desce` não. |
| 3 | 20 | 10 | A lista de verbos saiu. Vale a frase em que a pessoa diz a OS ou o cliente e o novo dia ou quem vai. |
| 4 | 20 | 19 | Pedido em forma de pergunta: `pode mudar o sabor da serra pra amanhã 15h?`. |

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 29 de 29 |
| abreviação | 23 de 23 |
| erro de digitação | 18 de 19 |
| termo comum | 30 de 30 |
| parecidos | 11 de 11 |
| falta algo | 5 de 5 |
| não confere | 15 de 15 |
| Todas | 131 de 132 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | joga a visita do santa clara para sexta às nove da manhã | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 2 | voz | remarca a padaria pão quente para segunda no mesmo horário | OS-302 · 21/12 às 14:00 · Rafael Lima · Hora não informada: continua às 14:00. · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 3 | voz | o restaurante sabor da serra pediu para quinta às três da tarde | OS-305 · 17/12 às 15:00 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 4 | voz | passa a preventiva da escola horizonte para sábado às oito | OS-303 · 19/12 às 08:00 · Ana Costa |
| 5 | voz | a visita de amanhã da escola horizonte fica para quinta às dez | OS-304 · 17/12 às 10:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 17/12: 10:00, 14:00. |
| 6 | voz | muda o hospital santa clara para sexta às duas da tarde e quem vai é o bruno | OS-301 · 18/12 às 14:00 · Bruno Nunes |
| 7 | voz | adia a visita do mercado bom preço filial para terça que vem às nove e meia | OS-308 · 22/12 às 09:30 · Ana Costa |
| 8 | voz | quem vai na padaria pão quente agora é a ana | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 9 | voz | o rafael passou mal manda o bruno no lugar dele no santa clara | OS-301 · Bruno Nunes |
| 10 | voz | coloca a ana costa na visita de amanhã da escola horizonte | OS-304 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 11 | voz | troca o técnico da trezentos e cinco para o bruno | OS-305 · Bruno Nunes |
| 12 | voz | antecipa a padaria pão quente para amanhã às oito e avisa o cliente | OS-302 · 16/12 às 08:00 · Rafael Lima · Rafael Lima já tem 3 visitas em 16/12: 08:00, 09:00, 14:00. · Aviso ao cliente pedido, mas não sai: o cliente não tem e-mail para avisos de OS. |
| 13 | abreviação | remarca OS-301 sex 9h | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 14 | abreviação | os 302 p/ 21/12 14h30 | OS-302 · 21/12 às 14:30 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 15 | abreviação | joga sta clara pra seg 8h | OS-301 · 21/12 às 08:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 16 | abreviação | pad pão quente pra sex 10h, remarca | OS-302 · 18/12 às 10:00 · Rafael Lima |
| 17 | abreviação | esc. horizonte sala 1 passa pra qui 9h | OS-304 · 17/12 às 09:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 17/12: 10:00, 14:00. |
| 18 | abreviação | sabor serra amanhã 16h em vez de 10h30, muda | OS-305 · 16/12 às 16:00 · Ana Costa |
| 19 | abreviação | troca téc os 301 = bruno | OS-301 · Bruno Nunes |
| 20 | abreviação | sta clara: sai rafael, poe ana | OS-301 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 21 | abreviação | bom preço filial quem vai é o bruno n. | OS-308 · Bruno Nunes |
| 22 | abreviação | OS 303 sáb 8h c/ bruno, remarca | OS-303 · 19/12 às 08:00 · Bruno Nunes |
| 23 | erro de digitação | remarka o santa clra pra sesta as 9 | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 24 | erro de digitação | muda a vizita da padria pao quente pra segunda 14h | OS-302 · 21/12 às 14:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 25 | erro de digitação | reagenda a escola orizonte preventva pra sabado 8h | OS-303 · 19/12 às 08:00 · Ana Costa |
| 26 | erro de digitação | pasa a sabor da sera pra quinta as 15h | OS-305 · 17/12 às 15:00 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 27 | erro de digitação | troka o tecnico do santa claraa pelo brno | OS-301 · Bruno Nunes |
| 28 | erro de digitação | qem vai na padaria pao qente é a ana csta | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 29 | erro de digitação | coloca o bruno nunez na os 305 | OS-305 · Bruno Nunes |
| 30 | erro de digitação | adia o mercado bom preco filal pra terca 9h | OS-308 · 22/12 às 09:00 · Ana Costa |
| 31 | erro de digitação | jga a vizita do hospitl santa clara pra sexta 11h | OS-301 · 18/12 às 11:00 · Rafael Lima |
| 32 | termo comum | empurra o santa clara pra sexta | OS-301 · 18/12 às 09:00 · Rafael Lima · Hora não informada: continua às 09:00. |
| 33 | termo comum | não vai dar pra ir na padaria pão quente quinta, deixa pra segunda às 8h | OS-302 · 21/12 às 08:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 34 | termo comum | puxa o sabor da serra pras 8h | OS-305 · 16/12 às 08:00 · Ana Costa |
| 35 | termo comum | o split da sala 1 da escola horizonte ficou pra sexta 13h | OS-304 · 18/12 às 13:00 · Rafael Lima |
| 36 | termo comum | atrasa a visita do santa clara de amanhã pras 11h | OS-301 · 16/12 às 11:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 16/12: 08:00, 14:00. |
| 37 | termo comum | a visita das 14h de amanhã passa pra sexta às 9h | OS-304 · 18/12 às 09:00 · Rafael Lima |
| 38 | termo comum | quem vai na padaria pão quente é o bruno, o rafael tá de atestado | OS-302 · Bruno Nunes |
| 39 | termo comum | tira a ana do sabor da serra e bota o rafael | OS-305 · Rafael Lima · Rafael Lima já tem 3 visitas em 16/12: 08:00, 09:00, 14:00. |
| 40 | termo comum | passa a da câmara fria da padaria pro bruno | OS-302 · Bruno Nunes |
| 41 | termo comum | no jardim azul troca a ana pelo bruno | OS-310 · Rafael Lima, Bruno Nunes |
| 42 | termo comum | a visita da ana de sexta na escola horizonte muda pra segunda 10h | OS-303 · 21/12 às 10:00 · Ana Costa |
| 43 | termo comum | deixa o bruno com a visita do santa clara e avisa o cliente | OS-301 · Bruno Nunes · Aviso ao cliente pedido: marque a caixa no cartão para enviar. |
| 44 | parecidos | remarca a visita da escola horizonte pra segunda 9h | Pergunta qual visita: OS-304, Split da sala 1 pingando, 16/12 às 14:00, Rafael Lima; OS-303, Preventiva da cantina, 18/12 às 08:00, Ana Costa |
| 45 | parecidos | joga o bom preço pra sexta às 15h | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 46 | parecidos | remarca a clínica vida plena para terça às 10h | Pergunta qual visita: OS-306, Preventiva do consultório, 16/12 às 08:00, Rafael Lima; OS-306, Preventiva do consultório, 21/12 às 08:00, Rafael Lima |
| 47 | parecidos | muda a OS-306 pra terça às 10h | Pergunta qual visita: 16/12 às 08:00, Rafael Lima; 21/12 às 08:00, Rafael Lima |
| 48 | parecidos | quem vai no santa clara é o marcos | Pergunta qual técnico: Marcos Dias; Marcos Vieira |
| 49 | parecidos | a visita do rafael de amanhã passa pra sexta 9h | Pergunta qual visita: OS-306, Vida Plena, Preventiva do consultório, 16/12 às 08:00, Rafael Lima; OS-301, Santa Clara, Split da UTI sem gelar, 16/12 às 09:00, Rafael Lima; OS-304, Escola Horizonte, Split da sala 1 pingando, 16/12 às 14:00, Rafael Lima |
| 50 | parecidos | remarca a vida plena de segunda pra terça às 10h | OS-306 · 22/12 às 10:00 · Rafael Lima |
| 51 | parecidos | na vida plena amanhã quem vai é a ana | OS-306 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 52 | falta algo | remarca a visita do santa clara | Pergunta o novo dia, a nova hora ou o técnico da visita |
| 53 | falta algo | precisa remarcar uma visita pra sexta 9h | Pergunta o cliente ou o número da OS |
| 54 | falta algo | joga a academia corpo ativo pra segunda | Pergunta o horário da visita |
| 55 | falta algo | manda o bruno no jardim azul | Pergunta quem sai da visita (Ana Costa ou Rafael Lima) |
| 56 | falta algo | troca o rafael pelo bruno | Pergunta o cliente ou o dia da visita |
| 57 | não confere | remarca o santa clara de sexta pra segunda 9h | Avisa: Santa Clara não tem visita em 18/12. Visitas por fazer: OS-301, 16/12 às 09:00. |
| 58 | não confere | remarca a OS-301 da padaria pão quente pra sexta 9h | Avisa: A OS-301 é de Santa Clara, e não de "padaria pão quente". |
| 59 | não confere | muda o hotel bela vista pra sexta às 9h | Avisa: Hotel Bela Vista não tem visita por fazer. |
| 60 | não confere | remarca a OS-999 pra sexta 9h | Avisa: OS OS-999 não encontrada. |
| 61 | não confere | quem vai no santa clara é o rafael | Avisa: Rafael Lima já está na visita de 16/12 às 09:00. |
| 62 | não confere | tira a ana do santa clara e põe o bruno | Avisa: Nenhuma dessas visitas é de "ana". OS-301, 16/12 às 09:00: Rafael Lima. |
| 63 | não confere | passa o santa clara pra hoje às 8h | Avisa: A data e a hora já passaram. |
| 64 | não confere | remarca a visita das 7h do santa clara pra sexta 9h | Avisa: Nenhuma dessas visitas está às 07:00. Visitas por fazer: OS-301, 16/12 às 09:00. |
| 65 | não confere | coloca o zeca na visita da padaria pão quente | Avisa: Nenhum técnico ativo encontrado com "zeca". |
| 66 | não confere | remarca o santa clara pra amanhã às 9h | Avisa: A visita da OS-301 já está marcada para 16/12 às 09:00. |
| 67 | voz | a gente não consegue ir no santa clara amanhã marca para segunda às dez | OS-301 · 21/12 às 10:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 68 | voz | reagenda a limpeza do sabor da serra para sexta de manhã às nove | OS-305 · 18/12 às 09:00 · Ana Costa · Ana Costa já tem 2 visitas em 18/12: 08:00, 09:00. |
| 69 | voz | o cliente da padaria pão quente só pode na sexta às quatro da tarde | OS-302 · 18/12 às 16:00 · Rafael Lima |
| 70 | voz | o bruno vai no lugar da ana no sabor da serra | OS-305 · Bruno Nunes |
| 71 | voz | a ana vai cobrir o rafael na padaria pão quente | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 72 | voz | quero o bruno no santa clara amanhã e não o rafael | OS-301 · Bruno Nunes |
| 73 | voz | a visita do santa clara vai ser sexta às nove | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 74 | abreviação | 301 remarcar 18/12 9h | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 75 | abreviação | os-305 -> qui 15h | OS-305 · 17/12 às 15:00 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 76 | abreviação | sta clara dia 18 9h, nao amanha | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 77 | abreviação | os 302 bruno no lugar do rafael | OS-302 · Bruno Nunes |
| 78 | abreviação | tec da 305 agora é bruno | OS-305 · Bruno Nunes |
| 79 | erro de digitação | remaca a padaria pao quente p sexta 10h | OS-302 · 18/12 às 10:00 · Rafael Lima |
| 80 | erro de digitação | troca o horario do sabr da serra pra 14h | OS-305 · 16/12 às 14:00 · Ana Costa |
| 81 | erro de digitação | troca o rafel pelo bruno na padaria pão qunte | OS-302 · Bruno Nunes |
| 82 | erro de digitação | bota a ana no santaclara | Errou |
| 83 | termo comum | segura o santa clara pra sexta mesma hora | OS-301 · 18/12 às 09:00 · Rafael Lima · Hora não informada: continua às 09:00. |
| 84 | termo comum | desce a padaria pão quente pra segunda 8h | OS-302 · 21/12 às 08:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 85 | termo comum | leva a cantina da escola horizonte pra segunda 9h | OS-303 · 21/12 às 09:00 · Ana Costa |
| 86 | termo comum | o atendimento do santa clara agora é às 15h | OS-301 · 16/12 às 15:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 16/12: 08:00, 14:00. |
| 87 | termo comum | o encarregado do serviço da padaria pão quente vai ser a ana | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 88 | termo comum | escala o bruno pro santa clara no lugar do rafael | OS-301 · Bruno Nunes |
| 89 | termo comum | inverte: santa clara vai pra quinta 9h | OS-301 · 17/12 às 09:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 17/12: 10:00, 14:00. |
| 90 | parecidos | remarca a escola pra segunda 8h | Pergunta qual visita: OS-304, Split da sala 1 pingando, 16/12 às 14:00, Rafael Lima; OS-303, Preventiva da cantina, 18/12 às 08:00, Ana Costa |
| 91 | não confere | remarca a manutenção da caldeira do santa clara pra sexta 9h | OS-301 · 18/12 às 09:00 · Rafael Lima · O serviço dito não confere com a visita: Split da UTI sem gelar. |
| 92 | não confere | põe o bruno na visita da carla no santa clara | Avisa: Nenhuma dessas visitas é de "carla". OS-301, 16/12 às 09:00: Rafael Lima. |
| 93 | voz | a padaria pão quente ligou e quer sexta às onze | OS-302 · 18/12 às 11:00 · Rafael Lima |
| 94 | voz | faz o sabor da serra na quinta às oito em vez de amanhã | OS-305 · 17/12 às 08:00 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 95 | voz | não deu para atender o santa clara amanhã vamos na segunda às nove | OS-301 · 21/12 às 09:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 96 | voz | o rafael está doente quem assume a padaria pão quente é o bruno | OS-302 · Bruno Nunes |
| 97 | voz | designa a ana para o santa clara | OS-301 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 98 | abreviação | horizonte sala 1: qui 10h | OS-304 · 17/12 às 10:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 17/12: 10:00, 14:00. |
| 99 | abreviação | os 303 p seg msm hr | OS-303 · 21/12 às 08:00 · Ana Costa · Hora não informada: continua às 08:00. |
| 100 | abreviação | 301: rafael -> bruno | OS-301 · Bruno Nunes |
| 101 | abreviação | subst. ana por bruno no sabor da serra | OS-305 · Bruno Nunes |
| 102 | erro de digitação | remracar sata clara pra sexta 9h | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 103 | erro de digitação | pssa a padaria pão quente pra segnda 9h | OS-302 · 21/12 às 09:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 104 | erro de digitação | troaca o rafael pela ana no sta clara | OS-301 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 105 | termo comum | dá uma segurada no santa clara, vai só na sexta 9h | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 106 | termo comum | adianta a padaria pão quente pra amanhã 15h | OS-302 · 16/12 às 15:00 · Rafael Lima · Rafael Lima já tem 3 visitas em 16/12: 08:00, 09:00, 14:00. |
| 107 | termo comum | chuta o sabor da serra pra semana que vem, terça 9h | OS-305 · 22/12 às 09:00 · Ana Costa |
| 108 | termo comum | manda a ana na padaria pão quente em vez do rafael | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 109 | termo comum | o santa clara fica com o bruno | OS-301 · Bruno Nunes |
| 110 | termo comum | passa o serviço do santa clara pra ana | OS-301 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 111 | parecidos | joga a escola horizonte do dia 18 pra segunda 8h | OS-303 · 21/12 às 08:00 · Ana Costa |
| 112 | não confere | remarca a visita do bruno no santa clara pra sexta 9h | Avisa: Nenhuma dessas visitas é de "bruno". OS-301, 16/12 às 09:00: Rafael Lima. |
| 113 | voz | avisaram do santa clara que amanhã não dá então vamos na quinta às nove | OS-301 · 17/12 às 09:00 · Rafael Lima · Rafael Lima já tem 2 visitas em 17/12: 10:00, 14:00. |
| 114 | voz | a cantina da escola horizonte precisa ser na segunda oito e meia | OS-303 · 21/12 às 08:30 · Ana Costa |
| 115 | voz | ó o sabor da serra vai ter que ficar para quinta de tarde às duas | OS-305 · 17/12 às 14:00 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 116 | voz | o rafael não vai mais na padaria pão quente quem vai é a ana | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 117 | voz | a visita do santa clara agora é do bruno | OS-301 · Bruno Nunes |
| 118 | abreviação | s. clara 18/12 10h | OS-301 · 18/12 às 10:00 · Rafael Lima |
| 119 | abreviação | pao quente sex 8h30 ok | OS-302 · 18/12 às 08:30 · Rafael Lima |
| 120 | abreviação | 302 c/ ana | OS-302 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 121 | abreviação | os 305 tec bruno | OS-305 · Bruno Nunes |
| 122 | erro de digitação | mudr sabor da sera pra qinta 15h | OS-305 · 17/12 às 15:00 · Ana Costa · Ana Costa já tem 3 visitas em 17/12: sem horário, 09:00, 10:00. |
| 123 | erro de digitação | reagenda padria pao quente sexta 14h | OS-302 · 18/12 às 14:00 · Rafael Lima |
| 124 | erro de digitação | colca o bruno no sta clara no lugr do rafael | OS-301 · Bruno Nunes |
| 125 | termo comum | dá pra encaixar o santa clara na sexta 9h, faz isso | OS-301 · 18/12 às 09:00 · Rafael Lima |
| 126 | termo comum | posterga a padaria pão quente pra segunda 14h | OS-302 · 21/12 às 14:00 · Rafael Lima · Rafael Lima já tem 1 visita em 21/12: 08:00. |
| 127 | termo comum | pode mudar o sabor da serra pra amanhã 15h? | OS-305 · 16/12 às 15:00 · Ana Costa |
| 128 | termo comum | dá pra botar a ana no santa clara? | OS-301 · Ana Costa · Ana Costa já tem 1 visita em 16/12: 10:30. |
| 129 | termo comum | rafael furou, bruno assume a padaria pão quente | OS-302 · Bruno Nunes |
| 130 | parecidos | escola horizonte fica pra segunda 10h | Pergunta qual visita: OS-304, Split da sala 1 pingando, 16/12 às 14:00, Rafael Lima; OS-303, Preventiva da cantina, 18/12 às 08:00, Ana Costa |
| 131 | não confere | passa o santa clara de sexta pra segunda 9h | Avisa: Santa Clara não tem visita em 18/12. Visitas por fazer: OS-301, 16/12 às 09:00. |
| 132 | não confere | a os 301 da padaria pão quente vai com a ana | Avisa: A OS-301 é de Santa Clara, e não de "padaria pão quente". |
