# Fechamento do mês

Tela: Financeiro › Fechamento do mês. Regras: `lib/financeiro/mes-fechado.ts` (puras) e `mes-fechado-server.ts`.
SQL: `prisma/sql/2027-07-06_fechamento_do_mes.sql`, aplicado antes de publicar o código.

## Quando o mês está fechado

- "Fechar mês", com a permissão Financeiro › Fechar e reabrir o mês. Só fecha mês que já terminou.
- O pacote enviado ao contador depois do fim do mês, inclusive o envio automático.
- "Reabrir mês" desfaz os dois e pede o motivo. Vale o ato mais recente. O histórico guarda quem fez, quando e por quê.

Meses com pacote já enviado ficam fechados quando o código for publicado. Reabrir está disponível na mesma tela.

## O que muda com o mês fechado

| Ação na competência fechada | Resultado |
|---|---|
| Lançar receita ou despesa pela tela ou pela planilha, em aberto | Aceito, com o aviso antes de gravar |
| Lançar já paga ou já recebida, com data da baixa em mês aberto | Aceito, com o aviso antes de gravar |
| Lançar já paga ou já recebida, com data da baixa dentro do mês fechado | Recusado, com o motivo |
| Conta que nasce de outro módulo ou da Frivo IA (folha, compra, faturamento, contrato, conciliação) | Recusado, com o motivo |
| Cancelar, excluir, declarar perda com data do mês | Recusado, com o motivo |
| Parcelar | Aceito: o total e a competência do lançamento ficam os mesmos |
| Mudar valor, categoria, centro de custo, rateio ou data de competência | Recusado, com o motivo |
| Mudar só o vencimento | Aceito; a competência original fica gravada e a linha do tempo registra |
| Mudar descrição, observação ou anexo | Aceito |
| Recuperar uma perda do mês fechado (o cliente pagou depois) | Aceito: a perda continua no mês dela e a recuperação entra na DRE no mês do recebimento |
| Voltar a cobrar uma perda do mês fechado | Recusado, com o motivo |
| Receber ou pagar com data de mês aberto | Aceito, com ou sem juros, multa, desconto e tarifa |
| Receber ou pagar com data dentro do mês fechado (na linha, em lote, pelo comprovante, pela fatura, já no lançamento ou ao recuperar uma perda) | Recusado, com o motivo |
| Boleto pago avisado pelo banco | Sempre entra |
| Baixa pela linha do extrato, na Conciliação | Aceita o principal, com qualquer data; juros, multa, desconto e tarifa no mês fechado são recusados |
| Renegociar conta do mês fechado | Aceito; a competência original fica |

## Lançamento novo no mês fechado

Decisão do Edione em 31/12/2026, igual ao Conta Azul: com o período bloqueado, ainda entra lançamento com competência
nele, desde que a data do pagamento ou do recebimento seja de mês aberto.

- Na Nova receita e na Nova despesa, o aviso aparece ao escolher a competência, antes de salvar: "Fevereiro de 2026 está
  fechado: o resultado do mês muda. Reenvie o pacote do contador."
- A tela manda no corpo os meses que o aviso mostrou (`mesesFechadosVistos`). Sem eles, a rota recusa (409). Por isso a
  Frivo IA e os outros módulos, que não mostram o aviso, continuam recusados.
- Se o mês fechar com a tela aberta, a primeira gravação é recusada, o aviso aparece e a segunda grava.
- Na planilha, o aviso fica no alto da conferência e em cada linha. A linha já baixada com data dentro do mês fechado é
  erro, e nada entra enquanto houver erro.
- Depois de lançada, a conta segue as regras da tabela: valor, categoria e competência não mudam, e ela não é cancelada
  nem excluída até o mês ser reaberto. Desfazer a importação também pede o mês reaberto.

### Lançado depois do fechamento

Fechamento do mês lista o que entrou depois do último fechamento, com número, descrição, pessoa, data, autor e valor. O
lançamento parcelado aparece uma vez, com o total. A despesa de folha só aparece para quem tem Custo de pessoal.
A lista recomeça quando o pacote é enviado de novo ao contador ou quando o mês é reaberto e fechado.

## Outras regras

Em lote, as contas de meses abertos seguem e as do mês fechado voltam com o motivo.

A trava compara a competência antes e depois de cada gravação, dentro da mesma transação. O teste
`mes-fechado-cobertura` reprova arquivo novo que grave conta sem passar por ela.

## Decisão de 31/12/2026

Aprovada pelo Edione (#2429): pagamento e recebimento com data dentro de um mês fechado são recusados, com o motivo.

- **Por quê:** o caixa do mês mudava depois do pacote enviado ao contador. Antes, só os encargos eram recusados.
- **Continuam entrando:** o boleto pago avisado pelo banco e a baixa pela linha do extrato, na Conciliação.
- **Para usar a data:** "Reabrir mês", com o motivo.
- **Não mudou:** estornar baixa sem encargos e mexer em transferência entre contas com data do mês fechado seguem aceitos.
