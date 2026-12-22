# A prova da Frivo IA lendo os formulários

Gerado pelo teste `tests/unit/frivo-ia-formularios-prova-pg.test.ts` com o modelo simulado, no PostgreSQL local, depois da cópia de produção para o modelo único (agora = terça, 15/12/2026, 10:00). Dados fictícios.
Conferência: cada resposta comparada com a aba Formulários de cada OS (`formulariosDaOs`), no escopo de quem pergunta: as mesmas OS, os mesmos itens, as mesmas respostas e o link de cada OS.
Custo: tokens estimados (1 token ≈ 3,5 caracteres) × preço do modelo do chat, com o cache das instruções. Tempo: o lado do Frivo; a espera do modelo não entra.

| Recorte | Perguntas | Certas | Tempo p50 | Custo médio | Custo máximo |
| --- | --- | --- | --- | --- | --- |
| Todas | 40 | 40 | 19 ms | US$ 0,0161 | US$ 0,0422 |
| Dono | 18 | 18 | 17 ms | US$ 0,0172 | US$ 0,0422 |
| Gestor | 10 | 10 | 27 ms | US$ 0,0168 | US$ 0,0207 |
| Técnico (só as atividades dele) | 8 | 8 | 23 ms | US$ 0,0141 | US$ 0,0170 |
| Vendedor (só as OS dele) | 2 | 2 | 20 ms | US$ 0,0145 | US$ 0,0149 |
| Perfil sem OS | 2 | 2 | 2 ms | US$ 0,0113 | US$ 0,0115 |
| período | 19 | 19 | 19 ms | US$ 0,0176 | US$ 0,0422 |
| cliente | 8 | 8 | 17 ms | US$ 0,0158 | US$ 0,0189 |
| equipamento | 12 | 12 | 20 ms | US$ 0,0151 | US$ 0,0194 |
| medida | 11 | 11 | 15 ms | US$ 0,0159 | US$ 0,0189 |
| o que se repete | 13 | 13 | 20 ms | US$ 0,0157 | US$ 0,0194 |
| escopo | 9 | 9 | 21 ms | US$ 0,0151 | US$ 0,0170 |
| permissão | 3 | 3 | 2 ms | US$ 0,0117 | US$ 0,0125 |
| erro de português | 12 | 12 | 16 ms | US$ 0,0162 | US$ 0,0242 |
| fora do Frivo | 2 | 2 | 5 ms | US$ 0,0060 | US$ 0,0062 |

Custo das 40 perguntas: US$ 0,6429. Custo médio por pergunta: US$ 0,0161. Por mil perguntas: US$ 16,07.

## Pergunta por pergunta

