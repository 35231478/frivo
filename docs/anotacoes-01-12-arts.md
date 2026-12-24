# Anotações de 01/12 — D. ARTs: cadastro único, ART múltipla e renovação automática

A ART passa a ter **um cadastro só por cliente**: número, RT, registro, tipo (individual ou múltipla), início, término,
valor, arquivo e os locais/contratos que ela cobre. O contrato, o PMOC e o orçamento **escolhem** a ART desse cadastro
em vez de digitar o número. Os relatórios, o portal e a exportação continuam lendo o número de sempre, que agora é um
espelho do cadastro. Em cima disso vêm a **ART múltipla**, com itens que têm vigência e PDF próprios, e a **renovação
automática**: e-mail ao RT, link seguro para ele mandar a ART nova, aviso ao escritório e WhatsApp.

🟠 **Tem SQL (aditivo), para rodar ANTES do merge:** `prisma/sql/2027-03-30_arts.sql`. Há também um SQL **opcional**
que leva as ARTs digitadas para o cadastro: `docs/sql-opcional/arts-migrar-existentes.sql`.

---

## Levantamento (antes de mexer)

| O quê | Onde estava |
|---|---|
| ART do contrato | `contratos.art_numero` e `contratos.art_vencimento`, digitados na aba "Responsabilidade técnica" do contrato (`components/forms/contrato-form.tsx`). |
| ART do PMOC | `pmocs.art_numero` (digitado) e o arquivo em `pmocs.art_arquivo` (data URL, até 3 MB), anexado no editor do plano. O arquivo entra no fim do documento do plano (`lib/pmoc-documento-server.ts`) e no portal (`/api/portal/pmocs/[id]/art`). Publicar o plano exige o número. |
| ART do orçamento | `orcamentos.art_numero`, digitado duas vezes: no formulário e de novo em "Proposta" (`proposta-campos.tsx`). Vai para o contrato gerado da proposta. |
| Quem lê o número | Relatório da OS (cabeçalho), documento do PMOC, relatório mensal/RT do PMOC, portal (documentos), proposta impressa, exportação e importação (contratos e PMOCs), IA (ferramentas). |
| Aviso de vencimento | Nenhum. `art_vencimento` não gerava pendência nem e-mail. |
| ART múltipla, renovação | Não existiam. |

Não havia lugar para "a ART do cliente": o mesmo número era digitado em cada contrato, plano e proposta, sem vigência
nem arquivo (fora o PMOC).

## O que mudou

### D1 — o cadastro (menu **ARTs**, Clientes › Visualizar)
- Tela `/arts`: a lista de todas as ARTs da empresa, as mais urgentes primeiro, com a situação (vigente, vencendo,
  vencida, sem término, encerrada). Filtros por cliente e texto, e "Mostrar encerradas".
  - Tocar abre a **gaveta** da ART: os dados, o arquivo, os locais/contratos cobertos, onde é usada (PMOCs,
    orçamentos, a ART que ela renova), o histórico de envios, Alterar, Encerrar e Excluir.
  - `?art=<id>` abre a gaveta direto. É o toque da Pendência. `?cliente=<id>` filtra.
- Permissões: ver é Clientes › Visualizar; cadastrar, Criar; alterar, itens, WhatsApp e configuração, Editar; excluir,
  Excluir. Tudo filtrado pela empresa da sessão.
- O número é único por empresa. O arquivo (PDF, JPG ou PNG até 4 MB) é conferido pelos bytes e guardado no
  armazenamento de arquivos (`lib/arquivos`), como os outros anexos.
- **Excluir** só vale para a ART que ninguém usa. A que está em uso se **encerra** e fica no histórico. Não dá para
  trocar o cliente de uma ART em uso.

### Um jeito só: contrato, PMOC e orçamento escolhem a ART do cadastro
- O campo "ART" (`components/arts/campo-art.tsx`) mostra as ARTs do cliente com a situação, e tem dois atalhos:
  - **Cadastrar ART**: o mesmo formulário da tela, já com o cliente.
  - **Ver as ARTs do cliente**.
