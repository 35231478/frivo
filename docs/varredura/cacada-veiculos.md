# Caçada de defeitos: Veículos, despesas de campo e Licitações (19ª volta)

Base de QA (empresa Polar, dados fictícios, apagados no fim). Varridos: despesas do veículo (seguro, IPVA, licenciamento), manutenções, avisos da frota, relatório de uso, despesas de campo (lista, aprovar, recusar, reembolso), Licitações (planilha, lances, ata, pedidos, contrato e obra), em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| V1 | O IPVA, o seguro e o licenciamento do ano seguinte não geravam conta a pagar, sem nenhum aviso: o documento continuava preso à conta já paga | Documento de IPVA com a conta paga › mudar o vencimento para o ano seguinte e o valor › Salvar | Nasce a conta nova ("Conta a pagar gerada."); a paga fica como está |
| V2 | Salvar o veículo por outro motivo desfazia o que o Financeiro tinha acertado na conta (valor, vencimento ou descrição) | Mudar o valor da conta do IPVA no Contas a pagar › abrir o veículo › mudar a quilometragem › Salvar | Só vai para a conta o que mudou no documento |
| V3 | O veículo inativo (vendido) continuava no sino e em Pendências com documento vencido, sem jeito de tirar. A Frota e o Painel já não o contavam | Veículo com seguro vencido › inativar › abrir o sino | Sai do sino, e o número bate com a lista que ele abre |
| V4 | Excluir a licitação ganha apagava junto os pedidos e o saldo da ata. Reabrir já era recusado | Licitação ganha com pedido na ata › Ações › Excluir | Recusa e diz para excluir os pedidos antes |

Testes: `tests/unit/veiculo-despesas-vencimento-pg.test.ts` e `tests/unit/licitacoes-ficha-pg.test.ts` (PostgreSQL real).

## Decisões para o Edione

- **D-43 Documento pago ainda avisa que vai vencer?** (aprovado em 23/12 e feito: ver veiculo-no-financeiro.md) Hoje o IPVA com a conta paga continua em "Documentos de veículo vencendo" até alguém mudar a data. Recomendação: IPVA e licenciamento com a conta paga param de avisar; o seguro continua, porque a data dele é o fim da apólice.
- **D-44 Manutenção do veículo no Financeiro.** (aprovado em 23/12 e feito: ver veiculo-no-financeiro.md) O custo da manutenção fica só na ficha do veículo e não vira conta a pagar. Recomendação: um botão "Lançar no financeiro" na manutenção, como a despesa do documento.

## O que confere depois de publicar

- Veículo com IPVA, seguro ou licenciamento já renovado antes desta correção: a conta deste ano pode não existir. Abrir o documento, mudar o vencimento ou conferir no Contas a pagar.

## Lido e sem defeito

Despesas de campo (totais dos cartões, aprovar duas vezes, mês fechado, antecipar), a planilha e o BDI da licitação, o saldo da ata com dois pedidos ao mesmo tempo, o valor final repartido, o contrato gerado da licitação, o relatório de uso dos veículos e o Faturar o mês automático.
