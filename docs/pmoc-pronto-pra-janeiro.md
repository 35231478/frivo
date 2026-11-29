# PMOC pronto pra janeiro

Pedido do Zé: fechar o módulo PMOC para o cliente novo que vai usá-lo sozinho em janeiro.

- **Parte 1:** varredura de ponta a ponta, como uma empresa nova usando sozinha.
- **Parte 2:** as lacunas de especialista, à luz da Lei 13.589/2018, da Portaria 3.523/98, da RE 09/2003 e da NBR 13971.
- **Entregas:**
  - **PR A**, com as correções de baixo risco, cada uma com teste.
  - **Propostas dos PRs B e C** para as lacunas. Elas **não** foram construídas: esperam a aprovação.

🟢 **Sem SQL.** Nada muda no banco, e nenhum dado existente é alterado: os relatórios já gerados mantêm o tipo gravado.

Tudo foi feito no banco **local**, com empresa, clientes e pessoas **fictícios**. Os prints estão em `docs/prints/pmoc-janeiro/`.

## Parte 1 — a varredura

### Como foi feita

O caminho inteiro foi percorrido como uma empresa nova, a **"Ventura Climatização (fictícia)"**:

1. **Empresa nova:** criada pela rota da tela "Nova empresa". A gestora entra pela primeira vez e passa pela troca de senha.
2. **Plano novo:**
   - cliente "Clínica Boa Saúde (fictícia)", com 2 unidades e 4 splits;
   - plano criado do zero, com os equipamentos, o cronograma (preventiva mensal, dia 10) e a publicação, que gerou 24 OS.
3. **Execução no app:** a técnica "Rita Campos (fictícia)", no app do celular, fez a OS de dezembro: checklist do tipo, medição de temperatura e conclusão.
4. **O que voltou ao plano:**
   - aba Cronograma e Histórico;
   - relatório da OS;
   - documento PDF;
   - envio por link.
5. **Ciclo de vida:**
   - equipamento **levado para a unidade de outro cliente**;
   - equipamento **inativado**;
   - **renovar**;
   - **expirar** (data no banco local);
   - **inativar o plano**.
6. **Isolamento e permissão:**
   - outra empresa abre, baixa, lê o cronograma e apaga o plano: dá **404** em tudo, e a tela mostra "Página não encontrada";
   - a técnica tenta a tela do PMOC e volta ao app.
7. **Importação por planilha, portal e QR:** conferidos no código.
8. **Tamanhos de tela:**
   - **390 px:** sem rolagem lateral em nenhuma tela;
   - **1366 px.**

### Achados

