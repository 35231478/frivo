# PMOC — comparação com o PMOC de referência (feito à mão por uma empresa de climatização)

Referência: um PMOC de 16 páginas, Rev. 01, feito por uma empresa de climatização para um cliente industrial (61
equipamentos: 36 condicionadores, 14 climatizadores evaporativos, 5 cortinas de ar, 6 exaustores). É o modelo do que
o Frivo deve gerar. Os dados do cliente não entram aqui nem no código. Ficam num arquivo de rascunho fora do
repositório, para um script de carga posterior.

Decisões de 15/12 que valem para tudo abaixo: o plano (PMOC) é o **único** gerador de OS (contrato nunca gera OS);
todo contrato tem RT. Tudo é multiempresa: nenhum texto, rotina ou regra do caso fica no código. Os textos padrão
viram **modelos editáveis por empresa**, com um padrão pronto, e os dados vêm do cadastro. Banco: só aditivo (coluna
nova anulável ou tabela nova), SQL idempotente em `prisma/sql/AAAA-MM-DD_pmoc_<tema>.sql`, no estilo dos que já
existem (`BEGIN; ... ADD COLUMN IF NOT EXISTS ...; COMMIT;`, sem enum, sem UPDATE), com teste
`tests/unit/sql-pmoc-<tema>.test.ts` (PG_TESTE_URL, roda 3 vezes, compara com `prisma db push`).

## O que o Frivo tem hoje (lido no código)

- `Pmoc` (`pmocs`): cliente, **uma** unidade, vigência, status, RT em snapshot (`rtNome`, `rtCrea`), ART (`artId` →
  `Art`), executor padrão, contrato, `descricao` (o texto do plano). `PmocEquipamento` liga os equipamentos.
- `PmocCronograma`: item = escopo (todos, um `TipoEquipamentoCustom` ou um equipamento) × `TipoOs` × `intervaloMeses`
  × dia. `PmocExecucao` = (item, equipamento, AAAA-MM) → OS. Regra de **substituição** em
  `lib/pmoc-cronograma.ts › execucoesDesejadas/prevalece`: no mesmo equipamento e mês fica só o item de maior
  intervalo; no empate, o criado primeiro. O outro **some**.
- Checklist: `ChecklistTipoItem` por tipo de equipamento (geral) e `ChecklistModelo` por tipo de OS (`tiposOsIds`),
  com medições (`grandeza`, `unidade`, faixa). O documento só lê o checklist **geral** (`modeloId: null`,
  `lib/pmoc-documento-server.ts`).
- `PmocConfiguracao.textoPadrao` (um bloco de texto por empresa) e `DESCRICAO_PADRAO_PMOC` em `lib/pmoc.ts`, que ainda
  cita a RE 09/2003 como vigente.
- `LaudoQualidadeAr` por unidade (data, laboratório, validade, conforme/não conforme, arquivo), aviso de vencimento.
- `Equipamento`: `patrimonio` (sai como TAG), marca, modelo, série, `capacidade` (texto), fluido, `setor` e
  `localizacao` (texto livre: o ambiente), `tipoEquipamentoId`. **Não** tem tecnologia, classe nem vínculo com um
  ambiente cadastrado.
- `Unidade`: endereço, telefone, CNPJ do local, `contatoResponsavelId` (→ `ContatoCliente` com nome e cargo).
- `Tecnico`: `crea` (registro com o conselho) e `formacao` (título). `Empresa`: razão social, CNPJ, endereço, contato;
  o registro no CREA da empresa pode vir de `DocumentoEmpresa` tipo `REGISTRO_CONSELHO` (campo `numero`).
- Documento: `lib/pmoc-documento.ts` (modelo) e `lib/pmoc-documento-pdf.ts` (desenho, `lib/pdf/desenho.ts`). Seções
  hoje: capa/identificação, 1 Apresentação e base normativa, 2 Equipamentos cobertos, 3 Cronograma (paisagem, por
  equipamento), 4 Planejado × executado, 5 Planejamento das atividades, 6 Ocorrências, 7 Qualidade do ar,
  assinaturas, ART anexada. Relatório mensal em `lib/pmoc-relatorio-mensal*.ts`.

