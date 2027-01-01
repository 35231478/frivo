# Cobrar os atrasados na fala: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-cobranca-frases-pg.test.ts`, contra o banco de teste. Empresa, clientes, contatos e valores são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha quem está atrasado, soma o que está vencido, escolhe o canal e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como foi medido:** 250 frases escritas por quem não viu o código. A versão do ar não tem esta ação: nenhuma das 250 virava cartão. As levas 1 a 4 serviram para escrever a regra. A leva 5 foi medida com a regra pronta, antes de corrigir, e mostra como ela se sai com frase nova. O número da leva 5 pode estar alto em até 9 frases: o medidor de então contava como certa a frase que pede pergunta e não foi reconhecida. O medidor já foi corrigido, e a tabela abaixo usa o novo.

| Leva | Frases | Na primeira medida | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 24 | "Menos o hospital" não tirava o hospital quando o cadastro mostra o nome fantasia. Agora valem os dois nomes. |
| 2 | 50 | 23 | `cobarnça`, `lembrte`, `mannda`, `cob.`, `pgto` não valiam como pedido. |
| 3 | 50 | 21 | `mercdo bom preço` servia ao Mercado e à Filial. Agora fica o nome dito por inteiro. |
| 4 | 50 | 25 | `só não manda para a padaria` derrubava o pedido inteiro. |
| 5 | 50 | 37 | Com a regra pronta. Depois: `notificar`, `acionar`, `dá um aperto`, `corre atrás`, `lembretinho`. |

Nas levas 1 a 4, cerca de metade dos erros era da própria medida, que esperava o nome do cadastro e o cartão mostra o nome fantasia. A conferência passou a aceitar os dois.

**O outro lado, o alarme falso:** consultas, configurações e cobranças recebidas que a regra toma por pedido. Nas 100 primeiras frases parecidas eram 10 na primeira medida. Nas 50 de conferência, medidas com a regra pronta, foram 8 e depois corrigidas. Passar por aqui não envia nada: o cartão espera o Confirmar.

## Resultado