| # | Achado | Gravidade | Situação |
|---|---|---|---|
| 1 | **Equipamento levado para a unidade de OUTRO cliente continua no plano.** O que acontecia:<br>• o cronograma seguia gerando OS da Clínica com ele (12 OS futuras no teste);<br>• o documento da Clínica o listava em "Delta Matriz", a unidade do outro cliente;<br>• a renovação o levava para o plano novo. | **alta** | ✅ **Corrigido.** Uma regra só (`lib/pmoc › situacaoNoPlano`): o plano cobre o equipamento **ativo e do mesmo cliente**. O de outro cliente:<br>• não gera OS;<br>• sai do documento, da renovação e da cópia;<br>• não conta para publicar;<br>• aparece no editor com o selo **"outro cliente"**, que explica o porquê.<br>Para tirá-lo das OS já geradas, basta o "Reagendar atividades", que já existe. |
| 2 | **O relatório da OS do PMOC saía sem RT e sem ART.** A assinatura ficava "Responsável técnico" em branco: o relatório só lia o RT do contrato, e a OS gerada pelo cronograma não tem contrato. | **alta** | ✅ **Corrigido.** Uma regra só (`lib/pmoc-rt-relatorio`): a OS que veio de um plano mostra o plano, a ART e o RT dele (nome e registro). A OS de contrato segue com os do contrato. Vale nos três documentos: o geral, o da atividade e o por equipamento. |
| 3 | **Todo relatório geral saía como "RELATÓRIO DE MANUTENÇÃO — PMOC"**, até OS corretiva de empresa sem PMOC. | média | ✅ **Corrigido.** "PMOC" só na OS que veio de um plano; as outras são "Relatório de manutenção". Os relatórios já gerados não mudam (sem UPDATE). |
| 4 | **Formulário do plano: o erro aparecia no topo e fora da tela.** Ficava 440 px acima no desktop e 924 px no celular. Nenhum campo era marcado, e só o 1º erro aparecia. | média | ✅ **Corrigido.** Agora o editor segue o **padrão único de erro no campo**:<br>• cada campo é marcado com a mensagem embaixo;<br>• a faixa vira resumo ("3 campos para corrigir", com atalho para cada campo);<br>• rola e foca o primeiro campo, abrindo a aba Identificação quando a pessoa publica de outra aba;<br>• as rotas de criar e salvar respondem `{ erro, campos }`;<br>• "Publicar" marca RT, CREA e ART no próprio campo. |
| 5 | **Publicar contava o equipamento inativo** (e o de outro cliente). | média | ✅ **Corrigido**, na tela e no servidor, com a mesma conta. |
| 6 | **Quem tem só o perfil PMOC não conseguia montar o plano:** as listas de cliente, unidade e equipamento vinham vazias, porque as rotas exigiam Clientes ou Equipamentos. | média | ✅ **Corrigido.**<br>• Quem **cria ou edita** PMOC lê a lista básica de clientes (nome, documento, telefone, cidade) e as unidades.<br>• Quem **vê** PMOC lê os equipamentos.<br>• Nada de escrita. |
| 7 | **OS geradas sem técnico nem equipe.** No exemplo, as 24 OS do ano tiveram de ser atribuídas uma a uma. O **sino** conta todas como "OS sem técnico" no dia da publicação, inclusive a de daqui a 11 meses. | **alta** | 🟡 **Decisão** (proposta **B1**). |
| 8 | **Inativar o plano, voltar para rascunho ou encurtar a validade deixa as OS futuras na agenda** (23 no teste). O modal avisa, mas o cancelamento é uma OS por vez. | média | 🟡 **Decisão** (proposta **B2**). |
| 9 | **Equipamento inativado continua nas OS futuras já geradas** (11 no teste). | média | ⚪ Hoje resolve com "Reagendar atividades", que retira o equipamento das OS que não começaram. A proposta **B2** faz isso sozinho. |
| 10 | **Plano expirado ainda pode ser enviado ao cliente.** | baixa | 🟡 **Decisão:** bloquear ou enviar com o aviso "vigência encerrada". |
| 11 | Na lista, **a coluna "Equipamentos" contava os inativos**. | baixa | ✅ **Corrigido:** conta os que o plano cobre. |
| 12 | Na lista, **o filtro sem resultado dizia "Crie o primeiro plano"**, mesmo para quem já tem planos. | baixa | ✅ **Corrigido:** "Nenhum plano nesta situação. Troque o filtro…". |
| 13 | No **celular**, o plano inativo não tinha o selo "Inativo" na lista. | baixa | ✅ **Corrigido.** |
| 14 | **Documento do plano, assinatura do RT:**<br>• a ART saía cortada ("ART ART-...");<br>• o registro repetia o prefixo ("CREA CREA-GO…"). | baixa | ✅ **Corrigido:**<br>• ART inteira, numa linha própria;<br>• "CREA" só quando a pessoa não o digitou.<br>CFT e CRT também são respeitados. |
| 15 | **A dica "Cita a Lei 13.589…" aparecia mesmo com o texto próprio da empresa**, afirmando o que talvez o texto não cite. | baixa | ✅ **Corrigido:** a dica só aparece com o texto do Frivo. |
| 16 | **As abas "em breve" aparecem para o cliente novo** (Planejamento, Recomendações e Anexos). | baixa | 🟡 **Decisão:** esconder até existirem. Elas foram uma decisão da Etapa 1 e estão nos testes. |
| 17 | **O cabeçalho do plano tem até 7 botões.** No celular, viram 3 linhas. | baixa | 🟡 **Decisão:** juntar Renovar, Criar cópia e Inativar num menu "Mais". |
| 18 | O campo "Registro CREA" não fala em CFT ou CRT (técnico industrial). | baixa | 🟡 **Decisão:** rótulo "Registro (CREA/CFT/CRT)". O documento já respeita o prefixo. |
| 19 | **Dois planos publicados no mesmo local e na mesma época não são barrados**, e o plano não se liga a um contrato. Resultado: pode haver OS em dobro com a recorrência do contrato. | média | 🟡 **Decisão** (proposta **B3**). |
| 20 | **O documento do plano não mostra o que foi executado:** só o previsto. | média | Lacuna **(a)**: proposta **B4**. |

**Conferido e sem achado:**
- **Isolamento entre empresas:** 404 nas rotas e na tela.
- **Técnico sem PMOC:** volta ao app.
- **Vigência invertida:** recusada.
- **Uma OS por local:** a geração separa Sede e Anexo.
- **App do técnico:** usa o checklist do tipo do equipamento, com medição.
- **Renovação:** leva o cronograma.
- **Link público do documento:** funciona.
- **Importação por planilha:**
  - o plano entra como rascunho;
  - aceita só equipamentos ativos do mesmo cliente;
  - avisa quando falta equipamento.
