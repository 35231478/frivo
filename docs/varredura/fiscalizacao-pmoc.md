# Fiscalização do PMOC: a visita do fiscal pelo portal (22/12)

Pergunta do Edione: em 5 minutos, o cliente acha no portal o plano, a ART, o responsável técnico, os registros
assinados de cada mês por equipamento e os laudos do ar?

Simulação na base de QA com o portal da Clínica Vitta (`portal.admin.robo`, papel Administrador), plano
"PMOC 2026/2027 — Clínica Vitta", 1440 e 390. Prints: `prints/cobertura-operacional/fiscal-*`.

## Resposta curta

Antes: o plano, a ART, o RT e o laudo estavam a 2 cliques (Documentos e o botão). O registro mensal por equipamento
não estava no portal. Ele só chegava ao cliente quando o escritório usava "Enviar ao cliente". O laudo faltando
aparecia como texto neutro.

Agora tudo fica no cartão do plano em Documentos, a 2 cliques do login (3 no celular, quando Documentos cai em "Mais"):

| O fiscal pede | Onde está | Cliques |
|---|---|---|
| Plano (PMOC) | Documentos › "Documento do plano" (PDF) | 2 |
| ART | Número na linha do RT; arquivo no botão "ART" | 2 |
| Responsável técnico | Nome, registro (CREA, UF, RNP) e, novo, o contato | 1 |
| Registro de cada mês por equipamento | Novo: "Registro do mês" › mês › "Abrir" (PDF com a seção de assinaturas) | 3 |
| Laudos da qualidade do ar | Lista do local com validade e "Abrir laudo". Novo: aviso quando falta ou venceu | 2 |

O tempo medido no QA, do login ao último PDF baixado, está na seção "Medição".

## Comparação com a regra

