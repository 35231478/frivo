# O dia a dia pela conversa: o mapa

As tarefas diárias de uma empresa de climatização e até onde a Frivo IA vai em cada uma. Conferido no código da `master` em 01/01/2027 (a4550aa6e), ferramenta por ferramenta.

- **Faz até o fim:** prepara o cartão, a pessoa confirma e fica gravado pela mesma função da tela.
- **Só responde:** mostra o dado com o link. A ação continua na tela.
- **Não faz:** não há ferramenta.

## Resumo

| Parte do dia | Faz até o fim | Só responde | Não faz |
| --- | --- | --- | --- |
| Agenda e visitas | 5 | 2 | 3 |
| OS | 6 | 4 | 2 |
| Cadastro | 3 | 3 | 1 |
| Recebimentos | 7 | 2 | 1 |
| Pagamentos | 5 | 1 | 1 |
| Banco | 3 | 1 | 0 |
| Peças e compras | 0 | 4 | 3 |
| Comercial e contratos | 5 | 2 | 1 |
| **Total** | **34** | **19** | **12** |

## Agenda e visitas

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Ver a agenda do dia e da semana | Só responde | `agenda_semana`, `visitas`, `equipe_hoje` | | |
| Ver quem está livre | Só responde | `tecnicos_livres` | | |
| Ver a visita que passou da hora | **Não faz** | | | A tela tem o filtro em Atividades |
| Remarcar a visita | Faz até o fim | `preparar_agendamento` | Sim | Exige o número da OS, o dia e a hora. Não avisa o cliente |
| Trocar o técnico | Faz até o fim | `preparar_troca_tecnico` | Sim | Exige o número da OS. Não avisa o cliente |
| Remarcar e trocar o técnico juntos | Faz até o fim | `preparar_agendamento` | Sim | O mesmo da linha de remarcar |
| Marcar mais uma visita | Faz até o fim | `preparar_visita` | Sim | |
| Cancelar a visita | Faz até o fim | `preparar_cancelamento_visita` | Sim | |
| Avisar o cliente do atraso | **Não faz** | | | A tela também não tem. Há o e-mail de visita remarcada |
| Confirmar com o cliente a visita de amanhã | **Não faz** | | | |

## OS

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Abrir a OS | Faz até o fim | `preparar_os` | Sim | |
| Fechar a OS com material, fatura, boleto, nota e relatório | Faz até o fim | `preparar_fechamento_os` | Cada passo na tela dele | |
| Editar a prioridade ou o prazo | Faz até o fim | `preparar_ajuste_os` | Sim | |
| Escrever um comentário interno | Faz até o fim | `preparar_comentario` | Não | |
| Lançar despesa da OS | Faz até o fim | `preparar_despesa_os` | Sim | |
| Gerar as OS do PMOC | Faz até o fim | `preparar_os_pmoc` | Não | |
| Ver a situação e as OS atrasadas | Só responde | `consultar_os`, `listar_os` | | |
| Ver o que falta conferir | Só responde | `falta_conferir` | | |
| Escrever o laudo | Só responde | `dados_laudo_os` | | O texto é copiado para a OS |
| Ver os chamados do portal | Só responde | `chamados_do_cliente` | | |
| Responder o chamado do cliente | **Não faz** | | | |
| Cancelar ou reabrir a OS | **Não faz** | | | |

## Cadastro

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Cadastrar o cliente | Faz até o fim | `preparar_cliente` | Sim | Sem endereço e sem local |
| Cadastrar o local | Faz até o fim | `preparar_local` | Sim | Sem endereço |
| Cadastrar o equipamento | Faz até o fim | `preparar_equipamento` | Sim | O cliente e o local precisam existir |
| Cliente, local e equipamento em uma fala só | **Não faz** | | | São três pedidos e três cartões |
| Achar o telefone do cliente | Só responde | `buscar_cliente` | | |
| Ver o histórico do equipamento | Só responde | `historico_equipamento` | | |
| Ver a garantia e o manual | Só responde | `buscar_equipamento`, `manual_do_equipamento` | | |

## Recebimentos

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Lançar conta a receber | Faz até o fim | `preparar_cobranca` | Sim | |
| Faturar a OS | Faz até o fim | `preparar_faturamento_os` | Sim | |
| Dar baixa no recebimento | Faz até o fim | `preparar_baixa` | Sim | O acerto não foi medido |
| Estornar, mudar o vencimento ou a conta | Faz até o fim | `preparar_estorno`, `preparar_vencimento`, `preparar_mudanca_conta` | Menos o estorno | |
| Emitir ou reenviar o boleto | Faz até o fim | `preparar_boleto` | Não | |
| Emitir a NFS-e | Faz até o fim | `preparar_nota` | Não | Só em teste |
| Renegociar a dívida | Faz até o fim | `preparar_acordo` | Sim | |
| Ver quem está atrasado | Só responde | `contas_receber` | | |
| Cobrar um atrasado | Só responde | `sua_semana` | | Só o primeiro da lista, dentro de Sua semana |
| Cobrar os atrasados de uma vez | **Não faz** | | | |

