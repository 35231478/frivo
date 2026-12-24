# Um dia do dono, só pelo celular

Onze tarefas de um dia, da Agenda até a confirmação, em 390 × 844. Empresa de demonstração, dados fictícios, internet
lenta (300 ms de espera, 1,6 Mb/s para receber e 0,75 Mb/s para enviar). WhatsApp e leitura do documento simulados.

| Tarefa | Toques antes | Toques depois | Segundos antes | Segundos depois |
|---|---|---|---|---|
| Ver o caixa da manhã | 3 + 1 rolagem | 3 | 2,7 | 2,7 |
| Ver quem está em campo e quem atrasou | 2 + 6 rolagens | 2 | 5,2 | 2,1 |
| Registrar a aprovação de um orçamento | 7 | 5 | 7,4 | 7,7 |
| Aprovar uma despesa de campo | 4 + 1 rolagem | 4 + 1 rolagem | 5,7 ¹ | 5,7 ¹ |
| Lançar uma conta por foto | 6 | 4 | 9,4 ¹ | 6,9 ¹ |
| Dar baixa num recebimento | 5 | 4 + 1 rolagem | 6,5 | 6,6 |
| Emitir a nota de uma OS | 6 | 6 | 9,8 | 9,8 |
| Cobrar um cliente pelo WhatsApp | 5 | 4 + 1 rolagem | 5,7 | 5,5 |
| Falar com o técnico | 4 | 4 | 2,0 ¹ | 2,0 ¹ |
| Trocar uma visita de dia | 6 | 4 | 4,1 | 2,4 |
| Fechar com o resumo | 4 + 3 rolagens | 3 | 3,0 | 3,0 |

Os segundos são os do aparelho: carregar, abrir e gravar. O tempo de ler a tela e de tirar a foto não entra.

¹ Até o último toque: no antes, a medição não esperou a gravação. No depois, gravar levou 0,3 s na despesa, 0,3 s na
mensagem e 11,5 s na conta por foto, porque a foto sobe outra vez, para o Anexo.

Foi uma medição
de cada: diferença de poucos décimos não quer dizer nada. O que abre pelo sino leva cerca de 5 s na primeira vez, quase
tudo do código da tela, que depois fica guardado no aparelho.

## Segunda medição: o dono e o supervisor (24/12)

Dezessete tarefas, em 390 × 844 e 360 × 800, com a barra do relógio e a de início do iPhone simuladas. Cada tarefa começa na
Agenda. Rolagem é o que a pessoa precisa rolar para achar o próximo toque. O Conta Azul é a contagem do computador
(`docs/financeiro/cliques-conta-azul.md`) ou, quando dito, a Central de Ajuda do aplicativo
(`docs/financeiro/diferencas-aplicativo.md`). Não há print do aplicativo do Field no celular: fica "falta print".

| Tarefa | Antes | Depois | Conta Azul | Field |
|---|---|---|---|---|
| Ver o painel | 2 | 2 | 0, é a tela inicial do aplicativo | falta print |
| Saber quem está onde | 2 + 2 rolagens | 2 + 2 rolagens (360: 1), com o mapa já na primeira tela | não tem | falta print |
| Abrir e despachar uma OS de emergência | 11 + 3 rolagens | 11 + 3 rolagens | não tem | falta print |
| Trocar o técnico | 7 + 3 rolagens (360: 4) | 5 | não tem | falta print |
| Responder o chat da equipe | 4 + 1 rolagem | 4 | não tem | falta print |
| Responder o WhatsApp do cliente | 4 + 1 rolagem | 4 | não tem | falta print |
| Aprovar um orçamento | 6 | 6 | não conferido | falta print |
| Aprovar uma despesa de campo | 5 + 1 rolagem | 5 + 1 rolagem | não tem | falta print |
| Abrir uma compra pendente e escolher o fornecedor | 8 | 8 | não conferido | falta print |
| Faturar uma OS | 6 + 1 rolagem | 6 + 1 rolagem | 5 para emitir a nota | falta print |
| Mandar uma cobrança | 4 + 1 rolagem | 4 + 1 rolagem | 7, com o boleto | não tem |
| Dar baixa num recebimento | 5 + 1 rolagem | 5 + 1 rolagem | 5 | não tem |
| Lançar despesa com foto da nota | 4 | 3, pelo ⊕ do topo | 2 até a despesa, sem ler a foto | não tem |
| Conciliar, até o primeiro par | 4 + 2 rolagens | 4 + 1 rolagem | 2, com sugestão, já na conta | não tem |
| Ver o fluxo de caixa | 3 | 3 | 1, na tela inicial do aplicativo | não tem |
| Ver a DRE | 5 + 1 rolagem | 5 (360: 5 + 1 rolagem) | não tem no aplicativo | não tem |
| Ver o extrato | 3 | 3 | não conferido | não tem |

