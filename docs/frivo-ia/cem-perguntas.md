# As cem perguntas do dia a dia

Gerado pelo teste `tests/unit/frivo-ia-cem-perguntas-pg.test.ts` (modelo simulado, banco de teste, dados fictícios).

- **93** respondidas por ferramenta; **7** ainda sem ferramenta (a lista está no fim).
- Em **56**, o link da resposta foi aberto com a função da própria tela, e a quantidade e o total bateram no centavo. Nas outras, o link abre o registro (a OS, o cliente, o equipamento) e o texto foi conferido à mão contra a semente.
- O modelo simulado prova o número, o link e o limite do perfil. Não prova que o modelo de verdade escolhe a mesma ferramenta: isso é a prova com `PROVA_MODELO_REAL=1`.

| | Quem | Pergunta | Ferramenta | Tela do mesmo número | Conferido |
|---|---|---|---|---|---|
| D01 | dono | quanto entra esta semana | `contas_receber` | Contas a receber | 2; R$ 2.180,00 |
| D02 | dono | quem está devendo | `contas_receber` | Contas a receber | 4; R$ 7.400,00; Hospital Santa Clara; R$ 4.200,00; Bom Preço; R$ 2.750,00; Padaria São João; R$ 450,00 |
| D03 | dono | quanto deu de lucro a obra do bloco B | `resultado_obra` | Obra e Margem | OBR-001; R$ 11.049,50; R$ 24.000,00; R$ 12.950,50; R$ 48.000,00 |
| D04 | dono | quando foi a última limpeza do chiller do hospital | `historico_equipamento` | Equipamento | OS-115; 22/09/2026 |
| D05 | dono | que peça falta para amanhã | `material_visitas` | Separação | Filtro G4 60x60; precisa de 6 un, há 2 un; Correia A-42; precisa de 1 un, há 0 un |
| D06 | dono | quanto tem no banco hoje | `saldo_bancos` | Contas financeiras | Inter PJ; R$ 11.420,00; Itaú movimento; R$ 5.000,00; R$ 16.420,00 |
| D07 | dono | quanto a empresa lucrou em novembro | `resultado_mes` | DRE | Novembro de 2026; por competência; R$ 27.200,00; R$ 14.699,50 |
| D08 | dono | quanto a gente gastou em novembro | `gastos_categoria` | Análise por categoria | R$ 12.950,50; Peças e materiais |
| D09 | dono | quanto gastou de combustível este mês | `gastos_categoria` | Análise por categoria | Combustível; R$ 380,00 |
| D10 | dono | quanto a empresa recebeu em novembro | `baixas_periodo` | Recebimentos e pagamentos | 2; R$ 24.450,00 |
| D11 | dono | quem são os clientes que mais compram | `vendas` | Vendas por cliente | 10; R$ 41.430,00; Hospital Santa Clara; R$ 32.200,00 |
| D12 | dono | quem vendeu mais este mês | `vendas` | Vendas por vendedor | Vera Lopes; R$ 3.400,00 |
| D13 | dono | quantos orçamentos estão esperando resposta do cliente | `orcamentos_aguardando` | Orçamentos | ORC-201; R$ 1.850,00; ORC-207; R$ 2.600,00 |
| D14 | dono | quanto foi aprovado de orçamento este mês | `situacao_orcamentos` | Situação dos orçamentos | 2; R$ 4.800,00; ORC-202; ORC-206 |
| D15 | dono | tem contrato vencendo | `contratos_lista` | Contratos | 2; CT-001; 31/12/2026; CT-003; R$ 5.950,00 |
| D16 | dono | quanto os contratos dão por mês | `contratos_lista` | Contratos | CT-001; CT-002; CT-003; R$ 8.010,00 |
| D17 | dono | qual contrato já venceu e ninguém renovou | `contratos_lista` | Contratos | 1; CT-005; R$ 860,00 |
| D18 | dono | quantas OS atrasadas tem | `listar_os` | Ordens de serviço | 2; OS-104; OS-108 |
| D19 | dono | o que já foi feito e não foi faturado | `a_faturar` | OS a faturar | 1; OS-107; R$ 1.850,00 |
| D20 | dono | qual obra dá mais lucro | `margem` | Margem | OBR-001; R$ 11.049,50 |
| D21 | dono | qual contrato dá menos margem | `margem` | Margem | CT-002; margem 75%; R$ 900,00; CT-001; margem 90%; R$ 2.880,00 |
| D22 | dono | quem da equipe está na rua hoje | `equipe_hoje` | Calendário | Rafael Lima |
| D23 | dono | quem está rendendo mais este mês | `desempenho_equipe` | Desempenho | Ana Costa · 1º lugar; R$ 300,00; Rafaela Souza; Rafael Lima |
| D24 | dono | quanto entra e quanto sai em dezembro | `fluxo_mes` | Fluxo de caixa | R$ 6.180,00; R$ 6.520,00 |
| F01 | financeiro | o que vence hoje pra pagar | `contas_pagar` | Contas a pagar | 1; R$ 640,00; Enel Energia |
| F02 | financeiro | quais contas a pagar estão vencidas | `contas_pagar` | Contas a pagar | Refrigeração Polar Peças; R$ 1.250,00; Frigelar; R$ 1.300,00 |
| F03 | financeiro | quanto tenho que pagar esta semana | `contas_pagar` | Contas a pagar | Enel Energia; R$ 640,00; R$ 4.500,00 |
| F04 | financeiro | o que vence hoje pra receber | `contas_receber` | Contas a receber | 1; R$ 1.200,00; Escola Horizonte |
| F05 | financeiro | quanto falta receber em dezembro | `contas_receber` | Contas a receber | 5; R$ 6.830,00 |
| F06 | financeiro | quanto o hospital está devendo | `historico_cliente` | Cliente | R$ 4.200,00 |
| F07 | financeiro | quanto entrou hoje | `baixas_periodo` | Recebimentos e pagamentos | Nada recebido |
| F08 | financeiro | quanto entrou em dezembro | `baixas_periodo` | Recebimentos e pagamentos | 1; R$ 800,00; Hospital Santa Clara |
| F09 | financeiro | quanto já paguei este mês | `baixas_periodo` | Recebimentos e pagamentos | 2; R$ 1.380,00; Frigelar; Posto Shell |
| F10 | financeiro | quanto paguei para a Frigelar em dezembro | `baixas_periodo` | Recebimentos e pagamentos | Frigelar; R$ 1.000,00 |
| F11 | financeiro | o hospital pagou alguma coisa em novembro | `baixas_periodo` | Recebimentos e pagamentos | R$ 24.000,00 |
| F12 | financeiro | qual o saldo da conta Inter | `saldo_bancos` | Contas financeiras | Inter PJ; R$ 11.420,00 |
| F13 | financeiro | com quanto o caixa fecha em dezembro | `fluxo_mes` | Fluxo de caixa | R$ 16.660,00 |
| F14 | financeiro | quanto gastei de peça este mês | `gastos_categoria` | Análise por categoria | Peças e materiais; R$ 1.000,00 |
| F15 | financeiro | onde a empresa mais gasta no ano | `gastos_categoria` | Análise por categoria | Peças e materiais; R$ 13.950,50 |
| F16 | financeiro | quais notas foram emitidas este mês | `notas_fiscais` | Notas fiscais | 1; Nota 1045; R$ 3.200,00 |
| F17 | financeiro | tem nota com erro | `notas_fiscais` | Notas fiscais | 1; R$ 980,00; Endereço do tomador incompleto |
| F18 | financeiro | quais OS estão prontas para faturar | `a_faturar` | OS a faturar | 1; OS-107; R$ 1.850,00 |
| F19 | financeiro | quanto a obra do bloco B já rendeu | `margem` | Margem | OBR-001; R$ 24.000,00; R$ 11.049,50 |
| F20 | financeiro | qual o resultado do caixa em novembro | `resultado_mes` | Visão de caixa | pelo dinheiro que entrou e saiu; R$ 24.000,00; R$ 11.499,50 |
| F21 | financeiro | qual o ticket médio das vendas do ano | `vendas` | Vendas por cliente | valorTicketMedio: R$ 4.143,00 |
| F22 | financeiro | que serviço a gente mais vendeu este ano | `vendas` | Serviços prestados | Dois splits para o consultório; R$ 3.400,00 |
| F23 | financeiro | quais compras ainda não chegaram | `compras` | Compras | 2; PC-031; R$ 325,00; PC-032; R$ 360,00 |
| F24 | financeiro | quais clientes não compram há mais de três meses | `vendas` | Vendas por cliente | 2; Condomínio Jardim das Flores; Residencial Jardim das Flores |
| A01 | atendimento | qual o telefone do Hospital Santa Clara | `buscar_cliente` | Cliente | (11) 3333-0001 |
| A02 | atendimento | em que pé está a OS 103 | `consultar_os` | OS | OS-103; EM_ANDAMENTO; 15/12/2026 08:00 |
| A03 | atendimento | quem vai na OS 105 e que dia | `consultar_os` | OS | Ana Costa; 16/12/2026 |
| A04 | atendimento | quem está livre amanhã | `tecnicos_livres` | Calendário | Bruno Teixeira |
| A05 | atendimento | quantas visitas tem amanhã | `listar_os` | Ordens de serviço | 1; OS-105 |
| A06 | atendimento | como está a agenda da semana que vem | `agenda_semana` | Calendário | 3 |
| A07 | atendimento | quais chamados chegaram pelo portal e ninguém respondeu | `chamados_do_cliente` | Solicitações | 2; OS-113; OS-114 |
| A08 | atendimento | quais OS da escola estão abertas | `listar_os` | Ordens de serviço | 2; OS-105; OS-112 |
| A09 | atendimento | o que está parado esperando peça | `listar_os` | Ordens de serviço | 1; OS-104 |
| A10 | atendimento | o cassete do restaurante está na garantia | `buscar_equipamento` | Equipamento | 01/03/2027 |
| A11 | atendimento | o que já foi feito no split da UTI | `historico_equipamento` | Equipamento | 3; OS-101; OS-102; OS-103 |
| A12 | atendimento | a escola tem contrato | `status_contrato` | Contratos | CT-002; 30/06/2027 |
| A13 | atendimento | quando foi a última visita no Hospital Santa Clara | `visitas` | Calendário | 28/11/2026; OS-102; Rafaela Souza |
| A14 | atendimento | quais PMOC estão vencendo | `pendencias_pmoc` | PMOC | Hospital Santa Clara; Escola Horizonte |
| A15 | atendimento | que cliente está na hora de voltar | `retornos_previstos` | Retornos previstos | 2; Restaurante Sabor da Terra; 05/01/2027; Clínica Sorriso Feliz |
| A16 | atendimento | tem correia A-42 no estoque | `estoque_peca` | Estoque | Correia A-42 |
| A17 | atendimento | que material falta separar para amanhã | `material_visitas` | Separação | 2; Filtro G4 60x60; Correia A-42; OS-105 |
| A18 | atendimento | qual carro está com documento vencendo | `veiculos_avisos` | Veículos | ABC1D23; 20/12/2026; EFG4H56 |
| A19 | atendimento | quando chega a correia que foi comprada | `compras` | Compras | PC-031; 18/12/2026 |
| A20 | atendimento | o que falta conferir hoje | `falta_conferir` | Pendências | OS-117; Panificação São João Ltda; 14/12/2026 |
| V01 | vendedor | quais orçamentos meus estão esperando o cliente | `orcamentos_aguardando` | Orçamentos | 1; ORC-207; R$ 2.600,00 |
| V02 | vendedor | quanto eu tenho de orçamento aprovado este mês | `situacao_orcamentos` | Situação dos orçamentos | 1; ORC-206; R$ 3.400,00 |
| V03 | vendedor | quantos orçamentos foram feitos este mês | `situacao_orcamentos` | Situação dos orçamentos | 7 |
| V04 | vendedor | qual a taxa de aprovação dos orçamentos | `situacao_orcamentos` | Situação dos orçamentos | dos que tiveram resposta |
| V05 | vendedor | qual orçamento venceu sem resposta | `situacao_orcamentos` | Situação dos orçamentos | 1; ORC-204; R$ 7.300,00 |
| V06 | vendedor | o hospital já abriu o orçamento | `situacao_orcamentos` | Orçamentos | ORC-203; R$ 5.200,00 |
| V07 | vendedor | quais contratos estão perto de vencer | `contratos_lista` | Contratos | CT-001; CT-003 |
| V08 | vendedor | o hospital tem contrato | `status_contrato` | Contratos | CT-001 |
| V09 | vendedor | qual o telefone da escola | `buscar_cliente` | Cliente | (11) 5555-0005 |
| V10 | vendedor | que cliente está para voltar em janeiro | `retornos_previstos` | Retornos previstos | Restaurante Sabor da Terra; 05/01/2027 |
| V11 | vendedor | tem capacitor de 45 no estoque | `estoque_peca` | Estoque | Capacitor 45 µF 440 V; 9 |
| V12 | vendedor | que contrato venceu e dá para renovar | `contratos_lista` | Contratos | CT-005; Residencial Jardim das Flores |
| T01 | tecnico | qual minha próxima visita | `visitas` | App: agenda | 15/12/2026 08:00; OS-103; 17/12/2026 14:00; OS-106; Rua das Palmeiras, 120 |
| T02 | tecnico | o que eu tenho hoje | `listar_os` | App: agenda | 1; OS-103 |
| T03 | tecnico | o que levo na quinta | `material_visitas` | App: o que levar | 2; Correia A-42; 2 un; Rolamento 6205; OS-106 |
| T04 | tecnico | o que é a OS 106 | `consultar_os` | App: OS | Preventiva do self da mercearia |
| T05 | tecnico | quando foi a última limpeza do chiller | `historico_equipamento` | Equipamento | OS-115; 22/09/2026 |
| T06 | tecnico | o que já fizeram no split da UTI | `historico_equipamento` | Equipamento | Trocado o capacitor e refeita a solda |
| T07 | tecnico | qual o modelo do self do mercado | `buscar_equipamento` | Equipamento | Trane; Self 10TR |
| T08 | tecnico | número de série do split da sala 5 | `buscar_equipamento` | Equipamento | SPR-9000-55 |
| T09 | tecnico | o cassete ainda está na garantia | `buscar_equipamento` | Equipamento | 01/03/2027 |
| T10 | tecnico | o que fizeram na OS 102 | `consultar_os` | App: OS | OS-102 |
| T11 | tecnico | quem vai na OS 109 | `consultar_os` | App: OS | Rafaela Souza; Ana Costa |
| T12 | tecnico | qual o endereço da OS 106 | `consultar_os` | App: OS | Rua das Palmeiras, 120 |
| T13 | tecnico | quantas visitas eu tenho essa semana | `listar_os` | App: agenda | 2; OS-103; OS-106 |

## O que falta construir

| | Quem | Pergunta | Onde está hoje | Por que ficou de fora |
|---|---|---|---|---|
| X01 | vendedor | quanto eu ganho de comissão este mês | Meu perfil: comissões | a tela recalcula as comissões ao abrir (grava); a consulta pelo chat precisa de uma leitura que não grave |
| X02 | vendedor | quanto custa a limpeza de um split de 12 mil | Serviços | a tabela de preços só abre para quem vê Configurações (a ferramenta existe para esse perfil) |
| X03 | tecnico | quantas horas eu trabalhei este mês | Ponto | o ponto do colaborador não tem consulta pelo chat |
| X04 | tecnico | quanto eu tenho de reembolso para receber | App: despesas | é valor em reais: a regra atual não mostra valor ao perfil técnico |
| X05 | tecnico | quantos quilômetros eu rodei esta semana | Veículos: viagens | a viagem guarda a saída, a chegada e o tempo; o Frivo não registra os quilômetros de cada uma |
| X06 | tecnico | qual a senha do wi-fi do cliente | Nenhuma | não há campo no Frivo para isso |
| X07 | tecnico | qual a pressão certa do R-410A nesse split | Manuais | procedimento de gás só com o manual da empresa: o chat abre o manual, não responde de memória |
