# Cliques: contratos em janeiro e fevereiro, Conta Azul e Frivo

O caminho de quem opera os contratos na virada do ano, feito clicando, com uma empresa fictícia de manutenção: 15 contratos
(10 privados, 5 públicos), 22 locais, PMOC em todos, relógio simulado de 4 de janeiro a 8 de fevereiro de 2027. Nota, boleto e
banco simulados. A tabela é `cliques-contratos.csv`; a contagem segue `docs/financeiro/cliques-conta-azul.md`, em 1440.

## Resultado

Das 7 tarefas que os dois sistemas têm, o Frivo ganha 6 e empata 1. As outras o Conta Azul não tem: pausar, retomar, pedido do
órgão, local, equipamento e plano de manutenção.

| # | Tarefa | Conta Azul | Antes | Depois |
|---|---|---|---|---|
| 01 | Faturar o mês com as notas (14 contratos) | 10 | 5 | 4 |
| 02 | Emitir os boletos do mês | 7 | 5 | 5 |
| 03 | Reajustar 1 contrato pelo percentual do contrato | 7 e 2 campos | 3 | 3 |
| 04 | Reajustar 1 contrato com o percentual informado | 7 e 2 campos | 5 e 1 campo | 5 e 1 campo |
| 05 | Renovar 1 contrato | 6 | 4 | 4 |
| 06 | Renovar em lote os que vencem no mês | 6 | 6 | 6 |
| 07 | Encerrar o contrato | 6 | 5 | 5 |
| 08 | Pausar o contrato | não tem | 4 | 4 |
| 09 | Retomar o contrato pausado | não tem | 5 | 5 |
| 10 | Informar o pedido do órgão e emitir a nota | não tem | 3 e 1 campo | 3 e 1 campo |
| 11 | Incluir um local no contrato, com o item dele | não tem | 7 | 8 |
| 12 | Tirar um local do contrato, com o item dele | não tem | 7 | 8 |
| 13 | Parar o plano do local que saiu, com as OS | não tem | 8 e 1 campo | 5 |
| 14 | Renovar e publicar os planos de 5 locais | não tem | 40 | 7 |
| 15 | Equipamento novo no plano, a partir do plano | não tem | 7 e 1 campo | 4 e 1 campo |
| 16 | Tirar um equipamento do plano | não tem | 7 | 7 |

O Conta Azul foi contado pela Central de Ajuda, não na tela. A 14 "antes" é conta: 7 por local, medido em um, e 5 para publicar. Incluir e tirar local ganharam um clique de propósito: é o que acerta a cobrança.

## O que o percurso conferiu no banco

- **Reajuste** vale da próxima cobrança em diante. Aplicado depois de janeiro faturado, entra em fevereiro, e a tela mostra a
  diferença de janeiro que não foi cobrada.
- **Faturar o mês:** uma cobrança por contrato e por mês, com as retenções dos públicos. A nota do órgão espera o pedido.
- **Renovação** continua a numeração das parcelas e não repete nem pula mês. Reajuste e renovação saem juntos no lote.
- **Pausa** cancela as visitas e as previsões e guarda a cobrança já emitida. **Retomar** devolve as visitas e o mês certo.
- **Encerramento** sugere a multa (CR separada) ou o proporcional do mês (8 de 28 dias).
- **Local e equipamento novos** entram no plano e nas OS; o equipamento tirado sai das OS futuras.

## O que foi corrigido

| Defeito | Correção |
|---|---|
| Faturar o mês abria no mês já faturado | Abre no mês que tem o que faturar |
| Local que saiu continuava cobrando, sem aviso; o que entrou ficava sem cobrança | Aviso embaixo dos locais, com o botão que acerta o item |
| Plano do local que saiu seguia gerando OS; renovar era plano por plano | Inativar e Renovar na aba do contrato |
| Equipamento cadastrado pelo plano ficava fora dele | Entra no plano e nas OS |
| "PMOC PMOC 2026" no Início; motivo do boleto mandava refazer a medição | Textos |

## Regras de negócio novas (só anotadas, esperam decisão)

1. **Visita do mês da pausa.** Pausar cancela a visita do mês; retomar traz as próximas, mas não a que o cliente já pagou.
2. **Encerrar com o mês já faturado.** A cobrança do mês fica inteira; o proporcional só é sugerido para mês sem fatura.
3. **Proporcional com pausa no meio.** A conta usa os dias do mês, sem descontar os dias parados.
4. **Valor por local.** O item não é ligado ao local no banco: o aviso reconhece pelo nome. Ligar os dois permitiria o
   proporcional do local que entra ou sai no meio do mês.
5. **Plano junto com o contrato.** Renovar, encerrar ou tirar o local mexer no plano sozinho.
