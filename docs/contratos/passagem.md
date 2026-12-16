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
| 3. Parcela X de N, histórico das cobranças por ano, último reajuste (sem SQL) | #859 | `pr3-cobrancas.md` |
| 5. Visualização como no Field (Acompanhamento, OS do contrato, Cronograma, Pausar, Duplicar; sem SQL) | PR5 | `item5-visualizacao.md` |

## Falta

Os cinco itens estão feitos. Ideias que ficaram de fora (só se o Edione pedir):
- filtro por contrato na lista de OS (hoje a aba OS do contrato lista as 300 mais recentes);
- no Duplicar, escolher outro cliente já com os locais dele (hoje vem o mesmo cliente e os mesmos locais, editáveis).

## Regras que valem para tudo

- NÃO mexer no módulo PMOC (`lib/pmoc-*`, `components/pmoc`, `app/(dashboard)/pmoc`) nem na aba "Planos de manutenção"
  do contrato: é de outra sessão. O cronograma do item 5 é só leitura, reusando o que o PMOC já expõe.
- O contrato não volta a gerar OS (decisão de 30/11).
- Dado derivado nunca digitado; multiempresa; gestão só desktop (1366), celular só não quebra; sem emoji.
- Commits "Frivo - "; typecheck e testes; prints de referência nunca entram no repo.
- Testes PG: `PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres"` (PG16 local:
  `pg_ctlcluster 16 main start`). Depois de trocar de branch: `npx prisma generate`.
