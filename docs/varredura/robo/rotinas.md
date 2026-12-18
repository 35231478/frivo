# Robô: rotinas automáticas com o relógio simulado

Rodada **completo** de 2026-12-18 23:10 (UTC), 2 min. Gerado por `tests/robo/rotinas.mjs`: não editar à mão.

Cada rotina automática roda com o relógio do servidor simulado em instantes críticos: dia comum, 23:30 em Brasília com o UTC já no dia seguinte, 31/12 às 23:30 em Brasília com o UTC já no ano novo, 1º/01 de manhã e 29/02. O relógio simulado vale para o que o código calcula em JavaScript; o `now()` do banco continua o de verdade.

Em cada instante: cada rotina roda duas vezes (200 nas duas, a primeira sem falha, a segunda sem criar nem enviar nada de novo), a rotina sem o segredo dá 401, o Faturar o mês sozinho (ligado pelo robô no dia 1 e desligado no fim) não fatura em 31/12 às 23:30 de Brasília e fatura uma vez no dia 1º, o "Vencido há N dias" conta pelo dia de Brasília e as telas que dependem da data abrem. E-mail e rede de fora ficam bloqueados: nada sai.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| Dia comum (21/12, 09:00 em Brasília) | 18 | 18 | — |
| 21/12 às 23:30 em Brasília (em UTC já é dia 22) | 18 | 18 | — |
| 31/12 às 23:30 em Brasília (em UTC já é 2027) | 18 | 18 | — |
| 1º/01/2027 às 08:30 em Brasília (virada do mês e do ano) | 18 | 18 | — |
| 29/02/2028 (ano bissexto) | 18 | 18 | — |

## Achados

Nenhum.

## Todas as verificações

### Dia comum (21/12, 09:00 em Brasília)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (horizonte.contratos=5)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 2 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /agenda: HTTP 404
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 21/12 às 23:30 em Brasília (em UTC já é dia 22)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (horizonte.contratos=5)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 2 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /agenda: HTTP 404
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 31/12 às 23:30 em Brasília (em UTC já é 2027)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (horizonte.contratos=5)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 2 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /agenda: HTTP 404
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 1º/01/2027 às 08:30 em Brasília (virada do mês e do ano)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (horizonte.contratos=5)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 2 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /agenda: HTTP 404
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 29/02/2028 (ano bissexto)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (horizonte.contratos=5)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 2 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /agenda: HTTP 404
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

