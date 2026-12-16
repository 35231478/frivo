# Contratos, item 5: Visualização como no Field

Sem SQL. Tudo derivado das OS que já existem; o contrato continua sem gerar OS (decisão de 30/11).

## O que entrou

- **Aba Acompanhamento** (`components/contratos/acompanhamento-contrato.tsx`, regras em `lib/contratos/acompanhamento.ts`):
  - progresso da vigência (o mesmo `progressoDaVigencia` da lista);
  - visitas previstas: as OS que o cronograma de um plano ligado ao contrato gerou (`PmocExecucao` do `Pmoc.contratoId`), feitas de quantas;
  - ocorrências: as OS do contrato fora do plano, feitas de quantas;
  - prazos de atendimento: dentro, em risco, violado (as regras de `lib/atendimento/prazo`: violou comparecer ou resolver = violado;
    vencendo = em risco). A OS cancelada não conta.
- **Aba OS do contrato**: duas listas, Previstas e Ocorrências (com a coluna Prazo), link para a OS. Lê as 300 mais recentes; os números contam todas.
  Leitura em `lib/contratos/acompanhamento-server.ts` (uma consulta para os números, outra para a lista).
- **Aba Cronograma**: o cronograma de cada plano ligado, só leitura (o `PmocCronograma` do PMOC com `somenteLeitura`), com "Editar no plano"
  (`/pmoc/<id>?aba=cronograma`). Nenhum arquivo do PMOC mudou.
- **Pausar e Retomar**: atalhos do menu de status que já existia (SUSPENSO e ATIVO), com a mesma confirmação, o impacto e o motivo.
- **Duplicar**: abre `/contratos/novo?duplicar=<id>` preenchido com o contrato (cliente, locais, itens, desconto, faturamento, prazos de atendimento,
  reajuste). Não vêm número, datas, primeiro vencimento, ART, anexos, histórico, vendedor nem a recorrência antiga de OS.
  Servidor: `lib/contratos/duplicar-server.ts` (contrato de outra empresa = formulário vazio).

## Quem vê

- Acompanhamento e OS do contrato: Ordens de serviço › visualizar, com o "Ver só os próprios" dela (`filtroOrdens`).
- Cronograma: quem vê PMOC, com o módulo ligado (o mesmo da aba Planos de manutenção).
- Pausar/Retomar: Contratos › editar. Duplicar: Contratos › criar.

## Testes

- `tests/unit/contrato-acompanhamento.test.ts` (regras puras).
- `tests/unit/contrato-visualizacao-pg.test.ts` (página de verdade em PG: números, listas, multiempresa, "Ver só os próprios", Duplicar).
