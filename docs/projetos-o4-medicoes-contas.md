# Projetos / obras — O-4, PR C: a medição no contas a receber

Fecha a O-4:
- **PR A:** o plano de recebimento (#332);
- **PR B:** as medições, o boletim e a aprovação (#333);
- **PR C (este):** a medição aprovada vira conta a receber, fica Recebida ao receber, e os números aparecem no Resumo, na lista, nas Pendências e na planilha do contrato.

**Um financeiro só.** As contas da medição são contas a receber do sistema (`ContaReceber`). Funcionam como qualquer outra conta:
- boleto, baixa e recebimento parcial;
- parcelamento e renegociação;
- perda, estorno, cobrança e NFS-e.

A medição de Serviços não muda.

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-18_projetos_o4_medicoes_contas.sql`.
- **Em `contas_receber`:**
  - `projeto_medicao_id`, opcional, com chave para `projeto_medicoes` (apagar a medição só solta a conta);
  - `projeto_retencao`, padrão `false`.
- **Em `projetos`:** `medicao_dias_alerta`, padrão 7.
- A conta que já existe fica sem medição e não é retenção.
- Nenhuma tabela nova, nenhum enum, nenhum perfil tocado.
- **Conferido** em `sql-projetos-o4-medicoes-contas`: aplicado duas vezes, igual ao Prisma.

Prints com dados fictícios em `docs/prints/projetos-o4-medicoes-contas/`, a 390 px e a 1366 px.

## A medição aprovada vira conta a receber

**Na hora da aprovação** (pelo link, pelo escritório, ou pelo botão "Faturar" das aprovadas antes deste PR), na mesma transação:
- **O valor é o a faturar** (líquido): bruto − desconto da entrada − retenção.
- **A divisão segue a forma de faturamento da obra** (PR A):
  - tudo como serviço: uma conta;
  - materiais e equipamentos separados: duas contas, pelo % ou pelo valor de materiais;
  - **o mesmo cálculo da prévia** que a medição já mostrava.
- **A conta nasce A receber**, ligada à obra (`projeto_id`), à medição (`projeto_medicao_id`) e ao documento.
  - O número vem do contador de sempre, e o evento "Criada" vai para a linha do tempo da conta.
- **O vencimento** é o dia da aprovação (horário de Brasília) mais os dias da obra (Configurar › Vencimento após a aprovação). Vazio = 30 dias.
- **A competência** é o dia da aprovação (D-36, 23/12): a receita entra na DRE no mês em que a medição foi aprovada, mesmo vencendo no seguinte.
- **A medição fica Faturada.** A trilha registra as contas e o vencimento.
- **Nada a faturar** (a entrada cobriu a medição inteira): a medição fica **Recebida** de uma vez, sem conta.

**No contas a receber**, a origem aparece como **Medição N · Obra OBR-N**, com o link que abre a medição. A conta da retenção aparece como **Retenção · Obra OBR-N**.

## Recebida

A medição fica **Recebida** quando **todas** as contas dela estão quitadas:
- materiais e serviços;
- a conta parcelada, quando todas as parcelas foram pagas;
- a renegociada, quando a renegociação foi quitada.

É o mesmo núcleo que deixa a medição de Serviços paga (`lib/financeiro/parcelas-server › quitarOrigem`).
- **O estorno de um recebimento** volta a medição para **Faturada**. A trilha da medição registra os dois.
- **Recebimento parcial** e **uma das duas contas paga** não bastam.

## Cancelar a faturada

Cancelar a medição (com o motivo) **desfaz as contas a receber dela** que ainda não andaram. Elas ficam canceladas com o motivo "Medição N cancelada: …".

**Recusa** se alguma conta andou, com o mesmo motivo do "Cancelar" do contas a receber:
- tem recebimento (total ou parcial);
- tem boleto vivo ou nota fiscal;
- foi parcelada, renegociada ou lançada como perda.

**Recusa também** se a retenção dela já foi liberada em conta: cancele a conta da liberação antes.

A Recebida não cancela (PR B).

## A retenção

- **O retido** é a retenção das medições **aprovadas, faturadas e recebidas**. A da medição em rascunho ou só enviada ainda não foi aceita, então não está retida nem pode ser liberada.
- **Liberar retenção** (botão na aba, quando há retido a liberar) cria a conta a receber do **retido que ainda não virou conta**:
  - no vencimento escolhido (sugerido: hoje mais os dias da obra);
  - na divisão da obra (uma ou duas contas).
- As medições seguintes retêm mais e podem ser liberadas de novo.
- **Liberado** é a soma das contas vivas da liberação. **A liberar** é retido − liberado, nunca negativo.

## Os números da obra

| | Regra |
|---|---|
| **Contratado** | A planilha do contrato (ou o valor das etapas), na base das medições |
| **Medido** | O bruto das medições que contam (rascunho, enviada, aprovada, faturada, recebida) |
| **A medir** | Contratado − medido |
| **Faturado** | O a faturar das faturadas e recebidas |
| **Recebido** | Os recebimentos (sem os estornados) das contas das medições, das parcelas delas e da liberação da retenção. A entrada do plano não entra. |
| **Retido** | A retenção das aprovadas, faturadas e recebidas, com o liberado e o a liberar |

**Onde aparecem:**
- **Aba Medições:**
  - os cartões, e o "recebido" de cada medição ainda não recebida;
  - na medição aberta, as **contas a receber** (número com link, documento, situação, valor, recebido, vencimento).
- **Resumo da obra:** o cartão **Medições** (barra do medido sobre o contratado, medido, a medir, faturado, recebido, retido e a retenção a liberar). Só na obra que mede.
- **Lista de projetos:**
  - as colunas **Medido** e **Recebido**;
  - **A medir**, **Faturado** e **Retido**, para ligar em "Colunas";
  - no celular, uma linha no cartão.

## Pendências

Na área Financeiro do painel, fora do número do sino. Aparecem para quem tem **Projetos › Medições**.

| Item | Regra |
|---|---|
| **Medição de obra a emitir** | Obra ativa, em execução ou entregue, plano que mede, saldo a medir, sem medição em rascunho. **Mensal:** o mês que começa no dia seguinte à última medição (ou no início da obra) já fechou. **Quinzenal:** passaram 15 dias. **Por etapa:** uma etapa chegou a 100% depois da última medição. |
| **Medição de obra aguardando aprovação** | Enviada ao cliente há **mais** que os dias da obra (Configurar › Aviso de aprovação pendente, padrão 7). |

**Para onde o toque leva:**
- **uma obra:** a aba Medições dela, e, se for uma medição só, a própria medição;
- **mais de uma:** a lista de projetos filtrada pelo filtro novo **Medição a emitir** / **Medição aguardando aprovação**.

## A planilha do contrato

Com alguma medição, a planilha do contrato ganha duas colunas por item, só de leitura:
- **Medido:** o acumulado de todas as medições que contam;
- **Saldo:** a quantidade menos o medido. Fica em vermelho se a quantidade for diminuída abaixo do medido.

## Testes

| Teste | O que cobre |
|---|---|
| `projetos-medicoes-contas-pg` | Com PostgreSQL real, as contas à mão:<br>• a conta na aprovação (divisão 40%: 12.488,70 + 18.733,05 = 31.221,75; vencimento);<br>• Recebida só com tudo quitado (parcial, uma das duas, parcelas 9.366,52 + 9.366,53);<br>• o estorno volta a Faturada (recebido 31.221,75 − 9.366,53 = 21.855,22);<br>• cancelar desfaz ou recusa;<br>• a retenção (1.643,25 liberada; mais 630,00 a liberar);<br>• Faturar a aprovada antiga (03/02 + 10 = 13/02);<br>• o link fatura; nada a faturar fica Recebida;<br>• Pendências (mensal, quinzenal, por etapa, rascunho, aguardando 7 e 3 dias);<br>• a planilha (A 48 + 72 = 120, sem o rascunho excluído);<br>• permissão e outra empresa. |
| `projetos-medicao` | As regras puras: vencimento, descrições, a liberar, a emitir, aguardando, a origem no contas a receber. |
| `sql-projetos-o4-medicoes-contas` | O SQL de produção. |
| `projetos-medicoes-ui` | A tela: os cartões, a liberação, as contas, Faturar, o link direto, o Resumo, o aviso na configuração. |