Fontes:
- [Lei 13.589/2018](https://www2.camara.leg.br/legin/fed/lei/2018/lei-13589-4-janeiro-2018-786057-publicacaooriginal-154702-pl.html);
- [Portaria MS 3.523/1998](https://bvsms.saude.gov.br/bvs/saudelegis/gm/1998/prt3523_28_08_1998.html), com o Anexo I (modelo do PMOC);
- RE ANVISA 9/2003;
- [nota técnica do Confea pelo CREA-SC](https://portal.crea-sc.org.br/nota-tecnica-do-confea-orienta-quanto-a-fiscalizacao-em-sistemas-de-climatizacao/?print=pdf).

A ABNT NBR 13971:2014 é paga e não foi lida. A comparação usa o resumo público da ABNT: orientação para planejar,
executar e acompanhar a manutenção, sem intervalos fixos.

| Exigência | Base | Antes | Agora |
|---|---|---|---|
| PMOC para ambiente de uso público e coletivo | Lei 13.589, art. 1º | Plano e documento | Igual |
| PMOC disponível no local | Portaria 3.523, art. 6º | Portal e PDF | Igual. Ver dúvida J4 sobre a cópia impressa. |
| Identificação do estabelecimento | Anexo I | Cliente, CNPJ, local, endereço | Igual. Ver dúvida J7 sobre o telefone. |
| RT: nome, registro no conselho, ART | Anexo I | Sim | Igual |
| RT: endereço e telefone | Anexo I | Não havia contato | Telefone e e-mail do RT no PDF e no portal |
| Ambientes: área, ocupantes, carga térmica, atividade | Anexo I | Sem a atividade | A atividade do ambiente entra na tabela |
| Equipamentos com capacidade | Anexo I | Sim | Igual |
| Atividades e periodicidade | Anexo I; NBR 13971 | Cronograma e checklist por tipo | Igual |
| Registro da execução: data, executado, aprovado | Portaria 3.523, art. 6º; Anexo I | Por OS. O mensal ficava só no escritório e não tinha assinatura. | Registro do mês no portal, com o executor (técnico e observação) e as linhas do RT e do estabelecimento; aprovação opcional do RT no sistema (D-28) |
| Recomendações em falha e emergência | Anexo I | Não havia | Nova seção no documento do plano |
| Qualidade do ar (CO₂, temperatura, umidade, fungos, aerodispersoides) | Lei 13.589, art. 3º; RE 9/2003 | Laudo do laboratório anexado, com validade | Aviso de laudo faltando ou vencido. Valores medidos opcionais, com o limite ao lado (D-25). |

## O que foi corrigido

1. **Registro do mês no portal.** Rota nova `GET /api/portal/pmocs/[id]/relatorio-mensal?mes=AAAA-MM`. É o mesmo PDF
   que o escritório envia. Exige "Ver documentos" e o módulo PMOC. O Usuário de local só vê os planos dos locais dele:
   o plano de outro local dá 404 (registrado na cerca do local). Mês fora da vigência dá 400. O cartão do plano
   ganhou "Registro do mês", com o mês fechado mais recente já escolhido.
2. **Assinaturas no registro do mês.** Seção 4 do PDF: linha do RT (nome, registro e ART) e linha do responsável pelo
   estabelecimento. A assinatura de quem executou já fica no relatório de cada OS, que o número da OS abre.
3. **Recomendações em falha e emergência.** Nova seção do documento do plano: desligar, não abrir o equipamento,
   chamar os bombeiros (193) em caso de fumaça, mal-estar dos ocupantes, registrar a ocorrência e o contato da empresa.
4. **Contato do RT** (telefone e e-mail do cadastro do técnico) no documento do plano e no cartão do portal.
5. **Atividade do ambiente** na tabela de ambientes. O campo já era gravado, mas não saía no PDF.
6. **Laudo no portal.** Sem laudo: "Sem laudo da qualidade do ar neste local. Pedir a coleta à empresa responsável."
   Com o laudo atual vencido: "O laudo atual venceu. Pedir nova coleta à empresa responsável."
7. **ART sem arquivo.** O plano com o número da ART e sem o arquivo mostrava o número e escondia o botão, sem
   explicar. Agora o cartão avisa: "Arquivo da ART não anexado ao plano. Pedir a cópia à empresa responsável."

Testes:
- `pmoc-c4.test.ts`: assinaturas no modelo e no PDF;
- `pmoc-documento.test.ts`: contato do RT e recomendações;
- `pmoc-ambientes-documento.test.ts`: atividade;
- `pmoc-c-ui.test.ts`: cartão, formulário do mês e avisos do laudo;
- `pmoc-c-pg.test.ts`: rota nova com 200, 400, 404, 403 e 401;
- `portal-cerca-local.test.ts`: a rota nova na cerca do local.

## Decisões do Edione (23/12)

| Decisão | Resposta | O que foi feito |
|---|---|---|
| D-25 Valores da RE 9/2003 no laudo | Sim, opcionais | Sete campos no cadastro do laudo, cada um com o limite ao lado. O valor fora do limite fica marcado no escritório, no portal e no documento do plano. O resultado continua o do laboratório. |
| D-26 Links das OS no PDF | Como está | Nada muda: o link vence depois de 180 dias sem envio (SEG-12). |
| D-27 Plano encerrado no portal | 5 anos | O plano encerrado fica no portal por 5 anos depois do fim, com o selo. |
| D-28 Aprovação do RT no sistema | Sim, opcional | No "Enviar ao cliente" do plano, o RT aprova o mês encerrado. O PDF do mês mostra nome, registro, data e hora. As linhas de assinatura continuam; o texto não diz que substitui a assinatura. |
| D-29 Registro que muda depois da aprovação | Sim | O PDF e a tela dizem a data e o que mudou. O RT aprova de novo em um clique. |
| D-30 Equipamento de proposta recusada | Manter | O equipamento fica no cadastro do cliente. |
| D-31 Assinatura do RT no plano pelo sistema | Esperar a J2 | Nada muda até a resposta do RT. |

Limites da RE 9/2003 usados na D-25 (conferir com o RT, pergunta J9): CO₂ até 1.000 ppm; temperatura 23 a 26 °C no
verão e 20 a 22 °C no inverno; umidade 40 a 65% no verão e 35 a 65% no inverno; velocidade do ar até 0,25 m/s;
aerodispersoides até 80 µg/m³; fungos até 750 ufc/m³; relação interno/externo até 1,5. Temperatura e umidade marcam
fora só quando passam das duas faixas.

### Registro que muda depois da aprovação (D-29)

- Ao aprovar, o Frivo guarda o que o RT viu no mês. Quando o registro muda, o plano, a janela "Enviar ao cliente" e o PDF
  mostram "Alterado depois da aprovação em DD/MM" e a lista do que mudou. O RT usa "Aprovar de novo", em um clique.
- Conta como alteração: situação, data, técnico e observação de cada equipamento; equipamento incluído ou retirado;
  respostas do formulário; ocorrência registrada, alterada ou excluída.
- Não conta: a visita prevista que ficou atrasada com o tempo, o nome corrigido no cadastro e a ocorrência resolvida.
- A aprovação feita antes do SQL `2027-07-06_pmoc_aprovacao_conteudo.sql` continua valendo, sem comparação.

## Perguntas para o responsável técnico

Quadro para o Edione levar ao RT. Uma pergunta por linha.

| Nº | Pergunta | Por que importa no Frivo |
|---|---|---|
| J1 | Abaixo de 5 TR (60.000 BTU/h), o plano sem RT e sem ART atende à Lei 13.589? | Hoje o Frivo aceita plano sem RT. |
| J2 | A aprovação do RT registrada no sistema vale, ou o CREA pede assinatura ICP-Brasil ou de próprio punho? | D-28 é opcional e não substitui a assinatura. |
| J3 | Qual periodicidade do laudo do ar adotar por padrão (estado e município)? | A validade sugerida hoje é de 6 meses. |
| J4 | O acesso ao PMOC pelo portal no celular atende ao "disponível no local"? | Define se o cliente precisa de cópia impressa. |
| J5 | Por quanto tempo guardar o registro de execução e os laudos? | D-27 adotou 5 anos. |
| J6 | Mostrar telefone e e-mail do RT ao cliente e no PDF precisa do aceite do RT (LGPD)? | O PDF e o portal mostram o contato do RT. |
| J7 | É preciso nomear uma pessoa física como responsável pelo estabelecimento? | O documento usa o cliente e o local. |
| J8 | A NBR 13971 exige algum campo de registro além de data, executor, atividade e aprovação? | A norma é paga e não foi lida. |
| J9 | Os limites da RE 9/2003 da D-25 estão corretos e atualizados? | A tela marca o valor fora do limite. |
| J10 | A assinatura do cliente no plano pelo link (nome, CPF, desenho, data e IP) é aceita na fiscalização, ou é preciso a via em papel? | O sistema oferece as duas e não diz que uma substitui a outra. |

## Medição (QA, 22/12)

Roteiro automático com o login do portal da Clínica Vitta e o caminho que o cliente faz. Cada PDF foi baixado e
conferido.

| Passo | 1440 | 390 |
|---|---|---|
| Login › Documentos | 1 clique | 2 cliques (Mais › Documentos) |
| RT, registro, ART e contato do RT | Na tela, sem clique | Na tela, sem clique |
| Documento do plano (8 páginas, ART anexada no fim) | +1 clique | +1 clique |
| Arquivo da ART | +1 clique | +1 clique |
| Registro do mês (novembro de 2026: 8 equipamentos, 8 realizadas, assinaturas) | +1 clique (o mês já vem escolhido) | +1 clique |
| Laudo do ar (vencido em 15/10/2026, com o aviso) | +1 clique | +1 clique |
| Erro de tela, de console ou de API | Nenhum | Nenhum |

Uma pessoa que conhece o portal faz o caminho em menos de 2 minutos. O tempo das telas no QA ficou abaixo de 1
segundo por passo. Os 5 minutos dependem do cadastro: no QA, o plano "PMOC 2027 — Clínica Vitta (12 locais)" não
tem o arquivo da ART e o local não tem laudo. O portal agora mostra os dois avisos (`fiscal-portal-avisos`).

Dados do QA usados: o laudo vencido da Matriz (cadastrado pela API do escritório) e a imagem da ART do plano
"PMOC 2026/2027" (gravada no QA). O plano de QA do D-20 foi desativado para não poluir o portal.

Prints:
- `d25-laudo-form`, `d25-laudo-lista` e `d25-portal-laudo` (1440 e 390), `d28-aprovar-antes-1440`, `d28-aprovar-depois` (1440 e 390) e `d28-pdf-aprovacao`
- `fiscal-portal-plano` (1440 e 390): o cartão do plano completo;
- `fiscal-portal-avisos` (1440 e 390): ART sem arquivo e local sem laudo;
- `fiscal-pdf-registro-assinaturas`: a seção 4 do registro do mês;
- `fiscal-pdf-recomendacoes`: a seção 8 do documento do plano.
