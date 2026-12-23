# A prova da Frivo IA

Gerado pelo teste `tests/unit/frivo-ia-prova-pg.test.ts` com o modelo simulado, contra o banco de teste (agora = terça, 15/12/2026, 10:00).
Tempo: o lado do Frivo (a regra antes do modelo e as consultas no PostgreSQL local); a espera do modelo de verdade não entra. Custo: tokens estimados (1 token ≈ 3,5 caracteres) × preço do modelo do chat, com o cache das instruções.

| Recorte | Perguntas | Certas | Tempo p50 | Tempo p95 | Custo médio | Custo máximo |
| --- | --- | --- | --- | --- | --- | --- |
| Todas | 150 | 150 | 8 ms | 17 ms | US$ 0,0129 | US$ 0,0324 |
| Dono | 40 | 40 | 9 ms | 21 ms | US$ 0,0141 | US$ 0,0324 |
| Gestor | 38 | 38 | 7 ms | 16 ms | US$ 0,0121 | US$ 0,0169 |
| Financeiro | 37 | 37 | 7 ms | 16 ms | US$ 0,0132 | US$ 0,0208 |
| Técnico | 35 | 35 | 10 ms | 14 ms | US$ 0,0122 | US$ 0,0165 |
| erro de português | 34 | 34 | 9 ms | 19 ms | US$ 0,0142 | US$ 0,0324 |
| voz | 4 | 4 | 11 ms | 14 ms | US$ 0,0145 | US$ 0,0152 |
| gíria do ramo | 22 | 22 | 8 ms | 17 ms | US$ 0,0135 | US$ 0,0324 |
| nome parecido | 22 | 22 | 7 ms | 16 ms | US$ 0,0121 | US$ 0,0175 |
| período | 25 | 25 | 8 ms | 16 ms | US$ 0,0139 | US$ 0,0159 |
| permissão | 14 | 14 | 4 ms | 12 ms | US$ 0,0116 | US$ 0,0147 |
| fora do Frivo | 9 | 9 | 2 ms | 5 ms | US$ 0,0058 | US$ 0,0060 |
| ação | 11 | 11 | 9 ms | 20 ms | US$ 0,0122 | US$ 0,0140 |

Custo das 150 perguntas: US$ 1,9397. Por mil perguntas: US$ 12,93.

## Pergunta por pergunta

