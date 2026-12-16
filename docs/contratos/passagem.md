# Contratos — passagem (sessão Contratos, 16/12)

Objetivo: o contrato com o melhor do Conta Azul (itens e faturamento) e do Field Control (acompanhamento operacional).
Um PR por vez, sempre saindo da master; SQL só aditivo e idempotente em `prisma/sql` (o dono aplica antes do merge).

## Feito (na master)

| Item | PR | Doc |
|---|---|---|
| 1. Itens de serviço | #850 | — |
| 4. Lista com cartões em R$, Próximo vencimento, Término ("Restam X meses"), Progresso | #855 | `item4-lista.md` |
| 2. Faturamento como no CA (classificação, pagamento, observações, Opções avançadas) | #856 | `pr2-faturamento.md` |
| 2b. Envio automático (NFS-e só quando pago, e-mail com os detalhes no dia X) | #858 | `pr2b-envio-automatico.md` |
| 3. Parcela X de N, histórico das cobranças por ano, último reajuste (sem SQL) | PR3 | `pr3-cobrancas.md` |

## Falta: item 5 — Visualização como no Field

1. **Aba Acompanhamento** (nova, na visualização do contrato):
   - progresso da vigência (reusar `progressoDaVigencia` de `lib/contratos/termino.ts`, o mesmo da lista);
   - visitas previstas: total e concluídas (as OS do plano de manutenção ligado ao contrato, na vigência);
   - ocorrências (OS do contrato fora do plano): total e concluídas;
   - prazos de atendimento: dentro, em risco, violados (reusar `lib/atendimento/prazo`, as regras do contrato).
2. **Aba OS do contrato** dividida em **Previstas** (do plano) e **Ocorrências** (fora do plano).
3. **Cronograma do plano ligado**, só leitura, com link para editar no plano.
4. **Ações Pausar e Duplicar** no cabeçalho da visualização:
   - Pausar = status SUSPENSO pelo menu de status que já existe (`MudarStatusContrato`), com motivo;
   - Duplicar = abrir o "Novo contrato" preenchido com os dados e os itens (sem número, sem datas, sem cobranças).

## Regras que valem para tudo

- NÃO mexer no módulo PMOC (`lib/pmoc-*`, `components/pmoc`, `app/(dashboard)/pmoc`) nem na aba "Planos de manutenção"
  do contrato: é de outra sessão. O cronograma do item 5 é só leitura, reusando o que o PMOC já expõe.
- O contrato não volta a gerar OS (decisão de 30/11).
- Dado derivado nunca digitado; multiempresa; gestão só desktop (1366), celular só não quebra; sem emoji.
- Commits "Frivo - "; typecheck e testes; prints de referência nunca entram no repo.
- Testes PG: `PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres"` (PG16 local:
  `pg_ctlcluster 16 main start`). Depois de trocar de branch: `npx prisma generate`.