## Comparação seção por seção

### 1. Identificação do estabelecimento

- **Tem:** razão social e CNPJ (`Cliente`), endereço e telefone (`Unidade`), atividade só como `Cliente.segmento`
  (enum genérico).
- **Falta:** área climatizada total, ocupação fixa, ocupação flutuante (pessoas/dia), horário de funcionamento,
  atividade em texto.
- **Como:** área e ocupações são **somas dos ambientes** (seção 4), com a origem dita ("x m² cotados na planta, o
  restante estimado"). Colunas novas em `unidades` só para o que não é soma ou para sobrepor a soma quando os
  ambientes ainda não foram cadastrados: `horario_funcionamento TEXT`, `atividade TEXT`, `ocupacao_fixa INT`,
  `ocupacao_flutuante INT`. Campo vazio sai como "A preencher" no rascunho e entra na lista de pendências da
  publicação como **aviso**, não como trava (só RT, ART e equipamento travam hoje).

### 1.2 Responsável pelo estabelecimento

- **Tem:** `Unidade.contatoResponsavelId` → `ContatoCliente` (nome, cargo, telefone, e-mail). O documento não lê.
- **Falta:** a seção no documento. Hoje a assinatura "Responsável pelo estabelecimento" imprime o **nome do cliente**
  (empresa), não a pessoa (`assinaturas()` em `lib/pmoc-documento-pdf.ts`).
- **Como:** ler o contato responsável do local no `SELECT_DOCUMENTO`; seção 1.2 e assinatura com nome e cargo.

### 1.3 Responsável técnico e 1.4 empresa executora

- **Tem:** RT no plano (snapshot nome/registro), herdado do contrato (`lib/pmoc-rt-art-do-contrato.ts`), ART do
  cadastro único. Empresa com razão social, CNPJ, endereço, contato.
- **Falta:** título profissional do RT no documento; registro complementar (visto em outro CREA, RNP); registro da
  empresa no CREA.
- **Como:** `pmocs.rt_titulo TEXT` (snapshot de `Tecnico.formacao`, como já é feito com nome e registro);
  `tecnicos.registro_complementar TEXT`. O registro da empresa vem do `DocumentoEmpresa` `REGISTRO_CONSELHO` vigente
  (sem coluna nova). Como todo contrato tem RT, o rascunho que nasce do contrato já traz o título.

### 2.1/2.2 Objetivo, abrangência e exclusões

- **Tem:** um texto livre (`Pmoc.descricao` ou `PmocConfiguracao.textoPadrao`).
- **Falta:** tabela de abrangência por grupo (condicionadores, climatizadores evaporativos, cortinas de ar,
  exaustores) com quantidade e, para condicionadores, a soma da capacidade (BTU/h e TR); o parágrafo de exclusões
  (sistemas de processo que não tratam ar de ambiente ocupado e onde eles são tratados).
- **Como:** coluna `tipos_equipamento_custom.familia_pmoc TEXT` (`CONDICIONADOR` | `CLIMATIZADOR_EVAPORATIVO` |
  `CORTINA_AR` | `EXAUSTOR` | `OUTRO`), que agrupa tipos da empresa (split hi-wall, piso-teto, cassete → condicionador).
  A tabela sai dos equipamentos cobertos. Capacidade somada por função pura que lê o texto de `capacidade` (a mesma
  leitura de `capacidadeDoc`; o que não for número de BTU/h fica fora da soma e é contado à parte). Exclusões: texto do
  plano (chave `EXCLUSOES` dos textos, ver 2.3).

### 2.3 Base legal e 2.4 documentos que compõem o PMOC

- **Tem:** base legal dentro do texto único, citando a RE 09/2003 como padrão de QAI.
- **Falta:** NBR 17037:2023 (substitui a RE 09/2003), NBR 14679, NBR 15848, NRs 06/10/12/35, Lei 6.496/1977 (ART),
  Lei 12.305/2010; a tabela dos documentos que compõem o PMOC (plano e ART: anual; relatórios de execução: mensal;
  laudos de QAI: semestral).
- **Como:** textos por chave, com modelo da empresa e sobreposição por plano. Tabelas novas `pmoc_textos_modelo`
  (`empresa_id`, `chave`, `conteudo`, único por empresa e chave) e `pmoc_textos_plano` (`pmoc_id`, `chave`, `conteudo`,
  único por plano e chave). Padrão em `lib/pmoc-textos-padrao.ts` (sem nome de empresa ou cliente; marcadores
  `{empresa}`, `{cliente}`, `{local}`). Sintaxe mínima: parágrafo, linha com "• " vira item, linha com " | " vira
  tabela. Chaves: `OBJETIVO`, `BASE_LEGAL`, `DOCUMENTOS`, `EXCLUSOES`, `RENOVACAO_AR`, `OPERACAO_PARAMETROS`,
  `OPERACAO_<FAMILIA>`, `RESPONSABILIDADES`, `QAI`, `LIMPEZA`, `FALHAS`. Compatibilidade: plano com `descricao`
  preenchida continua saindo com ela como "Apresentação" (ninguém perde o texto que escreveu).

### 3. Inventário

- **Tem:** tabela "Equipamentos cobertos": TAG (`patrimonio`), descrição, tipo, capacidade, local.
- **Falta:** tecnologia (inverter/convencional/não informada), classe do ambiente, ambiente atendido como cadastro,
  agrupamento por setor, uma tabela por família (climatizador e ventilação têm colunas diferentes), total de unidades e
  de capacidade, marca do que está "a identificar". A referência manda modelo, série e fluido para um anexo que não
  veio; o Frivo já tem esses dados e pode gerar o anexo.
- **Como:** `equipamentos.tecnologia TEXT` (`INVERTER` | `CONVENCIONAL`; vazio = não informada). Classe e ambiente
  vêm de `equipamentos.ambiente_id` (seção 4). Documento: tabelas por família, com linha de grupo por setor; anexo
  "Inventário detalhado" com modelo, série, fluido, tensão e unidade externa (dados que já existem).

### 4. Ambientes climatizados, correspondência com a planta e carga térmica

- **Tem:** só o texto `setor`/`localizacao` no equipamento.
- **Falta:** o ambiente como cadastro: área (m²), origem da área (cotada na planta, estimada pelo desenho, estimada por
  analogia, informada), nome na planta, ocupantes fixos, ocupantes flutuantes por dia, carga térmica estimada e como
  foi estimada, capacidade instalada (soma dos equipamentos), classe E/P, observação; o quadro de correspondência com
  a planta e a nota do método de estimativa.
- **Como:** tabela nova `ambientes` (modelo `Ambiente`), por unidade: `empresa_id`, `unidade_id`, `setor`, `nome`,
  `area_m2 DECIMAL(10,2)`, `area_origem TEXT`, `nome_planta TEXT`, `ocupantes_fixos INT`, `ocupantes_flutuantes INT`,
  `uso TEXT` (escritório/apoio, loja, produção, reunião), `carga_extra_btuh INT`, `carga_termica_btuh INT`,
  `carga_origem TEXT` (`ESTIMADA` | `INFORMADA`), `classe TEXT` (`E` | `P`), `renovacao_ar TEXT`,
  `vazao_ar_exterior_ls DECIMAL`, `observacao TEXT`, `ordem`, `ativo`. Mais `equipamentos.ambiente_id` (SET NULL).
  Escolher o ambiente no equipamento preenche `setor`/`localizacao` (telas antigas seguem iguais). Botão "Criar
  ambientes a partir dos equipamentos" (pares distintos setor/localização da unidade) no lugar de UPDATE em SQL.
  A estimativa é uma função pura com fatores por empresa: `pmoc_configuracoes.fatores_carga JSONB` (BTU/h por m² por
  uso, por ocupante fixo, por flutuante, flutuante em reunião), com padrão no código. A nota do documento é gerada dos
  fatores usados, e os números saem marcados como estimados. Alerta interno (fora do PDF) quando a carga estimada
  passa da capacidade instalada.

### 4.2 Renovação de ar (NBR 16401-3)

- **Falta tudo.** **Como:** vazão mínima de ar exterior por ambiente = L/s por pessoa × ocupantes + L/s por m² × área
  (fatores no mesmo JSON de configuração, padrão do nível 1 de escritório); colunas `renovacao_ar` (natural, mecânica,
  ar exterior tratado, não verificada) e `vazao_ar_exterior_ls` (medida, opcional). Texto pela chave `RENOVACAO_AR`. O
  indicador de controle é o CO₂ do laudo semestral.

### 5.1 Classe do ambiente (E/P) muda a periodicidade

- **Falta:** a classe e o efeito dela no cronograma. O item do cronograma filtra por tipo ou equipamento, não por
  classe: hoje, para fazer E/P, seriam itens por equipamento (36 × 5 serviços).
- **Como:** classe no `Ambiente`; o equipamento herda. Equipamento sem ambiente entra como E e aparece em pendência.
  No cronograma: filtros novos `pmoc_cronogramas.familia_pmoc TEXT` e `pmoc_cronogramas.classe_ambiente TEXT` em
  `equipamentoNoItem` (vazio = não filtra; comportamento atual intacto).

### 5.2–5.4 Rotinas por tipo de equipamento

- **Tem:** checklist por tipo de equipamento e por tipo de OS (`ChecklistModelo`). Não há "serviço" com código, o que
  inclui e periodicidade por classe. O documento mostra só o checklist geral (seção "Planejamento das atividades").
- **Falta:** a biblioteca de rotinas: por família, serviços com código (LS, VT, LQ, LC, IA para condicionador;
  climatizador, cortina e exaustor com as suas), "o que inclui", atividades numeradas, periodicidade na classe E e na
  P, mês no ciclo, e o tipo de OS que executa.
- **Como:** tabela nova `pmoc_servicos` (`empresa_id`, `familia_pmoc`, `codigo`, `nome`, `descricao`,
  `atividades TEXT[]`, `meses_classe_e INT`, `meses_classe_p INT` (vazio = igual à E), `mes_no_ciclo INT DEFAULT 0`,
  `tipo_os_id` (SET NULL), `ordem`, `ativo`; único por empresa, família e código). Padrão em
  `lib/pmoc-servicos-padrao.ts`, aplicado pela tela ("Usar rotinas padrão"), nunca por SQL. Ação "Atualizar checklist
  do app" cria ou atualiza o `ChecklistModelo` de cada tipo de equipamento da família para o tipo de OS do serviço
  (mesma fonte para documento e app). Medições (tensão, corrente, retorno, insuflamento, ΔT) usam `grandeza` que já
  existe. Família sem diferença de classe sai no documento como matriz M/T/S/A; condicionador sai como na referência
  (serviço × classe E × classe P + atividades de cada serviço).

### 6. Operação e controle

- **Falta:** parâmetros de operação (tabela), procedimentos por família (condicionador, climatizador evaporativo),
  quadro de responsabilidades.
- **Como:** textos `OPERACAO_PARAMETROS` (tabela), `OPERACAO_CONDICIONADOR`, `OPERACAO_CLIMATIZADOR_EVAPORATIVO`,
  `RESPONSABILIDADES` (marcadores `{empresa}`, `{cliente}`). O procedimento de uma família só sai se o plano tem
  equipamento dela. Exceção de um ambiente (sala com operação 24 h) é sobreposição no plano.

### 7. QAI pela NBR 17037, semestral

- **Tem:** laudo por local, validade sugerida de 6 meses, aviso de vencimento, resultado conforme/não conforme. Texto
  e seção citam a RE 09/2003.
- **Falta:** tabela de parâmetros e valores de referência da NBR 17037 (CO₂, PM10, PM2,5, temperatura, UR,
  velocidade, fungos), os meses de coleta no cronograma anual, ação em caso de resultado fora.
- **Como:** texto `QAI` (com a tabela) no lugar da referência à RE 09/2003; `pmocs.qai_inicio DATE` e
  `pmocs.qai_intervalo_meses INT` para a linha "Q" do cronograma (marco, não gera OS: a coleta é do laboratório);
  `laudos_qualidade_ar.norma TEXT` (padrão "ABNT NBR 17037:2023" no laudo novo). Medidas por parâmetro ficam para
  depois (`parametros JSONB`), se a empresa quiser registrar.

### 8. Limpeza e resíduos; 9. Falhas

- **Falta:** os dois. **Como:** textos `LIMPEZA` (itens) e `FALHAS` (tabela ocorrência | ação imediata | ação
  corretiva), padrão genérico; linha específica de um equipamento (ex.: sala técnica) entra por sobreposição no plano.
  O livro de ocorrências que já existe (`PmocOcorrencia`) segue como registro, separado desta tabela de procedimentos.

### 10. Cronograma anual

- **Tem:** cronograma por equipamento, 12 meses por tabela, com código do serviço (iniciais do nome do tipo de OS,
  `codigosDosServicos`) e data.
- **Falta:** o resumo anual por família (e por classe) com os serviços de cada mês e as linhas Q (QAI) e R (revisão);
  códigos reais (LS, VT…); a regra "cada visita inclui as rotinas de periodicidade menor". Hoje a substituição
  **descarta** o serviço menor no mês: com LQ e LC semestrais no mesmo mês (classe E), uma das duas some.
- **Como:** decisão adotada: esquema por classe (LS/VT/LQ/LC/IA) e cronograma **por equipamento** gerado dele. Botão
  "Montar cronograma pelas rotinas": um item por serviço × classe presente, com `servico_id`, `familia_pmoc`,
  `classe_ambiente`, intervalo da classe e início deslocado por `mes_no_ciclo`. A substituição vira consolidação: a
  execução vencedora guarda os serviços que ela inclui (`pmoc_execucoes.servicos_inclusos TEXT[]`), nenhuma OS a mais
  é criada, e o checklist do equipamento na visita é a união dos modelos desses serviços, congelada ao iniciar
  (`pmoc_execucoes.checklist_modelos_ids TEXT[]`). Documento: resumo anual em retrato (família/classe × 12 meses, a
  célula com o código de maior periodicidade e a contagem dos incluídos), linhas Q e R; o cronograma por equipamento
  vira anexo, com a mesma regra de quem prevalece. Não depende de quais OS já foram geradas (como hoje).

### 11. Ficha de execução (LS/VT/LQ/LC/IA)

- **Tem:** o relatório da OS (checklist, medições, fotos antes/depois, assinatura do técnico e aceite do cliente em
  `OsAceite`) e o link dele no planejado × executado.
- **Falta:** o serviço executado por equipamento (os códigos) no relatório e no documento; o modelo de ficha impresso
  no plano.
- **Como:** o relatório da OS do PMOC mostra, por equipamento, "Serviços: LQ + LS + VT" a partir de `PmocExecucao`; o
  documento traz a ficha em branco gerada dos códigos dos serviços do plano e das medições (`grandeza`) dos checklists,
  sem texto fixo de empresa.

### Controle de revisões e código do documento

- **Falta:** código ("PMOC-XXX-001"), número da revisão, quadro de revisões (rev., data, descrição, elaboração, RT).
- **Como:** `pmocs.codigo TEXT`, `pmocs.revisao INT`; tabela `pmoc_revisoes` (`pmoc_id`, `numero`, `data`,
  `descricao`, `elaborado_por`, `rt_nome`, `snapshot JSONB`): uma linha a cada publicação ou republicação, com o
  conteúdo congelado (rotinas e textos daquela revisão). Código e revisão no cabeçalho corrido.

## Qualidade do PDF (`lib/pmoc-documento-pdf.ts`)

Problemas encontrados no código atual:

1. **Página quase vazia.** `cronograma()`, `cumprimento()` e `planejamento()` começam sempre com `d.novaPagina(...)`.
   Plano sem OS gera uma página em paisagem só com "O plano ainda não gerou ordens de serviço..."; plano sem item
   gera uma página só com "Este plano ainda não tem cronograma cadastrado.". Mudar: folha nova só quando muda a
   orientação; seção sem conteúdo sai como uma linha no fluxo ou não sai.
2. **Texto cortado.** No cronograma e no planejado × executado a coluna do equipamento usa `d.caber(...)`, que corta
   com reticências (TAG + descrição e local). Mudar: quebrar em linhas e calcular a altura da linha, como `tabela()`.
3. **Tabela partida no fim.** `tabela()` só reserva o cabeçalho e cerca de uma linha no começo; nada impede a última linha (ou a
   legenda) de ir sozinha para outra folha. A própria referência tem esse defeito (uma folha com uma linha de tabela e
   a legenda; um título de grupo sozinho no pé da folha). Mudar em `lib/pdf/desenho.ts`: `alturaTabela()`; tabela que
   cabe numa folha usa `manterJunto`; nunca menos de 3 linhas no topo ou no pé; linha de grupo presa às 2 seguintes;
   `secao()` presa ao primeiro bloco (título + cabeçalho + 2 linhas, não só 60 pt); legenda presa às últimas linhas.
4. **Caracteres que somem.** A Helvetica padrão não tem ΔT, CO₂, ≈, ☐; `limpo()` apaga sem avisar ("CO₂" vira "CO",
   "≈ 18" vira " 18"). Mudar: embutir uma fonte TTF em subconjunto, como `lib/pdf/executado-por.ts` já faz com
   `@pdf-lib/fontkit`, ou ao menos trocas em `TROCAS` (₂→2, Δ→"dif.", ≈→"aprox.", ☐→"[ ]").
5. **Norma desatualizada.** Seção de laudos cita "Resolução RE nº 09/2003 da Anvisa" e `DESCRICAO_PADRAO_PMOC` lista a
   RE 09/2003 como padrão vigente. Trocar pela NBR 17037:2023 (a RE só como "substituída").
6. **Assinatura errada.** "Responsável pelo estabelecimento" sai com o nome do cliente (empresa). Usar a pessoa do
   contato responsável do local, com o cargo.
7. **Numeração fixa.** As seções são numeradas à mão (3 a 7). Com seções que somem, numerar no desenho e gerar as
   referências cruzadas ("ver Seção 4", "Tabela 5.1") pelo mesmo contador: evita as remissões quebradas da referência.
8. **Texto com cara de gerado.** O texto padrão abre com frase genérica ("elaborado para garantir a qualidade do ar
   interior, a segurança dos ocupantes e o bom desempenho...") e fecha com um resumo do que o plano contém. Trocar
   pelos textos-modelo curtos, no tom da referência: objetivo com a lei e o anexo da portaria, frases com dado do
   cadastro, sem frase que explica a tabela (a regra DOC-80 já vale), sem adjetivo, sem promessa.
9. **Cabeçalho e rodapé.** Incluir código e revisão no cabeçalho e o CNPJ e registro da empresa executora no rodapé,
   como a referência.

Os testes `tests/unit/varredura-docs-pmoc.test.ts` e `tests/unit/pmoc-documento.test.ts` fixam frases e estruturas
atuais: o PR de qualidade atualiza esses testes no mesmo PR.

## Pontos para levar ao Edione

1. **Dois esquemas de rotina para condicionadores.** Pág. 10: Tabelas 5.1/5.2 com LS/VT/LQ/LC/IA por classe E/P.
   Pág. 11: outra "5.1" e outra "Tabela 5.1" só com M/T/S/A e itens diferentes. Divergências concretas: limpeza da
   condensadora trimestral (M/T/S/A) × semestral (LC); higienização da serpentina semestral para todos × LQ trimestral
   na classe P; pressões e superaquecimento só no M/T/S/A; "higienização completa" anual que repete a LQ.
   **Adotado:** o esquema por classe.
2. **Numeração repetida.** Seções 5.1 e 5.2 e Tabelas 5.1 e 5.2 aparecem duas vezes (climatizadores também é
   "5.2/Tabela 5.2").
3. **Cronograma por sistema esconde a LQ da classe P.** As letras M/T/S/A valem para os 36 condicionadores juntos: o
   "T" de nov e mai é VT na classe E e LQ na classe P; o "S" não diz se é LQ ou LC. **Adotado:** cronograma por
   equipamento gerado das rotinas, com o resumo por família e classe.
4. **Anexos que não vieram.** Anexo B (inventário com modelo, série e fluido; programação por TAG) e Anexo C (laudos)
   são citados e não estão no documento. A Seção 5.2 remete a uma "Seção 10.1" que não existe.
5. **Inspeção anual:** a Tabela 5.1 diz "junto com a primeira limpeza química do ciclo" (fev na classe E, nov na P);
   o cronograma põe a anual em agosto. Qual vale?
6. **Carga térmica fora do próprio critério.** A nota diz 800 BTU/h por m² em produção e logística; a Sala do PCP
   (setor Produção) foi calculada com 600, a Sala P.A. (classe E) com 800 e o refeitório (classe P) com 600. O fator
   segue o uso do ambiente ou a classe?
7. **Carga acima da capacidade.** Em 20 dos 32 ambientes a carga estimada passa da capacidade instalada (loja e
   refeitório com folga grande). O documento não comenta. Entra no PMOC como recomendação ou fica só como alerta
   interno?
8. **Áreas da planta.** A nota da 4.1 lista três ambientes com área cotada na planta (RH, DP/RH, SESMT) que parecem
   corresponder a ambientes que saíram com área estimada e diferente. Confirmada a correspondência, área total e carga
   mudam.
9. **Ambientes só dos condicionadores.** Climatizadores, cortinas e exaustores (produção) não têm ambiente, área,
   ocupação nem classe; 10 climatizadores e 1 exaustor estão "a identificar". Esses ambientes entram na Seção 4?
10. **Ficha de execução só de condicionador.** LS/VT/LQ/LC/IA e os campos (tensão, temperaturas) são de condicionador;
    climatizador, cortina e exaustor não têm código de serviço. Proposta: códigos por família na mesma biblioteca.
11. **Pendências do próprio documento:** horário de funcionamento, contato do responsável e ART "A preencher"; 10
    condicionadores sem tecnologia e 5 sem formato definido. No Frivo, publicar exige o número da ART.
12. **Datas:** a Rev. 01 é de 12/2026 e o cronograma começa em nov/2026 (já passado na emissão). O cronograma começa na
    data da revisão ou na vigência original?
13. **Layout:** uma folha com uma linha de tabela e a legenda, título de grupo sozinho no pé da folha, e a legenda
    "localizações em amarelo" depende de cor (some em impressão P&B).

## Plano de PRs (em ordem, um tema por PR)

**PR 1 — Documento: qualidade do PDF.** `lib/pmoc-documento-pdf.ts`, `lib/pdf/desenho.ts` (manter junto, altura da
tabela, linha de grupo, fonte embutida), `lib/pmoc.ts` (texto padrão sem RE 09 como vigente), `lib/pmoc-documento.ts`
(numeração calculada). SQL: nenhum. Testes: plano sem OS e sem cronograma não gera folha com uma linha só (contar
páginas e texto por página com pdf-lib); nenhuma célula termina em "..."; "CO₂"/"ΔT" saem no texto extraído; última
linha de tabela nunca sozinha; atualizar `varredura-docs-pmoc.test.ts` e `pmoc-documento.test.ts`.

**PR 2 — Identificação do estabelecimento, RT e executora.** `prisma/schema.prisma` (Unidade, Pmoc, Tecnico),
`components/forms/unidades-manager.tsx`, `components/pmoc/pmoc-editor.tsx`, `lib/pmoc-documento*.ts` (seções 1.1–1.4,
assinatura), `lib/pmoc-rt-art-do-contrato*.ts` (título herdado). SQL `..._pmoc_identificacao.sql`: `unidades`
(`horario_funcionamento`, `atividade`, `ocupacao_fixa`, `ocupacao_flutuante`), `pmocs.rt_titulo`,
`tecnicos.registro_complementar`. Testes: SQL (idempotente, só colunas novas); documento com e sem os campos ("A
preencher" só no rascunho); registro da empresa vindo de `REGISTRO_CONSELHO`.

**PR 3 — Ambientes.** Modelo `Ambiente`, `Equipamento.ambienteId`; `lib/pmoc-ambientes.ts` (somas, estimativa de
carga, vazão NBR 16401-3, nota do método), tela na unidade, seletor no `equipamento-form.tsx`, "criar a partir dos
equipamentos"; seções 4, 4.1, 4.2 do documento. SQL `..._pmoc_ambientes.sql`: tabela `ambientes`,
`equipamentos.ambiente_id`, `pmoc_configuracoes.fatores_carga JSONB`. Testes: SQL (FK SET NULL, apagar unidade apaga
ambientes); estimativa contra casos conhecidos (fator, ocupantes, reunião, carga extra); somas e contagem por origem da
área; equipamento sem ambiente continua com setor/localização.

**PR 4 — Inventário e abrangência.** `Equipamento.tecnologia`, `TipoEquipamentoCustom.familiaPmoc`; telas de tipo e
equipamento; seções 2.2 e 3 (tabelas por família, grupo por setor, totais, TR) e anexo de inventário detalhado. SQL
`..._pmoc_inventario.sql`: `equipamentos.tecnologia`, `tipos_equipamento_custom.familia_pmoc`. Testes: leitura de
capacidade ("12000", "12.000 BTU/h", "3 TR", texto) e soma; agrupamento; tipo sem família vai para "Outros".

**PR 5 — Textos-modelo por empresa.** `PmocTextoModelo`, `PmocTextoPlano`; `lib/pmoc-textos-padrao.ts`,
`lib/pmoc-textos.ts` (marcadores, itens, tabela com " | "); Configurações do PMOC (`pmoc-config-botao.tsx` vira tela
por chave) e aba "Textos" no plano; seções 2.1, 2.3, 2.4, 6, 7 (texto), 8, 9. SQL `..._pmoc_textos.sql`: as duas
tabelas. Testes: plano > empresa > padrão; `descricao` antiga continua saindo; padrão sem nome de empresa/cliente;
parser de itens e tabelas; seção de família ausente no plano não sai.

**PR 6 — Biblioteca de rotinas por serviço e classe.** `PmocServico`; `lib/pmoc-servicos.ts` e
`lib/pmoc-servicos-padrao.ts`; tela em Configurações › PMOC › Rotinas; "Atualizar checklist do app" (cria/atualiza
`ChecklistModelo` por tipo de OS); seção 5 do documento (classificação E/P com unidades por classe, periodicidade por
classe, atividades). SQL `..._pmoc_servicos.sql`: tabela `pmoc_servicos`. Testes: SQL; padrão aplicado duas vezes não
duplica; sincronização do checklist idempotente; família sem classe sai em M/T/S/A.

**PR 7 — Cronograma pelas rotinas e visita que acumula serviços.** `PmocCronograma` (`servicoId`, `familiaPmoc`,
`classeAmbiente`), `PmocExecucao` (`servicosInclusos`, `checklistModelosIds`); `lib/pmoc-cronograma.ts`
(`equipamentoNoItem` com os filtros; substituição registra os incluídos em vez de descartar), `lib/pmoc-cronograma-
server.ts`, `components/pmoc/pmoc-cronograma.tsx` ("Montar cronograma pelas rotinas"), checklist do app (união
congelada), relatório da OS com os códigos. SQL `..._pmoc_cronograma_rotinas.sql`. Testes: casos E e P de um ano
inteiro (meses e códigos esperados, inclusive LQ+LC no mesmo mês sem perder nenhum); nenhuma OS a mais que hoje; plano
antigo sem os campos gera igual; reagendar continua idempotente; contrato não gera OS.

**PR 8 — Resumo anual, QAI e revisões.** `pmocs` (`codigo`, `revisao`, `qai_inicio`, `qai_intervalo_meses`),
`PmocRevisao`, `laudos_qualidade_ar.norma`; documento: cronograma anual por família/classe com Q e R, controle de
revisões, código e revisão no cabeçalho, ficha de execução em branco (seção 11), cronograma por equipamento como
anexo. SQL `..._pmoc_revisoes_qai.sql`. Testes: linhas Q nos meses certos; R no último mês; uma revisão por
publicação, com snapshot; documento de revisão antiga sai igual depois de mudar as rotinas da empresa.

Depois dos PRs: script de carga do caso de referência (fora do repositório) a partir do JSON de rascunho, para
conferir o documento gerado lado a lado com a referência.
