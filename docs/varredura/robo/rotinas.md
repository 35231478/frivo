# Robô: rotinas automáticas com o relógio simulado

Rodada **completo** de 2026-12-23 04:33 (UTC), 7 min. Gerado por `tests/robo/rotinas.mjs`: não editar à mão.

Cada rotina automática roda com o relógio do servidor simulado em instantes críticos: dia comum, 23:30 em Brasília com o UTC já no dia seguinte, 31/12 às 23:50 em Brasília com o UTC já no ano novo, 1º/01 às 00:10 e de manhã, 02/01 (sábado), 02/02/2027 da madrugada à noite, a virada de 28/02 e 29/02/2028. O relógio simulado vale para o que o código calcula em JavaScript; o `now()` do banco continua o de verdade.

Em cada instante: cada rotina roda duas vezes (200 nas duas, a primeira sem falha, a segunda sem criar nem enviar nada de novo), a rotina sem o segredo dá 401, o Faturar o mês sozinho (ligado pelo robô no dia 1 e desligado no fim) não fatura em 31/12 às 23:50 de Brasília e fatura uma vez no dia 1º, o "Vencido há N dias" conta pelo dia de Brasília e as telas que dependem da data abrem. E-mail e rede de fora ficam bloqueados: nada sai.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| Dia comum (21/12, 09:00 em Brasília) | 24 | 24 | — |
| 21/12 às 23:30 em Brasília (em UTC já é dia 22) | 24 | 24 | — |
| 31/12 às 23:50 em Brasília (em UTC já é 2027) | 24 | 24 | — |
| 1º/01/2027 às 00:10 em Brasília (20 minutos depois) | 24 | 24 | — |
| 1º/01/2027 às 08:30 em Brasília (virada do mês e do ano) | 24 | 24 | — |
| 02/01/2027, sábado, às 08:30 em Brasília | 24 | 24 | — |
| 1º/02/2027 às 08:30 em Brasília (o vencimento de domingo, 31/01) | 24 | 24 | — |
| 02/02/2027 às 00:10 em Brasília | 24 | 24 | — |
| 02/02/2027 às 08:00 em Brasília | 24 | 24 | — |
| 02/02/2027 às 14:00 em Brasília | 24 | 24 | — |
| 02/02/2027 às 21:30 em Brasília (em UTC já é dia 3) | 24 | 24 | — |
| 02/02/2027 às 23:50 em Brasília | 24 | 24 | — |
| 28/02/2027, domingo, às 23:50 em Brasília (o vencimento dos dias 28 a 31) | 24 | 24 | — |
| 1º/03/2027 às 08:30 em Brasília | 24 | 24 | — |
| 29/02/2028 (ano bissexto) | 24 | 24 | — |

## Achados

Nenhum.

## Todas as verificações

### Dia comum (21/12, 09:00 em Brasília)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 0 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 21/12 às 23:30 em Brasília (em UTC já é dia 22)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 0 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 31/12 às 23:50 em Brasília (em UTC já é 2027)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 1º/01/2027 às 00:10 em Brasília (20 minutos depois)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (faturarMes=1)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 1º/01/2027 às 08:30 em Brasília (virada do mês e do ano)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 02/01/2027, sábado, às 08:30 em Brasília

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 1º/02/2027 às 08:30 em Brasília (o vencimento de domingo, 31/01)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (faturarMes=1)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 02/02/2027 às 00:10 em Brasília

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 02/02/2027 às 08:00 em Brasília

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 02/02/2027 às 14:00 em Brasília

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 02/02/2027 às 21:30 em Brasília (em UTC já é dia 3)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 02/02/2027 às 23:50 em Brasília

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 28/02/2027, domingo, às 23:50 em Brasília (o vencimento dos dias 28 a 31)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 1º/03/2027 às 08:30 em Brasília

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (faturarMes=1)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

### 29/02/2028 (ano bissexto)

- ok · sem o segredo do cron: 401
- ok · /api/cron/faturar-contratos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/lembretes-pedido: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/arts: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/orcamentos-a-fazer: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ocorrencias: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/municipios: 200 duas vezes; a 2ª não repete nada (antes=5571, total=5571)
- ok · /api/cron/push: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/compras-recorrentes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/regua-cobranca: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/relatorios-agendados: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/resumo-financeiro: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/ia-autonomia: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/email/processar-lembretes: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/cron/conferir-boletos: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · /api/fiscal/reconciliar: 200 duas vezes; a 2ª não repete nada (falhas=1, falhasPorEmpresa=1)
- ok · /api/cron/notas-recebidas: 200 duas vezes; a 2ª não repete nada (nada a fazer)
- ok · vencidos pelo dia de Brasília: 3 conta(s) vencida(s), os dias contados pelo dia de Brasília
- ok · tela /dashboard: HTTP 200
- ok · tela /linha-do-tempo: HTTP 200
- ok · tela /calendario: HTTP 200
- ok · tela /financeiro: HTTP 200
- ok · tela /financeiro/fluxo-caixa: HTTP 200
- ok · tela /financeiro/faturar: HTTP 200