O supervisor faz o painel, o mapa, a OS e o chat com os mesmos toques do dono. O perfil padrão dele não abre orçamento,
despesa, compra, conversa de cliente nem faturamento.

| Problema | Correção | Componente |
|---|---|---|
| O campo da resposta e o Enviar ficavam atrás da barra de baixo | A conversa ocupa o espaço livre entre o topo e a barra, com aviso no topo ou sem ele | `app/globals.css` (`data-cartao-conversa`) |
| Assumir era só um ícone | Botão com o nome, em cima do campo da resposta | `components/atendimento/atendimento-tela.tsx` |
| O painel do contato passava por baixo do relógio | Respeita as duas barras do iPhone | `components/atendimento/atendimento-tela.tsx` |
| Trocar o técnico pedia abrir a OS, rolar até a atividade e editar | Trocar técnico na gaveta da visita, na Agenda | `components/os/central/editar-os.tsx` |
| Equipe hoje era uma tabela espremida | Um cartão por técnico, que abre a OS atual | `components/dashboard/secoes.tsx` |
| O mapa começava depois de três linhas de botões | Filtrar, três pontos e Nova na linha do título | `components/mapa/mapa-client.tsx` |
| O botão Solicitações cobria o painel do sino | Fica abaixo do painel | `components/calendario/solicitacoes-gaveta.tsx` |
| O sino abria em Todas, com as pendências a mais um toque | Sem notificação nova, abre em Pendências | `components/notificacoes/painel-notificacoes.tsx` |
| Título, busca e botões de Contas a receber e a pagar em três linhas | Título, três pontos e Nova numa linha | `components/financeiro/contas-receber-view.tsx`, `contas-pagar-view.tsx` |
| O pedido de compra tinha até oito botões empilhados | Receber (ou Editar, sem fornecedor) e três pontos com o resto | `components/compras/pedido-painel.tsx` |
| O sinal de menos quebrava de linha antes do valor | O saldo não quebra | `components/financeiro/contas-financeiras-view.tsx` |
| A conta tomava uma tela antes do primeiro lançamento | Conta e Ações na mesma linha, saldos em duas colunas | `components/financeiro/conta-financeira-topo.tsx` |
| Contas financeiras com dois botões empilhados | Nova e três pontos | `components/financeiro/contas-financeiras-view.tsx` |
| Na conciliação, a barra de lote mostrava botões desligados | Aparecem ao marcar um lançamento | `components/financeiro/conciliacao/aba-pendentes.tsx` |
| Quatro linhas de botões antes do primeiro número do relatório | Título e três pontos; o resto abre ao tocar neles | `components/relatorios/cabecalho-relatorio.tsx`, `moldura-relatorio.tsx` |
| A DRE abria em janeiro | Abre no mês de hoje, com os filtros em Mais filtros | `components/financeiro/dre-view.tsx` |
| Conta por foto só no menu Mais | Também no ⊕ do topo | `components/dashboard/novo-registro.tsx` |
| Botões, abas, chips e campos com menos de 44 px | Regra única para o escritório, abaixo de 1024 px | `app/globals.css` (`data-escritorio`) |

**Decisões para o dono**

- O Supervisor não vê Conversas de clientes, Compras, Orçamentos, Despesas nem Faturar no perfil padrão.
- Abrir uma OS de emergência tem 11 toques. O maior corte seria uma "OS rápida" só com cliente, técnico e descrição.
- A compra não tem etapa de aprovação: o pedido vai direto a receber.
- O orçamento aprovado pelo cliente pede o canal da aprovação (WhatsApp, e-mail, telefone). É um toque a mais, que guarda a prova.
- O aplicativo abre na Agenda. No Conta Azul, abre nos números. O Início fica a dois toques.

## O que mudou

| Tarefa | Antes | Agora | Componente |
|---|---|---|---|
| Caixa | O saldo ficava abaixo de A receber e A pagar | O saldo é o primeiro quadro do Painel financeiro | `app/(dashboard)/financeiro/page.tsx` |
| Em campo | Equipe hoje ficava seis rolagens abaixo, depois de Sua semana e da lista do dia | Atenção, Equipe hoje, Operação do dia e, no fim, Sua semana | `app/(dashboard)/dashboard/page.tsx`, `components/dashboard/secoes.tsx` |
| Orçamento | Cliente aprovou ficava escondido em Mais ações, e o nome era digitado | Botão à vista no rodapé, com o contato principal já escrito e os outros a um toque. O canal continua escolhido à mão | `components/orcamento/painel-orcamento.tsx`, `aprovacao-equipe.tsx` |
| Despesa | Os três pontos e a caixa de marcar ocupavam uma linha vazia cada | Os dois na linha do texto. Recusar e Aprovar dividem a largura | `components/ui/page-header.tsx` (`acaoCurta`), `components/financeiro/despesas-campo-view.tsx` |
| Foto | Abrir a Nova despesa, abrir Ler documento e só então escolher a foto. O painel saía cortado à esquerda | Conta por foto no Novo do menu: a despesa abre preenchida. O painel cabe na tela | `components/layout/novo-celular.tsx`, `components/financeiro/lancamento/ler-e-guardar.ts`, `ler-documento.tsx` |
| Baixa e cobrança | Só pelos três pontos | Receber e Cobrar no cartão da conta vencida ou que vence hoje | `components/financeiro/conta-receber-acoes.tsx` |
| Nota | Título da conferência espremido e botões de larguras diferentes | Título na largura toda e botões iguais | `components/os/conferir/painel-conferir.tsx` |
| Visita | Abrir o calendário do aparelho, escolher o dia e confirmar | Hoje e Amanhã abaixo da data | `components/os/campos-agendamento.tsx`, `components/os/central/editar-os.tsx` |
| Resumo | Escondido em Gerenciar perfil › Preferências | Botão Resumo de hoje no Painel | `components/dashboard/resumo-de-hoje.tsx` |