- O número digitado antes do cadastro aparece como "(digitado, sem cadastro)" até alguém escolher a ART. Nada some.
- **Contrato**: a ligação é o **item** da ART que aponta para o contrato. Um contrato tem uma ART aberta, e escolher
  outra fecha o item na anterior. `art_numero` e `art_vencimento` do contrato viram espelho do cadastro: na múltipla,
  o término é o do item.
- **PMOC**: `pmocs.art_id`, com o número como espelho, preenchido antes da conferência de publicação.
  - O arquivo do plano agora vem do cadastro (na múltipla, o do item do contrato do plano). Isso vale para o documento,
    o download e o portal.
  - O anexo antigo do plano continua aparecendo, e pode ser removido, enquanto o plano não tem ART do cadastro.
  - O botão de anexar no plano saiu: a ART nova vai no cadastro.
- **Orçamento**: `orcamentos.art_id`, com o número como espelho. O segundo campo "Número da ART" em Proposta saiu.
  Gerar o contrato da proposta aprovada já liga o contrato à ART.
- A ART de outro cliente, ou de outra empresa, é recusada no servidor, com o erro no campo.
- Alterar o número no cadastro atualiza os espelhos (contratos, PMOCs e orçamentos ligados).

### D2 — ART múltipla
- Cada item tem contratante, contrato e/ou local, início e término próprios e PDF próprio. O PDF da múltipla não é
  dividido: cada item recebe o seu.
- A ART múltipla não gera aviso pela própria data: quem vence é cada item aberto. Sem término no item, vale o da ART.
- **Pendências** (painel, fora do número do sino):
  - "ARTs vencendo": dentro dos dias de aviso da empresa, padrão 30.
  - "ARTs vencidas".
  - Cada ART individual e cada item da múltipla conta separado. O toque abre a ART.

### D2, 24/12: a múltipla com vários clientes
- Cada item diz o **cliente** dele, além do contrato, do local, da vigência e do PDF. O item antigo, sem cliente, é do
  cliente da ART. SQL aditivo: `prisma/sql/2027-07-19_art_itens_cliente.sql`.
- O número continua único por empresa: a ART entra uma vez e recebe um item por cliente, contrato ou local.
- A ART aparece na lista e no campo ART de cada cliente coberto, com a situação e o prazo do item dele.
- A pendência, o e-mail ao RT e o link dizem o cliente do item. Renovado, a ART nova nasce no cadastro desse cliente, e
  só os PMOCs do contrato renovado passam para ela.
- O arquivo geral da múltipla traz os contratos de todos. Com mais de um cliente, ele não vai para o PMOC nem para o
  portal de nenhum: vai o PDF do item.

### D3 — renovação automática (desligada até a empresa ligar)
- **Configuração** em ARTs › Renovação:
  - liga e desliga;
  - aviso N dias antes (padrão 30) e lembrete M dias antes (padrão 7);
  - e-mail do escritório (vazio = o e-mail da empresa).
- **Rotina diária** (`/api/cron/arts`, 11:53 UTC, com o `CRON_SECRET`): para cada ART individual e cada item de múltipla
  que vence, manda ao RT:
  - o **aviso** uma vez e o **lembrete** uma vez, nunca repetidos (a chave do envio é única);
  - o RT é o da ART; sem ele, o do contrato; sem ele, o da empresa;
  - o escritório vai em cópia.
- O e-mail traz:
  - contratante, CNPJ, endereço e CEP;
  - local e endereço;
  - nº do contrato, vigência, valor mensal e do período;
  - capacidade total em TR (soma dos equipamentos dos locais) e tipos de sistema;
  - o objeto (a descrição do contrato ou um texto padrão);
  - a ART anterior e o término;
  - se é individual ou item de múltipla;
  - o **contrato assinado** em anexo, quando existe.
