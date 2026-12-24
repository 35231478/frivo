# Caçada: abrir e salvar sem mudar nada (38ª volta, 24/12/2026)

Um robô abre cada tela de edição, toca em Salvar sem mexer em nada e compara o banco inteiro, antes e depois. O que mudou é
dado que a tela perde ou troca sozinha. Só na cópia descartável da base de QA, com dados fictícios e todos os campos cheios.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| X1 | Abrir e salvar o contrato antecipa os vencimentos do cliente | Contrato que nasceu de orçamento ou de planilha: Editar, Salvar. Em Opções avançadas, "Sábados, domingos e feriados nacionais" abre em "Antecipar para dia útil anterior", que ninguém escolheu. O vencimento de 31/01/2027, domingo, passa para 29/01/2027 | O campo abre em "Manter data original", que é o que já valia. A data não muda |
| X2 | Salvar o contrato desfaz o vencimento acertado à mão em uma cobrança | Mude uma cobrança prevista para 20/01/2027. Depois abra o contrato e salve: a tela grava os 30 dias que já valiam, e o sistema lê isso como regra nova | Só refaz os vencimentos quando a regra dá outra data. O acerto feito à mão fica |
| X3 | Editar o equipamento apaga a data de fabricação | Equipamento com data de fabricação, que aparece na ficha do aparelho: Editar, Salvar. A tela não tem esse campo e o servidor apagava | A data fica |

Testes: `tests/unit/contrato-form-ui.test.ts`, `tests/unit/contrato-previsao-regras.test.ts`,
`tests/unit/contrato-previsao-pg.test.ts` (PostgreSQL real) e `tests/unit/leva3-cadastros.test.ts`.

## O que confere depois de publicar

- Contrato já salvo pela tela pode ter ficado com "Antecipar" sem ninguém escolher. O sistema não sabe separar esses dos que
  foram escolhidos de propósito, por isso não mexe neles. Para acertar: Contrato, Editar, Opções avançadas, "Manter data
  original". As cobranças previstas acompanham.

## Conferido, e não perde nada

- Cadastros: cliente, fornecedor, colaborador, custo de pessoal, veículo, equipe, serviço, produto, cargo, usuário e
  perfil. Também categoria, marca, unidade, local de estoque, motivo de pausa, tipo de OS e tipo de equipamento.
- Dinheiro: conta a pagar, conta a receber, parcela que se repete, fatura em rascunho, conta financeira e cartão.
- Operação: orçamento, pedido de compra, compra recorrente, movimentação de estoque, tabela de preço, PMOC, obra, licitação e ART.
- Contrato com o dia do cliente, com o dia de vencimento antigo e com dia fixo do mês: a data continua a mesma.
- Configurações com botão Salvar: a primeira gravação só cria o registro com o padrão que já valia.
- Pelo código: fora a observação do item da compra, que nenhuma tela grava nem mostra, nenhum campo em uso é apagado por
  tela que não o envia. Nenhum outro seletor escolhe sozinho.
