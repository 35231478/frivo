# O Administrador, tela por tela (24/12/2026)

O perfil que mais usa o sistema, com todos os botões clicados em 1440 e em 390. Servidor e banco locais, empresas fictícias, saída de rede fechada. Base: `39751f83b`.

## O que foi percorrido

O robô de varredura (`tests/robo`) para no prazo de cada rodada. Foram quatro rodadas, até nenhuma tela da lista ficar sem abrir.

| Rodada | Aberturas de tela | Cliques |
|---|---|---|
| Primeira, as duas larguras | 505 | 3.121 |
| Telas que faltavam em 1440 | 67 | 909 |
| 390, primeira metade | 119 | 1.468 |
| 390, segunda metade | 116 | 1.585 |

Nenhum link leva o robô a seis telas. Quatro foram abertas à mão nas duas larguras e funcionam: ficha do cliente, editar agendamento, recibo de conta paga e editar movimentação (esta só em 1440). As outras duas não têm registro na base desta empresa: a nota de serviço em tela própria e o pagamento simulado, que só existe sem a cobrança ligada.

## Cadastros salvos até o fim

O robô preenche só o obrigatório e para quando a tela pede uma escolha. Estes foram terminados à mão e gravaram: cliente, veículo, orçamento, OS, contrato, PMOC, pedido de compra, conta a pagar, conta a receber, agendamento de relatório, inventário, entrada de estoque (criar e editar) e inativar colaborador.

Não foram salvos à mão: fatura, novo relatório, envio da documentação da equipe e nova localização. As telas abrem e respondem aos cliques.

## O que foi corrigido

1. **Ficha do equipamento em 390.** A próxima manutenção aparecia cortada ("Manutenção...") e sem como ler o resto. O texto aparece inteiro, e as três colunas começam na mesma altura.
2. **Equipe sem ninguém habilitado na Nova OS.** O aviso pedia para escolher uma equipe já escolhida. Corrigido no PR 2190.

## O que foi conferido e não é defeito

| Apontado pelo robô | Por quê |
|---|---|
| Recusa na numeração fiscal | O emissor de notas não está configurado na base de teste |
| Cor da equipe "não faz nada" | Abre o seletor de cor do próprio navegador |
| "Pesquisar" com o campo vazio | Não há o que pesquisar |
| "Abrir menu" não responde em Locais de estoque | A tela abre por cima de Configurações e tem o próprio botão de fechar |
| Consulta de relatório sem modelo no endereço | Nenhum link leva a ela |
