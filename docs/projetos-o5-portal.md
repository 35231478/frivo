# Projetos / obras — O-5, PR B: as obras no portal do cliente

O contato do cliente acompanha as obras dele no portal: a situação, o avanço, as etapas, as próximas OS, os documentos
liberados, as medições com o boletim e a aprovação, e o relatório da obra. Nunca custos.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-23_projetos_o5_portal.sql`.
- **Uma coluna:** `projeto_documentos.visivel_cliente` (padrão: não). O documento que já existe continua invisível ao
  cliente.
- **Nada mais muda:** nenhuma linha alterada, nenhum perfil, nenhuma permissão do portal tocada.
- **Conferido** em `sql-projetos-o5-portal`. Os SQL tests anteriores da obra aplicam o arquivo novo.

Prints com dados fictícios em `docs/prints/projetos-o5-portal/` (390 e 1366 px).

## Quem vê o quê (as permissões que o portal já tem)

Nenhuma permissão nova: as obras seguem as chaves de acesso do contato.

| No portal | Pede |
|---|---|
| O item **Obras**, a lista, a obra (situação, avanço, prazo, etapas, próximas OS, todas as OS e o relatório) | Ver histórico de OS, o módulo Projetos ligado e ao menos uma obra visível |
| Os documentos da obra | Ver documentos, e só os marcados como visíveis ao cliente |
| As medições (o boletim) | Ver financeiro |
| O valor de cada medição | Ver valores |
| A aprovação (o boletim com o quadro de aprovação) | Aprovar medições; sem ela, o PDF do boletim |
| As medições e o recebido no PDF do relatório | A opção da obra, Ver financeiro e Ver valores |

**As obras que aparecem:** só do cliente do contato e da empresa dele, ativas, nas situações Aprovado, Em execução,
Pausado, Entregue e Encerrado. A obra em orçamento, a cancelada e a inativa não aparecem.

**A sessão:** a troca de senha pendente e o contato sem sessão não abrem nada; o documento e o PDF são recusados
fora da obra do cliente.

## O documento visível ao cliente (escritório)

- **Na aba Documentos** (Projetos › Editar): o botão do olho mostra ou oculta o documento no portal.
  - O visível ganha o selo "Visível ao cliente".
  - **Trilha da obra:** "Projeto: Projeto executivo — visível ao cliente no portal".
- **Substituir o arquivo** mantém a visibilidade.

## Testes

- **`projetos-portal-pg`** (PostgreSQL real, rotas reais):
  - o isolamento por cliente e por empresa;
  - as situações visíveis e a obra inativa;
  - o módulo desligado;
  - cada permissão do portal;
  - o documento oculto recusado;
  - o PDF do relatório;
  - a troca de senha pendente;
  - a marcação no escritório, com trilha e na substituição;
  - nenhum custo na resposta.
- **`projetos-portal-ui`** (DOM real): o botão e o selo no escritório, o item Obras do portal e a ordem das seções.
- **`sql-projetos-o5-portal`.**
- **Mutação à mão:** 13 mutantes, todos mortos:
  - sem o filtro do cliente;
  - todas as situações;
  - a obra inativa aparecendo;
  - o documento oculto na lista e no download;
  - documentos sem a permissão;
  - medições sem Ver financeiro;
  - valores sem Ver valores;
  - a aprovação sem a permissão;
  - o rascunho no portal;
  - a lista sem Ver histórico de OS ou sem o módulo;
  - o PDF com valores sem Ver valores;
  - substituir perdendo a visibilidade.