- **Aviso de vencimento:** registrado no histórico.

## Parte 2 — lacunas de especialista

| | Lacuna | O que existe | O que falta | Esforço |
|---|---|---|---|---|
| **(a)** | **Plano de atividades por tipo de equipamento, com periodicidade; planejado × executado** | **Planejado:**<br>• a periodicidade fica no item do cronograma, por tipo de OS;<br>• o documento lista o checklist **Geral** de cada tipo.<br>**Executado:**<br>• cada execução liga item × equipamento × mês à OS (`PmocExecucao`);<br>• a OS sabe o que foi feito, equipamento por equipamento. | **No documento:**<br>• seção "Registro das execuções": previsto, feito, atrasado, cancelado, com data, OS e técnico;<br>• o % cumprido;<br>• o checklist do **tipo de OS** do item (hoje sai só o Geral).<br>**Periodicidade por atividade:** "filtro mensal, serpentina trimestral" dentro do mesmo tipo. | **M** sem SQL (planejado × executado e checklist certo).<br>**G** com SQL (periodicidade por atividade). |
| **(b)** | **Relatório periódico de execução para o cliente** | Relatório por OS (`RelatorioOs`), com link, PDF e aprovação. | Relatório **mensal do plano**:<br>• tudo o que foi feito no mês, com as ocorrências e as pendências;<br>• enviado pelo mesmo "Enviar ao cliente". | **M** sem SQL, se for gerado na hora (link do plano + mês).<br>**G** com envio automático todo mês. |
| **(c)** | **Recomendações técnicas ligadas ao equipamento e viráveis em orçamento** | • **Ocorrências** do plano: equipamento, gravidade, resolução e anexo.<br>• **Serviços adicionais** na OS.<br>• Colunas já reservadas, nunca gravadas: `orcamentoId`, `osCorretivaId`, `origem`.<br>• Aba "Recomendações": só "em breve". | • O técnico registrar a recomendação **no app**.<br>• "Virar orçamento" (e OS corretiva) a partir da ocorrência.<br>• A situação no documento. | **M** (as colunas já existem). |
| **(d)** | **Análise da qualidade do ar** (laudo semestral, RE 09/2003) | Nada. | • Laudo como anexo do plano: data da coleta, laboratório, arquivo e validade.<br>• **Alerta de vencimento** (o mesmo do plano).<br>• O laudo no documento e no portal. | **M** com SQL (uma tabela nova).<br>**G** com os parâmetros (CO₂, fungos, aerodispersoides…) conferidos contra os limites da RE 09. |
| **(e)** | **O que o cliente vê do PMOC no portal** | O portal **não lê o PMOC**: mostra os relatórios das OS e as ARTs dos contratos. | • Os planos do cliente, com a vigência, o documento (link) e a situação.<br>• Depois: o mês a mês (b) e o laudo (d). | **P** (lista + link do documento, gerado na hora).<br>**M** com (b) e (d). |
| **(f)** | **QR do equipamento mostrando a situação do PMOC** | A página do QR mostra as últimas 5 OS e a próxima atividade. Nada do plano. | "Coberto pelo PMOC X, vigente até …", a última manutenção do plano, a próxima e o RT. | **P** |
| **(g)** | **Painel de PMOC para o gestor** | No painel inicial:<br>• vigentes, vencendo e expirados;<br>• avisos sem ciência. | • **OS do plano atrasadas.**<br>• **% cumprido** por plano e geral.<br>• Planos sem técnico.<br>• O que vence no mês. | **M** (sem SQL). |

As referências legais do texto padrão do plano estão corretas (Lei 13.589/2018, Portaria 3.523/GM/MS/1998, RE ANVISA 09/2003,
NBR 13971 e NBR 16401).

## Proposta — próximos PRs, em ordem de valor

### PR B: o plano que roda sozinho e se prova cumprido

- **B1. Técnico ou equipe padrão no plano.**
  - As OS do cronograma já nascem atribuídas, com o mesmo controle de competência da OS.
  - O **sino** passa a contar só as OS sem técnico **do mês corrente**, não o ano inteiro.
  - 🔵 SQL aditivo: uma coluna no plano.
- **B2. Tirar o que não vai acontecer.** Vale ao inativar o plano, voltar para rascunho ou encurtar a validade.
  - O modal que já avisa ganha **"Cancelar as N OS futuras que não começaram"**.
  - Equipamento inativado ou que mudou de cliente sai das OS futuras sozinho: o "Reagendar" automático.
