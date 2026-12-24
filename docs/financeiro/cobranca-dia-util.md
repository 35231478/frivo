# Cobrança em dia útil

Regra do Conta Azul (ajuda 115012701928, 45358360881165 e 44907418644621), em `lib/financeiro/dia-util-cobranca.ts`:

- Os lembretes saem só em dia útil: nem sábado, domingo, feriado nacional, Carnaval, Corpus Christi ou feriado da empresa.
- A etapa que cai em dia sem expediente sai no próximo dia útil. O feriado emendado não perde a etapa.
- O boleto que vence em dia sem banco pode ser pago no próximo dia útil sem multa nem juros. O lembrete "vence hoje" sai
  nesse dia, e a cobrança em atraso só depois dele.
- O Pix vale o vencimento. O lembrete do dia sai no dia útil anterior, se a régua não tiver outra etapa nele.
- A situação e os dias de atraso seguem o vencimento, como no Conta Azul. Contas a receber, Inadimplentes, Portal e o link
  do boleto mostram "sem juros até…".