## Pagamentos

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Lançar a despesa dita na fala | Faz até o fim | `preparar_despesa` | Sim | O acerto não foi medido |
| Lançar conta parcelada ou que repete | Faz até o fim | `preparar_despesa` | Sim | |
| Dar baixa no pagamento, uma ou várias | Faz até o fim | `preparar_baixa` | Sim | O acerto não foi medido |
| Estornar, mudar o vencimento, copiar ou excluir | Faz até o fim | `preparar_estorno`, `preparar_vencimento`, `preparar_mudanca_conta` | Menos o estorno | |
| Anexar o comprovante | Faz até o fim | `preparar_mudanca_conta` | Sim | |
| Ver o que vence | Só responde | `contas_pagar` | | |
| Fechar a comissão do mês | **Não faz** | | | `comissoes_mes` só mostra |

## Banco

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Transferir entre contas | Faz até o fim | `preparar_transferencia` | Sim | |
| Importar o extrato e conciliar | Faz até o fim | `preparar_extrato` | Menos a importação | |
| Enviar o mês ao contador | Faz até o fim | `preparar_contador` | Não | |
| Ver o saldo | Só responde | `saldo_bancos` | | |

## Peças e compras

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Ver o saldo de uma peça | Só responde | `estoque_peca` | | |
| Ver o que está abaixo do mínimo | Só responde | `estoque_baixo` | | |
| Ver a peça que falta para as visitas | Só responde | `material_visitas`, `o_que_levar` | | |
| Ver os pedidos de compra | Só responde | `compras` | | |
| Pedir a compra da peça que falta | **Não faz** | | | |
| Separar o material da OS | **Não faz** | | | |
| Receber a compra | **Não faz** | | | |

## Comercial e contratos

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Montar o orçamento | Faz até o fim | `preparar_orcamento` | Sim | |
| Registrar a aprovação | Faz até o fim | `preparar_aprovacao` | Não | |
| Gerar a OS do orçamento | Faz até o fim | `preparar_os_orcamento` | Sim | |
| Renovar o contrato | Faz até o fim | `preparar_renovacao` | Não | |
| Faturar o mês | Faz até o fim | `sua_semana` | Não | |
| Ver os orçamentos sem resposta | Só responde | `orcamentos_aguardando` | | |
| Ver os contratos que vencem | Só responde | `contratos_lista` | | |
| Enviar o orçamento ao cliente | **Não faz** | | | |

## O que entra agora, na ordem do uso

Um PR por tarefa, sobre a `master`. Todas com o mesmo cartão, um Confirmar, a função e a permissão da tela, uma gravação só e o acerto medido em um banco de frases.

| Ordem | Tarefa | O que o PR traz | Desfazer |
| --- | --- | --- | --- |
| 1 | Remarcar ou trocar o técnico | Achar a visita pelo cliente, pelo dia ou pelo técnico, sem o número da OS. Aviso ao cliente como opção do cartão, desmarcada | A visita volta. O e-mail não |
| 2 | Avisar o cliente do atraso | Cartão com a visita, a nova previsão, o destinatário e a mensagem inteira | Não: mensagem enviada não volta |
| 3 | Cadastrar cliente, local e equipamento | Um cartão com os três. O que já existe é usado, não repetido | Sim |
| 4 | Lançar a despesa dita na fala | O cartão já existe: medir as frases e corrigir o que errar | Sim |
| 5 | Dar baixa em recebimento e pagamento | O cartão já existe: medir as frases e corrigir o que errar | Sim |
| 6 | Cobrar os atrasados | Um cliente ou a lista, com o valor e o destinatário de cada um | Não: mensagem enviada não volta |
| 7 | Pedir a compra da peça que falta | Pela OS ou pela peça, com a quantidade que falta | Sim, enquanto o pedido não andou |

Regras que valem para as sete:

- Nada é suposto. Com duas visitas, dois clientes ou duas contas parecidas, a conversa pergunta qual.
- Dinheiro e mensagem ao cliente mostram o valor e o destinatário antes do Confirmar.
- Sem permissão na tela, não há cartão na conversa.

Depois das sete, pela frequência de uso: confirmar a visita de amanhã, responder o chamado do portal, enviar o orçamento, separar o material e receber a compra.
