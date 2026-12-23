# Caçada de defeitos: contrato consolidado, aditivos da obra e devolução ao fornecedor (28ª volta)

Base de QA, com clientes, contratos, obra e compra fictícios apagados no fim. Varridos: faturamento do contrato (rotina e Faturar o mês), fila "OS a faturar", reajuste, medições e aditivos da obra, renegociação, ações em lote, régua de cobrança, repetição de despesas, agendador de relatórios e recebimento de compra sem nota.

Sem SQL.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| C1 | A OS de contrato com faturamento automático e adicionais "Consolidados na fatura do mês", concluída depois da cobrança do mês, nunca mais aparecia para faturar | Contrato assim › concluir uma OS com serviço a cobrar depois que a rotina faturou o mês › Financeiro › Faturar | A OS aparece no Faturar o mês. Antes da cobrança do mês, continua esperando a rotina |
| C2 | A peça da OS cobrada dentro do contrato saía como serviço: entrava na NFS-e e pagava ISS | Contrato consolidado › OS com troca (R$ 420) e compressor (R$ 1.850) › gerar a fatura › Emitir NFS-e | O compressor sai como produto e fica fora da NFS-e, como já era na OS cobrada fora do contrato |
| C3 | O serviço da OS cobrada dentro do contrato perdia o cadastro: a nota pedia para escolher o serviço de novo e não calculava as retenções dele | O caminho do C2, com um serviço do catálogo | O serviço vai com o cadastro |
| C4 | A OS consolidada com material de campo por conferir podia ser cobrada antes da conferência | Contrato consolidado › OS concluída com material a conferir › Financeiro › Faturar | A linha aparece travada com o motivo. Conferido o material, entra |
| C5 | "OS a faturar" somava o preço de tabela, e não o que o cliente aprovou no orçamento | Orçamento de R$ 10.000 aprovado por R$ 7.000 › concluir a OS › Pendências | R$ 7.000 |
| A1 | Cancelar um aditivo aprovado fora de ordem desfazia o que o outro mudou | Obra até 30/04 › criar os Aditivos 1 (até 31/07) e 2 (até 31/05) › aprovar o 2, depois o 1 › cancelar o 2: o prazo volta para 30/04 com o Aditivo 1 valendo | Recusado: "Cancele antes o Aditivo 1". Vale a ordem da aprovação, e não a do número |
| A2 | O prazo original e o "contrato antes" do documento do aditivo também seguiam o número | O caminho do A1, sem cancelar: Prazo original 31/05 | Prazo original 30/04, e o documento soma os aditivos já aprovados |
| A3 | Quem não vê custo, ao tirar uma linha do aditivo, passava o custo dela para a linha seguinte | Aditivo com três itens novos com custo › perfil sem Ver custo › tirar o primeiro › Salvar | O custo segue a linha |
| M1 | Refazer a proposta de uma medição recusada, com outra já feita depois, media de novo o que a outra mediu | Medição 1 enviada › Medição 2 enviada › o cliente recusa a 1 › estender o período › refazer a proposta | Propõe só o que falta |
| P1 | Devolver ao fornecedor era recusado para sempre quando a conta da compra tinha sido cancelada | Receber compra sem nota › cancelar a conta a pagar › Devolver | Devolve, tira do estoque e não abate nada. A janela diz que a conta foi cancelada |
| T1 | Em 390, o Faturar o mês cortava o valor da linha com o aviso "Não pode ser cobrada agora" | Cliente com contrato de faturamento automático › Faturar, no celular | O valor cabe. Havendo retenção, ela vai para baixo do valor |

## O que confere

- A OS do mês corrente, no contrato automático, não aparece antes da rotina: não dá para cobrar duas vezes.
- O contrato com regra própria de material de campo (junto na fatura ou cobrança à parte) continua com ela.
- Conta da compra paga ou em aberto menor que o devolvido: a devolução continua recusada, com a orientação de lançar o crédito.
- O teste antigo da consolidação esperava a peça como serviço. Ele foi atualizado de propósito, junto com os dois documentos do contrato.

## Registrado, sem mudança

- Faturar o mês: se um erro inesperado interrompe a geração no meio, as faturas já criadas ficam, mas o resumo não aparece. Gerar de novo não duplica: o que já foi cobrado sai da lista.
- Aprovar aditivo pelo escritório: se a aprovação é recusada na última conferência, o arquivo enviado já ficou em Documentos da obra.
- A OS que ficou para trás aparece por até 12 meses depois da conclusão, como as outras do Faturar o mês.

## Lido, sem defeito

Reajuste e rotina de contratos, cancelamento de NFS-e, entrega da obra, renegociação, ações em lote de pagar e receber, régua de cobrança por e-mail e WhatsApp, despesa que se repete, agendador de relatórios, gaveta da conta a receber, documentos do colaborador, avisos de inativação e os cartões da semana da Frivo IA.
