# Feriados

Configurações › Empresa › Feriados. Antes não havia cadastro: o prazo contado em horário comercial corria no feriado.

- **Nacionais** (os de data fixa e a Sexta-feira Santa) já contam, sem cadastro: `lib/dias-uteis.ts`.
- **Da empresa**: municipais, estaduais e recessos. "Repete todo ano" vale no mesmo dia e mês; sem isso, só na data (Carnaval).
- Data repetida e feriado nacional são recusados no campo Data. Inativar e excluir funcionam como nos outros cadastros.

## Onde vale

| Onde | Efeito |
|---|---|
| Prazo de atendimento do contrato, "só em horário comercial" | O relógio para no feriado |
| Prazo para fazer o orçamento (dias úteis) | O feriado não conta |
| Fila de visitas da agenda | A visita que não cabe no dia pula o feriado |
| Sugestão de horário da visita | Sem sugestão no feriado, como no dia sem expediente |
| Lembretes de cobrança | Só saem em dia útil. A etapa que cai no feriado sai no próximo dia útil |
| Boleto que vence no feriado | Pode ser pago no próximo dia útil sem multa nem juros. As telas e o link do boleto dizem "sem juros até…" |
| WhatsApp | O alarme de espera para e a mensagem de fora do expediente é enviada |

Não mudam: os prazos já gravados nas OS, os prazos em horas corridas, o vencimento de contratos (já usa os nacionais), o
cronograma do PMOC e o 5º dia útil de comissões e reembolso, que segue sem descontar feriado por decisão de 23/12/2026.

## Decisão a confirmar

- Os feriados nacionais passam a valer para todas as empresas, sem opção de trabalhar neles.

## Banco

`prisma/sql/2027-07-13_feriados.sql` (tabela nova, aditivo). **Rodar antes do merge**: os prazos leem a tabela.
Teste: `tests/unit/feriados-pg.test.ts`.
