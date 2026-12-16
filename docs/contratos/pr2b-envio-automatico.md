# Contratos PR2b — Envio automático como no CA

O que o PR2 deixou para depois, no bloco "Envio automático" do contrato.

## 1. Emitir a NFS-e: assim que gerada ou só quando paga

Aparece quando "Emitir a NFS-e sozinha" está ligada (dois botões de opção, "Assim que a cobrança for gerada" é o padrão).

- **Assim que gerada** (de sempre): aprovação, NFS-e, boleto. A cobrança fica como previsão até a NF sair.
- **Só quando paga** (novo, `nfse_so_quando_pago`): aprovação, boleto (se ligado), NFS-e quando a medição fica paga.
  - A cobrança é liberada para receber já na aprovação (`liberarCobrancasDaMedicao`, a mesma função que a NF usa),
    sem esperar a nota. Cliente que exige pedido de compra: espera o PC antes, como sempre.
  - Enquanto não paga, a execução fica "Aguardando" (sem sino, sem tentativa).
  - Paga: a rodada do dia seguinte emite a nota pelo caminho de sempre (pendência, nota recusada, módulo
    desligado: tudo igual). Autorizada, a execução conclui. A medição continua "Paga".
  - "Paga com NF" é a nota autorizada ou a NF registrada à mão na medição (`nfNumero`), não o status da medição.
- Sem a NFS-e automática, a opção não muda nada.
- Regras puras em `lib/faturamento/rotina-contratos.ts` (`nfseQuandoPago`, `etapaAposAprovacao`, `etapaAposNf`,
  `etapaAposBoleto`); etapas em `rotina-contratos-server.ts` (`etapaBoleto`, `etapaNfse`).
- Permissão: a mesma da NFS-e automática (Financeiro › Fiscal), tela e servidor (`lib/contratos/automacao.ts`).

## 2. Enviar os detalhes da cobrança por e-mail no dia X

Campo "Enviar os detalhes da cobrança por e-mail no dia" (1 a 31; vazio = não envia), `email_detalhes_dia`.

- A rotina diária (`app/api/cron/faturar-contratos`, passo 4) chama `enviarDetalhesDoDia`
  (`lib/contratos/envio-detalhes-server.ts`).
- No dia escolhido, manda a cobrança em aberto do contrato que vence primeiro (a parcela, não o lançamento parcelado):
  com boleto emitido, o e-mail do boleto (`enviarBoleto`); sem boleto, o lembrete de vencimento
  (`enviarLembreteVencimento`, que estava sem uso). As preferências do cliente e da empresa valem como sempre.
- Dia 29, 30 ou 31 em mês mais curto: no último dia do mês. Rodar de novo no mesmo dia não reenvia (registro de envio).
- Só contrato ativo, com Financeiro e Contratos ligados. Permissão para mudar: Financeiro › Medições (como as chaves).

## SQL

`prisma/sql/2027-06-05_contrato_envio_automatico.sql`: duas colunas novas em `contratos`
(`nfse_so_quando_pago` BOOLEAN NOT NULL DEFAULT false; `email_detalhes_dia` INTEGER). Só aditivo, idempotente,
nenhuma linha muda: os contratos de hoje ficam com o comportamento de hoje.

## Testes

- `tests/unit/contrato-envio-automatico.test.ts`: ordem das etapas, dia do e-mail, validação, permissões.
- `tests/unit/contrato-recorrente-pr3b-pg.test.ts` (3 casos PR2b): fluxo inteiro "só quando pago" com boleto, sem
  boleto, e o e-mail no dia X (boleto, lembrete, uma vez no dia, outro dia).
- `tests/unit/sql-contrato-envio-automatico.test.ts`: SQL aditivo, idempotente, migrate diff vazio.
- `tests/unit/contrato-form-ui.test.ts`: as opções no formulário e no salvar.

## Fica de fora

- A nota sai na rodada do dia seguinte ao pagamento, não no instante do pagamento (o pagamento entra por muitos
  caminhos: tela, lote, conciliação, boleto conferido, importação; a rodada diária cobre todos).