- **B3. Um plano por local.**
  - Avisar ou barrar dois planos publicados no mesmo local e na mesma época.
  - Ligar o plano ao contrato do cliente, para não haver OS em dobro com a recorrência do contrato. Esse ponto é decisão: avisar ou barrar.
- **B4. Planejado × executado** (lacuna **a**, parte M).
  - No documento: seção "Registro das execuções", o % cumprido e o checklist do tipo de OS do item.
- **B5. Painel do gestor** (lacuna **g**): OS do plano atrasadas, % cumprido, planos sem técnico, o que vence no mês.

Esforço: **M a G.** 🔵 por causa do B1; o resto é 🟢. É o PR que mais tira trabalho da gestora e o que prova a execução
ao cliente e à fiscalização.

### PR C: o cliente e a fiscalização enxergam

- **C1. Portal** (lacuna **e**): os planos do cliente, com vigência, situação e o documento.
- **C2. QR do equipamento** (lacuna **f**): a situação do PMOC, a última e a próxima manutenção, e o RT.
- **C3. Laudo da qualidade do ar** (lacuna **d**, parte M):
  - anexo, data, laboratório e validade, com alerta;
  - no documento e no portal;
  - 🔵 SQL aditivo: uma tabela nova.
- **C4. Relatório mensal do plano para o cliente** (lacuna **b**): gerado na hora e enviado pelo mesmo "Enviar ao cliente".

Esforço: **M.** 🔵 por causa do C3.

### Depois (D, menor valor imediato)

- **Recomendações virando orçamento** (lacuna **c**), usando as colunas já reservadas.
- **Periodicidade por atividade** dentro do tipo (lacuna **a**, parte G).
- **Os parâmetros da RE 09** conferidos contra os limites (lacuna **d**, parte G).

## O que mudou no código (PR A)

- **`lib/pmoc-rt-relatorio.ts` (novo):** a regra única do RT e da ART nos relatórios da OS, o registro sem prefixo repetido e o tipo do relatório geral.
- **`lib/pmoc.ts`:** `situacaoNoPlano`, `cobertoPeloPlano`, `contarCobertos`, `mensagemListaVazia` e `errosPublicacao`.
- **Equipamento coberto:**
  - cronograma: `carregarCronograma`;
  - documento: `carregarDocumento`;
  - renovação;
  - cópia;
  - publicar: `PUT /api/pmocs/[id]`;
  - lista e editor.
- **Relatórios:**
  - `gerarRelatoriosDaOs` (o tipo);
  - os três carregadores (o plano da OS);
  - `cabecalho-relatorio`: `LinhasContratoRt` e `AssinaturaRt`;
  - os documentos geral, da atividade e por equipamento.
- **Erro no campo:**
  - o editor do PMOC usa `useErrosDoFormulario`;
  - `POST /api/pmocs` e `PUT /api/pmocs/[id]` respondem `{ erro, campos }`;
  - `ErroPmoc` ganhou o campo, com a resposta pronta em `respostaErroPmoc`.
- **Leitura para quem tem PMOC:** `GET /api/clientes` e `/api/unidades` (criar ou editar PMOC); `GET /api/equipamentos` (visualizar PMOC).
- **Documento do PMOC:** `linhasAssinaturaRt`.

## Testes

- **`pmoc-janeiro.test.ts`:**
  - as regras puras;
  - os três documentos da OS renderizados, com o plano, a ART e a assinatura;
  - a guarda de que nenhum documento lê o RT direto do contrato;
  - a assinatura do documento do plano;
  - a lista vazia;
  - a publicação por campo.
- **`pmoc-janeiro-pg.test.ts`** (PostgreSQL real, rotas reais):
  - o equipamento que mudou de cliente fica fora das OS, do documento, da renovação, da cópia e da publicação;
  - o relatório do plano sai como PMOC, com o RT e a ART do plano, e a OS comum como manutenção;
  - o erro no campo das rotas;
  - quem tem PMOC lê clientes, unidades e equipamentos, e quem só vê não lê clientes;
  - multiempresa.
- **`pmoc-etapa1-ui.test.ts`** (tela):
  - criar vazio marca nome, cliente e unidade, sem chamar o servidor;
  - o erro do servidor cai no campo;
  - publicar marca RT, CREA e ART e põe o equipamento na faixa;
  - publicar de outra aba abre a Identificação e foca o campo;
  - o inativo e o de outro cliente não contam e mostram o selo;
  - a dica legal só com o texto do Frivo.
