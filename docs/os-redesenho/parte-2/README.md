# Ficha da OS, parte 2: o atendimento na frente

Direção A aprovada. Esta parte tira a coluna lateral de Atividades e traz as visitas para o alto da OS, antes das abas, com o que o campo fez em cada equipamento. O cabeçalho é o da parte 1; as abas ficam como estão até a parte 3.

## Prints (demonstração local, Polar Climatização, entrando como administradora)

"Antes" é a tela com a parte 1 (`docs/os-redesenho/parte-1/depois-*.png`).

| Momento | Antes | Depois |
|---|---|---|
| Agendada, técnico a caminho (OS-1227) | `../parte-1/depois-agendada-1366.png`, `../parte-1/depois-agendada-390.png` | `depois-agendada-1366.png`, `depois-agendada-390.png` |
| Em execução (OS-1226) | `../parte-1/depois-em-execucao-1366.png`, `../parte-1/depois-em-execucao-390.png` | `depois-em-execucao-1366.png`, `depois-em-execucao-390.png` |
| Concluída, cliente confirmou (OS-1259) | `../parte-1/depois-concluida-1366.png`, `../parte-1/depois-concluida-390.png` | `depois-concluida-1366.png`, `depois-concluida-390.png` |
| Concluída, aguardando o cliente confirmar (OS-1225), topo | | `depois-aguardando-1366.png`, `depois-aguardando-390.png` |
| OS-1225, fim do atendimento | `antes-aguardando-fim-1366.png`, `antes-aguardando-fim-390.png` (com a faixa âmbar) | `depois-aguardando-fim-1366.png`, `depois-aguardando-fim-390.png` (sem a faixa) |
| OS-1225, a seta do botão aberta | | `depois-aguardando-fim-seta-1366.png`, `depois-aguardando-fim-seta-390.png` |

## O que aparece em cada visita que já começou

Em execução e concluída abrem sozinhas; a agendada e a cancelada ficam fechadas, como antes.

- Cada equipamento como no app do técnico: a sala em destaque, a linha curta ("Cassete 36.000 · AeroClima · TAG PAT-100") e o chip do estado (A fazer, Em andamento, Feito, Atenção, Parado, Não atendido), com a mesma regra e as mesmas cores do app (`lib/tecnico/estado-do-equipamento.ts`).
- O relato do técnico entre aspas, com quem marcou o equipamento como atendido e quando.
- Atenção e Parado: "O que está acontecendo".
- O checklist resumido ("19 de 19", "1 em atenção: isolamento"); um clique abre as respostas.
- As fotos da execução em miniatura, com Antes e Depois; um clique amplia (o mesmo lightbox da galeria).
- Os adicionais pedidos ali, com Cobrar e Não cobrar no próprio equipamento (o mesmo componente e as mesmas permissões de antes). O adicional sem equipamento fica no fim da visita.
- No rodapé da visita concluída: o envio do relatório (enviado, aberto, Conferir e enviar, Reenviar) e "Ver relatório", que abre a aba Relatórios & Anexos.
- Com o cliente já confirmado, a prova da confirmação (quem, quando, como, a assinatura) fecha o bloco do atendimento.

## Onde foi parar cada coisa do painel de Atividades

Conferido contra o inventário do diagnóstico (seção 3.5). Nenhuma função saiu.

| Antes (coluna lateral) | Depois (atendimento, no alto) |
|---|---|
| Título "Atividades" e o resumo ("1 de 4 concluídas") | Título "Atendimento" e o mesmo resumo |
| Nova atividade (formulário completo, continuação, "Atender de novo") | Igual, no topo do bloco |
| Plano de visitas da OS em campanha (planejar, incluir dia, replanejar, mover, tirar o dia) | Igual, no topo do bloco |
| Cartão da atividade (selo, pausa, tempo, "Visita N de M", prazo, formulário respondido, equipe e pessoas, veículo, data, especialidades, observação curta) | Igual |
| Abrir o cartão: observação, presentes e horas, resumo do formulário, recado para a próxima equipe, status, editar, excluir, Executar | Igual, embaixo do atendimento da visita |
| Lista de equipamentos da atividade (adicionar, cadastrar, editar, tirar, recuperar, atender de novo) | Igual, em "Lista de equipamentos da visita": aberta na visita agendada, recolhida na que já começou |
| `?aba=atividades` e "Acompanhar" rolam até o painel | Rolam até o atendimento (mesma marca `data-painel-atividades`) |
| Bloco "Serviços adicionais pedidos na visita" no alto da OS | Os das visitas que já começaram estão no equipamento; os outros continuam no bloco |
| Confirmação do cliente no alto da OS | No fim do atendimento |

## Servidor

- Rota nova, só leitura: `GET /api/ordens/[id]/atividades/[atividadeId]/atendimento`. Tem as mesmas travas da execução da atividade: `ordens.visualizar`, "ver só os próprios" e o modo técnico.
- A regra pura que monta a linha do equipamento fica em `lib/os/ficha/atendimento.ts`, com testes.
- A página passa a trazer `atividadeId` e `equipamentoId` dos adicionais, para mostrá-los no equipamento.
- Nenhuma ação nova: Cobrar, Não cobrar, o envio do relatório e o aceite usam as rotas de sempre.
- Sem SQL.

## O que sobrou da parte 1 (conferido em produção na OS-4469)

O coordenador apontou três sobras depois da publicação da parte 1. Resolvidas aqui:

1. **A faixa âmbar "Aguardando confirmação do cliente" saiu.** Ela repetia o botão e a frase do topo. As três ações dela foram para o botão e para o Mais:

   | Antes (faixa) | Depois |
   |---|---|
   | Enviar ao cliente / Reenviar | O botão "Pedir a confirmação do cliente" envia. Quando a ação do momento é outra (Faturar, por exemplo), fica no Mais como "Enviar ao cliente para confirmar" |
   | "Último pedido em ..., por WhatsApp (...)" | A dica embaixo de "Enviar ao cliente para confirmar", na seta e no Mais |
   | Copiar link | Seta do botão ou Mais: "Copiar o link da confirmação" |
   | Colher assinatura | Seta do botão ou Mais: "Colher a assinatura na hora" (abre o mesmo quadro de assinatura) |
   | Erro ao enviar | Aviso logo abaixo do cabeçalho |
   | OS sem registro de confirmação | Seta ou Mais: só "Pedir a confirmação do cliente", que cria o registro |

   Também no "Também falta": o item "Aguardando a confirmação do cliente" traz Enviar, Copiar e Colher. Quem só visualiza não vê nenhuma dessas ações (a mesma regra de antes: `ordens.editar`, conferida no servidor). A prova do cliente confirmado continua no fim do atendimento.

2. **A linha solta embaixo do cabeçalho saiu** (responsável, prazo com a situação, selo de atraso justificado, prazo do contrato, origem do chamado, orçamento de origem, pedido do cliente). Ela é da ficha: até a parte 3 trazer a ficha à direita, mora no cartão "Cliente e local" (Responsável e Origem) e no cartão "Datas" (Prazo, com a pílula e os selos) da aba Resumo. Componentes em `components/os/ficha/dados-ficha.tsx`.

3. **O "O que falta" saiu da aba Resumo.** Repetia o "Também falta" do topo, que leva aos mesmos lugares.
