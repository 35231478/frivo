# Veículo no Financeiro: D-43 e D-44

Aprovados pelo Edione em 23/12. Precisa do SQL `prisma/sql/2027-07-13_manutencao_veiculo_financeiro.sql`, só aditivo, **antes** da publicação.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
| --- | --- | --- | --- |
| D-43 | O IPVA e o licenciamento já pagos continuavam avisando que iam vencer | Ficha do veículo › Documentos, IPVA com valor e vencimento › pagar a conta no Financeiro. O sino, o Painel e a lista de veículos seguiam com "Documento vencendo" | Com a conta paga por inteiro, o aviso some sozinho e o documento mostra "Pago". Mudou a data para a do ano seguinte, volta a avisar. O seguro continua avisando, porque a data dele é o fim da apólice |
| D-44 | O custo da manutenção ficava só na ficha do veículo | Ficha do veículo › Manutenções: não havia como levar para o Financeiro | "Lançar no financeiro" abre a Nova despesa com o fornecedor, a categoria, o valor e o veículo preenchidos. Uma manutenção cria uma conta só; depois, a ficha mostra o link da conta |
| V1 | Selecionar todos os veículos do filtro "Documento vencendo" usava 30 dias, e não o prazo da empresa | Configurações com 60 dias de aviso › Veículos › filtro de documento › selecionar todos do filtro: vinham menos do que a lista mostrava | Usa o prazo da empresa, como a lista |

## Como funciona

- **Fornecedor:** a manutenção ganhou o campo Fornecedor (a oficina). Ele é opcional e vai para a despesa.
- **Categoria:** a padrão "Despesa de veículo" (Configurações › Categorias padrão). Sem ela, a categoria padrão do fornecedor. Sem as duas, a pessoa escolhe.
- **Datas:** a competência é o dia da manutenção. O vencimento sugerido é hoje, ou o dia da manutenção, se ainda não chegou.
- **Uma vez só:** a conta e a ligação com a manutenção são gravadas juntas. Dois cliques ou duas abas não duplicam. Se a conta for cancelada, o botão volta.
- **Origem:** a conta aparece como "Despesa de veículo" na lista, no filtro, na planilha, no Extrato e no detalhe.
- **Permissão:** ver veículos e criar conta a pagar (Financeiro › Fluxo de caixa). Sem uma das duas, o botão não aparece e o servidor recusa.
- **Parcelada:** o aviso do IPVA só some com todas as parcelas pagas.

## Registrado, sem mudança

- Depois de lançada, mudar o custo na ficha não muda a conta: o valor passa a ser do Financeiro. Excluir a manutenção também não apaga a conta, e a pergunta avisa.
- As manutenções antigas ganham o botão. Quem já lançou alguma à mão deve conferir antes, para não lançar de novo.
- No celular, a ficha aberta em Manutenções não mostra a aba escolhida na faixa de abas: é preciso rolar a faixa.
