# O dia a dia pela conversa: o mapa

As tarefas diárias de uma empresa de climatização e até onde a Frivo IA vai em cada uma. Conferido no código da `master` em 01/01/2027 (d593cf197, com os pacotes BN e BO), ferramenta por ferramenta.

- **Faz até o fim:** prepara o cartão, a pessoa confirma e fica gravado pela mesma função da tela.
- **Só responde:** mostra o dado com o link. A ação continua na tela.
- **Não faz:** não há ferramenta.

## Resumo

| Parte do dia | Faz até o fim | Só responde | Não faz |
| --- | --- | --- | --- |
| Agenda e visitas | 6 | 2 | 2 |
| OS | 6 | 4 | 2 |
| Cadastro | 4 | 3 | 0 |
| Recebimentos | 7 | 2 | 1 |
| Pagamentos | 5 | 1 | 2 |
| Banco | 3 | 1 | 0 |
| Peças e compras | 0 | 4 | 3 |
| Comercial e contratos | 5 | 2 | 1 |
| **Total** | **36** | **19** | **11** |

Cobrar os atrasados e pedir a compra estão prontos em PR (#2702 e #2703), no pacote BP. Com eles, são 38 até o fim e 9 que a conversa não faz.

## Agenda e visitas

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Ver a agenda do dia e da semana | Só responde | `agenda_semana`, `visitas`, `equipe_hoje` | | |
| Ver quem está livre | Só responde | `tecnicos_livres` | | |
| Ver a visita que passou da hora | **Não faz** | | | A tela tem o filtro em Atividades |
| Remarcar a visita | Faz até o fim | `preparar_agendamento` | Sim, menos o e-mail | Acha a visita pelo cliente, pelo dia ou pelo técnico. Aviso ao cliente é opção do cartão, desmarcada |
| Trocar o técnico | Faz até o fim | `preparar_troca_tecnico` | Sim, menos o e-mail | O mesmo da linha de remarcar |
| Remarcar e trocar o técnico juntos | Faz até o fim | `preparar_agendamento` | Sim, menos o e-mail | O mesmo da linha de remarcar |
| Marcar mais uma visita | Faz até o fim | `preparar_visita` | Sim | |
| Cancelar a visita | Faz até o fim | `preparar_cancelamento_visita` | Sim | |
| Avisar o cliente do atraso | Faz até o fim | `preparar_aviso_atraso` | Não | Só por e-mail, e só a visita do dia |
| Confirmar com o cliente a visita de amanhã | **Não faz** | | | A tela também não tem |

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
| Responder o chamado do cliente | **Não faz** | | | A tela aceita e agenda, ou recusa com o motivo |
| Cancelar ou reabrir a OS | **Não faz** | | | A tela pede o motivo |

## Cadastro

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Cadastrar o cliente | Faz até o fim | `preparar_cliente` | Sim | Com o local, o endereço e os equipamentos, se ditos |
| Cadastrar o local | Faz até o fim | `preparar_local` | Sim | Sem endereço |
| Cadastrar o equipamento | Faz até o fim | `preparar_equipamento` | Sim | O cliente e o local precisam existir |
| Cliente, local e equipamento em uma fala só | Faz até o fim | `preparar_cliente` | Sim | O que já existe é usado, não repetido |
| Achar o telefone do cliente | Só responde | `buscar_cliente` | | |
| Ver o histórico do equipamento | Só responde | `historico_equipamento` | | |
| Ver a garantia e o manual | Só responde | `buscar_equipamento`, `manual_do_equipamento` | | |

## Recebimentos

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Lançar conta a receber | Faz até o fim | `preparar_cobranca` | Sim | |
| Faturar a OS | Faz até o fim | `preparar_faturamento_os` | Sim | |
| Dar baixa no recebimento | Faz até o fim | `preparar_baixa` | Sim | Com juros, multa e desconto ditos |
| Estornar, mudar o vencimento ou a conta | Faz até o fim | `preparar_estorno`, `preparar_vencimento`, `preparar_mudanca_conta` | Menos o estorno | |
| Emitir ou reenviar o boleto | Faz até o fim | `preparar_boleto` | Não | |
| Emitir a NFS-e | Faz até o fim | `preparar_nota` | Não | Só em teste |
| Renegociar a dívida | Faz até o fim | `preparar_acordo` | Sim | |
| Ver quem está atrasado | Só responde | `contas_receber` | | |
| Cobrar um atrasado | Só responde | `sua_semana` | | Só o primeiro da lista, dentro de Sua semana |
| Cobrar os atrasados de uma vez | **Não faz** | | | Em PR: #2702, pacote BP |

## Pagamentos

| Tarefa | Hoje | Ferramenta | Desfazer | O que falta |
| --- | --- | --- | --- | --- |
| Lançar a despesa dita na fala | Faz até o fim | `preparar_despesa` | Sim | |
| Lançar conta parcelada ou que repete | Faz até o fim | `preparar_despesa` | Sim | |
| Dar baixa no pagamento, uma ou várias | Faz até o fim | `preparar_baixa` | Sim | Com juros, multa e desconto ditos |
| Estornar, mudar o vencimento, copiar ou excluir | Faz até o fim | `preparar_estorno`, `preparar_vencimento`, `preparar_mudanca_conta` | Menos o estorno | |
| Anexar o comprovante | Faz até o fim | `preparar_mudanca_conta` | Sim | |
| Ver o que vence | Só responde | `contas_pagar` | | |
| Aprovar a despesa do técnico | **Não faz** | | | Faltava neste mapa. `falta_conferir` só mostra quantas há |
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
| Pedir a compra da peça que falta | **Não faz** | | | Em PR: #2703, pacote BP |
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

## As sete primeiras: onde cada uma está

| Ordem | Tarefa | Situação | Banco de frases | Última lista nova, antes de corrigir |
| --- | --- | --- | --- | --- |
| 1 | Remarcar ou trocar o técnico | No ar, pacote BN | 131 de 132 | 19 de 20 |
| 2 | Avisar o cliente do atraso | No ar, pacote BN | 184 de 185 | 34 de 40 |
| 3 | Cadastrar cliente, local e equipamento | No ar, pacote BO | 199 de 200 | 40 de 50 |
| 4 | Lançar a despesa dita na fala | No ar, pacote BO | 245 de 250 | 41 de 50 |
| 5 | Dar baixa em recebimento e pagamento | No ar, pacote BO | 248 de 250 | 41 de 50 |
| 6 | Cobrar os atrasados | Em PR, pacote BP | No PR #2702 | 37 de 50 |
| 7 | Pedir a compra da peça que falta | Em PR, pacote BP | No PR #2703 | 40 de 50 |

- Tudo medido com modelo simulado. A leitura da frase pela IA de verdade ainda não foi medida.
- Na despesa, o documento das frases diz 42. O certo é 41: uma frase barrada contava como certa.

Regras que valem para todas:

- Nada é suposto. Com duas visitas, dois clientes ou duas contas parecidas, a conversa pergunta qual.
- Dinheiro e mensagem ao cliente mostram o valor e o destinatário antes do Confirmar.
- Sem permissão na tela, não há cartão na conversa.

## As próximas cinco: proposta

**Aguarda aprovação. Nada foi construído.** A frequência é uma estimativa pela rotina do escritório: não há contagem de uso.

| Ordem | Tarefa | Uso estimado | Sai da empresa | Mexe em dinheiro | Volta atrás |
| --- | --- | --- | --- | --- | --- |
| 1 | Aceitar e agendar o chamado do cliente | Todo dia | Não | Não | Sim, a construir |
| 2 | Enviar o orçamento ao cliente | Todo dia | Sim | Não | Não |
| 3 | Confirmar com o cliente a visita de amanhã | Todo dia | Sim | Não | Não |
| 4 | Separar o material da OS | Todo dia | Não | Não | Sim |
| 5 | Receber a compra | Toda semana | Não | Sim | Em parte |

### 1. Aceitar e agendar o chamado do cliente

- **Já existe:** a conversa lista os chamados sem resposta. A tela aceita, agenda e confere o conflito de horário. Ela também sugere quem pode ir e quando.
- **Falta:** o cartão com o chamado, o dia, a hora e quem vai. O aviso ao cliente entra como opção desmarcada, com o modelo de e-mail Visita agendada.
- **Risco:** médio. Aceitar o chamado errado muda a agenda e avisa o técnico. Com dois chamados do mesmo cliente, a conversa pergunta qual.
- **Desfazer:** a tela não tem. É preciso construir a volta do chamado para pendente, só enquanto a visita não começou. O aviso que o técnico recebeu não volta.
- **Fica de fora:** recusar o chamado, que cancela a OS e pede motivo.

### 2. Enviar o orçamento ao cliente

- **Já existe:** a tela envia por e-mail, WhatsApp ou link. Ela barra orçamento vencido, encerrado ou com desconto à espera de aprovação.
- **Falta:** o cartão com o número, o valor, o destinatário e a mensagem inteira. A regra do envio está dentro da rota e precisa virar função, para a tela e a conversa usarem a mesma.
- **Risco:** alto. Preço enviado ao contato errado não se recolhe. Se o valor ou o destinatário mudar antes do Confirmar, nada sai.
- **Desfazer:** não. O orçamento pode voltar a Rascunho pela tela, mas o e-mail já foi.

### 3. Confirmar com o cliente a visita de amanhã

- **Já existe:** a lista das visitas do dia, o destinatário de cada OS e o envio do aviso de atraso, que serve de base.
- **Falta:** o modelo da mensagem, o cartão com a lista de amanhã e a trava contra enviar duas vezes. A tela também não tem essa tarefa.
- **Limite:** o sistema não guarda se o cliente confirmou. A primeira versão só envia e registra no histórico da OS. Guardar a resposta pede coluna nova e outro PR.
- **Risco:** alto. São vários clientes em um Confirmar. Cada linha mostra o destinatário e pode ser desmarcada. Cliente sem e-mail aparece fora da lista, com o motivo.
- **Desfazer:** não.

### 4. Separar o material da OS

- **Já existe:** a conversa mostra o que falta separar. A tela separa tudo ou parte e avisa quando o saldo não cobre.
- **Falta:** o cartão com cada material, a quantidade e o saldo.
- **Risco:** baixo. Nada sai da empresa. O saldo pode ficar negativo se a empresa não bloqueia a saída sem estoque, e o cartão avisa antes.
- **Desfazer:** sim, pela mesma função da tela, enquanto o material não foi usado.

### 5. Receber a compra

- **Já existe:** a tela recebe o pedido, no todo ou em parte, com frete, impostos, desconto e parcelas. Dá entrada no estoque e cria a conta a pagar.
- **Falta:** o cartão com o pedido, a quantidade e o preço de cada item, o total e as parcelas. Depende do pedido de compra pela conversa (#2703).
- **Risco:** alto. Um preço errado muda o custo do estoque e a conta a pagar.
- **Desfazer:** em parte. A função atual desfaz todos os recebimentos do pedido, e o cartão precisa desfazer só o dele. Com parcela paga, item devolvido ou mês fechado, não volta.
- **Fica de fora:** compra com nota fiscal, que segue na tela de notas.

### Por que esta ordem

1. O chamado é o pedido de quem já é cliente e está esperando. Nada sai da empresa, e quase tudo existe na tela.
2. O orçamento completa o caminho que a conversa já faz: montar, enviar, registrar a aprovação e gerar a OS.
3. A confirmação evita a viagem perdida, mas é a que mais falta construir.
4. A separação é a mais simples e segura. Pode passar na frente se a preferência for começar pelo menor risco.
5. A compra fica por último porque mexe em estoque e dinheiro e depende do pacote BP.

### Ficam para depois

| Tarefa | Motivo |
| --- | --- |
| Aprovar a despesa do técnico | É a sexta. Cria conta a pagar. A tela já aprova e desfaz com motivo |
| Cancelar ou reabrir a OS | Uso menor. Mexe em fatura, comissão e relatório |
| Ver a visita que passou da hora | É consulta, sem cartão |
| Fechar a comissão do mês | Uma vez por mês, e cria conta a pagar por pessoa |
