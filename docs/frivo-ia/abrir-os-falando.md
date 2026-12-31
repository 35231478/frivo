# Abrir OS falando: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-abrir-os-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). As frases foram escritas para o teste, no jeito de quem fala ou digita com pressa. Clientes, equipes e equipamentos são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, lê o dia, acha cliente, local, equipamento, equipe e tipo de OS, troca a fala comum pelo termo da tela e, na dúvida, pergunta. O cartão conta como certo quando todos os campos batem.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

Com o gabarito conferido, a primeira medição deu 50 de 61. As 11 erradas eram abreviação, erro de digitação e pedido sem "abre", e foram corrigidas no código. As mesmas frases serviram para medir e para corrigir: frase nova pode errar.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 15 de 15 |
| abreviação | 12 de 12 |
| erro de digitação | 12 de 12 |
| termo comum | 11 de 11 |
| parecidos | 11 de 11 |
| Todas | 61 de 61 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | abre uma os para o santa clara no split da uti para a equipe alfa amanhã às oito e avisa o cliente | Santa Clara · Bloco A · Split UTI — LG Dual Inverter · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 08:00 · lembra da caixa do aviso ao cliente |
| 2 | voz | abre uma ordem de serviço pra padaria pão quente a câmara fria não gela manda o rafael lima amanhã às nove | Padaria Pão Quente · Loja Centro · Câmara fria — Danfoss Optyma · Rafael Lima · 16/12 às 09:00 · a câmara fria não gela |
| 3 | voz | cria um chamado na escola horizonte o ar da biblioteca está pingando quem vai é a ana na quinta às duas da tarde | Escola Horizonte · Sede · Split Biblioteca — Elgin Eco · Ana Costa · 17/12 às 14:00 · o ar da biblioteca está pingando |
| 4 | voz | eu preciso abrir uma ordem de serviço no restaurante sabor da serra pra equipe beta sexta às sete e meia da manhã | Sabor da Serra · Cozinha · Equipe Beta: Ana Costa, Carlos Mendes · 18/12 às 07:30 |
| 5 | voz | bota a equipe beta na clínica vida plena matriz amanhã dez horas limpeza do split da sala três | Vida Plena · Matriz · Split Sala 3 — Midea Xtreme · Equipe Beta: Ana Costa, Carlos Mendes · 16/12 às 10:00 · limpeza do split da sala três |
| 6 | voz | abre uma os urgente pro santa clara bloco b o split da recepção parou manda o bruno hoje às cinco da tarde | Santa Clara · Bloco B · Split Recepção — Samsung Wind Free · Bruno Teixeira · 15/12 às 17:00 · o split da recepção parou · urgente |
| 7 | voz | manda a turma alfa na escola horizonte depois de amanhã oito horas fazer a preventiva | Escola Horizonte · Sede · Preventiva · Equipe Alfa: Rafael Lima, Bruno Teixeira · 17/12 às 08:00 |
| 8 | voz | abre um atendimento pra padaria pão quente com o rafael lima e o bruno amanhã às treze horas | Padaria Pão Quente · Loja Centro · Rafael Lima, Bruno Teixeira · 16/12 às 13:00 |
| 9 | voz | abre uma os de corretiva pro hospital santa clara chiller com barulho estranho | Santa Clara · Bloco A · Chiller — Carrier 30XA · Corretiva · chiller com barulho estranho |
| 10 | voz | nova ordem de serviço cliente vida plena filial norte instalação de um split sexta às nove com a equipe alfa | Vida Plena · Filial Norte · Instalação · Equipe Alfa: Rafael Lima, Bruno Teixeira · 18/12 às 09:00 · instalação de um split |
| 11 | voz | abre uma o s para o sabor da serra a câmara fria está com sete graus | Sabor da Serra · Cozinha · Câmara fria de carnes — Elgin Slim · a câmara fria está com sete graus |
| 12 | voz | marca uma preventiva na escola horizonte para o dia vinte com o carlos às oito da manhã | Escola Horizonte · Sede · Preventiva · Carlos Mendes · 20/12 às 08:00 |
| 13 | voz | registra uma os pra padaria pão quente não precisa marcar data ainda é a limpeza do split do salão | Padaria Pão Quente · Loja Centro · Split Salão — Elgin Eco · limpeza do split do salão |
| 14 | voz | abre uma os no santa clara para os aparelhos da uti e o chiller equipe alfa amanhã às oito | Santa Clara · Bloco A · Split UTI — LG Dual Inverter · Chiller — Carrier 30XA · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 08:00 |
| 15 | voz | coloca a equipe do rafael lima na vida plena matriz amanhã às onze | Vida Plena · Matriz · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 11:00 |
| 16 | abreviação | abrir OS sta clara, split uti, eq alfa, amanhã 8h | Santa Clara · Bloco A · Split UTI — LG Dual Inverter · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 08:00 |
| 17 | abreviação | nova os pad pão quente cam fria rafael lima amanhã 9h | Padaria Pão Quente · Loja Centro · Câmara fria — Danfoss Optyma · Rafael Lima · 16/12 às 09:00 |
| 18 | abreviação | OS escola horizonte prev 18/12 8h ana | Escola Horizonte · Sede · Preventiva · Ana Costa · 18/12 às 08:00 |
| 19 | abreviação | abre OS rest. sabor da serra corret. câmara fria | Sabor da Serra · Cozinha · Câmara fria de carnes — Elgin Slim · Corretiva |
| 20 | abreviação | abre os vida plena matriz split sl 3 bruno qui 14h | Vida Plena · Matriz · Split Sala 3 — Midea Xtreme · Bruno Teixeira · 17/12 às 14:00 |
| 21 | abreviação | abre os sta clara bl b split recep equipe beta sex 7h30 | Santa Clara · Bloco B · Split Recepção — Samsung Wind Free · Equipe Beta: Ana Costa, Carlos Mendes · 18/12 às 07:30 |
| 22 | abreviação | abre O.S. p/ escola horizonte, ar da sala 1, eq. beta, amanhã 13h | Escola Horizonte · Sede · Split Sala 1 — Elgin Eco · Equipe Beta: Ana Costa, Carlos Mendes · 16/12 às 13:00 |
| 23 | abreviação | abre os santa clara tag HSC-003 | Santa Clara · Bloco A · Chiller — Carrier 30XA |
| 24 | abreviação | abre os pão quente split 36 mil btu limpeza urg | Padaria Pão Quente · Loja Centro · Split Salão — Elgin Eco · limpeza · urgente |
| 25 | abreviação | gera os vida plena filial norte equipe alfa dia 18 10h | Vida Plena · Filial Norte · Equipe Alfa: Rafael Lima, Bruno Teixeira · 18/12 às 10:00 |
| 26 | abreviação | abre os cliente 11.222.333/0001-44 preventiva equipe beta amanhã 8h | Santa Clara · Preventiva · Equipe Beta: Ana Costa, Carlos Mendes · 16/12 às 08:00 |
| 27 | abreviação | abrir os sabor da serra c/ carlos + ana seg que vem não, amanhã 15h | Sabor da Serra · Cozinha · Carlos Mendes, Ana Costa · 16/12 às 15:00 |
| 28 | erro de digitação | habre uma os pra santa clra split da uti equipe alfa amanha 8h | Santa Clara · Bloco A · Split UTI — LG Dual Inverter · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 08:00 |
| 29 | erro de digitação | abre uma os na padria pao quente camra fria nao gela | Padaria Pão Quente · Loja Centro · Câmara fria — Danfoss Optyma · camra fria nao gela |
| 30 | erro de digitação | abri uma ordem de serviso pra escola orizonte com a ana amnha as 10h | Escola Horizonte · Sede · Ana Costa · 16/12 às 10:00 |
| 31 | erro de digitação | cria os no restaurnte sabor da sera equipe beta sesta 9h | Sabor da Serra · Cozinha · Equipe Beta: Ana Costa, Carlos Mendes · 18/12 às 09:00 |
| 32 | erro de digitação | abre os vida plna matris split sala 3 com o brno amanhã 8h | Vida Plena · Matriz · Split Sala 3 — Midea Xtreme · Bruno Teixeira · 16/12 às 08:00 |
| 33 | erro de digitação | nova os escola horizonte ar da bibliotca pingano | Escola Horizonte · Sede · Split Biblioteca — Elgin Eco · ar da bibliotca pingano |
| 34 | erro de digitação | lansa uma os coretiva pro santa clara no chiler do bloco a | Santa Clara · Bloco A · Chiller — Carrier 30XA · Corretiva |
| 35 | erro de digitação | abre os padaria pao qente ekipe alfa quinta 8h | Padaria Pão Quente · Loja Centro · Equipe Alfa: Rafael Lima, Bruno Teixeira · 17/12 às 08:00 |
| 36 | erro de digitação | abre uma os de preventva pra vida plena filial nrte | Vida Plena · Filial Norte · Preventiva |
| 37 | erro de digitação | abre os sta clara split resepção bloco b rafael lma amanha 14h | Santa Clara · Bloco B · Split Recepção — Samsung Wind Free · Rafael Lima · 16/12 às 14:00 |
| 38 | erro de digitação | abre um xamado na escola horizonte sala 2 nao liga carlos mendis hj 16h | Escola Horizonte · Sede · Split Sala 2 — Elgin Eco · Carlos Mendes · 15/12 às 16:00 · sala 2 nao liga |
| 39 | erro de digitação | abre os sabor da serra instalasao equipe alfa dia 18 as 8h | Sabor da Serra · Cozinha · Instalação · Equipe Alfa: Rafael Lima, Bruno Teixeira · 18/12 às 08:00 |
| 40 | termo comum | abre uma os pra fazer o laudo do chiller do santa clara com a ana amanhã 8h | Santa Clara · Bloco A · Chiller — Carrier 30XA · Vistoria técnica · Ana Costa · 16/12 às 08:00 · fazer o relatório técnico do chiller |
| 41 | termo comum | manda a equipe alfa dar uma carga de gás no split do salão da padaria pão quente amanhã 10h | Padaria Pão Quente · Loja Centro · Split Salão — Elgin Eco · Recarga de fluido refrigerante · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 10:00 · carga de fluido refrigerante no split do salão |
| 42 | termo comum | marca uma medição na escola horizonte com o carlos quinta 9h | Escola Horizonte · Sede · Medição de temperatura · Carlos Mendes · 17/12 às 09:00 |
| 43 | termo comum | abre os sabor da serra, falta gás na câmara fria | Sabor da Serra · Cozinha · Câmara fria de carnes — Elgin Slim · falta fluido refrigerante na câmara fria |
| 44 | termo comum | preciso de um laudo técnico na vida plena matriz sexta 14h com o bruno | Vida Plena · Matriz · Vistoria técnica · Bruno Teixeira · 18/12 às 14:00 · relatório técnico |
| 45 | termo comum | abre uma os de conserto no santa clara, split da uti vazando gás | Santa Clara · Bloco A · Split UTI — LG Dual Inverter · Corretiva · split da uti vazando fluido refrigerante |
| 46 | termo comum | agenda uma aferição de temperatura na padaria pão quente amanhã 7h com o rafael lima | Padaria Pão Quente · Loja Centro · Medição de temperatura · Rafael Lima · 16/12 às 07:00 · medição de temperatura |
| 47 | termo comum | abre uma os de recarga de gás pro chiller do hospital santa clara | Santa Clara · Bloco A · Chiller — Carrier 30XA · Recarga de fluido refrigerante |
| 48 | termo comum | manda o bruno fazer uma lavagem no ar da sala 1 da escola horizonte amanhã 13h30 | Escola Horizonte · Sede · Split Sala 1 — Elgin Eco · Higienização · Bruno Teixeira · 16/12 às 13:30 |
| 49 | termo comum | abre os vida plena matriz com laudo da qualidade do ar equipe beta amanhã 8h | Vida Plena · Matriz · Equipe Beta: Ana Costa, Carlos Mendes · 16/12 às 08:00 · laudo da qualidade do ar |
| 50 | termo comum | abre os de vistoria na padaria pão quente avisa o cliente por favor quinta 8h rafael lima | Padaria Pão Quente · Loja Centro · Vistoria técnica · Rafael Lima · 17/12 às 08:00 · lembra da caixa do aviso ao cliente |
| 51 | parecidos | abre uma os para o mercado bom preço com a equipe alfa amanhã 8h | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 52 | parecidos | abre uma os no santa clara para o split da recepção | Pergunta qual equipamento: Split Recepção — LG Dual Inverter · 12.000 BTU/h · Recepção · TAG HSC-001 · Bloco A; Split Recepção — Samsung Wind Free · 18.000 BTU/h · Recepção · TAG HSC-004 · Bloco B |
| 53 | parecidos | abre uma os na escola horizonte o ar da sala não gela | Pergunta qual equipamento: Split Sala 1 — Elgin Eco · 12.000 BTU/h · Sala 1 · TAG EH-001; Split Sala 2 — Elgin Eco · 12.000 BTU/h · Sala 2 · TAG EH-002 |
| 54 | parecidos | abre os padaria pão quente com o rafael amanhã 8h | Pergunta qual técnico: Rafael Lima; Rafael Nunes |
| 55 | parecidos | manda a equipe norte na escola horizonte amanhã 8h | Pergunta qual equipe: Equipe Norte A; Equipe Norte B |
| 56 | parecidos | abre uma os no santa clara bloco com a equipe beta | Pergunta qual local: Bloco A; Bloco B |
| 57 | parecidos | abre os pro bom preço equipe beta sexta 9h | Pergunta qual cliente: Mercado Bom Preço (Cliente); Mercado Bom Preço Filial (Cliente) |
| 58 | parecidos | abre os no santa clara bloco a para o split lg | Pergunta qual equipamento: Split Recepção — LG Dual Inverter · 12.000 BTU/h · Recepção · TAG HSC-001; Split UTI — LG Dual Inverter · 24.000 BTU/h · UTI · TAG HSC-002 |
| 59 | parecidos | abre uma os no santa clara com a equipe alfa amanhã 8h | Santa Clara · Equipe Alfa: Rafael Lima, Bruno Teixeira · 16/12 às 08:00 |
| 60 | parecidos | abre uma os na escola horizonte para o split do auditório | Escola Horizonte · Sede |
| 61 | parecidos | abre uma os na padaria pão quente para o ar | Pergunta qual equipamento: Câmara fria — Danfoss Optyma · Estoque · TAG PQ-001; Split Salão — Elgin Eco · 36.000 BTU/h · Salão · TAG PQ-002 |