- O **link seguro**, sem login, vale 45 dias (ou até 15 dias depois do término) e serve uma vez. O RT manda o PDF, o
  número, o início e o término da ART nova. Depois disso:
  - o Frivo cria a ART nova (mesmo cliente e RT) com os locais/contratos da anterior;
  - a anterior é encerrada (na múltipla, só o item);
  - os PMOCs passam para a nova e os espelhos são atualizados;
  - o escritório recebe um e-mail.
  - O link mostra **só** a ART dele. Inválido responde 404; usado ou vencido, 410; as tentativas erradas contam no
    limite por IP.
- **Contrato com vigência não confirmada** (vencido, parado, ou terminando antes da ART): o escritório é avisado
  **antes**, e o e-mail ao RT diz "aguardando renovação do contrato".
- **WhatsApp**: na gaveta, o botão "Enviar pelo WhatsApp" (por item, na múltipla) monta o texto pronto com o mesmo
  conteúdo e um link novo, e abre o `wa.me` do RT. Sem telefone, abre a escolha do contato.
- **Histórico** na gaveta: cada envio (aviso, lembrete, escritório, WhatsApp, ART recebida), com ok ou erro.
  - E-mail que falhou fica registrado e é tentado de novo no dia seguinte.
  - RT sem e-mail registra a falha uma vez por etapa e não cria link.

## Decisões de produto

1. **O cadastro da ART é do cliente** e é o lugar único do número, das datas e do arquivo. As colunas antigas
   (`art_numero`, `art_vencimento`, o arquivo do PMOC) ficam no banco como espelho ou legado. Nada foi apagado, e quem
   lê o número continua igual.
2. **A ART fica no módulo Clientes** (permissões de Clientes), com item próprio no menu, logo depois do PMOC. Não foi
   criado um módulo de permissão novo: nenhum perfil precisa ser mexido.
3. **Renovação automática começa desligada.** Ligada, manda e-mail para fora (o RT), e isso é decisão da empresa. A
   Pendência e o WhatsApp funcionam sempre.
4. **Os dias de aviso servem para a Pendência e para o e-mail.** O lembrete é só do e-mail.
5. **A ART nova recebida pelo link é sempre Individual.** Na múltipla, o item renovado vira uma ART nova que cobre o
   mesmo contrato/local, e a múltipla segue com os outros itens.
6. **Aviso único**: um aviso e um lembrete por ART/item, para sempre. Renovou, a ART nova começa do zero.
7. **ART vencida há mais de 30 dias** não recebe mais e-mail. Continua na Pendência até ser renovada ou encerrada.
8. **Contrato com vigência não confirmada**: o RT recebe o e-mail mesmo assim, com o aviso "aguardando renovação do
   contrato", e o escritório é avisado antes, uma vez. Não bloqueamos o envio: a ART pode precisar sair antes do
   aditivo.
9. **PMOC**: com a ART do cadastro, o arquivo do plano é o do cadastro. O anexo antigo só aparece em plano sem ART do
   cadastro, e não se anexa arquivo novo no plano.
10. **Migração das ARTs digitadas é opcional** (SQL separado, com prévia). Detalhes abaixo.
    - Número repetido em clientes diferentes fica com um cliente. Os outros seguem só com o número digitado.
    - ART que só existia em PMOC entra **sem término**, porque o plano não diz quando ela vence. O escritório completa.

## SQL

### Obrigatório, ANTES do merge — `prisma/sql/2027-03-30_arts.sql`
```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-30_arts.sql
```
- Tabelas novas: `arts`, `art_itens`, `art_envios`, `art_renovacoes`.
- Colunas novas:
  - `pmocs.art_id` e `orcamentos.art_id` (FK `ON DELETE SET NULL`);
  - `configuracoes.art_renovacao_auto` (false), `art_aviso_dias` (30), `art_lembrete_dias` (7), `art_email_escritorio`.
- Aditivo e idempotente: `IF NOT EXISTS` em tudo e FKs só se não existem, numa transação. Sem UPDATE, sem enum, sem
  perfil.

### Opcional, depois — `docs/sql-opcional/arts-migrar-existentes.sql`
- **Só a empresa aprovada pelo dono (03/12)**: todo comando tem `empresa_id = 'cmpod9ukd0000txjc8guqpuuf'`; as outras
  empresas não são tocadas.