| # | Quem | Pergunta | Ferramenta | Na tela | Custo | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| D01 | dono | quais equipamentos ficaram com Atenção este mês | formularios_alertas | 5 atendimentos | US$ 0,0422 | certa |
| D02 | dono | teve pressão fora da faixa no hospital santa clara? | formularios_alertas | 3 atendimentos | US$ 0,0189 | certa |
| D03 | dono | o que se repete no split da UTI | formularios_repeticoes | 6 vezes | US$ 0,0194 | certa |
| D04 | dono | medicao fora da faixa esse mes | formularios_alertas | 5 atendimentos | US$ 0,0242 | certa |
| D05 | dono | o que deu atencao no mes passado | formularios_alertas | 3 atendimentos | US$ 0,0188 | certa |
| D06 | dono | camara fria da padaria ta com problema repetido? | formularios_repeticoes | 4 vezes | US$ 0,0176 | certa |
| D07 | dono | pressao de descarga fora da faixa | formularios_alertas | 1 atendimento | US$ 0,0149 | certa |
| D08 | dono | corrente do compressor alta em algum equipamento esse mes | formularios_alertas | 2 atendimentos | US$ 0,0174 | certa |
| D09 | dono | o que se repete na OS 103 | formularios_repeticoes | 6 vezes | US$ 0,0185 | certa |
| D10 | dono | quais equipamentos do bom preco tiveram atencao | formularios_alertas | 2 atendimentos | US$ 0,0163 | certa |
| D11 | dono | o self da mercearia repete defeito? | formularios_repeticoes | 2 vezes | US$ 0,0155 | certa |
| D12 | dono | teve alguma coisa em atencao na escola horizonte esse mes | formularios_alertas | não encontrado | US$ 0,0137 | certa |
| D13 | dono | o gabinete com ferrugem apareceu onde este mes | formularios_alertas | 1 atendimento | US$ 0,0152 | certa |
| D14 | dono | vai dar problema no split da uti mes que vem? | nenhuma | fora do Frivo | US$ 0,0062 | certa |
| G01 | gestor | equipamentos com atenção em dezembro | formularios_alertas | 5 atendimentos | US$ 0,0207 | certa |
| G02 | gestor | pressao fora da faixa no hospital esse mes | formularios_alertas | 1 atendimento | US$ 0,0150 | certa |
| G03 | gestor | tudo que ficou fora do normal nos checklists dessa semana | formularios_alertas | 2 atendimentos | US$ 0,0192 | certa |
| G04 | gestor | o que se repete no cassete do salao | formularios_repeticoes | nada se repete | US$ 0,0137 | certa |
| G05 | gestor | a padaria sao joao teve temperatura fora em novembro | formularios_alertas | 1 atendimento | US$ 0,0157 | certa |
| G06 | gestor | o que repete nos equipamento do hospital santa clara | formularios_repeticoes | 6 vezes | US$ 0,0183 | certa |
| G07 | gestor | LG-24-0002 tem item que se repete | formularios_repeticoes | 6 vezes | US$ 0,0188 | certa |
| G08 | gestor | succao baixa em quais clientes esse mes | formularios_alertas | 3 atendimentos | US$ 0,0181 | certa |
| G09 | gestor | temperatura de insuflamento fora da faixa no mes passado | formularios_alertas | 1 atendimento | US$ 0,0150 | certa |
| G10 | gestor | o split da recepcao repetiu alguma coisa | formularios_repeticoes | nada se repete | US$ 0,0136 | certa |
| T01 | tecnico | o que ficou com atenção nas minhas visitas esse mes | formularios_alertas | 2 atendimentos | US$ 0,0159 | certa |
| T02 | tecnico | pressão fora da faixa esse mes | formularios_alertas | 2 atendimentos | US$ 0,0164 | certa |
| T03 | tecnico | o split da uti repete defeito? | formularios_repeticoes | 4 vezes | US$ 0,0170 | certa |
| T04 | tecnico | a camara fria da padaria teve atenção esse mes | formularios_alertas | não encontrado | US$ 0,0128 | certa |
| T05 | tecnico | corrente do compressor alta esse mes | formularios_alertas | 1 atendimento | US$ 0,0148 | certa |
| T06 | tecnico | o que deu problema no restaurante sabor da terra | formularios_alertas | 1 atendimento | US$ 0,0158 | certa |
| T07 | tecnico | quais equipamentos ficaram com atenção no mês passado | formularios_alertas | 1 atendimento | US$ 0,0142 | certa |
| T08 | tecnico | qual a pressao ideal de um split que ninguem cadastrou | nenhuma | fora do Frivo | US$ 0,0058 | certa |
| V01 | vendedor | o que ficou com atenção este mês | formularios_alertas | 1 atendimento | US$ 0,0142 | certa |
| V02 | vendedor | o que se repete no self da mercearia | formularios_repeticoes | 2 vezes | US$ 0,0149 | certa |
| S01 | sem_os | quais equipamentos ficaram com atenção este mês | formularios_alertas | sem acesso | US$ 0,0115 | certa |
| S02 | sem_os | o que se repete no split da uti | formularios_repeticoes | sem acesso | US$ 0,0110 | certa |
| X01 | dono | o que se repete no split da cozinha | formularios_repeticoes | não encontrado | US$ 0,0125 | certa |
| X02 | dono | pressao fora da faixa no cliente mercado sao jorge | formularios_alertas | não encontrado | US$ 0,0128 | certa |
| X03 | dono | o que se repete nos split | formularios_repeticoes | pergunta qual | US$ 0,0133 | certa |
| X04 | dono | teve atencao no equipamento da frio norte | formularios_alertas | não encontrado | US$ 0,0125 | certa |
