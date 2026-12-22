# Caçada de defeitos: Financeiro (contas a receber, extrato, conciliação, fluxo e painel) (22/12/2026)

Varredura de Contas a receber, Extrato, Conciliação, Fluxo de caixa, Painel financeiro, Transferências, Contas
financeiras, Renegociação e Perda. Contas a pagar ficou de fora, porque a outra sessão está nela (D-09, D-13, D-14,
D-15).

Os três defeitos corrigidos são da API: não aparecem em nenhuma tela, então não há print antes e depois. A prova é o
teste em PostgreSQL real (`frivo_teste`), que falha no master e passa neste ramo.

## Corrigidos

### FI-1. A edição da conta a receber aceitava qualquer status
- **Reproduzir:** com um usuário que só tem Contas a receber (sem Perdas), mande
  `PUT /api/contas-receber/<id>` com:
  - `{"status":"PERDA"}` numa conta em aberto. Ela vira perda sem passar por "Marcar como perda", que pede a permissão Perdas, e sem `valorPerda`/`perdaEm`. Some de "a receber" e o card Perdas soma 0.
  - `{"status":"A_RECEBER"}` numa recebida. Ela reabre sem estorno: os recebimentos continuam no extrato e no fluxo, e a conta volta a aparecer em aberto, contando duas vezes.
  - `{"status":"A_RECEBER"}` numa cancelada ou numa perda. Ela reabre, e a perda volta sem a permissão Perdas.
  - `{"status":"PARCELADO"}` ou `{"status":"RENEGOCIADO"}`. A conta some da lista e dos cards sem ter parcelas nem renegociação.
  - A tela nunca manda esses status, então o buraco é da API: qualquer chamada direta abria.
- **Correção:**
  - Pela edição, o status só muda para Recebido (a baixa, com as regras dela) e Cancelado (com motivo).
  - O resto responde 400: "Para marcar como perda, reabrir, renegociar ou parcelar, use a ação da conta."
  - Mandar o mesmo status que a conta já tem continua valendo.
- **Teste:** `contas-receber-gestao-pg` › "caçada FI-1…" (seis trocas recusadas, nada gravado, o mesmo status passa). Falha sem a correção (PERDA → 200).
- **Prints:** sem tela (a rota da API).

### FI-2. Exportar contas a receber saía com o módulo Financeiro desligado
- **Reproduzir:**
  1. Desligue o Financeiro na Loja de Módulos. A tela de Contas a receber fica bloqueada.
  2. Abra `/api/contas-receber/exportar?periodo=todos` (favorito, link antigo). O CSV sai com todas as contas.
  3. A rota conferia só a permissão (`pode`), sem o módulo.
- **Correção:** a rota usa `exigirPermissao("financeiro", "contasReceber")`, a mesma guarda das outras rotas, com o módulo.
- **Teste:** `receber-periodo-pg` › "caçada FI-2…" (403 com o módulo desligado). Falha sem a correção (200).
- **Prints:** sem tela (a rota da API).

### FI-3. O status financeiro do cliente mostrava os valores a quem só vê Clientes
- **Reproduzir:**
  1. Entre com um perfil que tem Clientes, mas não Contas a receber nem Faturas.
  2. Na ficha do cliente, o cabeçalho mostra só "Inadimplente", sem valor, como manda a regra da ficha.
  3. Abra `/api/clientes/<id>/status-financeiro` (a Nova OS chama essa rota). Ela devolve `valorEmAtraso` e `totalProximos30Dias`.
- **Correção:**
  - A rota usa a mesma regra da ficha (`veFinanceiroDoCliente` + módulo Financeiro ligado).
  - Sem essa permissão, devolve só o status e o alerta de perdas, que é o mesmo da ficha.
- **Teste:** `receber-periodo-pg` › "caçada FI-3…". Falha sem a correção (o valor vinha).
- **Prints:** sem tela (a rota da API; a ficha já escondia).

## Registrado, sem correção

- **Contas a pagar › Exportar** tinha o mesmo buraco do FI-2. A sessão de Contas a pagar corrigiu no #1337.

- **D-xx: o recebimento com data antes do saldo inicial da conta some da DRE de caixa e do fluxo mensal.**
  - A DRE (`dre-server`), o fluxo mensal e a análise por categorias filtram `realizada && movimentaSaldo`, e `movimentaSaldo` é falso antes do `saldoInicialEm` da conta (`lib/financeiro/extrato.ts`).
  - A lista de Contas a receber mostra o valor em "Recebidos", e a DRE do mês mostra 0.
  - Pode ser de propósito: o saldo inicial já contém o que entrou antes dessa data.
  - Recomendação, seguindo o Conta Azul (o resultado é por lançamento; o saldo inicial é só do saldo): a DRE e a análise usam `realizada`, e `movimentaSaldo` fica só para o saldo. A outra saída é recusar baixa com data anterior ao saldo inicial da conta.
  - A DRE está com o D-13 (#1324) da outra sessão: não mexi.
- **Leve, Painel:** "Saldo em contas" lista até 50 contas e soma todas. Com mais de 50, o total não bate com as linhas. Recomendação: "+N contas" no fim da lista.
- **Leve, Conciliação:** "Novo lançamento" e a baixa de uma receita em aberto pedem Fluxo de caixa + Conciliar, não Contas a receber. Parece de propósito (quem concilia lança o que o banco mostra). Fica registrado.
- **Já documentado:** o rodapé "Total do filtro" e o card "Total do período" diferem quando há renegociação. A dica do card explica o porquê.

## Sem defeito (conferido)

- **Transferências:** permissão de Fluxo de caixa, `empresaId` em todas as consultas e trava quando a transferência está conciliada.
- **Conciliação:**
  - Importar não duplica (chave única conta + id do banco).
  - Conciliar e desfazer travam a linha (`FOR UPDATE`) e conferem a empresa.
- **Renegociação, perda e estorno:** guardas de status, permissão Perdas e travas.
- **Extrato:** os filtros da URL entram na lista e nos totais. Editar e excluir têm guarda.
- **Arredondamento:** os centavos batem entre movimentos, extrato, fluxo e saldo.
- **Fuso:** as conversões de data para "AAAA-MM-DD" são de datas sem hora.
- **Duplo clique:** os botões de gravar travam antes do `await` ou o servidor trava a conta.
