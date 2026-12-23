# Renegociar, como no Conta Azul

Linhas 71 a 80 da auditoria (`diferencas-conta-azul.csv`). A janela ocupa a tela toda e tem quatro passos.

| Passo | O que se faz |
|---|---|
| 1. Forma de pagamento | Contas a juntar, juros, multa, desconto ou o total digitado; à vista ou até 60 parcelas |
| 2. Lembrete | Desconto para pagamento antecipado e lembrete por e-mail |
| 3. Emitir | Conferência das cobranças novas e dos boletos antigos a cancelar |
| 4. Concluir | Emissão dos boletos novos, com prévia e confirmação, e envio ao cliente |

**Parcelas.** Cada uma tem percentual, valor, juros, multa, desconto, forma, conta de recebimento e descrição próprios.
Em branco, vale o que está escolhido para todas; sem escolha, o que vem das contas de origem.

**Total digitado.** Acima do saldo, a diferença vira juros; abaixo, vira desconto.

**Boleto antigo.** Fica valendo até a confirmação do passo 3. Antes de cancelar, o servidor ensaia a renegociação inteira
e desfaz: se algo impede, nada é cancelado. Boleto já pago no banco também interrompe tudo.

**Boleto novo.** Usa a rota de sempre, `POST /api/contas-receber/[id]/boleto`, uma parcela por vez. O código de emissão
não mudou. A prévia mostra valor, vencimento, desconto, multa e juros.

**Desconto antecipado.** Fica gravado na parcela (`desconto_antecipado`). Já vem preenchido em Emitir boleto e em Informar
recebimento, quando a data do recebimento é até o vencimento.

**Lembrete.** Fica gravado na parcela (`lembrete_dias_antes`). Sai pela mesma rotina da régua, mesmo com a régua
desligada. Usa a mesma chave de envio, então o cliente não recebe duas vezes. Nunca sai depois do vencimento, e respeita o
cliente marcado fora da régua.

**Mês fechado.** Se `GET /api/contas-receber/renegociar` devolver `mesFechado: "AAAA-MM"` numa conta, o passo 3 diz que ela
mantém a competência original.

**SQL.** `prisma/sql/2027-07-05_renegociacao_cobranca.sql`, só com colunas novas e opcionais. Precisa entrar antes da
publicação.
