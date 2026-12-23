# Caçada de defeitos: Recorrência de contas a pagar (24ª volta)

Base de QA, com contas fictícias apagadas no fim. Varridos: repetir um lançamento que já existe, cancelar uma ocorrência ou "esta e as próximas", pausar e retomar, dar término a uma repetição antiga, editar com alcance e a rotina diária que abre os meses seguintes, em 1440 e 390.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| R1 | Repetir uma conta de um mês que já passou numerava duas contas como "1/12": a original e a do mês seguinte | Conta que venceu em novembro › Ações › Repetir lançamento › Mensal, 12 vezes › ver a coluna Parcela | A original é a 1/12 e as seguintes seguem 2/12, 3/12… |
| R2 | Cancelar com "Esta e as próximas em aberto" a partir de um mês futuro cancelava também os meses antes dele | Repetição de dezembro a maio › Cancelar a de março › Esta e as próximas | Janeiro e fevereiro continuam em aberto. Saem março, abril e maio |
| R3 | No mesmo cancelamento a tela mostrava "Conta já paga não muda", e as contas já estavam canceladas | O mesmo caminho do R2 | A janela fecha com "Conta cancelada e repetição encerrada" |
| R4 | A partir de uma conta vencida, "Esta e as próximas" deixava em aberto as seguintes já vencidas e a do mês atual | Repetição com outubro e novembro vencidos › Cancelar a de outubro › Esta e as próximas | Saem todas as que estão em aberto, de outubro em diante |
| R5 | O motivo digitado ficava só na conta escolhida: as próximas eram canceladas sem motivo | O mesmo caminho do R2 › abrir a conta de abril | O motivo fica em todas, como já era no contas a receber |
| R6 | Mudar o valor ou o vencimento com "Esta e as próximas" durante a pausa se perdia: ao retomar, as contas voltavam com o valor e a data antigos | Pausar a repetição › editar a conta do mês com "Esta e as próximas" › Retomar | As contas voltam com o valor e o dia novos |
| R7 | Ao retomar, voltavam também as contas depois do término, quando ele tinha encurtado durante a pausa | Pausar › encurtar o término › Retomar | Só voltam as que cabem no término |
| R8 | Dar término a uma repetição antiga (sem fim) a partir de um mês futuro cancelava os meses antes dele | Repetição sem fim › editar a conta de março com "Esta e as próximas" e 3 ocorrências | Janeiro e fevereiro continuam em aberto. Março, abril e maio ficam, e o resto sai |
| R9 | Retomar reabria conta de um mês já fechado, sem aviso | Fechar o mês da competência › Retomar | Recusado, com o mês e o motivo, como no Reabrir lançamento |

## O que confere

- Conta paga, no todo ou em parte, não muda em nenhum dos caminhos.
- Gerar de novo (rotina diária, botão ou duas pessoas juntas) não cria a mesma competência duas vezes.
- "Só esta ocorrência" cancela uma conta e a repetição continua. A pulada à mão não volta ao retomar.
- Sem Financeiro › Contas a pagar, tudo é recusado. A repetição de folha pede a permissão de folha. Outra empresa não enxerga nada.

## Registrado, sem mudança

- `PUT /api/contas-pagar/recorrencias/[id]` regrava o valor e o vencimento das contas futuras mesmo quando só a descrição muda. Nenhuma tela usa esse caminho.
- Descrição, categoria e fornecedor mudados com "Esta e as próximas" valem só para a conta aberta. No contas a receber eles vão para as próximas. A tela diz que muda "a regra", sem citar quais campos.

## Lido, sem defeito

Previsão de contas a receber do contrato, mês fechado, renegociação, Relação de contas, Fluxo de caixa mensal, régua de cobrança, ações em lote, Relação de vendas, Itens vendidos, Compras por produto e ISS por município.
