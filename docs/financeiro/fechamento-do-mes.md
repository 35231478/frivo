# Fechamento do mês

Tela: Financeiro › Fechamento do mês. Regras: `lib/financeiro/mes-fechado.ts` (puras) e `mes-fechado-server.ts`.
SQL: `prisma/sql/2027-07-06_fechamento_do_mes.sql`, aplicado antes de publicar o código.

## Quando o mês está fechado

- "Fechar mês", com a permissão Financeiro › Fechar e reabrir o mês. Só fecha mês que já terminou.
- O pacote enviado ao contador depois do fim do mês, inclusive o envio automático.
- "Reabrir mês" desfaz os dois e pede o motivo. Vale o ato mais recente. O histórico guarda quem fez, quando e por quê.

Meses com pacote já enviado ficam fechados quando o código for publicado. Reabrir está disponível na mesma tela.

## O que muda com o mês fechado

| Ação na competência fechada | Resultado |
|---|---|
| Lançar, cancelar, excluir, parcelar, declarar perda | Recusado, com o motivo |
| Mudar valor, categoria, centro de custo, rateio ou data de competência | Recusado, com o motivo |
| Mudar só o vencimento | Aceito; a competência original fica gravada e a linha do tempo registra |
| Mudar descrição, observação ou anexo | Aceito |
| Recuperar uma perda do mês fechado (o cliente pagou depois) | Aceito: a perda continua no mês dela e a recuperação entra na DRE no mês do recebimento |
| Voltar a cobrar uma perda do mês fechado | Recusado, com o motivo |
| Receber ou pagar o principal | Aceito: o dinheiro entra na data da baixa |
| Juros, multa, desconto ou tarifa com data dentro do mês fechado | Recusado; com data de mês aberto, aceito |
| Boleto pago avisado pelo banco | Sempre entra |
| Renegociar conta do mês fechado | Aceito; a competência original fica |

Em lote, as contas de meses abertos seguem e as do mês fechado voltam com o motivo.

A trava compara a competência antes e depois de cada gravação, dentro da mesma transação. O teste
`mes-fechado-cobertura` reprova arquivo novo que grave conta sem passar por ela.
