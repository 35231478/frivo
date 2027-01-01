# Horas da OS reaberta que termina como Não concluída

Decisão do Edione em 01/01: as horas dessa visita continuam no custo da obra e na Margem.

## O que foi encontrado

Encerrar como Não concluída devolve a visita para a fila e apaga o início e o fim dela. O custo da obra e a Margem contam as horas por esses dois campos. Por isso, as horas da primeira execução sumiam depois da reabertura, mesmo com a [trava da soma](https://github.com/35231478/frivo/pull/2468) já publicada.

## Como ficou

- Ao encerrar como Não concluída, a visita que já foi reaberta guarda o trecho trabalhado: início, fim, pausas e quem estava.
- O custo da obra e a Margem somam o trecho guardado. O tempo em que a OS ficou fechada não conta.
- Duas visitas da mesma pessoa no mesmo horário continuam dividindo a hora.
- O valor da hora fica congelado no dia, como nas visitas concluídas.
- Precisa do SQL `prisma/sql/2027-07-28_horas_nao_concluidas.sql`, só aditivo, aplicado antes da publicação.

## O que não muda

- Visita que já tinha perdido as horas antes desta correção: o início foi apagado, e não há de onde recuperar.
- Comissão, desempenho e relatório de Colaboradores: seguem como estavam.

## Decisão que espera o Edione

- **D-76 Contar também as horas da visita que nunca foi reaberta e termina como Não concluída?** Hoje ela fica com 0 h no custo, mesmo com a equipe no local. Recomendação: sim, porque a hora foi paga do mesmo jeito. O registro novo já serve para isso; falta só a decisão.
