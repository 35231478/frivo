# Caçada de defeitos: cadastros de Configurações e contratos (30ª volta)

Base de QA, com cliente, contratos, centro de custo e repetição fictícios, apagados no fim. Varridos: marcas, categorias de produto, unidades de medida, locais de estoque, tabelas de preços, classificações, marcadores, motivos de pausa, kits, centros de custo, termos, tipos de problema, motivos de urgência, tipos de OS, tipos de equipamento, cargos; e o reajuste e a renovação de contratos.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| K1 | O "Valor total da vigência" do contrato ficava com o valor de antes do reajuste | Contrato de R$ 600 por 12 meses › Reajustar 5% (R$ 630) › abrir o contrato: total de R$ 7.200,00 | R$ 7.560,00: o total acompanha o valor de agora, também no contrato importado, que vinha sem total |
| K2 | "Atualizar contratos" prometia um reajuste que o servidor recusava | Contrato que termina em dezembro, com reajuste em janeiro e "Pede o aceite do cliente" › Atualizar contratos › Renovar e Reajustar: a janela mostra R$ 800 → R$ 840, renova e só depois avisa que o reajuste não entrou | A janela já diz "Falta registrar o aceite do cliente" e só renova |
| K3 | O centro de custo usado no rateio de uma repetição ou nos reembolsos dizia "Não está em uso", e o Excluir apagava | Despesa que se repete com o centro só no rateio › Centros de custo › Inativar | O aviso diz onde está em uso, e o Excluir recusa. Sem isso, a conta do mês seguinte falhava ao nascer |
| K4 | O aviso do centro contava como "em aberto" a conta parcelada, em perda ou renegociada | Centro com 1 conta em aberto e 3 dessas › Inativar: "5 contas a receber (4 em aberto)" | "5 contas a receber (1 em aberto)" |
| K5 | Dois envios juntos criavam o mesmo cadastro duas vezes | Mandar o mesmo nome em duas abas ao mesmo tempo: categoria de produto, tabela de preços, kit, tipo de problema, termo, tipo de equipamento e cargo entravam repetidos | Grava um só; o outro recebe "Já existe…" no campo Nome. Vale também para tipo de OS, etapas com prazo, perfil de acesso e modelo de documento |
| K6 | O tipo de OS escolhido num modelo de checklist e o cargo da divisão da comissão se excluíam | Modelo de checklist que vale só para um tipo de OS › excluir o tipo: o modelo fica "Vale para: nenhum tipo de OS" | O Excluir recusa e diz onde está em uso. O mesmo para o produto que está numa nota fiscal de produto |
| K7 | Textos dos cadastros | Tabelas de preços vazia: "Criar primeiro tabela de preços". Marcas, categorias e unidades: "Ativos". Kits de produtos: "Nenhum produto cadastrado". Centros de custo: "Vale em Contas a pagar" | "Criar primeira tabela de preços"; "Ativas"; "Nenhum kit de produtos cadastrado"; o centro diz que vale também em Contas a receber, Contratos e DRE |

## Testado ao vivo, sem defeito

Em 16 cadastros: nome repetido (com outra caixa), editar, nome vazio, inativar, excluir sem uso, técnico sem permissão (403) e outra empresa (404). As 27 telas de Configurações e Estoque abertas em 1440 e 390: nenhuma com erro de console ou rolagem lateral.

## Registrado, sem mudança

- Dois cadastros repetidos que já existem continuam: a correção vale para os novos. O caminho é inativar ou excluir um deles.
- A coluna "Usado em" da lista de centros continua contando só receitas, despesas e contratos: o uso em repetição e reembolso aparece ao inativar ou excluir.
- O total da vigência gravado no banco não é reescrito: a tela calcula na hora, com a mesma conta do formulário.

## Lido, sem defeito

Importação de receitas, despesas e lançamentos, plano de recebimento da obra, sino e push, reajuste em massa da tabela de preços, saldo por local de estoque, movimentação manual, unidades de medida.