| # | Quem | Pergunta | Ferramentas | Tempo | Custo | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| D01 | dono | quem ta me devendo? | contas_receber | 19 ms | US$ 0,0324 | certa |
| D02 | dono | qnto tem de conta vencida pra receber | contas_receber | 16 ms | US$ 0,0144 | certa |
| D03 | dono | é tipo quem que tá pendurado comigo aí | contas_receber | 8 ms | US$ 0,0144 | certa |
| D04 | dono | quanto entra essa semana | contas_receber | 8 ms | US$ 0,0144 | certa |
| D05 | dono | o que vence hoje pra receber? | contas_receber | 7 ms | US$ 0,0133 | certa |
| D06 | dono | quanto falta receber em dezembro | contas_receber | 8 ms | US$ 0,0159 | certa |
| D07 | dono | e em janeiro, o que tem pra entrar? | contas_receber | 7 ms | US$ 0,0143 | certa |
| D08 | dono | quanto ficou em aberto do mes passado | contas_receber | 6 ms | US$ 0,0138 | certa |
| D09 | dono | quais contas a pagar tão vencidas | contas_pagar | 7 ms | US$ 0,0134 | certa |
| D10 | dono | tem boleto de fornecedor vencendo hj? | contas_pagar | 5 ms | US$ 0,0131 | certa |
| D11 | dono | como tá o caixa esse mês | fluxo_mes | 16 ms | US$ 0,0148 | certa |
| D12 | dono | fluxo de caixa de novembro | fluxo_mes | 13 ms | US$ 0,0151 | certa |
| D13 | dono | quantas OS abertas a gente tem | listar_os | 10 ms | US$ 0,0172 | certa |
| D14 | dono | quais os tao atrasadas | listar_os | 8 ms | US$ 0,0129 | certa |
| D15 | dono | resumo de hj | resumo_periodo | 16 ms | US$ 0,0128 | certa |
| D16 | dono | como foi a semana até agora | resumo_periodo | 10 ms | US$ 0,0133 | certa |
| D17 | dono | como ta a agenda da semana q vem | agenda_semana | 21 ms | US$ 0,0157 | certa |
| D18 | dono | a OS 104 ta parada por que? | consultar_os | 15 ms | US$ 0,0152 | certa |
| D19 | dono | o s cento e sete foi concluída | consultar_os | 11 ms | US$ 0,0152 | certa |
| D20 | dono | me fala do hospital santa clara | historico_cliente | 20 ms | US$ 0,0202 | certa |
| D21 | dono | qto a padaria sao joao me deve | historico_cliente | 16 ms | US$ 0,0172 | certa |
| D22 | dono | como ta o jardim das flores | nenhuma | 2 ms | US$ 0,0062 | certa |
| D23 | dono | ospital santa clra tem contrato? | status_contrato | 9 ms | US$ 0,0127 | certa |
| D24 | dono | telefone do hospital | buscar_cliente | 9 ms | US$ 0,0124 | certa |
| D25 | dono | quem é o cliente do cnpj 66.777.888/0001-99 | buscar_cliente | 9 ms | US$ 0,0122 | certa |
| D26 | dono | o split da uti do hospital ja deu problema quantas vezes | buscar_equipamento | 12 ms | US$ 0,0126 | certa |
| D27 | dono | pmoc vencido tem algum? | pendencias_pmoc | 14 ms | US$ 0,0131 | certa |
| D28 | dono | o que precisa da minha atenção essa semana | sua_semana | 81 ms | US$ 0,0219 | certa |
| D29 | dono | abre uma OS pro restaurante sabor da terra, cassete pingando, pro bruno amanhã às 9 | preparar_os | 20 ms | US$ 0,0137 | certa |
| D30 | dono | agenda a OS 108 pra Ana na quinta as 14h | preparar_agendamento | 9 ms | US$ 0,0129 | certa |
| D31 | dono | lança uma cobrança de 980 pro restaurante sabor da terra vencendo dia 28 | preparar_cobranca | 7 ms | US$ 0,0140 | certa |
| D32 | dono | vai chover amanha? | nenhuma | 2 ms | US$ 0,0060 | certa |
| D33 | dono | quanto a concorrencia cobra numa limpeza de split | nenhuma | 2 ms | US$ 0,0059 | certa |
| D34 | dono | qual vai ser meu faturamento no ano que vem | nenhuma | 2 ms | US$ 0,0059 | certa |
| D35 | dono | OS 9999 | consultar_os | 6 ms | US$ 0,0120 | certa |
| D36 | dono | padaria do zé deve quanto? | historico_cliente | 6 ms | US$ 0,0120 | certa |
| D37 | dono | mercado bom preco ta devendo? | historico_cliente | 16 ms | US$ 0,0175 | certa |
| D38 | dono | quantas OS a gente fechou no mês passado | listar_os | 8 ms | US$ 0,0137 | certa |
| D39 | dono | lista as OS da escola horizonte | listar_os | 8 ms | US$ 0,0133 | certa |
| D40 | dono | quanto a gente tem pra receber no total | contas_receber | 7 ms | US$ 0,0160 | certa |
| G01 | gestor | quais os da semana q vem | listar_os | 6 ms | US$ 0,0129 | certa |
| G02 | gestor | quem ta com mais servico essa semana | agenda_semana | 17 ms | US$ 0,0152 | certa |
| G03 | gestor | agenda de amanha | listar_os | 6 ms | US$ 0,0120 | certa |
| G04 | gestor | o que a ana tem amanhã | listar_os | 8 ms | US$ 0,0123 | certa |
| G05 | gestor | e o rafa? tem coisa essa semana? | nenhuma | 2 ms | US$ 0,0057 | certa |
| G06 | gestor | o rafael tem o que essa semana | listar_os | 8 ms | US$ 0,0131 | certa |
| G07 | gestor | o que a rafaela tem essa semana | listar_os | 7 ms | US$ 0,0124 | certa |
| G08 | gestor | OS atrasada tem quantas | listar_os | 6 ms | US$ 0,0123 | certa |
| G09 | gestor | tem OS esperando peça? | listar_os | 5 ms | US$ 0,0118 | certa |
| G10 | gestor | qual a marca da camara fria da padaria | buscar_equipamento | 9 ms | US$ 0,0119 | certa |
| G11 | gestor | numero de serie LG-24-0002 é de qual cliente | buscar_equipamento | 6 ms | US$ 0,0120 | certa |
| G12 | gestor | os splits LG que a gente atende | buscar_equipamento | 7 ms | US$ 0,0136 | certa |
| G13 | gestor | pmoc pendente | pendencias_pmoc | 7 ms | US$ 0,0125 | certa |
| G14 | gestor | quem ta devendo | contas_receber | 2 ms | US$ 0,0112 | certa |
| G15 | gestor | como ta o caixa | fluxo_mes | 2 ms | US$ 0,0110 | certa |
| G16 | gestor | o contrato do hospital vence quando | status_contrato | 2 ms | US$ 0,0112 | certa |
| G17 | gestor | quanto a gente faturou esse mês | resumo_financeiro | 2 ms | US$ 0,0114 | certa |
| G18 | gestor | telefone da escola horizonte | buscar_cliente | 8 ms | US$ 0,0118 | certa |
| G19 | gestor | historico do hospital santa clara | historico_cliente | 8 ms | US$ 0,0169 | certa |
| G20 | gestor | resumo do mes | resumo_periodo | 7 ms | US$ 0,0127 | certa |
| G21 | gestor | status da OS 112 | consultar_os | 11 ms | US$ 0,0147 | certa |
| G22 | gestor | faz o laudo da OS 107 | dados_laudo_os | 13 ms | US$ 0,0148 | certa |
| G23 | gestor | abre OS pra escola horizonte, ar da sala 5 desligando, com a Ana na sexta 8h | preparar_os | 16 ms | US$ 0,0129 | certa |
| G24 | gestor | agenda a os 109 pro bruno dia 22 as 9 | preparar_agendamento | 12 ms | US$ 0,0130 | certa |
| G25 | gestor | lança cobrança de 300 pra clinica sorriso | preparar_cobranca | 2 ms | US$ 0,0120 | certa |
| G26 | gestor | a vistoria do condominio jardim das flores ta atrasada? | listar_os | 7 ms | US$ 0,0120 | certa |
| G27 | gestor | residencial jardim das flores tem OS agendada? | listar_os | 7 ms | US$ 0,0123 | certa |
| G28 | gestor | quantas visitas tem essa semana | agenda_semana | 16 ms | US$ 0,0152 | certa |
| G29 | gestor | resumo da semana | resumo_periodo | 6 ms | US$ 0,0127 | certa |
| G30 | gestor | vai fazer calor semana que vem? | nenhuma | 2 ms | US$ 0,0057 | certa |
| G31 | gestor | qual o salario do bruno | nenhuma | 2 ms | US$ 0,0057 | certa |
| G32 | gestor | OS 5000 | consultar_os | 6 ms | US$ 0,0113 | certa |
| G33 | gestor | cliente mercado sao jorge | buscar_cliente | 7 ms | US$ 0,0115 | certa |
| G34 | gestor | o equipamento do restaurante sabor da terra ta na garantia? | historico_cliente | 10 ms | US$ 0,0148 | certa |
| G35 | gestor | o rafel ta na rua hoje? | listar_os | 9 ms | US$ 0,0124 | certa |
| G36 | gestor | quantas OS o joaquim tem | listar_os | 6 ms | US$ 0,0110 | certa |
| G37 | gestor | tem alguma OS da clinica sorriso | listar_os | 7 ms | US$ 0,0119 | certa |
| G38 | gestor | me mostra as OS do bom preco | listar_os | 10 ms | US$ 0,0118 | certa |
| F01 | financeiro | contas a receber vencidas | contas_receber | 10 ms | US$ 0,0140 | certa |
| F02 | financeiro | qm ta inadimplente | contas_receber | 7 ms | US$ 0,0139 | certa |
| F03 | financeiro | maior devedor | contas_receber | 6 ms | US$ 0,0139 | certa |
| F04 | financeiro | quanto entra amanhã | contas_receber | 5 ms | US$ 0,0125 | certa |
| F05 | financeiro | quanto entra até sexta | contas_receber | 6 ms | US$ 0,0140 | certa |
| F06 | financeiro | recebimentos ate o fim do mes | contas_receber | 7 ms | US$ 0,0147 | certa |
| F07 | financeiro | o que vence pra pagar essa semana | contas_pagar | 6 ms | US$ 0,0129 | certa |
| F08 | financeiro | contas a pagar vencidas | contas_pagar | 5 ms | US$ 0,0130 | certa |
| F09 | financeiro | quanto devo pra frigelar | contas_pagar | 4 ms | US$ 0,0130 | certa |
| F10 | financeiro | o que tem pra pagar em janeiro | contas_pagar | 5 ms | US$ 0,0136 | certa |
| F11 | financeiro | fluxo de caixa do mês | fluxo_mes | 12 ms | US$ 0,0143 | certa |
| F12 | financeiro | fechou com quanto o caixa do mês passado | fluxo_mes | 10 ms | US$ 0,0142 | certa |
| F13 | financeiro | faturamento do mes | resumo_financeiro | 8 ms | US$ 0,0145 | certa |
| F14 | financeiro | quanto o hospital deve | historico_cliente | 14 ms | US$ 0,0186 | certa |
| F15 | financeiro | qnt a escola horizonte tem em aberto | historico_cliente | 15 ms | US$ 0,0173 | certa |
| F16 | financeiro | contrato do hospital santa clara | status_contrato | 7 ms | US$ 0,0123 | certa |
| F17 | financeiro | contratos do bom preço | status_contrato | 7 ms | US$ 0,0120 | certa |
| F18 | financeiro | a padaria sao joao tem contrato ativo? | status_contrato | 7 ms | US$ 0,0122 | certa |
| F19 | financeiro | cobra 1.200 da escola horizonte, mensalidade de janeiro, vencimento 15/01 | preparar_cobranca | 7 ms | US$ 0,0134 | certa |
| F20 | financeiro | lança uma cobrança pro jardim das flores de 500 | nenhuma | 3 ms | US$ 0,0060 | certa |
| F21 | financeiro | quanto recebi em novembro | fluxo_mes | 12 ms | US$ 0,0147 | certa |
| F22 | financeiro | a OS 104 tem algum valor lançado? | consultar_os | 12 ms | US$ 0,0148 | certa |
| F23 | financeiro | qual equipamento da OS 103 | consultar_os | 10 ms | US$ 0,0147 | certa |
| F24 | financeiro | lista os equipamentos LG | buscar_equipamento | 2 ms | US$ 0,0113 | certa |
| F25 | financeiro | pmoc vencendo | pendencias_pmoc | 2 ms | US$ 0,0112 | certa |
| F26 | financeiro | quem ta devendo faz mais de 30 dias | contas_receber | 7 ms | US$ 0,0140 | certa |
| F27 | financeiro | o boleto da padaria sao joao ta pago? | historico_cliente | 16 ms | US$ 0,0163 | certa |
| F28 | financeiro | previsao do dolar pra semana que vem | nenhuma | 2 ms | US$ 0,0058 | certa |
| F29 | financeiro | quanto o concorrente cobra no contrato de PMOC | nenhuma | 2 ms | US$ 0,0057 | certa |
| F30 | financeiro | quanto tem pra receber hoje | contas_receber | 7 ms | US$ 0,0129 | certa |
| F31 | financeiro | e pra pagar hoje? | contas_pagar | 5 ms | US$ 0,0126 | certa |
| F32 | financeiro | qual o cnpj da escola horizonte | buscar_cliente | 8 ms | US$ 0,0120 | certa |
| F33 | financeiro | contas a pagar a vencer desse mês | contas_pagar | 5 ms | US$ 0,0127 | certa |
| F34 | financeiro | faturas da padaria sao joao | historico_cliente | 16 ms | US$ 0,0162 | certa |
| F35 | financeiro | tem algum cliente chamado frio norte? | buscar_cliente | 6 ms | US$ 0,0116 | certa |
| F36 | financeiro | telefone da padaria sao joao | buscar_cliente | 8 ms | US$ 0,0121 | certa |
| F37 | financeiro | tem contrato vencendo? | sua_semana | 68 ms | US$ 0,0208 | certa |
| T01 | tecnico | minhas os de hj | listar_os | 12 ms | US$ 0,0122 | certa |
| T02 | tecnico | o que eu tenho amanha | listar_os | 14 ms | US$ 0,0114 | certa |
| T03 | tecnico | minha agenda da semana | listar_os | 11 ms | US$ 0,0128 | certa |
| T04 | tecnico | e semana q vem o q eu tenho | listar_os | 10 ms | US$ 0,0122 | certa |
| T05 | tecnico | onde fica a OS 106 | consultar_os | 12 ms | US$ 0,0137 | certa |
| T06 | tecnico | o s cento e seis é de quem | consultar_os | 9 ms | US$ 0,0137 | certa |
| T07 | tecnico | a camara da padaria ja chegou a peça? | listar_os | 9 ms | US$ 0,0118 | certa |
| T08 | tecnico | quantas vezes ja mexeram no split da uti | buscar_equipamento | 11 ms | US$ 0,0119 | certa |
| T09 | tecnico | numero de serie do split sala 5 | buscar_equipamento | 10 ms | US$ 0,0120 | certa |
| T10 | tecnico | telefone do hospital santa clara | buscar_cliente | 5 ms | US$ 0,0114 | certa |
| T11 | tecnico | quanto o hospital paga por mes | status_contrato | 4 ms | US$ 0,0112 | certa |
| T12 | tecnico | quanto a empresa tem pra receber | contas_receber | 5 ms | US$ 0,0112 | certa |
| T13 | tecnico | o pmoc do hospital ta vencido? | pendencias_pmoc | 5 ms | US$ 0,0110 | certa |
| T14 | tecnico | quanto custou o serviço da OS 104 | consultar_os | 12 ms | US$ 0,0147 | certa |
| T15 | tecnico | laudo da OS 107 | dados_laudo_os | 12 ms | US$ 0,0147 | certa |
| T16 | tecnico | abre uma OS pro hospital santa clara, split da recepção pingando, pra mim amanhã 8h | preparar_os | 18 ms | US$ 0,0129 | certa |
| T17 | tecnico | agenda a OS 112 pra mim sexta 10h | preparar_agendamento | 14 ms | US$ 0,0122 | certa |
| T18 | tecnico | lança cobrança de 200 pro hospital | preparar_cobranca | 5 ms | US$ 0,0117 | certa |
| T19 | tecnico | tem OS atrasada? | listar_os | 9 ms | US$ 0,0123 | certa |
| T20 | tecnico | a evaporadora da recepção do hospital é de que marca | buscar_equipamento | 10 ms | US$ 0,0120 | certa |
| T21 | tecnico | quantos equipamento a gente cuida no hospital | buscar_equipamento | 11 ms | US$ 0,0128 | certa |
| T22 | tecnico | o que foi feito na OS 101 | consultar_os | 13 ms | US$ 0,0146 | certa |
| T23 | tecnico | quem atendeu o hospital santa clara em novembro | listar_os | 11 ms | US$ 0,0138 | certa |
| T24 | tecnico | a ana ta onde hoje | listar_os | 9 ms | US$ 0,0115 | certa |
| T25 | tecnico | vai chover hoje a tarde? | nenhuma | 5 ms | US$ 0,0056 | certa |
| T26 | tecnico | quanto ta o jogo do flamengo | nenhuma | 4 ms | US$ 0,0056 | certa |
| T27 | tecnico | os 777 | consultar_os | 9 ms | US$ 0,0112 | certa |
| T28 | tecnico | quem fez a instalação do cassete do restaurante sabor da terra | listar_os | 10 ms | US$ 0,0122 | certa |
| T29 | tecnico | tem quantas OS abertas | listar_os | 10 ms | US$ 0,0165 | certa |
| T30 | tecnico | e as minha que tão abertas | listar_os | 12 ms | US$ 0,0133 | certa |
| T31 | tecnico | a os 108 ja tem tecnico? | consultar_os | 11 ms | US$ 0,0134 | certa |
| T32 | tecnico | resumo de hoje | resumo_periodo | 10 ms | US$ 0,0121 | certa |
| T33 | tecnico | quanto a padaria sao joao deve | historico_cliente | 6 ms | US$ 0,0114 | certa |
| T34 | tecnico | o split da sala 5 da escola ta na garantia? | buscar_equipamento | 12 ms | US$ 0,0120 | certa |
| T35 | tecnico | faz o laudo da ordem cento e um | dados_laudo_os | 14 ms | US$ 0,0147 | certa |
