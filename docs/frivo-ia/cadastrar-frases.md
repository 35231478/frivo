# Cadastrar cliente, local e equipamento: as frases de teste

Gerado pelo teste `tests/unit/frivo-ia-cadastrar-frases-pg.test.ts`, contra o banco de teste. Clientes, documentos e endereços são fictícios.

**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, procura o cliente e o local, entende o tipo, a marca e a capacidade e, na dúvida, pergunta.

**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.

**Como o acerto foi medido:** em quatro levas de 50 frases, todas de quem não viu o código, cada uma medida antes de corrigir. A tabela seguinte mostra o resultado depois das correções.

| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |
| --- | --- | --- | --- |
| 1 | 50 | 10 | A regra que confere o pedido só conhecia os verbos de cadastrar. Agora vale o cliente novo e a anotação sem verbo, com tipo e marca, capacidade ou endereço. |
| 2 | 50 | 6 | O mesmo, e o tipo ou a marca com erro de digitação. |
| 3 | 50 | 39 | Abreviaturas (`hosp sta clara`, `evap.`, `p. teto`) e mais verbos. |
| 4 | 50 | 40 | `Rua 18 de Maio` era lida como período, `os equipamentos` como OS e `Pavilhão Histórico` como histórico. |

**Respostas corrigidas:** em 5 frases o que se esperava mudou, e não o código. Em 3 o tipo não está dito (`arzinho`, `de teto`, `embutido`), e o certo é perguntar. Em 1 o equipamento já estava cadastrado. Em 1 mudou só o texto da pergunta.

**O outro lado:** em 100 perguntas e pedidos que não são este cadastro, também de quem não viu o código, a regra deixa passar 12. Todos têm o verbo de cadastrar, registrar, criar ou colocar, como `cadastra um fornecedor novo`. Nesses, quem escolhe a ferramenta é a IA, e nada é gravado sem o Confirmar.

| Jeito de falar | Cartão certo |
| --- | --- |
| voz | 23 de 23 |
| abreviação | 24 de 24 |
| erro de digitação | 21 de 22 |
| termo comum | 23 de 23 |
| já existe | 60 de 60 |
| falta algo | 48 de 48 |
| Todas | 199 de 200 |

## Frase por frase

