# Despesa de campo: o que vira no financeiro

Esta é a decisão do dono do produto de 12/12, sobre a pergunta que estava em aberto. Ela entra antes do resto da fila.

## A regra

1. **Pago com dinheiro ou cartão da empresa.**
   - Quando o escritório aprova a despesa da OS, nasce sozinha uma conta a pagar **já paga**.
   - Ela fica na conta ou no cartão usado: o caixa, a conta bancária ou o cartão de crédito da empresa.
   - A conta leva:
     - a categoria da despesa;
     - o centro de custo;
     - o vínculo com a OS;
     - o comprovante anexado.
   - No cartão, a conta entra na fatura do cartão e depois é conciliada com o extrato.
2. **Pago com dinheiro do técnico: é reembolso.**
   - Quando o escritório aprova, nasce uma conta a pagar **em aberto** para o colaborador, que é o favorecido.
   - Ela é descrita como "Reembolso – OS nº", com a categoria da despesa e o comprovante.
   - Quando o escritório paga, a conta baixa.
   - Vários reembolsos do mesmo técnico podem ser pagos juntos, em lote.
3. **Rejeitada:** não gera nada.
   - Depois de aprovada, desaprovar ou excluir a despesa estorna a conta gerada.
   - Se a conta já estiver paga, isso acontece com aviso.
4. **A despesa conta uma vez só.** O custo da OS e a conta a pagar são o mesmo registro ligado, sem duplicar no DRE.

O "Quem pagou" é o que já existe, no app e no escritório:
- **Empresa**, com a escolha da conta ou do cartão;
- **Técnico**, que é o reembolso.

O app do técnico continua simples. Ele marca uma de três opções, e o escritório confirma a conta na aprovação:
- "Paguei com dinheiro da empresa";
- "Paguei com cartão da empresa";
- "Paguei com meu dinheiro".

## Os PRs (um por item, da master para a master)

| PR | O quê | Situação |
|---|---|---|
| A1 | **A aprovação gera a conta já paga.** SQL aditivo `2027-06-02_despesa_campo_paga_pela_empresa.sql`, que cria duas colunas: `pagamento_meio` e `conta_bancaria_id`. A janela de aprovar pede a conta ou o cartão, com a sugerida já marcada. A conta nasce `PAGO_TOTAL`, com o pagamento na conta escolhida. | #803 (mergeado) |
| A2 | **O "Quem pagou" no app e no escritório.** O app ganha as três opções acima e grava o meio (DINHEIRO ou CARTAO). "Adicionar despesa" da OS ganha Empresa (escolhendo a conta ou o cartão, que vem marcada na aprovação) e Técnico (reembolso). Rota `GET /api/despesas-campo/contas`. | #805 (mergeado) |
| B1 | **Reembolso descrito como "Reembolso – OS nº".** | #804 (mergeado) |
| B2 | **O comprovante anexado à conta do reembolso.** Na aprovação, o cupom vira o anexo `comprovante-despesa-<id>.<ext>` da conta do técnico (uma vez só; no antecipar, o anexo muda de conta). | #806 (mergeado) |
| C1 | **Desaprovar a aprovada estorna a conta gerada.** A despesa volta a pendente, com motivo. | #807 (mergeado) |
| C2 | **O escritório exclui a despesa, de qualquer situação, e a conta gerada é estornada.** | #808 (mergeado) |

## Vários reembolsos pagos de uma vez

Não precisou de PR: o lote do Contas a pagar já faz isso. Marque as contas de reembolso (de um técnico ou de vários) e use **Definir como pago**:
- cada conta é paga pelo saldo inteiro, na data, na forma e na conta escolhidas no lote (sem conta escolhida, sai da conta de pagamento de cada uma);
- a conta que já está paga, como a da despesa paga pela empresa, fica de fora, com o motivo "Esta conta já foi paga.";
- no escritório, o reembolso da despesa aparece pago; no app, a despesa vira "Reembolsada";
- a próxima despesa aprovada do técnico abre outra conta de reembolso, porque a conta paga não recebe mais nada;
- "Definir como em aberto", no mesmo lote, estorna os pagamentos, e as despesas voltam para "Aprovada".

O teste é o `reembolso-lote-pagar-pg`.

