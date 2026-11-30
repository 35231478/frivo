# Projetos / obras — O-5, PR A: o diário de obra e o relatório geral para o cliente

O que o técnico registra em campo vai sozinho para o diário e para o relatório do cliente: ninguém redigita nada.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-22_projetos_o5_diario_relatorio.sql`.
- **Duas colunas em `projetos`:** `relatorio_token` (o segredo do link, único, vazio até o primeiro envio) e
  `relatorio_financeiro` (mostrar as medições e o recebido; padrão: não).
- **Uma tabela nova:** `projeto_diario_notas` (a anotação do escritório no dia), uma por obra e dia, `ON DELETE CASCADE`.
- **Nada mais muda:** nenhuma linha alterada, nenhum enum, nenhum perfil tocado.
- **Conferido** em `sql-projetos-o5-diario-relatorio`: aplicado duas vezes, igual ao Prisma, só aditivo. Os SQL tests
  anteriores da obra aplicam o arquivo novo.

Prints com dados fictícios em `docs/prints/projetos-o5-diario-relatorio/` (390 e 1366 px, e o PDF).

## O diário de obra (aba Diário)

Por dia, do mais recente para o mais antigo, montado das atividades das OS da obra:

| O que aparece | De onde vem |
|---|---|
| Quem trabalhou | O responsável e a equipe de cada atividade, em cada dia que ela atravessou (do início à conclusão; a em andamento, até hoje) |
| O que foi feito | O resumo da atividade, no dia da conclusão |
| Quantidade executada | A da OS na obra, no dia da conclusão da última atividade dela |
| Fotos | As fotos do atendimento e as fotos enviadas à OS, no dia em que foram tiradas (4 miniaturas e o resto pela OS) |
| Observações do campo | O que o técnico escreveu na OS pelo app (o comentário do escritório não entra) |
| Pausas e impedimentos | O motivo, o horário e a observação; "Não concluída" quando a visita foi encerrada sem concluir |

- **A atividade cancelada** só aparece pelo que foi registrado nela (pausa, foto, observação), sem contar como trabalho.
- **O dia de Brasília:** 22:30 ainda é o mesmo dia.
- **O período:** os últimos 30 dias por padrão; até 93 dias de uma vez. O inválido é recusado no campo.
- **A anotação do dia** (Projetos › Editar): clima, visita do cliente e observação.
  - Fica em destaque no dia, com quem anotou.
  - O dia só com a anotação também aparece.
  - Tudo vazio apaga a anotação.
  - O dia que ainda não chegou é recusado no campo.
  - **Trilha da obra:** "Diário de 05/01/2027: Clima: Chuvoso → Nublado".
- **As fotos** abrem pela obra (`/api/projetos/[id]/diario/foto/[fotoId]`): só a foto de uma atividade das OS desta obra
  e desta empresa.

## O relatório geral para o cliente

**Mais › Relatório para o cliente** (Projetos › Editar): o período (opcional), mostrar medições e recebimentos, ver o
PDF, enviar por WhatsApp, e-mail ou link, e gerar novo link.

**O que o relatório leva** (nunca custo nem margem):
- **Identificação:** a obra, o cliente, o local, o responsável, o período previsto e a situação.
- **Resumo:** o avanço (e o esperado pelo prazo), o prazo e as OS concluídas.
- **Etapas:** as datas, o avanço e a situação (Concluída, Em andamento, Atrasada, A iniciar).
- **Medições e recebimentos** (só com a opção ligada na obra): as medições enviadas, aprovadas, faturadas e recebidas
  do período, com o link do boletim; o total medido e o total recebido (os recebimentos não estornados das contas da
  obra). O rascunho e a cancelada não aparecem.
- **Todas as OS da obra** (do período, quando há período): o número da concluída é o link da versão do cliente do
  relatório da OS (o mesmo do PMOC e do boletim); a OS aberta sai sem link. A data é a da conclusão ou a agendada.

**O link** (`/obra/relatorio/<token>`, PDF em `/obra/relatorio/<token>/pdf`):
- **O token:** 24 bytes aleatórios, criado no primeiro envio e reaproveitado nos seguintes. O período vai na URL.
- **Gerar novo link:** troca o token; o anterior deixa de abrir. Com trilha.
- **A obra inativa** e o token errado não abrem.

**O envio:**
- **WhatsApp:** abre a conversa com o contato principal do cliente.
- **E-mail:** sai pelo servidor (modelo "Relatório da obra") quando a empresa configurou o envio; sem isso, abre o
  e-mail de quem envia.
- **Copiar link.**
- **Trilha da obra:** "Enviou o relatório da obra por WhatsApp para 62999990000 (01/01/2027 a 31/01/2027)".

## Testes

- **`projetos-diario-regras`** (puro): os dias trabalhados, a conclusão, a em andamento até hoje, o dia de Brasília, as
  pausas, fotos e observações no seu dia, a cancelada, a anotação, o período, a trilha da anotação, a situação da
  etapa, o período do relatório e a mensagem.
- **`projetos-diario-relatorio-pg`** (PostgreSQL real, rotas reais):
  - o diário montado das atividades, sem a OS de fora e sem o comentário do escritório;
  - a foto só pela obra certa;
  - a anotação com trilha, a recusa no campo e as permissões;
  - o link, o envio registrado, o período, as OS com o link do relatório, o avanço (12 + 8 de 40 = 50%);
  - nunca custo (o valor da planilha de custo não aparece);
  - as medições e o recebido só com a opção (medido 10.000,00; recebido 4.000,00, sem o estornado);
  - o novo link, a obra inativa, o PDF pelo escritório e pelo link, e a multiempresa.
- **`projetos-diario-ui`** (DOM real): o dia completo, o período no campo, a anotação e o envio do relatório.
- **`sql-projetos-o5-diario-relatorio`.**
- **Mutação à mão:** 14 mutantes, todos mortos (as medições sem a opção; a obra inativa abrindo; o rascunho no
  relatório; o estornado no recebido; o novo link sem trocar; o período sem filtrar as OS; a foto de outra obra; o
  comentário do escritório no diário; o dia futuro; a quantidade em toda atividade da OS; a cancelada contando
  trabalho; o dia em UTC; a anotação vazia sem apagar; o envio sem trilha).