| # | Jeito | Frase | O que o chat prepara |
| --- | --- | --- | --- |
| 1 | voz | cadastra pra mim o restaurante tempero da vovó na rua das acácias número cento e vinte setor bueno goiânia e lá tem dois splits lg de doze mil btus no salão | Restaurante Tempero da Vovó (novo) · Restaurante Tempero da Vovó (novo) · 2 equipamentos |
| 2 | voz | anota aí um cliente que fechou agora clínica sorriso largo unidade centro um cassete daikin de trinta e seis mil na recepção | Clínica Sorriso Largo (novo) · Unidade Centro (novo) · 1 equipamento |
| 3 | voz | põe no sistema a farmácia boa saúde telefone sessenta e dois nove oito um um um dois zero três zero loja do shopping e tem um piso teto springer na área de venda | Farmácia Boa Saúde (novo) · Loja do Shopping (novo) · 1 equipamento |
| 4 | voz | a dona marlene souza pediu pra gente cuidar dos ar dela na avenida brasil quinhentos e dez em anápolis é um split gree na sala e um split midea no quarto | Marlene Souza (novo) · Marlene Souza (novo) · 2 equipamentos |
| 5 | voz | bota aí academia força total filial norte são três aparelhos piso teto carrier de sessenta mil na musculação | Academia Força Total (novo) · Filial Norte (novo) · 3 equipamentos |
| 6 | voz | hotel serra azul sede câmara fria elgin na cozinha e dois splits fujitsu no auditório faz o cadastro | Hotel Serra Azul (novo) · Sede (novo) · 3 equipamentos |
| 7 | abreviação | cad. pizzaria forno a lenha, r. 15 n 230, centro, aparecida de goiania GO, 2 splits samsung 18000 salão | Pizzaria Forno a Lenha (novo) · Pizzaria Forno a Lenha (novo) · 2 equipamentos |
| 8 | abreviação | cli novo: mendes advocacia, av. goiás 900, tel 62 3222-4010, 1 cassete lg 24k na s. reunião | Mendes Advocacia (novo) · Mendes Advocacia (novo) · 1 equipamento |
| 9 | abreviação | pet shop amigo fiel - matriz - split midea 9000 banho e tosa - zap 62 99111-2040 | Pet Shop Amigo Fiel (novo) · Matriz (novo) · 1 equipamento |
| 10 | abreviação | add p/ mim: buffet encanto, galpão, 4 pisos teto gree 60k | Buffet Encanto (novo) · Galpão (novo) · 4 equipamentos |
| 11 | abreviação | condomínio solar das palmeiras, bloco A, 2 split elgin 30k no sl de festas, cnpj 11.444.777/0001-61. cadastra pf | Condomínio Solar das Palmeiras (novo) · bloco A (novo) · 2 equipamentos |
| 12 | abreviação | gráfica veloz, sede, e-mail contato@graficaveloz.com.br, split inverter daikin 24mil btu sala de impressão. cadastrar hj | Gráfica Veloz (novo) · Sede (novo) · 1 equipamento |
| 13 | erro de digitação | cadastar a floricultura jardim secreto, rua dos ipes 45, bairo santa genoveva, tem um slpit samsung de 9000 no ateliê | Floricultura Jardim Secreto (novo) · Floricultura Jardim Secreto (novo) · 1 equipamento |
| 14 | erro de digitação | registar auto peças avenida nova, loja 1, slpit lg 12000 no blacao e um casete lg 24000 no escritorio | Auto Peças Avenida Nova (novo) · Loja 1 (novo) · 2 equipamentos |
| 15 | erro de digitação | cleinte novo papelaria arco iris, filal centro, tefelone 62 98222-3050, um splti gree | Papelaria Arco Iris (novo) · Filial Centro (novo) · 1 equipamento |
| 16 | erro de digitação | inlcui hamburgueria do zeca na avenda t-63 numero 1200 goiania, 2 splits midae no salao | Hamburgueria do Zeca (novo) · Hamburgueria do Zeca (novo) · 2 equipamentos |
| 17 | erro de digitação | fazre cadastor da marcenaria bom corte, galpao 2, piso tetto carrier 36000 na oficna | Marcenaria Bom Corte (novo) · Galpao 2 (novo) · 1 equipamento |
| 18 | erro de digitação | poe ai lavanderia agua clara, unidade bueno, emial lavanderia@aguaclara.com.br, ar de janla springer 10000 na passadoria | Lavanderia Agua Clara (novo) · Unidade Bueno (novo) · 1 equipamento |
| 19 | termo comum | O Studio Charme e Cia fica na Rua 9, 310, Setor Oeste. Tem um arzinho LG de 9 mil na sala de espera, registra pra gente. | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 20 | termo comum | Coloca a Sorveteria Polo Norte na nossa carteira: matriz, com uma geladeira industrial Elgin na produção e um ar de parede Samsung no atendimento. | Sorveteria Polo Norte (novo) · Matriz (novo) · 2 equipamentos |
| 21 | termo comum | Guarda aí: Consultório Dra. Lívia Prado, Rua C-140, 88, Jardim América, Goiânia. O aparelho é um split Fujitsu de 12 mil btus. | Consultório Dra. Lívia Prado (novo) · Consultório Dra. Lívia Prado (novo) · 1 equipamento |
| 22 | termo comum | Peguei a manutenção da Oficina Dois Irmãos. O galpão principal usa 2 máquinas piso teto Midea de 5 TR. | Oficina Dois Irmãos (novo) · Galpão Principal (novo) · 2 equipamentos |
| 23 | termo comum | Tem cliente chegando: Igreja Nova Esperança, templo central, 6 cassetes Gree de 48 mil na nave. | Igreja Nova Esperança (novo) · Templo Central (novo) · 6 equipamentos |
| 24 | já existe | Hospital Santa Clara ganhou um split Daikin 18000 na farmácia, põe lá | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 25 | já existe | padaria pão quente, câmara fria carrier na produção | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 26 | já existe | escola horizonte, anexo: 3 splits lg 24000 na biblioteca | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 3 equipamentos |
| 27 | já existe | registra no prédio principal da horizonte um cassete samsung na diretoria | Escola Horizonte (já cadastrado) · Prédio principal (já cadastrado) · 1 equipamento |
| 28 | já existe | Mercado Bom Preço Filial: piso teto elgin 60000 área de vendas | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 29 | já existe | santa clara abriu a unidade norte, av. perimetral 2000, goiânia, com 2 splits gree 12000 na recepção | Santa Clara (já cadastrado) · Unidade Norte (novo) · 2 equipamentos |
| 30 | já existe | mercado bom preço botou um split midea no escritório | Mercado Bom Preço (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 31 | já existe | cnpj 11.222.333/0001-81 santa clara, sede, cassete fujitsu 36000 na sala de reunião | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 32 | já existe | padaria pao quente vai ter loja 2 na rua 7, 55, centro, cadastra esse local | Padaria Pão Quente (já cadastrado) · Loja 2 (novo) · 0 equipamentos |
| 33 | já existe | escola horizonte ganhou quadra coberta como local novo, 2 piso teto carrier 60000 | Escola Horizonte (já cadastrado) · Quadra Coberta (novo) · 2 equipamentos |
| 34 | já existe | hospitl santa clara, sede, split lg 9000 no consultorio 3, serie HX-2210 | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 35 | já existe | No Pão Quente tem o split Elgin SN-4471 do atendimento e chegou agora um split LG de 12 mil no caixa | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 36 | já existe | anota um ar de janela springer na secretaria do prédio principal, escola horizonte | Escola Horizonte (já cadastrado) · Prédio principal (já cadastrado) · 1 equipamento |
| 37 | já existe | filial do mercado bom preço recebeu duas câmaras frias elgin no depósito | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 38 | já existe | bom preço filial, sede, cassete daikin mod FCQ48 na frente de caixa | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 39 | falta algo | cadastra a clínica bem viver, sede, um split de 12000 na recepção | Pergunta a marca do equipamento |
| 40 | falta algo | Padaria Pão Quente: mais um cassete 24 mil no salão | Pergunta a marca do equipamento |
| 41 | falta algo | restaurante mar aberto, rua 22 n 140, centro, 3 splits no salão | Pergunta a marca do equipamento |
| 42 | falta algo | escola horizonte anexo, piso teto 36000 no pátio coberto | Pergunta a marca do equipamento |
| 43 | falta algo | cliente novo sapataria passo certo com 2 splits lg 12000 | Pergunta o local do cliente (o nome ou o endereço) |
| 44 | falta algo | põe a ótica visão clara, tem um cassete samsung na sala de exame | Pergunta o local do cliente (o nome ou o endereço) |
| 45 | falta algo | Barbearia Navalha de Ouro, CPF 529.982.247-25, split Gree 9000 no salão | Pergunta o local do cliente (o nome ou o endereço) |
| 46 | falta algo | escola horizonte comprou um split midea 18000 pra sala 12 | Pergunta qual local: Anexo; Prédio principal |
| 47 | falta algo | coloca dois cassetes daikin na horizonte | Pergunta qual local: Anexo; Prédio principal |
| 48 | falta algo | cadastra a livraria página nova, rua 3, 77, setor sul, telefone 98333-1020 | Pergunta o telefone com o DDD |
| 49 | falta algo | confeitaria doce mel, matriz, fone 3241-5060, split elgin 12000 na vitrine | Pergunta o telefone com o DDD |
| 50 | falta algo | hospital santa clara tem endereço novo também, avenida independência 1500, com um split lg na triagem | Pergunta o nome do local novo |
| 51 | voz | então fechei contrato com a transportadora rota certa eles ficam na avenida anhanguera quatro mil e quinhentos setor campinas e no escritório tem um split samsung de dezoito mil btus | Transportadora Rota Certa (novo) · Transportadora Rota Certa (novo) · 1 equipamento |
| 52 | voz | são quatro splits gree de vinte e quatro mil na sala de aula da autoescola sinal verde unidade garavelo inclui isso no cadastro | Autoescola Sinal Verde (novo) · Unidade Garavelo (novo) · 4 equipamentos |
| 53 | voz | acabei de sair da casa do seu antônio ferreira rua dos pinhais trinta e dois em trindade ele tem um split elgin no quarto e um ar de janela springer na cozinha salva aí | Antônio Ferreira (novo) · Antônio Ferreira (novo) · 2 equipamentos |
| 54 | voz | você consegue incluir o laboratório exato matriz com duas câmaras frias elgin na coleta e um cassete carrier na espera | Laboratório Exato (novo) · Matriz (novo) · 3 equipamentos |
| 55 | voz | o telefone da creche pequeno sol é sessenta e dois nove nove dois dois dois três zero quatro zero ela fica na rua do bosque número seis vila nova e usa um split lg no berçário quero ela no sistema | Creche Pequeno Sol (novo) · Creche Pequeno Sol (novo) · 1 equipamento |
| 56 | abreviação | 3x split lg 9k (quartos) + 1x cassete lg 36k (lobby) - pousada recanto verde, sede. incluir pfv | Pousada Recanto Verde (novo) · Sede (novo) · 4 equipamentos |
| 57 | abreviação | contrato novo ok: imobiliária chave mestra / av 85 n 1010 / st marista / gyn / split daikin 12k atendim. | Imobiliária Chave Mestra (novo) · Imobiliária Chave Mestra (novo) · 1 equipamento |
| 58 | abreviação | dps inclui aí: studio pilates corpo leve, loja oeste, split midea 18k, resp. 62 98444-5060 | Studio Pilates Corpo Leve (novo) · Loja Oeste (novo) · 1 equipamento |
| 59 | abreviação | cnpj 12.345.678/0001-95 distribuidora sol nascente, cd aparecida, 2 piso-teto carrier 60k na doca | Distribuidora Sol Nascente (novo) · Cd Aparecida (novo) · 2 equipamentos |
| 60 | abreviação | p/ cadastro: casa de carnes boi gordo, r. 10, 415, pq. amazônia, gyn/go; câm. fria elgin estoque | Casa de Carnes Boi Gordo (novo) · Casa de Carnes Boi Gordo (novo) · 1 equipamento |
| 61 | abreviação | clínica veterinária patas, pç. da matriz 12, inhumas, e-mail adm@patas.vet.br, 2 splits gree 12k cirurgia | Clínica Veterinária Patas (novo) · Clínica Veterinária Patas (novo) · 2 equipamentos |
| 62 | erro de digitação | tme um cassete fujistu na recpção do hotel bela vista, bloco sul, pode gaurdar | Hotel Bela Vista (novo) · Bloco Sul (novo) · 1 equipamento |
| 63 | erro de digitação | noco cliente: padaria trigo dourado, loja matriz, camra fria elgin na produçao, 62 98555-6070 | Padaria Trigo Dourado (novo) · Loja Matriz (novo) · 1 equipamento |
| 64 | erro de digitação | fechamso com o colegio futuro brilhante, rau das mangueiras 700, senador canedo, 5 splist samsung 24000 nas salas | Colegio Futuro Brilhante (novo) · Colegio Futuro Brilhante (novo) · 5 equipamentos |
| 65 | erro de digitação | a borracharia pneu bom virou cleinte, fcia na avenida rio verde 333, tem um splti gree no escritroio | Borracharia Pneu Bom (novo) · Borracharia Pneu Bom (novo) · 1 equipamento |
| 66 | erro de digitação | mercearia sao jorge, filail leste, piso teot springer 30000 btsu, inclur no sitema | Mercearia Sao Jorge (novo) · Filial Leste (novo) · 1 equipamento |
| 67 | erro de digitação | esqeuci de lançar o cleinte rafael moura, cpf 111.444.777-35, unidade 2, split lg 9000 e um csasete lg 18000 | Rafael Moura (novo) · Unidade 2 (novo) · 2 equipamentos |
| 68 | termo comum | Quem cuida do ar do Cartório Primeiro Ofício agora somos nós. Fica na Rua 82, 150, Setor Central, Goiânia, e o ar central é um Carrier de 10 TR. | Cartório Primeiro Ofício (novo) · Cartório Primeiro Ofício (novo) · 1 equipamento |
| 69 | termo comum | Restaurante Fogão Mineiro, Loja Norte: uma geladeira de cozinha Elgin e dois ares-condicionados de teto LG de 36 mil no salão. | Pergunta o tipo do equipamento (ares-condicionados de teto, salão): split, cassete, piso-teto ou outro |
| 70 | termo comum | Tem 2 condensadoras Daikin no telhado da Editora Letra Viva, sede. Deixa isso salvo. | Editora Letra Viva (novo) · Sede (novo) · 2 equipamentos |
| 71 | termo comum | Preciso do Teatro Luz e Cena no sistema com o endereço Praça Cívica, 20, Goiânia, GO, CEP 74003-010 e o e-mail producao@luzecena.com.br. | Teatro Luz e Cena (novo) · Teatro Luz e Cena (novo) · 0 equipamentos |
| 72 | termo comum | Carlos Alberto Nunes, sítio Boa Vista: freezer grande Elgin na varanda e aparelho de parede Midea de 9 mil na suíte. | Carlos Alberto Nunes (novo) · sítio Boa Vista (novo) · 2 equipamentos |
| 73 | termo comum | O pessoal do Coworking Ponto Comum, Torre B, trabalha com 4 ares embutidos LG de 18 mil; bota na lista de clientes. | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 74 | já existe | Esqueci de lançar: tem um split Gree 12000 no CTI do Santa Clara | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 75 | já existe | Na Escola Horizonte, Prédio principal, instalamos 2 cassetes LG de 36 mil no auditório. Deixa salvo. | Escola Horizonte (já cadastrado) · Prédio principal (já cadastrado) · 2 equipamentos |
| 76 | já existe | daikin 24000, cassete, sala dos professores, anexo, escola horizonte | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 1 equipamento |
| 77 | já existe | Instalei hoje um split Samsung série SMG90871 no escritório da Padaria Pão Quente | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 78 | já existe | mercado bom preço - sede - 2x câmara fria elgin - açougue | Mercado Bom Preço (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 79 | já existe | O Bom Preço Filial comprou um split inverter LG modelo S4-Q12 pro RH | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 80 | já existe | A Horizonte vai inaugurar o Bloco C na Rua 50, 18, Setor Sul. Já deixa esse local criado. | Escola Horizonte (já cadastrado) · Bloco C (novo) · 0 equipamentos |
| 81 | já existe | hosp. santa clara: 1 piso teto midea 48k no refeitório | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 82 | já existe | novo local do mercado bom preço: depósito, av. das indústrias 3000, com um split springer no escritório | Mercado Bom Preço (já cadastrado) · Depósito (novo) · 1 equipamento |
| 83 | já existe | o pao quente vai ter mais um local, quiosque do parque, split gree 9000, pode criar | Padaria Pão Quente (já cadastrado) · Quiosque do Parque (novo) · 1 equipamento |
| 84 | já existe | esocla horizonte, anxo, slpit elgin 18000 na cantina | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 1 equipamento |
| 85 | já existe | o cliente do cnpj 11.222.333/0001-81, hospital santa clara, pôs um cassete carrier no centro cirúrgico e um split carrier na copa | Santa Clara (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 86 | já existe | Ar de janela Springer no estoque do Mercado Bom Preço Filial, salva por favor | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 87 | já existe | santa clara - local novo anexo B - 3 splits fujitsu 12000 - enfermaria | Santa Clara (já cadastrado) · anexo B (novo) · 3 equipamentos |
| 88 | já existe | dois splits midea no almoxarifado da padaria pão quente e um cassete midea na cozinha | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 3 equipamentos |
| 89 | falta algo | Fechei com a Clínica Olhar Atento, Rua 1, 99, Centro. Eles têm um piso teto de 48 mil na espera. | Pergunta a marca do equipamento |
| 90 | falta algo | 2 cassetes 36000 no laboratório da horizonte, prédio principal | Pergunta a marca do equipamento |
| 91 | falta algo | mercado bom preço, split 9000 no cpd | Pergunta a marca do equipamento |
| 92 | falta algo | móveis casa bonita, matriz, split lg 12000 no showroom e um piso teto 60000 no depósito | Pergunta a marca do equipamento (piso teto, depósito) |
| 93 | falta algo | Danceteria Lua Cheia entrou como cliente, são 4 pisos teto Carrier na pista | Pergunta o local do cliente (o nome ou o endereço) |
| 94 | falta algo | split daikin 18000 e cassete daikin 24000, cliente novo, agência mil ideias | Pergunta o local do cliente (o nome ou o endereço) |
| 95 | falta algo | o rodrigo teles comprou um split gree de 12 mil com a gente, salva ele | Pergunta o local do cliente (o nome ou o endereço) |
| 96 | falta algo | tem um split samsung novo na coordenação da escola horizonte, lança aí | Pergunta qual local: Anexo; Prédio principal |
| 97 | falta algo | Escola Horizonte: ar de janela Springer na cozinha, série AJ-3321 | Pergunta qual local: Anexo; Prédio principal |
| 98 | falta algo | Casa de Festas Alegria, Avenida Central, 640, contato 99666-7080. Dá pra salvar? | Pergunta o telefone com o DDD |
| 99 | falta algo | posto estrela da manhã, loja de conveniência, split elgin 30000, zap 98777-1212 | Pergunta o telefone com o DDD |
| 100 | falta algo | mercado bom preço abriu outro ponto na rua das palmeiras 250, cria aí | Pergunta o nome do local novo |
| 101 | voz | tô aqui na funilaria do baiano avenida consolação dois mil e trezentos cidade jardim já cria a ficha deles tem um split carrier de vinte e dois mil btus na cabine de pintura | Funilaria do Baiano (novo) · Funilaria do Baiano (novo) · 1 equipamento |
| 102 | voz | monta a ficha do instituto renascer polo leste com cinco splits springer nos dormitórios e uma geladeira elgin na enfermaria | Instituto Renascer (novo) · Polo Leste (novo) · 6 equipamentos |
| 103 | voz | o síndico do edifício monte azul me passou agora torre norte tem dois chillers carrier de cinquenta tr na cobertura joga no sistema | Edifício Monte Azul (novo) · Torre Norte (novo) · 2 equipamentos |
| 104 | voz | cliente novo é a padaria pão quentinho não confundir com a pão quente fica na rua das hortênsias dezoito e tem uma câmara fria elgin no fundo | Padaria Pão Quentinho (novo) · Padaria Pão Quentinho (novo) · 1 equipamento |
| 105 | voz | lança pra mim beatriz camargo telefone sessenta e dois nove oito oito oito oito quatro um quatro dois endereço alameda dos buritis número noventa tem um split fujitsu na varanda | Beatriz Camargo (novo) · Beatriz Camargo (novo) · 1 equipamento |
| 106 | voz | deixa eu te passar um novo a cervejaria barril velho o local é fábrica tem uma condensadora daikin de vinte tr na adega e um freezer elgin no bar | Cervejaria Barril Velho (novo) · Fábrica (novo) · 2 equipamentos |
| 107 | abreviação | Cliente: ótica lumiar | Local: quiosque 4 | Equip: 1 cassete samsung 18k | Amb: vitrine | Ótica Lumiar (novo) · Quiosque 4 (novo) · 1 equipamento |
| 108 | abreviação | fwd: kartódromo veloz, rod. go-060, 3100, gyn-go, 3 evap. gree 24k nos boxes | Kartódromo Veloz (novo) · Kartódromo Veloz (novo) · 3 equipamentos |
| 109 | abreviação | nv cli, escola horizonte azul (outra, ñ é a horizonte), un. infantil, 2 split lg 12k berçário | Escola Horizonte Azul (novo) · Unidade Infantil (novo) · 2 equipamentos |
| 110 | abreviação | LG 9k + LG 12k, ambos split, casa do dr. fábio rezende, r. t-30 n 55, st bueno | Fábio Rezende (novo) · Fábio Rezende (novo) · 2 equipamentos |
| 111 | abreviação | spa flor de lótus; matriz; vrf daikin 16 hp; tel 62 3277-9090; mail ola@spaflordelotus.com.br | Spa Flor de Lótus (novo) · Matriz (novo) · 1 equipamento |
| 112 | abreviação | tipografia real, cnpj 98.765.432/0001-98, r. sta luzia 640, cep 74550-020, 1 p. teto midea 36k expedição | Tipografia Real (novo) · Tipografia Real (novo) · 1 equipamento |
| 113 | erro de digitação | crai a fihca do mercado bom precinho, cliente nvoo, sede, freezr elgin no corredro | Mercado Bom Precinho (novo) · Sede (novo) · 1 equipamento |
| 114 | erro de digitação | joag no sistmea: aciaria ferro forte, planta 2, fancoli carrier 15 tr na sala de controel | Aciaria Ferro Forte (novo) · Planta 2 (novo) · 1 equipamento |
| 115 | erro de digitação | chegou clente pelo instagran, brecho da lu, rua do comercio 18, pirenopolis, split mida 9000 no provadro | Brecho da Lu (novo) · Brecho da Lu (novo) · 1 equipamento |
| 116 | erro de digitação | lnaça ai sindicato dos ferroviarios, subsede norte, 3 csstes fujitsu 48000 no plenraio, sindicato@ferroviarios.org.br | Sindicato dos Ferroviarios (novo) · Subsede Norte (novo) · 3 equipamentos |
| 117 | erro de digitação | hospital santa clarice, clinete novo, ala pediatrica, 2 splti daikn 12000 nos leitso | Hospital Santa Clarice (novo) · Ala Pediatrica (novo) · 2 equipamentos |
| 118 | termo comum | Assumimos a geladeira do Açougue Boi na Brasa: é Elgin, fica na loja da Vila Mariana. | Açougue Boi na Brasa (novo) · loja da Vila Mariana (novo) · 1 equipamento |
| 119 | termo comum | Indicação da minha cunhada, Salão Madeixas, Travessa do Sol, 14, Campinas, SP. O ar de parede dela é LG, 9 mil btus, na área de lavatório. | Salão Madeixas (novo) · Salão Madeixas (novo) · 1 equipamento |
| 120 | termo comum | O Jonas Pimentel quer que a gente cuide de um portátil Springer na chácara Santa Rita. | Jonas Pimentel (novo) · chácara Santa Rita (novo) · 1 equipamento |
| 121 | termo comum | Santa Clara Veículos é concessionária, nada a ver com o hospital. Cliente novo, Pátio Central, com dois splits Samsung no showroom. | Santa Clara Veículos (novo) · Pátio Central (novo) · 2 equipamentos |
| 122 | termo comum | Nosso mais novo contrato: Peixaria Maré Alta, Box 12, câmara fria Carrier na salga e geladeira Elgin no balcão. | Peixaria Maré Alta (novo) · Box 12 (novo) · 2 equipamentos |
| 123 | termo comum | Ginásio Pedra Branca, Avenida do Contorno, 5000, Ceres, GO. Quem refresca o vestiário é um ar de janela Gree. | Ginásio Pedra Branca (novo) · Ginásio Pedra Branca (novo) · 1 equipamento |
| 124 | já existe | Chegou o split Midea do santa clara, vai pra lavanderia, série MD-7782. Lança lá. | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 125 | já existe | achei aqui na pão quente, além do split Elgin SN-4471 do atendimento, um freezer Elgin na confeitaria que não tava na ficha | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 126 | já existe | Cliente: Escola Horizonte | Local: Anexo | Equip: 2 split Carrier 30k | Amb: refeitório | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 2 equipamentos |
| 127 | já existe | na horizonte entraram quatro splits fujitsu de dezoito mil no segundo andar do prédio principal | Escola Horizonte (já cadastrado) · Prédio principal (já cadastrado) · 4 equipamentos |
| 128 | já existe | bom preço filial: vrf samsung 20 hp, casa de máquinas | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 129 | já existe | mercado bom preço recebe hoje o chiller carrier de 30 tr, joga na sede, subsolo | Mercado Bom Preço (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 130 | já existe | o hospital santa clara passa a ter o centro de diagnóstico, alameda das rosas 410, setor oeste. acrescenta esse local | Santa Clara (já cadastrado) · Centro de Diagnóstico (novo) · 0 equipamentos |
| 131 | já existe | pra padaria pão quente: fábrica de massas é o local novo deles, com cassete lg na expedição e 2 splits lg no escritório | Padaria Pão Quente (já cadastrado) · Fábrica de Massas (novo) · 3 equipamentos |
| 132 | já existe | hosp sta clara, 3 portáteis springer p/ enfermaria | Santa Clara (já cadastrado) · Sede (já cadastrado) · 3 equipamentos |
| 133 | já existe | mercdao bom preco filial, cmaara fria elgin na doca | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 134 | já existe | A Horizonte alugou a Casa de Cultura, Praça das Artes, 3. Vira local deles, com um split Gree no palco. | Escola Horizonte (já cadastrado) · Casa de Cultura (novo) · 1 equipamento |
| 135 | já existe | quem ficou com o fancoil daikin foi o mercado bom preço, tá no mezanino, atualiza a ficha | Mercado Bom Preço (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 136 | já existe | santa clara: evaporadora carrier na sala de raio x e condensadora carrier na laje | Santa Clara (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 137 | já existe | pão quente, sede, sn SPX-0098, split samsung 12000, caixa | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 138 | já existe | escola horizonte anexo ganhou ar de parede elgin 12 mil na coordenação | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 1 equipamento |
| 139 | falta algo | Cliente novo Cafeteria Grão Nobre, Rua do Café, 21, um ar Samsung 12000 no balcão | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 140 | falta algo | hospital santa clara, aparelho lg de 18 mil na sala de gesso | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 141 | falta algo | tem 3 ar-condicionado gree no anexo da escola horizonte, sala de música | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 142 | falta algo | Cliente: Estofaria Nobre | Local: oficina | Equip: split LG 12k e janela 7500 | Pergunta a marca do equipamento (janela) |
| 143 | falta algo | santa clara, freezer novo no banco de sangue | Pergunta a marca do equipamento |
| 144 | falta algo | lança pro bom preço filial dois cassetes de quarenta e oito mil no hortifruti | Pergunta a marca do equipamento |
| 145 | falta algo | a tapeçaria oriental passou a ser atendida por nós, usa um vrf lg de 12 hp | Pergunta o local do cliente (o nome ou o endereço) |
| 146 | falta algo | Davi Moreira Lopes, 62 99321-4567, portátil Midea, já pode criar a ficha | Pergunta o local do cliente (o nome ou o endereço) |
| 147 | falta algo | câmara fria carrier pra cozinha da horizonte, acabou de chegar | Pergunta qual local: Anexo; Prédio principal |
| 148 | falta algo | 3 splits springer 12k, bibliot., esc. horizonte | Pergunta qual local: Anexo; Prédio principal |
| 149 | falta algo | Floresta Jogos, loja 7, cassete Elgin 24000, whats 99812-3400 | Pergunta o telefone com o DDD |
| 150 | falta algo | pão quente agora também tá na alameda dos ipês 900, tem split midea lá, cria pra mim | Pergunta o nome do local novo |
| 151 | voz | adiciona a malharia fio de ouro no setor industrial rua dezoito de maio duzentos e cinco lá na costura ficam três pisos teto elgin de trinta e seis mil | Malharia Fio de Ouro (novo) · Malharia Fio de Ouro (novo) · 3 equipamentos |
| 152 | voz | grava pra mim que a gente ganhou a conta do aeroclube planalto hangar sul com dois cassetes midea na sala de embarque e um freezer elgin na lanchonete | Aeroclube Planalto (novo) · Hangar Sul (novo) · 3 equipamentos |
| 153 | voz | eu queria abrir cadastro pra cecília barreto ela mora na rua das magnólias sessenta e oito no jardim goiás o split dela é um samsung de nove mil e fica no closet | Cecília Barreto (novo) · Cecília Barreto (novo) · 1 equipamento |
| 154 | voz | o nome é churrascaria boi de ouro o local é unidade da praça os equipamentos são dois splits daikin de trinta mil na área das mesas e uma câmara fria elgin no açougue | Churrascaria Boi de Ouro (novo) · Unidade da Praça (novo) · 3 equipamentos |
| 155 | voz | pode preencher aí escola novo horizonte não é aquela horizonte que já tem é outra cliente nova a unidade se chama campus sul e tem um chiller carrier de oitenta tr na central | Escola Novo Horizonte (novo) · Campus Sul (novo) · 1 equipamento |
| 156 | voz | passa pro sistema a funerária paz eterna telefone seis dois três dois um um quatro zero cinco zero avenida dos cravos mil e vinte com ar de janela gree na capela | Funerária Paz Eterna (novo) · Funerária Paz Eterna (novo) · 1 equipamento |
| 157 | abreviação | 1) livraria saber mais 2) loja terminal 3) split fujitsu 18k setor infantil | Livraria Saber Mais (novo) · Loja Terminal (novo) · 1 equipamento |
| 158 | abreviação | Recepção: split LG 9k / Copa: split LG 9k / Diretoria: cassete LG 24k >> contabilidade exata, matriz, cli novo | Contabilidade Exata (novo) · Matriz (novo) · 3 equipamentos |
| 159 | abreviação | end.: r. 233, 410, set. universitário, gyn / quem: protética sorriso novo / eq.: 2 split hi wall gree 12k | Protética Sorriso Novo (novo) · Protética Sorriso Novo (novo) · 2 equipamentos |
| 160 | abreviação | novo ctt: santa clara pneus (ñ é o hospital), barracão 1, piso teto springer 48k, área de montagem | Santa Clara Pneus (novo) · Barracão 1 (novo) · 1 equipamento |
| 161 | abreviação | sr. osmar vilela, cpf 390.533.447-05, faz. água limpa, 1 janela springer 7500 qto casal | Osmar Vilela (novo) · Fazenda Água Limpa (novo) · 1 equipamento |
| 162 | abreviação | hostel mochila, pç. tamandaré 77, gyn, cep 74120-060, cel 62 99450-1188, 1 cond. daikin 10 tr + 4 evap. daikin | Hostel Mochila (novo) · Hostel Mochila (novo) · 5 equipamentos |
| 163 | erro de digitação | adciona ai sacolao verde vale, rua manga 12, bairo cidade verde, geldaeira elgin na frnete | Sacolao Verde Vale (novo) · Sacolao Verde Vale (novo) · 1 equipamento |
| 164 | erro de digitação | incere no sitema a estamparia cor viva, barracao norte, 2 slits carrier 22000 na sala de estanpa | Estamparia Cor Viva (novo) · Barracao Norte (novo) · 2 equipamentos |
| 165 | erro de digitação | atacadao bom preco, e cleinte nvo nao e o mercado bom preco, deposito leste, camara fira elgin nas bebdias | Atacadao Bom Preco (novo) · Deposito Leste (novo) · 1 equipamento |
| 166 | erro de digitação | gaurda ai moto clube asas do asfalto, sede socail, potratil midea no bra | Errou |
| 167 | erro de digitação | novo clitne ortopedia passos, avenda das naçoes 870, goiaina, 3 spilts lg 12000 consultroios, ortopedia@passos.med.br | Ortopedia Passos (novo) · Ortopedia Passos (novo) · 3 equipamentos |
| 168 | termo comum | Agora atendemos também o Circo Estrela Azul. O ar de parede do camarim é Springer e a geladeira da bilheteria é Elgin; tudo no Galpão de Inverno. | Circo Estrela Azul (novo) · Galpão de Inverno (novo) · 2 equipamentos |
| 169 | termo comum | A Vinícola Serra Fria nos deu a climatização da Adega Velha: VRF Fujitsu com 40 HP. | Vinícola Serra Fria (novo) · Adega Velha (novo) · 1 equipamento |
| 170 | termo comum | Minha vizinha, Tereza Quintana, mora na Rua do Ouro, 201, Pirenópolis, GO, e comprou um ar portátil Elgin pro escritório. Vira cliente hoje. | Tereza Quintana (novo) · Tereza Quintana (novo) · 1 equipamento |
| 171 | termo comum | Serviço fechado com a Fábrica de Gelo Iceberg, Planta Anápolis, dois chillers Daikin de 100 TR na casa de bombas. | Fábrica de Gelo Iceberg (novo) · Planta Anápolis (novo) · 2 equipamentos |
| 172 | termo comum | Padaria Pão da Hora, que é outra padaria e acabou de fechar com a gente: Rua Treze, 45, Vila Rosa, com um aparelho de parede LG de 12 mil na copa. | Padaria Pão da Hora (novo) · Padaria Pão da Hora (novo) · 1 equipamento |
| 173 | termo comum | Museu do Cerrado, Pavilhão Histórico. Ar central Carrier, 60 TR, e três fancoils Carrier na galeria. Esse é novo na carteira. | Museu do Cerrado (novo) · Pavilhão Histórico (novo) · 4 equipamentos |
| 174 | já existe | Farmácia: split Midea 9k / Almoxarifado: split Midea 12k >> hospital santa clara | Santa Clara (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 175 | já existe | faltou na relação do prédio principal da escola horizonte o piso teto gree da quadra e o split gree do laboratório | Escola Horizonte (já cadastrado) · Prédio principal (já cadastrado) · 2 equipamentos |
| 176 | já existe | Depois da reforma, a Padaria Pão Quente ficou com dois cassetes Daikin na área do café, adiciona. | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 177 | já existe | 1) mercado bom preço filial 2) sede 3) condensadora elgin 5 tr, laje | Mercado Bom Preço Filial (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 178 | já existe | adiciona pro pão quente um local chamado cozinha central, rua 401, 12, jardim novo mundo | Padaria Pão Quente (já cadastrado) · Cozinha Central (novo) · 0 equipamentos |
| 179 | já existe | ar portátil springer pra sala do gerente do mercado bom preço, grava aí, série PT-5519 | Mercado Bom Preço (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 180 | já existe | eq.: cassete lg 48k / amb.: auditório / local: anexo / cli.: esc. horizonte | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 1 equipamento |
| 181 | já existe | o santa clara ganhou de doação três freezers elgin pro laboratório | Santa Clara (já cadastrado) · Sede (já cadastrado) · 3 equipamentos |
| 182 | já existe | o santa clara vai separar o ambulatório como local próprio, rua t-27, 610, e nele tem dois splits fujitsu de nove mil na triagem | Santa Clara (já cadastrado) · Ambulatório (novo) · 2 equipamentos |
| 183 | já existe | padraia pao qunte, spilt lg 18000 na vitirne, serei LG-30417 | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 184 | já existe | Aproveitei a visita e conferi a Escola Horizonte, Anexo: além do que já existe, agora tem um chiller Carrier de 20 TR no pátio. | Escola Horizonte (já cadastrado) · Anexo (já cadastrado) · 1 equipamento |
| 185 | já existe | mercado bom preco, sede, 6 evap. samsung 12k, setor de frios | Mercado Bom Preço (já cadastrado) · Sede (já cadastrado) · 6 equipamentos |
| 186 | já existe | bom preço filial cresceu e tem um galpão de entregas como segundo local, piso teto midea de trinta e seis mil na doca | Mercado Bom Preço Filial (já cadastrado) · Galpão de Entregas (novo) · 1 equipamento |
| 187 | já existe | Ficha da padaria pão quente incompleta: o split Elgin SN-4471 tá lá, faltam dois splits Gree 9000 no estoque. Completa pra mim. | Padaria Pão Quente (já cadastrado) · Sede (já cadastrado) · 2 equipamentos |
| 188 | já existe | 11.222.333/0001-81, Santa Clara: fancoil Carrier na hemodiálise | Santa Clara (já cadastrado) · Sede (já cadastrado) · 1 equipamento |
| 189 | falta algo | Consultoria Norte Sul, Rua 90, 300, Setor Sul: máquina Daikin de 24 mil na sala de reunião. Cliente novo. | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 190 | falta algo | grava na padaria pão quente um ar de teto samsung de trinta mil no salão | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 191 | falta algo | bom preço filial: 2 ar embutido lg 36k, corredor central | Pergunta o tipo do equipamento: split, cassete, piso-teto ou outro |
| 192 | falta algo | adiciona a clínica de olhos íris, sede, vrf de 18 hp no terraço | Pergunta a marca do equipamento |
| 193 | falta algo | Copa: split 9k / Sala 2: split 12k >> escola horizonte, anexo | Pergunta a marca do equipamento (split, Copa) |
| 194 | falta algo | hospital santa clara, cassete carrier no hall e portátil no arquivo | Pergunta a marca do equipamento (portátil, arquivo) |
| 195 | falta algo | Conquistei a Doceria Flor de Açúcar. Câmara fria Elgin na confeitaria. | Pergunta o local do cliente (o nome ou o endereço) |
| 196 | falta algo | quem: heitor salgado (novo) / mail: heitor@salgado.com.br / eq.: split hi wall samsung 18k | Pergunta o local do cliente (o nome ou o endereço) |
| 197 | falta algo | dois ar de janela gree na portaria da horizonte, grava lá | Pergunta qual local: Anexo; Prédio principal |
| 198 | falta algo | eq.: chiller daikin 30 tr / cli.: escola horizonte / amb.: cobertura | Pergunta qual local: Anexo; Prédio principal |
| 199 | falta algo | Estacionamento Vaga Certa, Rua 5, 1200, Setor Central, tel. 3087-4411, ar de janela Springer na guarita | Pergunta o telefone com o DDD |
| 200 | falta algo | santa clara fechou aluguel na avenida mutirão 2255, setor bueno, adiciona com dois splits daikin na recepção | Pergunta o nome do local novo |
