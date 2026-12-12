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
| A2 | **O "Quem pagou" no app e no escritório.** O app ganha as três opções acima e grava o meio (DINHEIRO ou CARTAO). "Adicionar despesa" da OS ganha Empresa (escolhendo a conta ou o cartão, que vem marcada na aprovação) e Técnico (reembolso). Rota `GET /api/despesas-campo/contas`. | Este PR |
| B1 | **Reembolso descrito como "Reembolso – OS nº".** | #804 (mergeado) |
| B2 | **O comprovante anexado à conta do reembolso.** | Próximo |
| C | **Desaprovar ou excluir a aprovada estorna a conta gerada**, com aviso se ela já estiver paga. | Depois |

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
