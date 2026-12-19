# Robô: fluxos de ponta a ponta

Rodada **completo** de 2026-12-18 22:57 (UTC), 1 min. Gerado por `tests/robo/fluxos.mjs`: não editar à mão.

NFS-e e boleto: o sistema não tem modo simulado e o robô bloqueia a rede de fora, então a etapa confere a recusa clara (pendência do emissor ou banco não configurado), sem erro 500. A emissão de verdade fica para quando houver um simulador local do PlugNotas e do banco.

## Resumo

| Grupo | Verificações | ok | Achados |
|---|---|---|---|
| 1. Solicitação → OS → técnico → relatório → aceite | 9 | 9 | — |
| 2. Orçamento → aprovação pelo link → OS | 6 | 6 | — |
| 3. Contrato → Faturar o mês → fatura → NFS-e → boleto → baixa | 6 | 6 | — |
| 4. Conta a pagar → pagamento → extrato | 3 | 3 | — |
| 5. PMOC → cronograma → OS | 5 | 5 | — |

## Achados

Nenhum.

## Todas as verificações

### 1. Solicitação → OS → técnico → relatório → aceite

- ok · portal abre a solicitação: chamado CHM-5
- ok · a solicitação aparece para o escritório: 2 na lista
- ok · o escritório aceita e agenda para o técnico: OS OS-1361 agendada (true)
- ok · a OS aparece no app do técnico: no Meu dia
- ok · offline: a fila acumulada sincroniza de uma vez: 4 operações aplicadas
- ok · reenviar a mesma fila não duplica: reenvio: [200,200,200,200]
- ok · a OS conclui e o relatório nasce: 2 relatório(s); link abre com OS-1361
- ok · o cliente dá o aceite pelo link: aceite: AGUARDANDO → CONFIRMADO
- ok · os números batem: escritório, portal e relatório: OS-1361 / chamado CHM-5 nas três telas

### 2. Orçamento → aprovação pelo link → OS

- ok · criar o orçamento: ORC-2423: R$ 370,42
- ok · enviar pelo link: ENVIADO
- ok · o link público mostra o mesmo total: R$ 370,42 na API, no link e na ficha
- ok · o cliente aprova pelo link: APROVADO; a segunda aprovação é recusada
- ok · a OS e a fatura nascem com o mesmo valor: OS OS-1362; fatura Fatura 10; conta CR-957 de R$ 370,42
- ok · baixa do recebimento e a exportação bate: RECEBIDO; exportação com R$ 370,42 recebido

### 3. Contrato → Faturar o mês → fatura → NFS-e → boleto → baixa

- ok · criar o contrato ativo: CT-49: R$ 1.987,65/mês
- ok · o contrato aparece no Faturar o mês com o mesmo valor: linha de R$ 1.987,65
- ok · faturar o mês gera a fatura e a conta: fatura MED-11 (PC_RECEBIDO) de R$ 1.987,65
- ok · NFS-e sem o PlugNotas: recusa clara, sem erro 500: HTTP 409: Falta corrigir alguns dados antes de emitir.
- ok · boleto sem banco configurado: recusa clara, sem erro 500: HTTP 400: Emita ou registre a nota fiscal antes do boleto: a cobrança só libera com a nota.
- ok · baixa e a fatura fica paga: conta RECEBIDO; fatura PAGO

### 4. Conta a pagar → pagamento → extrato

- ok · lançar a conta a pagar: CP-644: R$ 321,09
- ok · pagar: PAGO_TOTAL
- ok · o pagamento aparece no extrato com o mesmo valor: linha do extrato com R$ 321,09

### 5. PMOC → cronograma → OS

- ok · criar o plano: plano cmxtl95vd02vn7d1kzl464gg1
- ok · equipamento novo no local, ligado ao plano: equipamento 410y14 ligado
- ok · item de cronograma mensal: tipo Instalação
- ok · publicar gera as OS do cronograma: 12 OS mensais (2026-12 a 2027-11)
- ok · a primeira OS do plano é executada no app e o relatório nasce: OS-1363 concluída; 2 relatório(s)