## Desaprovar e excluir (C1 e C2)

As duas ações estão na linha e na gaveta da despesa (Financeiro › Despesas de campo), só no escritório, com a permissão do fluxo de caixa. A janela mostra o que vai acontecer antes de confirmar e pede o motivo (3 letras ou mais).

| A conta gerada | O que acontece |
|---|---|
| Nenhuma (pendente, rejeitada ou aprovada antes da conta automática) | Só a despesa muda. |
| A conta só desta despesa (a paga pela empresa, ou o reembolso antigo, de uma despesa só) | É cancelada, com o motivo. Se já estava paga, o pagamento é estornado antes. |
| O reembolso do técnico, que junta as despesas dele | É refeito sem esta despesa, e o comprovante dela sai da conta. Se não sobra nenhuma, é cancelado. Se já estava pago, o pagamento é estornado antes e a conta volta em aberto com as outras. |

Quando há pagamento a estornar, a janela avisa e pede a confirmação do estorno. Sem ela, a rota responde 409 e nada muda.

- **Desaprovar** (`/api/despesas-campo/[id]/desaprovar`): a despesa volta a **pendente**, sem a conta, e o histórico ganha `DESAPROVADA` com o motivo.
- **Excluir** (`/api/despesas-campo/[id]/excluir`): a despesa sai do custo da OS. O histórico ganha `EXCLUIDA` com "Excluída pelo escritório: motivo. Era: …", e a lista "Excluídas" mostra quem excluiu: o escritório (com o nome) ou o colaborador no app. O app não recria a despesa se o celular reenviar.
- A trava é a mesma nas duas: se a despesa mudou no meio (outra aprovação, outro reembolso), nada é gravado.
- Regras puras em `lib/execucao/desfazer-despesa.ts`; servidor em `lib/execucao/desfazer-despesa-server.ts` (`desfazerConta`, usado pelas duas). Testes: `despesa-desaprovar-pg` (a–h) e `despesa-desaprovar-regras`.

## A conta sugerida na aprovação

O escritório sempre pode trocar a conta na janela de aprovar. A sugestão segue esta ordem:

1. A conta gravada na despesa, quando o escritório escolheu ao lançar pela OS.
2. O que o técnico marcou no app:
   - cartão → o **único** cartão de crédito ativo;
   - dinheiro → o **único** caixa.
3. Sem essa informação (a despesa de antes desta leva): a **única** conta ativa da empresa.

Quando há mais de uma conta possível, nenhuma vem marcada. Assim o pagamento nunca cai na conta errada.

Na aprovação em massa, a despesa sem conta sugerida fica de fora, com o motivo "Escolha a conta ou o cartão da empresa que pagou."

## A conta já paga

| Campo | Valor |
|---|---|
| Descrição | "Combustível – OS nº 1234", com a descrição do técnico depois, quando há. |
| Favorecido (texto) | "Despesa de campo — nome do colaborador". O colaborador **não** é o favorecido: quem recebeu foi o posto, a loja etc. |
| Categoria | A do mapa de categorias (Configurações), igual à do reembolso. Pode ser trocada na aprovação. |
| Centro de custo | O da política de reembolso, quando há. Pode ser trocado ou ficar vazio na aprovação. |
| Competência, vencimento e pagamento | O dia da despesa. |
| Conta | A escolhida. O pagamento sai dela. No cartão, entra na fatura dele e depois é conciliado com o extrato do cartão. |
| Forma de pagamento | Cartão no cartão; dinheiro no caixa. Na conta bancária, fica em aberto: pode ter sido PIX, débito ou transferência. |
| Comprovante | O cupom do técnico, anexado à conta. É o mesmo arquivo: nada é copiado no armazenamento. |
| Vínculo | `despesas_campo.conta_pagar_id`, uma conta para cada despesa. |

**Não duplica.** O DRE lê só as contas a pagar, e o custo da OS lê só as despesas aprovadas. Os dois apontam um para o outro e contam o mesmo valor uma vez. O teste `despesa-campo-empresa-pg` confere o DRE por competência e por caixa.

**As aprovadas antes desta leva** não ganham conta: nada é lançado para trás. A aba Despesas da OS mostra para elas "aprovada antes da conta automática".