Também saíam cortados e foram corrigidos: a borda do cartão da OS atrás da caixa de marcar, o selo de garantia atrás dos
botões da OS e o aviso Status ajustado à mão, espremido numa coluna.

O computador não muda: tudo vale abaixo de 640, 768 ou 1024 px, conforme a peça.

## O que passa de quatro toques, e por quê

- **Orçamento, 5 toques.** O registro fica no histórico com nome e canal. O canal não vem escolhido, para não gravar uma
  informação errada. Sem contato principal no cadastro, são 6: falta escolher quem aprovou.
- **Nota, 6 toques.** Dois deles são confirmações: criar a fatura e emitir a nota. Com uma só OS a conferir, o sino abre a
  OS direto, e são 5. Tirar a confirmação da fatura é decisão do dono.

## Como medir de novo

Cada tarefa começa na Agenda, com a pessoa já dentro do Frivo. Conta como toque: tocar, escolher na lista, escolher a foto e
tocar no campo para digitar. O calendário do aparelho conta três (abrir, dia, confirmar). A foto de teste tem 6,3 MB.
O orçamento medido tem contato principal, e o fornecedor da foto já está cadastrado com categoria. Fornecedor novo pede a
categoria: mais dois toques.

## Antes e depois, em 390

Antes à esquerda, depois à direita.

**Caixa da manhã**

![Caixa da manhã, antes e depois](../prints/app-gestor-celular/51-caixa-antes-depois-390.png)

**Quem está em campo**

![Quem está em campo, antes e depois](../prints/app-gestor-celular/52-em-campo-antes-depois-390.png)

**Aprovar orçamento**

![Aprovar orçamento, antes e depois](../prints/app-gestor-celular/53-orcamento-aprovar-antes-depois-390.png)

**Aprovar despesa**

![Aprovar despesa, antes e depois](../prints/app-gestor-celular/54-despesa-antes-depois-390.png)

**Conta por foto**

![Conta por foto, antes e depois](../prints/app-gestor-celular/55-conta-por-foto-antes-depois-390.png)

**Receber e cobrar**

![Receber e cobrar, antes e depois](../prints/app-gestor-celular/56-receber-cobrar-antes-depois-390.png)

**Conferir e faturar**

![Conferir e faturar, antes e depois](../prints/app-gestor-celular/57-conferir-faturar-antes-depois-390.png)

**Trocar a visita de dia**

![Trocar a visita de dia, antes e depois](../prints/app-gestor-celular/58-visita-amanha-antes-depois-390.png)

**Trocar o técnico**

![Trocar o técnico, antes e depois](../prints/app-gestor-celular/60-trocar-tecnico-antes-depois-390.png)

**Conversas e WhatsApp**

![Conversas, antes e depois](../prints/app-gestor-celular/61-conversas-antes-depois-390.png)

**Painel e mapa**

![Painel e mapa, antes e depois](../prints/app-gestor-celular/62-painel-mapa-antes-depois-390.png)

**Agenda e sino**

![Agenda e sino, antes e depois](../prints/app-gestor-celular/63-agenda-sino-antes-depois-390.png)

**Contas a receber e pedido de compra**

![Contas a receber e pedido de compra, antes e depois](../prints/app-gestor-celular/64-receber-compra-antes-depois-390.png)

**Conciliação e contas financeiras**

![Conciliação e contas financeiras, antes e depois](../prints/app-gestor-celular/65-conciliacao-contas-antes-depois-390.png)

**Fluxo de caixa e DRE**

![Fluxo de caixa e DRE, antes e depois](../prints/app-gestor-celular/66-fluxo-dre-antes-depois-390.png)

**Resumo de hoje**

![Resumo de hoje, antes e depois](../prints/app-gestor-celular/59-resumo-antes-depois-390.png)
