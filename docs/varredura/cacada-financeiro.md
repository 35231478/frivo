# Caçada de defeitos: Financeiro (contas a receber, extrato, conciliação, fluxo e painel) (22/12/2026)

Varredura de Contas a receber, Extrato, Conciliação, Fluxo de caixa, Painel financeiro, Transferências, Contas
financeiras, Renegociação e Perda. Contas a pagar ficou de fora, porque a outra sessão está nela (D-09, D-13, D-14,
D-15).

Os seis defeitos corrigidos são da API (FI-4, FI-5 e FI-7 entraram na 2ª volta, de contas a receber): não aparecem em nenhuma tela, então não há print antes e depois. A prova é o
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

### FI-4. Baixa com o valor trocado no mesmo PUT deixava "Recebido" com saldo
- **Reproduzir:**
  1. Conta de R$ 1.000 em aberto.
  2. `PUT /api/contas-receber/<id>` com `{"status":"RECEBIDO","dataRecebimento":"2026-12-20","valor":1500}`.
  3. A baixa registrava o saldo de antes (R$ 1.000) e depois gravava o valor novo. A conta ficava "Recebido" com valor R$ 1.500 e recebido R$ 1.000; ao estornar, sobrava saldo de R$ 1.500.
- **Correção:** a baixa com um valor diferente do atual é recusada (409, "Salve primeiro o novo valor da conta e depois informe o recebimento."). O mesmo valor junto da baixa continua valendo.
- **Teste:** `contas-receber-gestao-pg` › "caçada FI-4 e FI-5…". Falha sem a correção (vinha 200).
- **Prints:** sem tela. A edição da tela reenvia o status que a conta já tem; só a API (integração, aba antiga) manda os dois juntos.

### FI-5. Baixa pela edição aceitava dia que não existe
- **Reproduzir:** `PUT /api/contas-receber/<id>` com `{"status":"RECEBIDO","dataRecebimento":"2026-02-30"}`. O recebimento era gravado em 02/03/2026, sem aviso. O "Informar recebimento" já recusava.
- **Correção:** `dataRecebimento` passa por `diaQueExiste` (a mesma regra da baixa e do lote) e volta 400 no campo.
- **Teste:** o mesmo do FI-4. Falha sem a correção (vinha 200).
- **Prints:** sem tela (o campo de data da tela não deixa escolher 30/02).

### FI-7. Renegociação à vista aceitava vencimento que não existe
- **Reproduzir:** `POST /api/contas-receber/renegociar` com uma parcela só, `{"vencimento":"2026-02-30","valor":<total>}`. A conta nova nascia com vencimento 02/03. O plano com 2 ou mais parcelas já recusava.
- **Correção:** o ramo de uma parcela usa o mesmo `diaValido` do parcelamento (`lib/financeiro/parcelas.ts`, agora exportado).
- **Teste:** `renegociacao-regras` › "plano: à vista…". Falha sem a correção.
- **Prints:** sem tela (o campo de data da tela não deixa escolher 30/02).

## Registrado, sem correção

- **D-xx: conta a receber recebida pela baixa antiga (sem `valorRecebido`) pode ser excluída.**
  - `motivoNaoExcluir` (`lib/financeiro/conta-receber-gestao.ts`) só barra quando `valorRecebido > 0`. A conta "Recebido" de antes dos recebimentos registrados tem `valorRecebido` 0 e passa; depois de excluída, sai do "Recebido" do período.
  - O teste `contas-receber-gestao` › "manual aberta, recebida ou cancelada: pode" diz que a recebida pode ser excluída. Por isso não mexi: é regra.
  - Recomendação: tratar `status RECEBIDO` como "já tem recebimento" (pedir o estorno antes), igual à conta com recebimento registrado. Assim as duas recebidas seguem a mesma regra.
- **D-xx: estornar o recebimento de uma renegociação não reabre a fatura da conta original.**
  - `perda-estorno-server.ts` olha só a fatura da própria conta, e a quitação sobe pelas originais (`quitarOrigem`).
  - Exemplo: CR-1 (fatura M) é renegociada em CR-2, e CR-2 é recebida, então M fica paga. Estornado o recebimento de CR-2, M continua paga e não pode ser cancelada.
  - O arquivo está no D-13 (#1324), que já foi revisado. A sessão de Contas a pagar pediu para registrar à parte.
  - Recomendação: no estorno, subir pelas originais (como a quitação) e reabrir a fatura e a medição da obra delas, num PR depois do D-13.
- **Leves (corrida, sem reprodução estável):**
  - O DELETE não condiciona o `updateMany` a "sem recebimento". Um recebimento no mesmo instante pode ficar numa conta excluída.
  - O PUT lê a conta sem trava. Um recebimento parcial no meio de uma troca de valor pode deixar o valor menor que o recebido.
  - Valor com 3 casas no recebimento: o JS arredonda 1,005 para 1,00 e o Postgres grava 1,01. Recomendação: arredondar para centavos no schema da rota.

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
