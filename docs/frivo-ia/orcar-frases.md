# Orçamento pela conversa: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-orcar-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, serviços e preços são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha o cliente e o item, separa a capacidade do preço e diz de onde o preço veio.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Antes dos ajustes:** a primeira medição, com 66 frases, deu 15 certas. Corrigidas as regras, outras 24 frases foram escritas e medidas uma vez: 19 certas. Nas 5 erradas o preço ficou em branco ou o cliente não foi achado. Quatro foram corrigidas depois, e a tabela abaixo é a medição de agora.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 14 de 14 |
| abreviação | 14 de 14 |
| erro de digitação | 11 de 12 |
| termo comum | 13 de 13 |
| preço dito | 13 de 13 |
| parecidos | 9 de 9 |
| orçamento anterior | 5 de 5 |
| falta algo | 6 de 6 |
| não é pedido | 4 de 4 |
| Todas | 89 de 90 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | instalação de 3 splits de 12 mil na clínica do Dr. João, 5 metros de linha cada | Clínica do Dr. João · 3 x Instalação de split hi-wall 12.000 BTU/h, 5 m de linha: R$ 650 (cadastro) |
| 2 | voz | faz um orçamento pra padaria são joão de instalação de dois splits de doze mil | Padaria São João · 2 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) |
| 3 | voz | quero um orçamento para o restaurante sabor da terra higienização de quatro splits com prazo de dois dias | Restaurante Sabor da Terra · 4 x Higienização de split hi-wall: R$ 180 (cadastro) · prazo dois dias |
| 4 | voz | monta uma proposta pra escola horizonte instalação de um split de dezoito mil e desinstalação do split de doze mil que está lá | Escola Horizonte · 1 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) · 1 x Desinstalação de split hi-wall 12.000 BTU/h: R$ 250 (cadastro) |
| 5 | voz | orça pro bom preço a instalação de um cassete de trinta e seis mil | Bom Preço · 1 x Instalação de cassete 36.000 BTU/h: R$ 1200 (cadastro) |
| 6 | voz | preciso de um orçamento de carga de fluido refrigerante para a clínica sorriso feliz com garantia de noventa dias | Clínica Sorriso Feliz · 1 x Carga de fluido refrigerante: R$ 280 (cadastro) · garantia noventa dias |
| 7 | voz | prepara o orçamento do hospital santa clara na sede higienização de dez splits | Hospital Santa Clara · 10 x Higienização de split hi-wall: R$ 150 (tabela do cliente) |
| 8 | voz | o cliente da padaria são joão pediu a instalação de um ar condicionado de nove mil | Padaria São João · 1 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 9 | voz | instalar três aparelhos de ar condicionado de vinte e quatro mil no restaurante sabor da terra | Restaurante Sabor da Terra · 3 x Instalação de split hi-wall 24.000 BTU/h: R$ 950 (cadastro) |
| 10 | voz | faz um orçamento de venda de dois splits inverter de doze mil pro bom preço | Bom Preço · 2 x Split hi-wall inverter 12.000 BTU/h: R$ 2300 (cadastro) |
| 11 | abreviação | orçamento sta clara 2 inst split 12k | Hospital Santa Clara · 2 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) |
| 12 | abreviação | orc esc horizonte: 5 hig split | Escola Horizonte · 5 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 13 | abreviação | orçamento pad são joão, inst. split 9k + inst. split 18k | Padaria São João · 1 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) · 1 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) |
| 14 | abreviação | orç bom preço 1 k7 36.000 instalação | Bom Preço · 1 x Instalação de cassete 36.000 BTU/h: R$ 1200 (cadastro) |
| 15 | abreviação | instalação 2 split 12.000 btus clin dr joão 7m linha | Clínica do Dr. João · 2 x Instalação de split hi-wall 12.000 BTU/h, 7 m de linha: R$ 650 (cadastro) |
| 16 | abreviação | orçamento rest sabor da terra: inst 1 split 18000btu | Restaurante Sabor da Terra · 1 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) |
| 17 | abreviação | proposta esc horizonte 3x instalação split 9000 | Escola Horizonte · 3 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 18 | abreviação | orçamento bom preço, 4 hig. split hw | Bom Preço · 4 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 19 | abreviação | orçamento pad são joão inst split de 12 | Padaria São João · 1 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) |
| 20 | abreviação | orçamento sorriso feliz 2 instalação split de 24 | Clínica Sorriso Feliz · 2 x Instalação de split hi-wall 24.000 BTU/h: R$ 950 (cadastro) |
| 21 | erro de digitação | faz um orsamento pra padaria sao joao de instalasao de 2 split de 12 mil | Padaria São João · 2 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) |
| 22 | erro de digitação | orçamento pro sabor da tera, higienisação de 3 splits | Restaurante Sabor da Terra · 3 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 23 | erro de digitação | orcamento escola orizonte instalaçao de slpit 18 mil | Escola Horizonte · 1 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) |
| 24 | erro de digitação | faz um orçameto pro hospital santa clra: instalação de casete 36 mil | Hospital Santa Clara · 1 x Instalação de cassete 36.000 BTU/h: R$ 1200 (cadastro) |
| 25 | erro de digitação | orçamento bom presso carga de fluido refrijerante | Bom Preço · 1 x Carga de fluido refrigerante: R$ 280 (cadastro) |
| 26 | erro de digitação | monta orçamento clinica soriso feliz desistalação de split 12 mil | Clínica Sorriso Feliz · 1 x Desinstalação de split hi-wall 12.000 BTU/h: R$ 250 (cadastro) |
| 27 | erro de digitação | orçamento pra clinica do dr joao, instalacao de 2 splits d 9 mil | Clínica do Dr. João · 2 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 28 | erro de digitação | fas um orçamento pro restaurante sabor da terra, manutenção prevetiva de 6 splits | Restaurante Sabor da Terra · 6 x Manutenção preventiva de split hi-wall: R$ 140 (orçamento anterior) · prazo 4 dias úteis |
| 29 | termo comum | orçamento de carga de gás pra padaria são joão | Padaria São João · 1 x Carga de fluido refrigerante: R$ 280 (cadastro) |
| 30 | termo comum | orçamento de limpeza de 3 splits na escola horizonte | Escola Horizonte · 3 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 31 | termo comum | orçamento pra tirar um split de 12 mil na clínica sorriso feliz | Clínica Sorriso Feliz · 1 x Desinstalação de split hi-wall 12.000 BTU/h: R$ 250 (cadastro) |
| 32 | termo comum | orçamento pra colocar 2 ar condicionado de 12 mil no bom preço | Bom Preço · 2 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) |
| 33 | termo comum | orçamento de recarga de gás no restaurante sabor da terra | Restaurante Sabor da Terra · 1 x Carga de fluido refrigerante: R$ 280 (cadastro) |
| 34 | termo comum | orçamento pra lavar 4 ar condicionado da padaria são joão | Padaria São João · 4 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 35 | termo comum | orçamento de instalação de ar de 18 mil pra escola horizonte | Escola Horizonte · 1 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) |
| 36 | termo comum | orçamento de retirada de um split de 12 mil e instalação de outro de 24 mil no hospital santa clara | Hospital Santa Clara · 1 x Desinstalação de split hi-wall 12.000 BTU/h: R$ 250 (cadastro) · 1 x Instalação de split hi-wall 24.000 BTU/h: R$ 950 (cadastro) |
| 37 | termo comum | orçamento pro bom preço, montagem de um split de 9 mil | Bom Preço · 1 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 38 | preço dito | orçamento pra padaria são joão, instalação de split de 12 mil por 700 | Padaria São João · 1 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 700 (dito) |
| 39 | preço dito | orçamento pro bom preço de 4 higienizações a 160 reais cada | Bom Preço · 4 x Higienizações: R$ 160 (dito), item a escolher |
| 40 | preço dito | orçamento escola horizonte instalação de cassete 36 mil por mil e quinhentos | Escola Horizonte · 1 x Instalação de cassete 36.000 BTU/h: R$ 1500 (dito) |
| 41 | preço dito | orçamento sabor da terra, 2 splits de 18 mil instalação a R$ 850,00 | Restaurante Sabor da Terra · 2 x Instalação de split hi-wall 18.000 BTU/h: R$ 850 (dito) |
| 42 | preço dito | orçamento pro restaurante sabor da terra: pintura da casa de máquinas por 2 mil | Restaurante Sabor da Terra · 1 x Pintura da casa de máquinas: R$ 2000 (dito), fora do cadastro |
| 43 | preço dito | proposta pra clínica sorriso feliz, reforma da rede frigorígena por R$ 12 mil | Clínica Sorriso Feliz · 1 x Reforma da rede frigorígena: R$ 12000 (dito), fora do cadastro |
| 44 | preço dito | orçamento pra escola horizonte, instalação de split de 12 mil com valor de 12 mil reais | Escola Horizonte · 1 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 12000 (dito) |
| 45 | preço dito | orçamento pro bom preço de 6 suportes para condensadora a 55 | Bom Preço · 6 x Suporte para condensadora: R$ 55 (dito) |
| 46 | preço dito | instalação de um split de 12 mil na padaria são joão | Recusa o preço que a pessoa não disse |
| 47 | preço dito | orçamento pra padaria são joão, instalação de split de 9 mil, garantia de 90 dias | Recusa o preço que a pessoa não disse |
| 48 | parecidos | orçamento de instalação de split de 12 mil na clínica vida | Pergunta qual cliente: Clínica Vida Norte; Clínica Vida Sul |
| 49 | parecidos | faz um orçamento pro jardim das flores de 2 higienizações de split | Pergunta qual cliente: Condomínio Jardim das Flores; Residencial Jardim das Flores |
| 50 | parecidos | orçamento pro residencial jardim das flores, higienização de 2 splits | Residencial Jardim das Flores · 2 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 51 | parecidos | orçamento clínica vida sul higienização de split | Clínica Vida Sul · 1 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 52 | parecidos | orçamento de instalação de 2 splits na padaria são joão | Padaria São João · 2 x Instalação de splits: preço em branco, item a escolher |
| 53 | parecidos | orçamento de higienização pro bom preço | Bom Preço · 1 x Higienização: preço em branco, item a escolher |
| 54 | parecidos | orçamento pra escola horizonte, instalação de split de 30 mil | Escola Horizonte · 1 x Instalação de split de 30 mil: preço em branco, item a escolher |
| 55 | orçamento anterior | orçamento de manutenção preventiva de 8 splits na escola horizonte | Escola Horizonte · 8 x Manutenção preventiva de split hi-wall: R$ 140 (orçamento anterior) · prazo 4 dias úteis |
| 56 | orçamento anterior | orçamento pro bom preço de preventiva em 3 splits hi wall | Bom Preço · 3 x Manutenção preventiva de split hi-wall: R$ 140 (orçamento anterior) · prazo 4 dias úteis |
| 57 | orçamento anterior | orçamento pra escola horizonte, manutenção preventiva de split por 150, prazo de 1 dia | Escola Horizonte · 1 x Manutenção preventiva de split hi-wall: R$ 150 (dito) · prazo 1 dia |
| 58 | orçamento anterior | orçamento pra padaria são joão de troca do quadro elétrico | Padaria São João · 1 x Troca do quadro elétrico: R$ 900 (orçamento anterior), fora do cadastro · prazo 4 dias úteis |
| 59 | falta algo | orçamento de higienização de cassete pra escola horizonte | Escola Horizonte · 1 x Higienização de cassete: preço em branco |
| 60 | falta algo | orçamento pro bom preço de pintura da casa de máquinas | Bom Preço · 1 x Pintura da casa de máquinas: preço em branco, fora do cadastro |
| 61 | falta algo | orçamento de instalação de split de 12 mil pro mercado estrela azul | Avisa: Nenhum cliente ativo encontrado com "mercado estrela azul". |
| 62 | falta algo | orçamento pra academia corpo em forma de 2 higienizações de split | Avisa: Nenhum cliente ativo encontrado com "academia corpo em forma". |
| 63 | falta algo | orçamento sabor da terra instalação de split 12 mil e chaminé da churrasqueira | Restaurante Sabor da Terra · 1 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) · 1 x Chaminé da churrasqueira: preço em branco, fora do cadastro |
| 64 | voz | me faz um orçamento pro restaurante sabor da terra de instalação de cinco splits de nove mil | Restaurante Sabor da Terra · 5 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 65 | voz | a escola horizonte quer higienizar seis aparelhos split e instalar um de vinte e quatro mil | Escola Horizonte · 6 x Higienização de split hi-wall: R$ 180 (cadastro) · 1 x Instalação de split hi-wall 24.000 BTU/h: R$ 950 (cadastro) |
| 66 | voz | prepara uma proposta pro hospital santa clara no anexo instalação de dois splits de dezoito mil prazo de cinco dias úteis | Hospital Santa Clara · 2 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) · prazo cinco dias úteis |
| 67 | voz | gera um orçamento de três cargas de fluido refrigerante pro bom preço | Bom Preço · 3 x Carga de fluido refrigerante: R$ 280 (cadastro) |
| 68 | abreviação | orç clin sorriso feliz 3 inst split 9mil | Clínica Sorriso Feliz · 3 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 69 | abreviação | orçamento pad são joão 2 desinst split 12k | Padaria São João · 2 x Desinstalação de split hi-wall 12.000 BTU/h: R$ 250 (cadastro) |
| 70 | abreviação | orçamento esc horizonte manut prev 10 split | Escola Horizonte · 10 x Manutenção preventiva de split hi-wall: R$ 140 (orçamento anterior) · prazo 4 dias úteis |
| 71 | abreviação | orç hosp sta clara inst 2 cassete 36k | Hospital Santa Clara · 2 x Instalação de cassete 36.000 BTU/h: R$ 1200 (cadastro) |
| 72 | erro de digitação | orçamento padaria são jão instalação split 24 mil | Errou |
| 73 | erro de digitação | faz orçamento pra escola horisonte de igienização de 4 splits | Escola Horizonte · 4 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 74 | erro de digitação | orçamento bom preco instlação de 2 split 12000 | Bom Preço · 2 x Instalação de split hi-wall 12.000 BTU/h, 3 m de linha: R$ 650 (cadastro) |
| 75 | erro de digitação | cria orçamento clinica sorrizo feliz caraga de gás | Clínica Sorriso Feliz · 1 x Carga de fluido refrigerante: R$ 280 (cadastro) |
| 76 | termo comum | orçamento pra remover 2 ar de 12 mil do restaurante sabor da terra | Restaurante Sabor da Terra · 2 x Desinstalação de split hi-wall 12.000 BTU/h: R$ 250 (cadastro) |
| 77 | termo comum | orçamento pro bom preço, lavagem de 7 aparelhos de ar condicionado | Bom Preço · 7 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 78 | termo comum | orçamento pra padaria são joão, botar um ar condicionado de 18 mil | Padaria São João · 1 x Instalação de split hi-wall 18.000 BTU/h: R$ 800 (cadastro) |
| 79 | termo comum | orçamento de limpar 2 splits na clínica sorriso feliz | Clínica Sorriso Feliz · 2 x Higienização de split hi-wall: R$ 180 (cadastro) |
| 80 | preço dito | orçamento pro restaurante sabor da terra, 5 higienizações de split por 170 cada | Restaurante Sabor da Terra · 5 x Higienização de split hi-wall: R$ 170 (dito) |
| 81 | preço dito | orçamento padaria são joão instalação split 9 mil valor 620,50 | Padaria São João · 1 x Instalação de split hi-wall 9.000 BTU/h: R$ 620,5 (dito) |
| 82 | preço dito | orçamento pro bom preço, instalação de split de 24 mil com 8 metros de linha | Recusa o preço que a pessoa não disse |
| 83 | parecidos | orçamento condomínio jardim das flores 3 inst split 9k | Condomínio Jardim das Flores · 3 x Instalação de split hi-wall 9.000 BTU/h: R$ 600 (cadastro) |
| 84 | parecidos | proposta pra clínica vida de carga de gás | Pergunta qual cliente: Clínica Vida Norte; Clínica Vida Sul |
| 85 | orçamento anterior | orçamento pro restaurante sabor da terra de troca de quadro elétrico | Restaurante Sabor da Terra · 1 x Troca de quadro elétrico: R$ 900 (orçamento anterior), fora do cadastro · prazo 4 dias úteis |
| 86 | falta algo | orçamento pra padaria são joão, conserto da câmara fria | Padaria São João · 1 x Conserto da câmara fria: preço em branco, fora do cadastro |
| 87 | não é pedido | orçamento da escola horizonte já foi aprovado? | Nenhum cartão |
| 88 | não é pedido | quanto custa a instalação de um split de 12 mil? | Nenhum cartão |
| 89 | não é pedido | a instalação do split da padaria são joão já foi feita? | Nenhum cartão |
| 90 | não é pedido | quais clientes têm preventiva em janeiro? | Nenhum cartão |
