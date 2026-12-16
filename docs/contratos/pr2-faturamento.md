# Contratos PR2: faturamento como no CA

A seção "Valores e faturamento" do contrato fica na forma do Conta Azul. Ela reaproveita o que já existia (dia de
faturamento, periodicidade, término, regra de vencimento, vendedor, faturamento automático, NFS-e e boleto
automáticos) e acrescenta o que faltava para as cobranças saírem completas no Contas a Receber.

**SQL antes do merge:** `prisma/sql/2027-06-04_contrato_faturamento.sql`. É só aditivo e idempotente, e todas as
colunas nascem vazias. Vazio é exatamente o comportamento de hoje.

## A tela (na ordem do CA)

1. **Cobrança**: "Repetir a cada" (a periodicidade), "Dia da geração das cobranças" (o dia de faturamento), o valor
   da cobrança (derivado dos itens, PR1) e o valor total da vigência (derivado).
2. **Classificação**: categoria financeira (vazia = a categoria padrão de mensalidade de contrato) e centro de custo.
   O vendedor continua no alto da tela, com o "Trocar vendedor" (decisão COM-1.2); a seção avisa onde ele está.
3. **Informações de pagamento**: forma de pagamento, conta de recebimento, 1º vencimento, a regra de vencimento
   ("Dias após o faturamento" ou "Dia fixo do mês", que é o "vencer sempre no dia X"), observações de pagamento e
   observação da nota.
4. **Envio automático**: as chaves que já existiam (faturamento automático, aprovar sem esperar, emitir a NFS-e,
   emitir e enviar o boleto).
5. **Opções avançadas** (fechada): o que é só do Frivo, isto é, os serviços avulsos das OS (separados ou
   consolidados), os materiais usados nas OS, o reembolso das despesas de campo, e o que já ficava recolhido (dia não
   útil, tipo, período na nota). Um erro num desses campos abre a seção sozinho.

## O que cada campo faz

- **Categoria, centro de custo, conta de recebimento, forma e observações de pagamento** vão para cada conta a
  receber do contrato. Valem para a previsão nova, para a previsão que volta (contrato reativado) e para a conta que a
  medição cria quando a competência não tinha previsão. Ao editar o contrato, as previsões ainda abertas (PREVISTO,
  sem medição) acompanham. Nada que já virou cobrança muda.
- **1º vencimento**: a data da cobrança da competência do início, usada como foi escolhida (sem ajuste de dia não
  útil). As outras seguem a regra. Trocar a data move a previsão aberta dessa competência.
- **Observação da nota**: vai no fim da discriminação da NFS-e da medição do contrato. Numa medição de vários
  contratos do mesmo cliente, vão as de cada um, sem repetir.
- Multiempresa: categoria, centro de custo e conta têm de ser da empresa. A nova escolha tem de estar ativa; a que o
  contrato já tinha continua valendo.

## Fica para o PR seguinte (envio automático, parte 2): feito no PR2b (`docs/contratos/pr2b-envio-automatico.md`)

- "Enviar os detalhes da cobrança por e-mail no dia X" (não existe envio agendado disso hoje).
- "Emitir a NFS-e só quando pago" (hoje a rotina emite assim que a medição é aprovada).

Os dois mexem na rotina diária e na ordem NFS-e e boleto. Vão num PR próprio, com o SQL dele, para cada chave da tela
já nascer funcionando.

## Arquivos

- `prisma/sql/2027-06-04_contrato_faturamento.sql` e `prisma/schema.prisma`: as colunas e as relações.
- `lib/contratos/faturamento-server.ts`: validar (multiempresa) e preparar os campos para gravar.
- `lib/financeiro/contrato-previsao.ts`: `camposDaCobranca`, `mudouClassificacao` e o 1º vencimento em
  `vencimentoDaCompetencia`.
- `lib/financeiro-server.ts` (previsão nova, revivida, sincronizada e a conta da medição) e
  `lib/faturamento/medicao-contrato-server.ts`.
- `lib/nfse/nota.ts` e `lib/nfse/emissao-server.ts`: a observação da nota.
- `components/forms/contrato-form.tsx` (a seção) e `components/contratos/contrato-visualizacao.tsx` (a Regra de
  faturamento mostra os campos novos).

## Testes

- `tests/unit/sql-contrato-faturamento.test.ts`: o SQL num PostgreSQL real (aditivo, idempotente, chaves, `migrate
  diff` vazio).
- `tests/unit/contrato-faturamento-pg.test.ts`: de ponta a ponta (gravação, previsões, padrão, multiempresa, edição,
  medição e NFS-e).
