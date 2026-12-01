# Anotações de 30/11 — contrato sem recorrência de OS, tabelas largas e o Custo de pessoal

Seis anotações do dono, num PR. Prints com dados fictícios em `docs/prints/anotacoes-30-11/` (1366 px e 390 px).

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-26_folha_lancamentos.sql`. Cria **uma tabela nova**
(`folha_lancamentos`) e mais nada: nenhuma coluna, linha, enum, índice ou chave de tabela existente muda. Conferido em
`sql-folha-lancamentos` (roda por cima do banco em uso, três vezes, e é igual ao `prisma db push`).

📄 **Consulta só de leitura** (não muda nada): `docs/sql/contratos-com-recorrencia-antiga.sql` lista os contratos que tinham a
recorrência de OS ligada. É a lista para criar os planos (ver Decisões). O teste roda a consulta no schema do Prisma.

---

## 1. Contrato: a "Recorrência de OS" saiu; o contrato aponta o(s) plano(s) de manutenção

### O que o código fazia (levantado antes de mexer)

O contrato gerava OS periódica por **quatro caminhos**, de **dois jeitos**:

| Caminho | O que fazia |
|---|---|
| Salvar o contrato (POST e PUT de `/api/contratos`) | gerava as 12 próximas OS: a do contrato (sem local, `periodo_recorrencia = AAAA-MM`) e a de cada local com recorrência (`L:<local>:AAAA-MM`) |
| Rotina diária (`/api/cron/faturar-contratos`) | o horizonte rolante: todo contrato ATIVO com recorrência ganhava as OS que faltavam até 12 à frente, para sempre |
| "Gerar OS" do Relatório de manutenções (`/api/contratos/[id]/gerar-os`) | a OS de um mês, à mão |
| Orçamento convertido em contrato | ligava a recorrência (frequência e dia da proposta); a rotina gerava no dia seguinte |

Os dois jeitos: a **recorrência do contrato** (campos `recorrencia`, `frequencia_recorrencia`, `dia_recorrencia`…, sem
tela desde a leva das 5 abas, só ia e voltava escondida no formulário) e a **recorrência por local** (a aba "Recorrência
de OS": frequência, tipo de OS, responsável e data da primeira OS de cada local coberto).

O **plano de manutenção (PMOC)** gera as OS do cronograma ao publicar e ao salvar o cronograma: por equipamento (todos,
um tipo ou um só), qualquer intervalo de 1 a 60 meses, fim de semana por item, técnico **ou equipe**, e reagenda/cancela
quando o plano muda. Um plano cobre um local e pode ser ligado a um contrato (`pmocs.contrato_id`).

**O que o plano NÃO cobre e o contrato cobria** (vai para as Decisões):
1. **OS sem equipamento**: o plano só gera para equipamento do plano; a OS do contrato saía sem equipamento.
2. **A OS ligada ao contrato**: a OS do plano não leva o `contrato_id` (o relatório de manutenções, o cancelamento das OS
   futuras quando o contrato sai de Ativo e a cobrança do material de campo olham o `contrato_id`).
3. **Contrato sem data de fim**: a rotina do contrato rolava 12 meses à frente para sempre; o plano gera até a data de
   expiração dele e segue pela renovação.
4. **Tipo de OS opcional**: o contrato caía em "Atendimento recorrente"; o plano pede o tipo em cada item.
5. **Vários locais num lugar só**: um contrato configurava todos os locais; o plano é um por local.
6. **A proposta virando OS**: a frequência da proposta ligava a recorrência do contrato; nada cria plano a partir dela.

### O que mudou

- **A aba "Recorrência de OS" saiu do contrato.** No lugar, a aba **"Planos de manutenção"**: os planos ligados a este
  contrato (nome, vigência e situação — Rascunho, Vigente, Expirado), o atalho **"Novo plano de manutenção"** e, quando o
  contrato tinha a recorrência ligada, o aviso "A recorrência de OS deste contrato não gera mais OS" (com a ⓘ: a OS
  periódica vem do plano; as já geradas continuam na agenda)
  - A aba aparece para quem tem **PMOC › Visualizar**, com o módulo PMOC ligado (como a linha "PMOC:" que ficava no
    cabeçalho e foi para a aba — um lugar só). O atalho, só com **PMOC › Criar**.
  - O atalho abre `/pmoc/novo` com o **cliente**, o **contrato** e, quando o contrato cobre um local só, o **local** — o
    vínculo com o contrato já vem marcado no plano. (`/pmoc/novo` passou a aceitar `contratoId`.)
  - `?aba=planos` abre o contrato direto nessa aba.
- **O contrato parou de gerar OS por todos os caminhos:** salvar (POST/PUT), a rotina diária, o "Gerar OS" do relatório
  (a rota responde **410** com o caminho do plano, pedindo a mesma permissão de antes; o botão virou o link "Planos de
  manutenção" do contrato) e a conversão do orçamento (não liga mais a recorrência).
- **Nada foi apagado do banco** (aditivo): as colunas e as linhas da recorrência por local ficam como estão. O PUT não
  apaga nem recria mais essas linhas (antes, toda edição apagava e regravava).
- **As OS que o contrato já gerou continuam** na agenda, como estavam (até 12 à frente de cada contrato).
- A **"próxima manutenção prevista pela recorrência do contrato"** saiu da ficha do equipamento: o contrato não gera mais a
  OS, a data não viraria OS. A próxima continua sendo a OS agendada mais próxima (a do plano inclusive).
- Código que só servia a isso saiu: `lib/recorrencia-server.ts` (os geradores), `components/forms/recorrencia-locais.tsx`
  e a previsão do equipamento por contrato.

---

## 2. Tabelas largas: a rolagem horizontal sempre à mão e a primeira coluna presa

O problema (Configurações › Serviços, na gaveta, mas é do componente): a barra de rolagem horizontal do navegador fica no
**pé da tabela** — numa lista comprida, só aparece no fim. Corrigido **no componente único** (`components/listagem/tabela-pro`),
então vale para toda lista e cadastro que usa a tabela da casa (46 telas):

- **A barra fica no pé da área visível.** A barra nativa some e uma barra irmã acompanha a rolagem: enquanto o fim da
  tabela está abaixo do que se vê, ela sobe até o pé da janela, da `<main>` ou da **gaveta**; no fim, volta ao lugar,
  logo abaixo da última linha. As duas rolagens andam juntas (arrastar a barra, o trackpad, Shift + roda).
  - É uma barra **desenhada** (trilho e alça visíveis): no Mac a barra do sistema é sobreposta e some sozinha.
  - Não depende de `position: sticky`, que os cartões em volta (`overflow-hidden`, para o canto arredondado) e o painel
    da gaveta (`transform`) quebrariam: é um deslocamento medido a cada rolagem (`lib/listagem/rolagem-horizontal`).
  - Só aparece quando a tabela é mais larga que a área. Tabela que cabe fica como sempre foi.
- **A primeira coluna fica presa à esquerda** ao rolar (com a caixa de seleção antes dela, quando há), com o mesmo fundo
  da linha (zebra, realce, seleção) e uma sombra fina. Só prende quando cabe com folga (até 60% da largura visível). A
  coluna de ações da direita continua presa como antes.
- Conferido num Chromium de verdade (Playwright), na página e numa gaveta com `overflow-hidden` e `transform` em volta:
  no meio da lista a barra fica no pé visível; no fim, no lugar dela; rolar a barra rola a tabela; a coluna do nome fica
  no lugar.

---

## 3 e 4. Custo de pessoal: linhas numeradas, total de colaboradores e busca

- **Numeração** 1, 2, 3… na tabela (coluna de serviço, sempre visível, presa junto com o nome ao rolar) e nos cartões
  do celular.
- **Total de colaboradores** em destaque na faixa da tabela ("12 colaboradores"); com a busca, "3 de 12 colaboradores". A
  faixa também traz o custo total da lista mostrada.
- **Busca** no padrão das listas (`ListaUrl` + `BuscaSimplesUrl`, parâmetro `?q=`, com o "limpar" e a URL que guarda a
  busca): por nome, função ou equipe, sem diferença de acento ou maiúscula, todas as palavras.
  - A busca filtra só a tabela (e a numeração e a contagem são da lista filtrada). Os indicadores, o gráfico e as
    distribuições continuam da empresa inteira.

---

## 5 e 6. Lançamentos do mês por colaborador

### Como a folha estimada é calculada hoje (levantado antes de mexer)

- `lib/folha/calculo › calcularCusto` (puro): base (salário, ou diária × dias), adicional (valor ou % da base), **horas
  extras = um valor mensal fixo do cadastro**, remuneração = base + adicional + HE, encargos = % do modelo sobre a
  remuneração, benefícios (VT, VA, saúde, outros), descontos (o VT descontado + um desconto fixo do cadastro), total.
- `lib/folha/server › folhaAtual` monta a linha de cada colaborador ativo **com os dados do cadastro**. Nada era lançado
  por mês: a HE e o desconto do cadastro se repetiam todo mês (a auditoria operacional já apontava, P8).
- **"Fechar mês"** grava a foto do custo da competência (`folha_snapshots`); refazer substitui a foto daquele mês.
- **A folha do Custo de pessoal não gera conta a pagar.** Não existe hoje um caminho folha → contas a pagar (a auditoria
  operacional apontava, P6). As contas a pagar de pessoal que existem são: a **despesa recorrente** com o colaborador como
  favorecido (salário lançado à mão em Contas a pagar) e a conta por pessoa do **fechamento do Desempenho** (bônus e
  comissão). Também **não existe holerite/recibo** do colaborador (o próprio aviso da tela diz que não gera holerite).

### O que foi feito

- **Um componente só** (`components/folha/lancamentos-do-mes`), na **gaveta** que abre pela nova coluna "Lançamentos do
  mês" da lista (o botão mostra o saldo do mês, ou "Lançar") e na **ficha do colaborador** no Financeiro.
- **Lançar rápido:** tipo (**hora extra, bônus, desconto**), **valor** ou **horas × valor da hora** (a conta aparece ao
  vivo), data e observação. Na hora extra a tela já vem "por horas" com a **sugestão do valor da hora: a hora normal + 50%**
  (hora normal = (base + adicional) ÷ horas do mês, as mesmas horas do custo-hora), editável.
- **Entra na folha do mês** pelo cálculo de sempre, sem mudar `calcularCusto` (o arquivo é protegido por teste):
  - **hora extra e bônus** somam às horas extras do mês → entram na remuneração e **pagam encargo**;
  - **desconto** soma aos descontos do mês → reduz o custo total.
  - A coluna "Adicionais e HE" virou **"Adicionais, HE e bônus"**. A **foto do "Fechar mês"** já grava o custo com eles, e
    o detalhe da foto guarda quanto veio dos lançamentos.
- **Editar e excluir enquanto a folha do mês não foi fechada.** Depois do "Fechar mês", tudo fica só leitura (409 no
  servidor, sem botões na tela, com o motivo). O "Fechar mês" avisa que os lançamentos travam.
- **Excluir só marca** quem excluiu e quando: a linha fica (riscada, fora da conta). A regra da casa "a folha é razão:
  nada se apaga" continua valendo — por isso é `POST …/excluir`, não `DELETE`.
- **Quem lançou e quando** (o nome fica gravado, mesmo que a pessoa saia), **quem alterou e quando**, **quem excluiu e
  quando**, à vista em cada lançamento.
- **Permissão:** Financeiro › Custo de pessoal (`financeiro.folha`) em todas as rotas e telas; o módulo Custo de pessoal
  cobre `/api/folha`. Tudo filtrado pela empresa (outra empresa recebe 404).
- **Só a folha do mês atual** (a que a tela mostra e o "Fechar mês" fotografa) recebe lançamento. A data pode ser de antes
  (a hora extra do fim do mês anterior entra na folha deste mês), mas não passa do fim do mês.

### O que NÃO foi feito (e por quê)

- **Conta a pagar:** a folha do Custo de pessoal não gera conta a pagar hoje, então não havia o que reusar. Criar o
  caminho seria inventar um segundo jeito de lançar salário em Contas a pagar (ao lado da despesa recorrente do
  colaborador) — o que a anotação pediu para não fazer. Ver Decisões, item D.
- **Recibo/holerite:** não existe; nada a mudar. Ver Decisões, item E.

### Rotas

| Rota | O que faz |
|---|---|
| `GET /api/folha/lancamentos?colaboradorId=…[&competencia=AAAA-MM]` | os lançamentos do colaborador no mês (os excluídos também) e se o mês está aberto |
| `POST /api/folha/lancamentos` | lança no mês atual |
| `PUT /api/folha/lancamentos/[id]` | edita (grava quem alterou) |
| `POST /api/folha/lancamentos/[id]/excluir` | marca como excluído (grava quem excluiu) |

### As contas feitas à mão (o teste `folha-lancamentos-pg`)

Carlos: CLT, salário R$ 3.200,00, 220 h, encargos 20% + 8% = 28%, VT 220 com desconto, VA 400, saúde 180.

| | |
|---|---|
| Hora normal | 3.200 ÷ 220 = 14,5454… → 14,55 |
| Sugestão da hora extra | 14,55 × 1,5 = 21,825 → 21,83 |
| Hora extra | 10 h × 21,83 = 218,30 |
| Bônus | 300,00 |
| Desconto | 50,00 (mais um de 999,00 excluído, que não conta) |
| Remuneração | 3.200 + 218,30 + 300 = 3.718,30 |
| Encargos | 28% de 3.718,30 = 1.041,124 → 1.041,12 |
| Benefícios | 220 + 400 + 180 = 800,00 |
| Descontos | VT (6% de 3.200 = 192, menor que 220) + 50 = 242,00 |
| **Custo total** | 3.718,30 + 1.041,12 + 800 − 242 = **5.317,42** |

---

## C.2 (aprovada): o plano ligado a um contrato passa o contrato para as OS

Sem isso a troca deixava ponta solta: a OS do plano não levava o `contrato_id`, então o relatório de manutenções, o
material de campo e o cancelamento das OS futuras quando o contrato sai de Ativo não enxergavam as OS do plano.

- **A OS nova já nasce com o contrato do plano** (`lib/pmoc-cronograma-server › executarCronograma`).
- **Ligar, trocar ou desligar o contrato depois** (salvar o plano): as OS do plano **ainda abertas** acompanham
  (`lib/pmoc-contrato-server › levarContratoParaAsOsDoPlano`), cada uma com a linha no histórico ("Contrato ligado/desligado
  pelo plano de manutenção"). Concluída e cancelada ficam como foram; a OS que alguém ligou **à mão** a outro contrato não
  muda (só move a que ainda apontava o vínculo de antes). Salvar sem mudar o vínculo não mexe em nada.
- **O plano renovado continua ligado ao mesmo contrato** (antes a renovação perdia o vínculo). A cópia do plano continua
  sem o contrato (é para outro local/cliente).
- **Com o contrato na OS**, voltam a enxergar as OS do plano: o **material de campo** (`contratoDaOs`) e a **saída de
  Ativo** do contrato (cancela as OS futuras e intocadas; o plano salvo de novo não as ressuscita — a execução continua
  contando como gerada, como sempre foi).
- **Relatório de manutenções** (`lib/contratos/relatorio-manutencoes-server`, a conta saiu da página): a manutenção do mês
  vem do **plano ligado** (publicado e ativo) que tem execução no mês — a data prevista é a primeira do mês e a OS é a do
  cronograma, lida pela execução (vale também para a OS antiga do plano, sem o contrato na OS). O contrato com a
  **recorrência antiga** continua aparecendo no mês da frequência dele, com a OS que já existia ou como pendente — o
  sinal para criar o plano. A OS cancelada não conta como a manutenção do mês.
- **Os planos que JÁ estavam ligados** antes desta versão geraram OS sem o contrato. O relatório já as enxerga; para o
  material de campo e a saída de Ativo, as OS abertas passam a levar o contrato quando alguém mexer no vínculo do plano —
  ou de uma vez, pelo **SQL opcional** `docs/sql-opcional/pmoc-os-abertas-com-contrato.sql` (prévia só leitura + a mesma
  regra da tela + histórico; idempotente; não faz parte do deploy: mexe em dado, quem decide é o responsável).
- **Decisão B** (não cancelar sozinho a sobreposição): confirmada, sem mudança.

---

## Decisões de produto (para o dono confirmar)

**A. Contratos que tinham recorrência ativa.** Nada foi migrado sozinho. A consulta `docs/sql/contratos-com-recorrencia-antiga.sql`
(só leitura) lista, por empresa: o contrato, o status, o cliente, se a recorrência era do contrato ou por local, quantas OS
recorrentes futuras e abertas ele já gerou, até quando, e se já tem plano ligado. As OS já geradas (até 12 meses à frente)
**continuam na agenda**: há esse prazo para criar os planos. Proposta: rodar a consulta e criar os planos dos contratos
ATIVOS pelo atalho da aba (o banco desta sessão não foi consultado: sem dado real de cliente no PR).

**B. As OS já geradas pelo contrato e o plano novo** (confirmada: não cancelar sozinho). Quem criar o plano para um contrato que já tinha OS geradas vai ter as
duas na agenda nos meses que se sobrepõem. Proposta: **não cancelar sozinho**. O aviso da aba diz que as já geradas
continuam; quem cria o plano cancela as do contrato (ou não) olhando a agenda. Se o dono quiser, um passo "cancelar as OS
recorrentes futuras do contrato" no momento em que o plano ligado for publicado.

**C. O que o plano não cobre (ver o levantamento do item 1).** As que mais pesam:
  1. **OS sem equipamento** (contrato de serviço mensal sem equipamento cadastrado): proposta, cadastrar os equipamentos
     do local (o plano precisa deles para o laudo) — ou o plano ganhar um item "visita geral" sem equipamento.
  2. **A OS do plano ligada ao contrato** (`contrato_id`): **APROVADA e feita neste PR** (ver a seção C.2 acima).
  3. **Contrato sem data de fim**: o plano tem data de expiração e renovação (com o aviso de vencimento que já existe).
  4. **Relatório de manutenções** (Contratos › Relatório): **feito com a C.2** — lê as OS do plano ligado; o botão "Gerar
     OS" virou o link para os planos do contrato.

**D. Conta a pagar da folha.** A folha do Custo de pessoal não gera conta a pagar hoje (não há o que reusar). Os lançamentos
entram no custo do mês e na foto do "Fechar mês", não em Contas a pagar. Caminhos possíveis, para o dono escolher:
  1. **Nada automático** (como está): o financeiro ajusta a conta do salário (a despesa recorrente do colaborador) do mês,
     olhando a gaveta dos lançamentos.
  2. **Ajustar a ocorrência do mês da despesa recorrente do colaborador** (favorecido = colaborador, mesma competência)
     ao fechar o mês: mantém um caminho só de conta a pagar (o que já existe), com a categoria e o centro de custo da regra.
  3. **O "Fechar mês" gerar uma conta por colaborador** (como o fechamento do Desempenho faz com o bônus), com categoria e
     centro de custo configuráveis — mas aí convive com a despesa recorrente de salário (risco de conta em dobro).
  Recomendo o 2.

**E. Recibo/holerite.** Não existe (a tela avisa que não gera holerite). Se o dono quiser um "extrato do mês" do
colaborador (base, adicionais, lançamentos, descontos), ele sai da foto do mês, que já guarda os lançamentos.

**F. Regras do cálculo para conferir com o contador:**
  1. **Bônus paga encargo** (entra na remuneração como a HE). Prêmio pode não ter encargo (CLT art. 457 §2º); gratificação
     tem. Escolhi o custo maior (conservador). Se o dono quiser, o bônus pode ir sem encargo.
  2. **Desconto não reduz encargo** (sai do total depois dos encargos, como o desconto do cadastro). Um desconto de falta,
     na folha oficial, reduziria a base dos encargos.
  3. **Sugestão da HE = hora normal + 50%** (o mínimo da CLT); domingo/feriado (100%) a pessoa digita.

**G. O mês que recebe lançamento.** Só o mês atual, enquanto não fechado. O "Fechar mês" da tela só fecha o mês atual, então
um mês que virou sem fechar fica só leitura (os lançamentos dele já entraram no custo daquele mês). Se o dono quiser,
um "Reabrir o mês" (como o Desempenho tem, com motivo) para lançar o esquecido depois de fechar — hoje o esquecido vai
no mês seguinte.

**H. Tabelas: a primeira coluna presa vale para todas as listas** (é do componente único). Só prende quando cabe com folga
(até 60% da largura visível); a coluna de ações da direita continua presa como antes.

---

## Testes

- `pmoc-contrato-os-pg` (PostgreSQL real, C.2): a OS nasce com o contrato; ligar depois leva as abertas (com histórico),
  concluída/cancelada/ligada à mão ficam, trocar e desligar acompanham; a renovação mantém o vínculo; material de campo e
  saída de Ativo enxergam as OS do plano; o relatório lê as OS do plano (até a antiga) e mostra a recorrência antiga como
  pendente; o SQL opcional com a mesma regra, idempotente. Mutação à mão: 7 mutantes, 6 mortos — o vivo é a condição
  repetida na gravação, que só protege contra uma corrida entre a leitura e a gravação.

- `contrato-sem-os-periodica-pg` (PostgreSQL real, substitui o `os-recorrentes-horizonte-pg`): POST e PUT com a
  recorrência não criam OS; o PUT não mexe nas linhas antigas nem nas OS já geradas; a rotina diária não cria OS de
  contrato; o "Gerar OS" responde 410 (e 403 sem permissão), sem criar nada.
- `contrato-planos-manutencao` e `contrato-form-ui`: a aba (com e sem os planos), o atalho com cliente/contrato/local, o
  `/pmoc/novo` passando o contrato ao editor, a situação de cada plano e o aviso da recorrência antiga.
- `tabela-rolagem-horizontal` (DOM real + contas): quanto a barra sobe, as colunas presas e o `left`, o pé visível pelos
  ancestrais, a barra só quando transborda, as duas rolagens juntas.
- `folha-lancamentos-pg` (PostgreSQL real): 403/401 sem mudar o banco; lançar, editar, excluir (marca) com quem e quando;
  as contas acima centavo por centavo e iguais ao `calcularCusto`; a data no campo; o "Fechar mês" levando os lançamentos e
  travando (409); o mês que não é o atual; outra empresa 404.
- `folha-lancamentos-ui` (DOM real): a sugestão e a conta da HE, o corpo enviado, o erro no campo, quem lançou/alterou/
  excluiu, editar (PUT), excluir (POST …/excluir, com pergunta), mês fechado sem ações, o atalho da linha e a gaveta.
- `custo-pessoal-lista-ui` (a página do servidor renderizada): a numeração na tabela e nos cartões, o total, a busca sem
  acento por nome/função/equipe com a renumeração e o "N de M", a busca vazia; as regras puras.
- `sql-folha-lancamentos`: o SQL de produção por cima do banco em uso, idempotente, igual ao `prisma db push`; e a consulta
  da recorrência antiga rodando no schema do Prisma.
- Os testes antigos que provavam a geração pelo contrato foram trocados pelo contrário (não gera); os de folha, Desempenho e
  da leva 8C seguem verdes (o cálculo e a foto da folha não mudaram).
- **Mutação à mão:** 10 mutantes (HE/bônus no cálculo, o excluído fora da conta, a trava do mês fechado, a empresa no
  lançamento, excluir sem marcar, a busca, o `left` da coluna presa, a barra que rola a tabela, o contrato voltando a
  gerar OS, as ações no lançamento excluído) — todos mortos.