- Começa com a **PRÉVIA 1** (só leitura): quantas linhas cada passo atinge (ARTs criadas a partir de contratos e de
  PMOCs, arquivos levados, itens, PMOCs e orçamentos ligados). Depois, mais duas prévias por número.
- Depois, numa transação:
  - cria as ARTs a partir dos números digitados em contratos e PMOCs;
  - liga os contratos (o item), os PMOCs e os orçamentos do **mesmo cliente**;
  - leva o arquivo do PMOC.
- Idempotente (ids determinísticos), sem apagar nada e sem mudar as colunas antigas.

## Testes

- `tests/unit/sql-arts.test.ts` (Postgres real):
  - o SQL rodado 3×, igual ao `prisma db push` (colunas, índices, chaves), só aditivo, configuração de antes com a
    renovação desligada;
  - a migração opcional: o que cria, o mesmo cliente, multiempresa, idempotente, não toca nas colunas antigas.
- `tests/unit/arts-regras.test.ts`: situação, alvos (individual × itens), etapa do envio (aviso, lembrete, sem repetir),
  TR, validação e o texto do e-mail/WhatsApp, incluindo "aguardando renovação do contrato" e o HTML escapado.
- `tests/unit/arts-pg.test.ts` (Postgres real, rotas de verdade):
  - permissões: 401, 403 sem Criar/Editar/Excluir;
  - multiempresa: 404 da outra empresa e o cliente de outra empresa;
  - número único e arquivo pelos bytes; excluir × encerrar;
  - o contrato com uma ART aberta e o espelho; PMOC (`artDoPmoc`, arquivo do cadastro, espelho ao editar);
  - proposta → contrato já coberto;
  - Pendências por item;
  - renovação: desligada não manda, aviso e lembrete uma vez, falha tentada de novo, RT sem e-mail uma vez, escritório
    antes;
  - o link abre só a ART dele; 404 e 410; receber encerra a anterior e leva o PMOC; item da múltipla.
- `tests/unit/arts-ui.test.ts`: tela (lista, gaveta, `?art=`, configuração), campo ART (travado sem cliente, legado,
  escolher), link do RT (multipart, erro no campo, recebida) e menu/middleware.
- Suíte completa (Vitest, com Postgres): 885 arquivos e 11.544 testes. Os 17 arquivos que falharam nessa rodada,
  antes dos ajustes abaixo, foram rodados de novo e passam.
- Ajustados de propósito:
  - `/api/configuracoes` (a tela geral) ignora os campos da renovação da ART, que têm rota própria, como já faz com os
    outros campos de rota própria. Isso fez voltar a passar os testes que salvam a configuração inteira (`os-aceite`,
    `com12`, `com2`, `comissoes`, `prazos-pr4`).
  - `sql-pmoc-etapa1` e `sql-pmoc-etapa3`: a coluna, o índice e a chave `pmocs.art_id` vêm de um arquivo posterior e
    ficam fora da comparação desses arquivos antigos.
  - `pendencias-pg`, `pendencias-regras` e `sino-lidos`: os itens novos de ART (no painel, fora do número).
  - `contrato-form-ui`: a aba RT mostra o campo ART do cadastro no lugar de número e vencimento digitados.
  - `pmoc-etapa1-ui` e `pmoc-etapa3-ui`: o plano não tem mais o upload da ART (nem a redução da foto). Os testes agora
    conferem que a ART vem do cadastro, que o número antigo aparece como "digitado, sem cadastro", que o anexo antigo
    pode ser excluído e que, com ART do cadastro, o arquivo mostrado é o do cadastro.
  - `proposta-corporativa-ui`: a ART da proposta é escolhida no cadastro (vai `artId` e o número), não digitada.
  - `implantacao-5`: as relações novas (`arts`, `artsRt`, `artItens`) ganharam nome no motivo do desfazer da importação.
  - `despoluicao-onda7` (glossário): "Pesquisar" e "Editar" nas telas de ART.

Prints: não foram gerados neste PR.