Alarme falso: 0 de 150 frases parecidas.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 58 de 59 |
| termo comum | 57 de 57 |
| abreviação | 35 de 35 |
| erro de digitação | 29 de 30 |
| falta algo | 20 de 21 |
| valor por extenso | 28 de 29 |
| dúvida | 19 de 19 |
| Todas | 246 de 250 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | cobra o hospital santa clara pra mim | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 2 | termo comum | Dá um toque na Padaria Pão Quente sobre o que está vencido | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 3 | abreviação | msg cobrança p/ td mundo vencido | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 4 | erro de digitação | manda cobransa pro mercdo bom preço por emial | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 5 | voz | tem gente devendo há mais de trinta dias manda lembrete pra esses | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 6 | falta algo | cobra a academia | Avisa: Sem WhatsApp nem e-mail de cobrança no cadastro: Academia Corpo em Forma. |
| 7 | termo comum | Lembrete no zap para a filial do Bom Preço, por favor | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 8 | valor por extenso | os quatrocentos e cinquenta da padaria venceram, cobra lá | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 9 | voz | avisa o santa clara por email que novembro ainda não caiu | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 10 | abreviação | cobrar cr-205 | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 11 | dúvida | cobra o bom preço aí | Pergunta qual cliente: Mercado Bom Preço, R$ 2.750,00 em atraso; Mercado Bom Preço Filial, R$ 890,00 em atraso |
| 12 | termo comum | Todos os atrasados, menos o hospital, precisam receber a cobrança hoje | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 13 | erro de digitação | padria pao qente ta atrazada, mada um wats cobrano | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 14 | voz | vê quem tá com conta atrasada e manda mensagem pra todo mundo no whatsapp | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 15 | falta algo | manda cobrança pra escola horizonte | Avisa: A CR-204 de Escola Horizonte ainda não está vencida: vence em 15/12/2026. |
| 16 | termo comum | O Mercado Bom Preço não pagou a instalação até agora. Cobre de novo. | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 17 | abreviação | lembrete venc. hosp + padaria | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 18 | valor por extenso | três mil e duzentos do santa clara de novembro, pede o pagamento pelo whats | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 19 | voz | será que dá pra mandar um lembrete de pagamento pra filial do mercado bom preço que venceu dia cinco | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 20 | termo comum | Cobrança por e-mail para todos que estão em atraso | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 21 | erro de digitação | corba a flial do bom preço e a padaira | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 22 | dúvida | cobra o restaurante sabor da terra, acho que já venceu | Avisa: A CR-207 de Restaurante Sabor da Terra ainda não está vencida: vence em 18/12/2026. |
| 23 | voz | pega os devedores com mais de vinte dias e manda um aviso cobrando | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 24 | abreviação | mercado bom preço filial, zap, cobrar 890 | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 25 | termo comum | Chama o hospital e o Mercado Bom Preço e pede pra regularizarem as contas | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 26 | falta algo | manda a cobrança da padaria por e-mail | Avisa: Padaria Pão Quente não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0002. Pode ser por lá? |
| 27 | voz | manda cobrança pra geral só não manda pra padaria que o dono é meu amigo | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 28 | valor por extenso | faz mais de um mês e meio que o bom preço mercado deve dois mil setecentos e cinquenta, cobra | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 29 | erro de digitação | enviar lembrte de pagametno pra hospital snta clara | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 30 | termo comum | Padaria, academia e filial do Bom Preço: dispara a cobrança das três | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 31 | abreviação | cobr. cr-201 email | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 32 | voz | oi manda aquela mensagem de cobrança pro pessoal da pão quente que já passou do dia primeiro | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 33 | dúvida | cobra dezembro do santa clara, cr-202 | Avisa: A CR-202 de Santa Clara ainda não está vencida: vence em 28/12/2026. |
| 34 | termo comum | Notifica os inadimplentes | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 35 | erro de digitação | todo mndo que deve ha mais de 12 dais, cobrr por zap | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 36 | voz | tô precisando de dinheiro em caixa cobra todo mundo que tá vencido | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 37 | valor por extenso | oitocentos e noventa reais pendentes na filial do bom preço, pede pra eles acertarem | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 38 | abreviação | cob. geral exceto bom preço filial | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 39 | termo comum | Será possível cobrar o Hospital Santa Clara pelos dois mil... quer dizer, três mil e duzentos? Por e-mail. | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 40 | falta algo | manda um zap cobrando o mercado bom preço | Avisa: Mercado Bom Preço não tem WhatsApp de cobrança. Há e-mail: financeiro@bompreco.exemplo. Pode ser por lá? |
| 41 | voz | o santa clara e a padaria tão enrolando cobra os dois no whatsapp | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 42 | erro de digitação | acadmia e hosptial: mandar cobarnça | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 43 | termo comum | Preciso que o dono da padaria receba um lembrete da limpeza dos splits que não pagou | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 44 | voz | quem passou de quarenta dias sem pagar recebe cobrança hoje | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 45 | abreviação | cr-203 e cr-206 cobrar zap | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 46 | dúvida | manda a cobrança lá pro cliente | Pergunta de quem cobrar: o cliente, o número da conta ou todos os atrasados |
| 47 | termo comum | Faz a cobrança da corretiva do Mercado Bom Preço Filial | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 48 | valor por extenso | dois mil setecentos e cinquenta, mercado bom preço, vencido em outubro: cobrar por e-mail | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 49 | voz | deixa o hospital e o mercado bom preço de fora e cobra o resto do pessoal atrasado | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 50 | termo comum | Peça o pagamento à Pão Quente pelo WhatsApp | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 51 | termo comum | O Santa Clara está com novembro em aberto, encaminha a cobrança | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 52 | voz | bom dia já começa o dia cobrando os atrasados pra mim | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 53 | abreviação | pf cobrar padaria pão quente wpp | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 54 | erro de digitação | mnada lembrete pros clinetes atrazados no zpa | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 55 | valor por extenso | quem deve há mais de cinquenta dias leva cobrança agora | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 56 | falta algo | envia cobrança pra academia corpo em forma por whatsapp | Avisa: Sem WhatsApp de cobrança no cadastro: Academia Corpo em Forma. |
| 57 | voz | o mercado bom preço tá devendo desde outubro manda um email firme pra eles | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 58 | termo comum | Lembra a filial do Mercado Bom Preço de que a conta passou do prazo | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 59 | abreviação | cobrar vencidos >15d | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 60 | dúvida | escola e cobrança, já pode mandar? | Avisa: A CR-204 de Escola Horizonte ainda não está vencida: vence em 15/12/2026. |
| 61 | voz | fala com a padaria que venceu no dia primeiro e que é pra acertar os quatrocentos e cinquenta | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 62 | erro de digitação | hosiptal santa clarra ta devnedo, corbar por emal | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 63 | termo comum | Cobrem os inadimplentes por WhatsApp, menos a Padaria | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 64 | valor por extenso | novecentos não, oitocentos e noventa da filial bom preço, cobra no zap | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 65 | voz | manda a cobrança do santa clara e da filial do bom preço de uma vez | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 66 | falta algo | manda email cobrando a filial do bom preço | Avisa: Mercado Bom Preço Filial não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0006. Pode ser por lá? |
| 67 | termo comum | Cliente Padaria Pão Quente, limpeza de splits vencida: solicitar pagamento | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 68 | abreviação | cr-201/cr-205 cobrança | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 69 | voz | eu quero que você cobre todo mundo menos a academia e a padaria | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 70 | erro de digitação | mercado bom preso devedo 2.750, mannda e-mial | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 71 | valor por extenso | passou de trinta dias, cobrança neles, por e-mail | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 72 | termo comum | Aperta o pessoal do hospital, a mensalidade de novembro venceu dia 10 | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 73 | dúvida | bom preço atrasou, cobrar | Pergunta qual cliente: Mercado Bom Preço, R$ 2.750,00 em atraso; Mercado Bom Preço Filial, R$ 890,00 em atraso |
| 74 | voz | manda um oi cobrando com jeitinho a pão quente no zap | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 75 | abreviação | email cobr. hosp sta clara + mercado bom preço | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 76 | termo comum | Tem três contas vencidas que me preocupam: hospital, padaria e Mercado Bom Preço. Cobra as três. | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 77 | falta algo | dispara a cobrança do restaurante | Avisa: A CR-207 de Restaurante Sabor da Terra ainda não está vencida: vence em 18/12/2026. |
| 78 | voz | tá na hora de cobrar aquele povo que não paga há mais de um mês | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 79 | erro de digitação | coberar fiilal do mercdo bom preço | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 80 | valor por extenso | os três mil e duzentos atrasados do hospital santa clara, chama no whatsapp pra cobrar | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 81 | termo comum | Não quero mais esperar: cobrança geral nos vencidos, exceto o Santa Clara | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 82 | voz | avisa a padaria e o mercado bom preço que tem conta vencida | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 83 | abreviação | lembr. pgto p/ bom preço filial | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 84 | dúvida | a mensalidade do hospital de dezembro, a cr-202, manda cobrança | Avisa: A CR-202 de Santa Clara ainda não está vencida: vence em 28/12/2026. |
| 85 | termo comum | Manda mensagem de cobrança em massa no e-mail de quem está atrasado | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 86 | erro de digitação | atrazo da padaira, corba eles | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 87 | voz | faz assim cobra o hospital no email e deixa o resto quieto | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 88 | valor por extenso | cobra os quinze dias ou mais de atraso, só no whats | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 89 | termo comum | Mercado Bom Preço Filial: mandar lembrete da corretiva de 890 reais | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 90 | falta algo | pode cobrar? | Pergunta de quem cobrar: o cliente, o número da conta ou todos os atrasados |
| 91 | voz | a academia o hospital e a padaria tão devendo manda lembrete | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 92 | abreviação | td vencido - mercado bom preço de fora, cobrar | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 93 | termo comum | Gentileza encaminhar cobrança ao Mercado Bom Preço, instalação vencida em 20/10 | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 94 | erro de digitação | manad cobrnça cr-206 | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 95 | voz | o financeiro do santa clara respondeu que não recebeu nada reenvia a cobrança por email | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 96 | valor por extenso | uma semana ou mais de atraso já é pra cobrar, manda pra todos | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 97 | dúvida | cobra a padaria no e-mail dela | Avisa: Padaria Pão Quente não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0002. Pode ser por lá? |
| 98 | termo comum | Pede pra filial do Bom Preço e pro Mercado Bom Preço acertarem as pendências | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 99 | voz | vamos cobrar quem tá vencido tirando a filial do bom preço porque já falei com eles | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 100 | abreviação | padaria + bom preço filial zap $$ vencido, cobrar | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 101 | voz | liga o modo cobrança aí manda pra todos os vencidos | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 102 | termo comum | O hospital precisa de um lembrete gentil, a conta tem mais de um mês | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 103 | erro de digitação | cobarr mercdo bom perço pelo e-mial deles | Errou |
| 104 | abreviação | wpp padaria: venc 01/12, 450, cobrar | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 105 | valor por extenso | deve mil e quinhentos a academia, cobra ela | Avisa: Sem WhatsApp nem e-mail de cobrança no cadastro: Academia Corpo em Forma. |
| 106 | voz | manda um whatsapp pra todos que tão devendo há mais de trinta dias | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 107 | termo comum | Solicito cobrança da Filial do Bom Preço, vencida em 5 de dezembro | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 108 | falta algo | cobra o mercado | Pergunta qual cliente: Mercado Bom Preço, R$ 2.750,00 em atraso; Mercado Bom Preço Filial, R$ 890,00 em atraso |
| 109 | voz | pergunta pro santa clara quando eles vão pagar novembro cobra por zap mesmo | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 110 | abreviação | cr-203 cobrar | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 111 | erro de digitação | msnagem cobrando a pao quete e o hospitla | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 112 | termo comum | Fora a Academia, que já resolvi, cobre os demais atrasados | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 113 | valor por extenso | dois mil setecentos e cinquenta reais parados no mercado bom preço, vai lá e cobra | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 114 | voz | aquela limpeza de splits que a padaria não pagou pede o dinheiro pra eles | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 115 | dúvida | acho que a escola horizonte tá devendo, manda cobrança | Avisa: A CR-204 de Escola Horizonte ainda não está vencida: vence em 15/12/2026. |
| 116 | termo comum | Cobrança para Hospital Santa Clara e Padaria Pão Quente, ambos no WhatsApp | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 117 | abreviação | geral vencido, e-mail, cobrar hj | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 118 | voz | cobra os que passaram de doze dias mas a padaria deixa quieta | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 119 | erro de digitação | lemrbete pra fillial bom preco no watsap | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 120 | termo comum | Encosta no Mercado Bom Preço: dois meses quase e nada do pagamento | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 121 | falta algo | o hospital não recebeu a cobrança da cr-202, manda | Avisa: A CR-202 de Santa Clara ainda não está vencida: vence em 28/12/2026. |
| 122 | voz | bom preço filial e academia manda a cobrança pros dois | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 123 | valor por extenso | oitocentos e noventa vencidos no dia cinco, filial do mercado bom preço, lembra eles | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 124 | termo comum | Reforça a cobrança do Santa Clara no e-mail do financeiro | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 125 | abreviação | cob. hosp / padaria / bom preço filial | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 126 | voz | tá feio o caixa manda cobrança pra quem tá atrasado vinte dias pra cima | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 127 | erro de digitação | hsopital atrasdo desde novenbro, manda cobraça | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 128 | termo comum | Notificação de atraso para todos pelo WhatsApp, menos o Hospital | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 129 | dúvida | manda email pra academia cobrando os 1.500 | Avisa: Sem e-mail de cobrança no cadastro: Academia Corpo em Forma. |
| 130 | voz | eu prometi pro contador que ia cobrar o mercado bom preço então manda o email agora | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 131 | valor por extenso | quarenta e cinco dias ou mais, esses eu quero cobrar já | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 132 | termo comum | Diz pra Padaria que o boleto de 450 está vencido há duas semanas | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 133 | abreviação | zap bom preço filial cobr. | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 134 | voz | o santa clara o mercado bom preço e a filial todos vencidos né cobra os três | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 135 | falta algo | cobra por e-mail a filial do mercado bom preço, 890 | Avisa: Mercado Bom Preço Filial não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0006. Pode ser por lá? |
| 136 | erro de digitação | os inadinplentes td, mandr lembrte | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 137 | termo comum | Ninguém cobrou a Pão Quente ainda? Então cobra. | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 138 | voz | com exceção do mercado bom preço que eu vou ligar manda cobrança pra todo mundo vencido no zap | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 139 | valor por extenso | pede os três mil e duzentos de novembro pro hospital | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 140 | abreviação | cr-201, cr-203, cr-205 p/ cobrar | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 141 | dúvida | cobra o sabor da terra, faltam 580 | Avisa: A CR-207 de Restaurante Sabor da Terra ainda não está vencida: vence em 18/12/2026. |
| 142 | termo comum | Mande à Filial um lembrete educado sobre a corretiva em atraso | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 143 | voz | quero receber esse mês ainda então cobra o hospital santa clara e o mercado bom preço por email | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 144 | erro de digitação | cobrnaça pra tds com maiz de 5 dia de atrazo | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 145 | termo comum | Passa um WhatsApp para a padaria lembrando da conta vencida | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 146 | abreviação | atraso >30d exceto hosp, cobrar | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 147 | voz | cobra lá o pessoal do santa clara que eles pagam quando a gente lembra | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 148 | falta algo | faz uma cobrança por whatsapp pra mim | Pergunta de quem cobrar: o cliente, o número da conta ou todos os atrasados |
| 149 | termo comum | Mercado Bom Preço e padaria: pedir pagamento das contas vencidas | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 150 | valor por extenso | a filial do bom preço tem oitocentos e noventa pra acertar, dá um alô de cobrança | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 151 | termo comum | Hora de lembrar o Mercado Bom Preço da dívida de outubro | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 152 | voz | esse povo que não paga recebe uma mensagem hoje cobrando todos os vencidos sem dó | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 153 | abreviação | hosp. sta clara, cobrança, zap | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 154 | erro de digitação | cobar a padria, o mercdao bom preço e a fillial do bom preço | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 155 | valor por extenso | venceu quatrocentos e cinquenta da pão quente, envia o lembrete no whatsapp | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 156 | falta algo | bom preço, 890 ou 2.750, cobra por favor | Pergunta qual cliente: Mercado Bom Preço, R$ 2.750,00 em atraso; Mercado Bom Preço Filial, R$ 890,00 em atraso |
| 157 | voz | a corretiva da filial do bom preço ninguém pagou ainda manda cobrar | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 158 | termo comum | Envie a todos os clientes com mais de 30 dias de atraso uma cobrança por e-mail | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 159 | abreviação | cobrar cr-206 wpp | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 160 | voz | cobra a academia também cobra a padaria e cobra o santa clara | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 161 | dúvida | cobra por zap o mercado bom preço, o número tá no cadastro eu acho | Avisa: Mercado Bom Preço não tem WhatsApp de cobrança. Há e-mail: financeiro@bompreco.exemplo. Pode ser por lá? |
| 162 | erro de digitação | lembar hopsital snta clara da mensaldiade vencdia, e-mial | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 163 | termo comum | Roda a cobrança dos atrasados, poupando a Padaria e a Filial do Bom Preço | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 164 | valor por extenso | cinquenta e poucos dias de atraso no mercado bom preço, e-mail neles | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 165 | voz | viu o hospital não depositou novembro dá uma cutucada neles por favor | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 166 | abreviação | lembrete pgto: padaria, wpp, hj | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 167 | falta algo | escola horizonte, 1.200, cobrar por e-mail | Avisa: A CR-204 de Escola Horizonte ainda não está vencida: vence em 15/12/2026. |
| 168 | termo comum | Cobre por WhatsApp a Filial e o Santa Clara | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 169 | voz | separa quem tá atrasado mais de quinze dias e já dispara a cobrança | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 170 | erro de digitação | mercado bom preço flial no zap, covrar 890 | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 171 | valor por extenso | os dois mil setecentos e cinquenta da instalação e os quatrocentos e cinquenta da limpeza, cobra mercado bom preço e padaria | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 172 | termo comum | A Padaria Pão Quente sumiu e a conta venceu. Manda um lembrete. | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 173 | dúvida | cobrança pra academia, ela não atende telefone | Avisa: Sem WhatsApp nem e-mail de cobrança no cadastro: Academia Corpo em Forma. |
| 174 | voz | avisa por email todo mundo que tá devendo só tira o santa clara | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 175 | abreviação | inadimpl. todos zap | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 176 | termo comum | Quero que o Santa Clara receba por e-mail a cobrança da mensalidade vencida | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 177 | erro de digitação | cr-205 cobrra por emial | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 178 | voz | começa pelos mais velhos quem tem mais de quarenta dias de atraso cobra agora | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 179 | valor por extenso | a padaria tá com catorze dias de atraso, cobra os quatrocentos e cinquenta | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 180 | termo comum | Filial do Mercado Bom Preço e Hospital Santa Clara estão vencidos, peça os pagamentos | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 181 | falta algo | cobra a cr-202 | Avisa: A CR-202 de Santa Clara ainda não está vencida: vence em 28/12/2026. |
| 182 | voz | manda pra pão quente aquela mensagem pronta de conta em atraso | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 183 | abreviação | cobrar: bom preço mercado (instalação) | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 184 | termo comum | Exceto Mercado Bom Preço e Academia, cobra todos os que venceram | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 185 | erro de digitação | otdos atrazados por e-mial, corba | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 186 | dúvida | tem como cobrar o restaurante antes do dia 18? | Avisa: A CR-207 de Restaurante Sabor da Terra ainda não está vencida: vence em 18/12/2026. |
| 187 | voz | lembra a filial do mercado bom preço que o prazo foi dia cinco fala no whatsapp deles | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 188 | valor por extenso | trinta e cinco dias que o hospital santa clara deve três mil e duzentos, manda cobrança | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 189 | termo comum | Academia e Mercado Bom Preço: cobrar os dois ainda hoje | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 190 | abreviação | venc. +7d geral zap cobrar | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 191 | voz | já que você tá aí cobra também o mercado bom preço e o santa clara | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 192 | falta algo | manda o lembrete por e-mail pra pão quente | Avisa: Padaria Pão Quente não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0002. Pode ser por lá? |
| 193 | termo comum | Os vencidos todos, um por um, recebem cobrança hoje | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 194 | erro de digitação | santa calra zpa cobarnça novembor | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 195 | voz | pede pra filial do bom preço e pra padaria acertarem o que tá vencido | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 196 | valor por extenso | mais de vinte e cinco dias sem pagar, manda whatsapp cobrando | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 197 | dúvida | precisa cobrar aquele do mês passado, manda aí | Pergunta de quem cobrar: o cliente, o número da conta ou todos os atrasados |
| 198 | abreviação | cr-201 + cr-206 zap cobrar | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 199 | termo comum | Dê mais uma chance ao Mercado Bom Preço: lembrete por e-mail antes de protestar | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 200 | voz | menos o santa clara e a academia todo mundo que tá vencido vai levar cobrança | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 201 | termo comum | Vencidos: cobrança. | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 202 | voz | aqui é a renata o chefe pediu pra eu mandar hoje sem falta a cobrança do hospital santa clara no email porque o financeiro deles só olha email | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo |
| 203 | abreviação | pq + bp filial, cobr. wpp? padaria e bom preço filial sim | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 204 | erro de digitação | o pesosal da padara q deve desde o comeco do mes, mnada um recadnho cobrando | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 205 | valor por extenso | tem novecentos menos dez, oitocentos e noventa, da filial do bom preço parado desde o dia cinco, aciona eles | Errou |
| 206 | falta algo | aciona a academia corpo em forma sobre a recarga de gás | Errou |
| 207 | voz | eu não aguento mais esperar o mercado bom preço faz quase dois meses que a gente instalou tudo e nada escreve pra eles cobrando | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 208 | termo comum | Quem está devendo há pelo menos 30 dias deve ser notificado por e-mail; os outros, por enquanto, não | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 209 | abreviação | inad. geral - hosp - academia: cobrar | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 210 | dúvida | dá um aperto no bom preço, aquele que atrasou | Pergunta qual cliente: Mercado Bom Preço, R$ 2.750,00 em atraso; Mercado Bom Preço Filial, R$ 890,00 em atraso |
| 211 | voz | oi tudo bem olha só manda um zapzinho pro dono da pão quente falando que a limpeza dos splits ainda tá em aberto | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 212 | erro de digitação | ntoificar snata clara + mercado bom prco, atrazo | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 213 | termo comum | Gostaria que os clientes em atraso, com exceção da Padaria e do Mercado Bom Preço, recebessem o lembrete ainda nesta manhã | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 214 | valor por extenso | os três mil e duzentos que o hospital ficou de pagar em dez de novembro, vai atrás disso, whats | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 215 | falta algo | escreve pro restaurante sabor da terra cobrando os 580 | Avisa: A CR-207 de Restaurante Sabor da Terra ainda não está vencida: vence em 18/12/2026. |
| 216 | voz | faz uma cobrança educada pra filial do mercado bom preço que é cliente bom só esqueceu | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 217 | abreviação | cr-201 e cr-203 zap, cobrar já | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 218 | termo comum | Aproveite que é terça e dispare as cobranças de quem passou de 10 dias... não, de 12 dias de atraso | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 219 | erro de digitação | qeum ta devndo a mais de um mez, cobra no wpp | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 220 | dúvida | a escola já venceu? se venceu, cobra | Avisa: A CR-204 de Escola Horizonte ainda não está vencida: vence em 15/12/2026. |
| 221 | voz | a situação é a seguinte o hospital a padaria e a filial do bom preço tão no vermelho com a gente manda o lembrete de pagamento no whatsapp dos três | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 222 | termo comum | E-mail de cobrança ao Mercado Bom Preço, tom formal, dívida vencida em outubro | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 223 | valor por extenso | mil e quinhentos da academia e quatrocentos e cinquenta da padaria, as duas vencidas, corre atrás | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 224 | falta algo | manda por whatsapp a cobrança da instalação do mercado bom preço | Avisa: Mercado Bom Preço não tem WhatsApp de cobrança. Há e-mail: financeiro@bompreco.exemplo. Pode ser por lá? |
| 225 | voz | passa a régua em todo mundo que tá atrasado mas pelo amor de deus não manda pro santa clara nem pra filial do bom preço | Errou |
| 226 | abreviação | hosp 35d atraso -> lembrete | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 227 | termo comum | A Pão Quente prometeu e não cumpriu. Nova cobrança, por gentileza. | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 228 | erro de digitação | coborança por emial pra tdos q pasaram de 50 dias | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 229 | voz | tô no trânsito não consigo escrever cobra pra mim o mercado bom preço e a filial dele | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 230 | dúvida | cobra a padaria... por e-mail deve ser melhor | Avisa: Padaria Pão Quente não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0002. Pode ser por lá? |
| 231 | termo comum | Um lembretinho pro Hospital, vai | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 232 | valor por extenso | uns dois meses de atraso, dois mil setecentos e cinquenta, o mercado bom preço tem que ser cobrado de novo | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 233 | abreviação | cr-205, cr-206: cobrança | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 234 | voz | se der manda uma mensagem de atraso pra todos os clientes vencidos pelo email que fica registrado | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 235 | falta algo | cobra a mensalidade que vence dia 28 do santa clara, a cr-202 | Avisa: A CR-202 de Santa Clara ainda não está vencida: vence em 28/12/2026. |
| 236 | erro de digitação | filila bom preço corretvia 890 vencda, avisr e coborar | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
| 237 | termo comum | Mande a cobrança para a Padaria; o Hospital eu mesmo resolvo | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 238 | voz | queria que o pessoal com mais de vinte dias de atraso recebesse um aviso de cobrança menos o mercado bom preço que já tá no jurídico | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 239 | valor por extenso | quinze dias pra mais sem pagar, todos eles, lembrete por e-mail | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 240 | dúvida | chama aquele cliente do zap que sumiu e cobra ele | Pergunta de quem cobrar: o cliente, o número da conta ou todos os atrasados |
| 241 | termo comum | Academia, Filial do Bom Preço e Mercado Bom Preço: o trio está vencido, pode cobrar | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 242 | abreviação | cobr. td venc. >20d zap | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 243 | voz | a ana falou que a padaria respondeu que não lembrava da conta então reenvia a cobrança pra ela | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 244 | erro de digitação | mnadar e-mali cobrnado hosptial e mercdo bom preço, urgnete | Santa Clara, R$ 3.200,00, e-mail financeiro@santaclara.exemplo · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 245 | termo comum | Faça chegar ao Santa Clara, por WhatsApp, o aviso de que a mensalidade está atrasada | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 246 | falta algo | quero cobrar por e-mail a filial, aquela da corretiva | Avisa: Mercado Bom Preço Filial não tem e-mail de cobrança. Há WhatsApp: (62) 99111-0006. Pode ser por lá? |
| 247 | voz | vamos fazer uma limpa nesses atrasados cobra geral e deixa só a academia que eu vou lá pessoalmente | Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 · Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo · Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 · Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 |
| 248 | valor por extenso | quarenta dias, quem tiver mais do que isso de atraso, cobra | Mercado Bom Preço, R$ 2.750,00, e-mail financeiro@bompreco.exemplo |
| 249 | termo comum | Pão Quente e Hospital Santa Clara ainda não pagaram: solicitar regularização | Padaria Pão Quente, R$ 450,00, WhatsApp (62) 99111-0002 · Santa Clara, R$ 3.200,00, WhatsApp (62) 99111-0001 |
| 250 | abreviação | bom preço filial venc 05/12 cobrar | Mercado Bom Preço Filial, R$ 890,00, WhatsApp (62) 99111-0006 |
