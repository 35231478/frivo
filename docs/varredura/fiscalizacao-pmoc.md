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
| Registro da execução: data, executado, aprovado | Portaria 3.523, art. 6º; Anexo I | Por OS. O mensal ficava só no escritório e não tinha assinatura. | Registro do mês no portal, com o executor (técnico e observação) e as linhas do RT e do estabelecimento |
| Recomendações em falha e emergência | Anexo I | Não havia | Nova seção no documento do plano |
| Qualidade do ar (CO₂, temperatura, umidade, fungos, aerodispersoides) | Lei 13.589, art. 3º; RE 9/2003 | Laudo do laboratório anexado, com validade | Aviso de laudo faltando ou vencido. Os valores medidos ficam no arquivo do laboratório (D-25). |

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

## Decisões para o Edione

- **D-25 Valores da RE 9/2003 no cadastro do laudo** (CO₂, temperatura, umidade, velocidade do ar, aerodispersoides,
  fungos e relação interno/externo). Recomendação: não agora. O laudo do laboratório já traz os valores e é o que o
  fiscal confere. Cadastrar os números só se for para gerar alerta automático de não conformidade.
- **D-26 Links das OS dentro do PDF.** Quem abre fora do portal tem o link vencido depois de 180 dias sem envio
  (SEG-12). Um fiscal com o PDF impresso ou encaminhado pode cair em "link vencido". Recomendação: manter a segurança.
  O fiscal confere pelo portal, ou o escritório reenvia o relatório.
- **D-27 Quanto tempo o plano encerrado fica no portal.** Hoje são 12 meses depois do fim. Recomendação: 5 anos, se a
  dúvida J5 confirmar o prazo de guarda.
- **D-28 Aprovação do RT no sistema.** O Anexo I tem as colunas "Executado" e "Aprovado". Hoje a aprovação é a
  assinatura do RT no papel (seção 4). Recomendação: um "Aprovar o mês" do RT no escritório, com nome, data e hora no
  PDF. Depende da dúvida J2.

## Dúvidas jurídicas (para advogado ou engenheiro de segurança)

- **J1. RT e ART para sistema pequeno.** A Portaria 3.523 exige RT acima de 5 TR (60.000 BTU/h). A Lei 13.589 exige o
  PMOC para todo ambiente de uso público e coletivo. Abaixo de 5 TR, plano sem RT e sem ART atende?
- **J2. Assinatura eletrônica.** A aprovação do RT e o ciente do estabelecimento valem com assinatura eletrônica
  simples (registro no sistema)? Ou o fiscal e o CREA pedem assinatura ICP-Brasil ou de próprio punho?
- **J3. Periodicidade do laudo do ar.** A RE 9/2003 não fixa a mesma periodicidade para todo caso, e há regra estadual
  e municipal. A validade padrão de 6 meses do Frivo é escolha do produto. Qual periodicidade adotar por padrão?
- **J4. "Disponível no local".** O acesso pelo portal no celular atende? Ou o estabelecimento precisa manter cópia
  impressa e assinada no local?
- **J5. Prazo de guarda dos registros.** Por quanto tempo o cliente e a empresa precisam guardar o registro de
  execução e os laudos? A infração sanitária da Lei 6.437/1977 prescreve em 5 anos (a confirmar). Ligado à D-27.
- **J6. Dados do RT.** Mostrar o telefone e o e-mail do RT ao cliente e no PDF segue o Anexo I. É dado pessoal (LGPD):
  basta o cadastro profissional, ou é preciso o aceite do RT?
- **J7. Telefone do estabelecimento e do proprietário.** O Anexo I pede o proprietário, o locatário ou o preposto, com
  telefone. O documento usa o cliente e o local. É preciso nomear uma pessoa física como responsável pelo
  estabelecimento?
- **J8. NBR 13971:2014.** A norma é paga e não foi lida. Confirmar com o texto comprado se ela exige algum campo de
  registro além de data, executor, atividade e aprovação.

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
- `fiscal-portal-plano` (1440 e 390): o cartão do plano completo;
- `fiscal-portal-avisos` (1440 e 390): ART sem arquivo e local sem laudo;
- `fiscal-pdf-registro-assinaturas`: a seção 4 do registro do mês;
- `fiscal-pdf-recomendacoes`: a seção 8 do documento do plano.
