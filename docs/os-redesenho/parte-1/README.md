# Ficha da OS, parte 1: o cabeçalho novo

Direção A aprovada (`docs/os-redesenho/proposta.md`, no PR da proposta). Esta parte troca só o cabeçalho da OS do escritório (`/ordens/[id]`). O resto da tela fica como está até as próximas partes.

## Prints (demonstração local, Polar Climatização, entrando como administradora)

| Momento | Antes | Depois |
|---|---|---|
| Agendada, técnico a caminho (OS-1227) | `antes-agendada-1366.png`, `antes-agendada-390.png` | `depois-agendada-1366.png`, `depois-agendada-390.png` |
| Em execução (OS-1226) | `antes-em-execucao-1366.png`, `antes-em-execucao-390.png` | `depois-em-execucao-1366.png`, `depois-em-execucao-390.png` |
| Concluída, cliente confirmou (OS-1259) | `antes-concluida-1366.png`, `antes-concluida-390.png` | `depois-concluida-1366.png`, `depois-concluida-390.png` |
| Menu "Mais" aberto (OS-1259) | — | `depois-concluida-mais-1366.png`, `depois-concluida-mais-390.png` |

## Onde foi parar cada coisa do cabeçalho antigo

Conferido contra o inventário do diagnóstico (seções 3.1 e 3.2). Nenhuma função saiu da tela.

| Antes | Depois |
|---|---|
| Selo de status, "Em andamento há 1h12" ao vivo, selo de ajuste manual, selo do aceite | Uma frase: "Em execução há 1h12 · Lucas Pereira", "Concluída em ter, 10/11 · cliente confirmou", "Aguardando peça · ajustado à mão por Carla". O ponto pulsa quando está ao vivo. "Com ressalva" continua dito. |
| Atraso ("Atrasada 8 dias") | Fim da frase, em vermelho: "· atrasada 8 dias". |
| Prioridade (sempre, inclusive Normal) | Só Alta, Urgente e Crítico ao lado do número. |
| Trilha de 5 etapas com nomes | Trilha mínima de 5 traços ao lado da frase, com "3 de 5 · Em execução". |
| Faixa de OS cancelada | Frase "Cancelada em 29/10 por Ana · motivo" e o botão "Reabrir" como próxima ação. |
| Cartões Atividades e Equipamentos | O painel de Atividades ao lado (já mostra "1 de 4 concluídas"); a frase diz "n de m visitas concluídas" quando há mais de uma. |
| Cartões Valor (orçado · medido) e Pagamento | A frase da OS faturada diz o pagamento (pago, a receber, cobrança vencida, perda) a quem vê o financeiro. Os valores ficam nas abas Comercial e Financeiro, onde o clique no cartão já levava. Voltam ao topo da ficha na parte 3. |
| Link "Status automático (X) — ajustar à mão" | "Mais" > "Ajustar o status à mão" (mostra o automático). Mesmo painel, mesma chamada. |
| Aviso de status divergente com "Voltar ao automático" | Igual, logo abaixo do cabeçalho. |
| Botão Editar (e o cadeado com o motivo) | "Mais" > "Editar a OS"; travada, o item mostra o motivo por escrito. O lápis do Resumo continua. |
| Faturar (OS avulsa) / link da fatura | Próxima ação "Faturar" para quem pode faturar; "Mais" > "Faturar o saldo" e "Ver a fatura". |
| Gerar medição (OS de contrato) | Próxima ação "Gerar medição"; quando outra ação vem antes, fica em "Mais". |
| Emitir NFS-e | "Mais" > "Emitir NFS-e" (mesma regra de antes). |
| Cancelar / Reabrir | "Mais" > "Cancelar a OS" (`ordens.excluir`); "Reabrir" é a próxima ação da OS cancelada (`ordens.editar`). |
| Responsável, prazo e selo do prazo, prazo de atendimento do contrato, atraso justificado, pedido do cliente, origem (portal, WhatsApp), conversa, orçamento de origem | Terceira linha, em letra pequena, como antes. O selo do prazo some quando a frase já fala do prazo. |
| — | Novo: "Conversa e histórico" leva à conversa da OS (a gaveta vem na parte 4). |
| — | Novo: "Também falta (n)" lista as outras pendências do "O que falta" e leva a cada uma. |

## A próxima ação depende de quem olha

`lib/os/ficha/proxima-acao.ts` escolhe um botão só, pela ordem do "O que falta", entre o que a pessoa pode fazer. Quem opera (`ordens.editar`) vê "Agendar visita", "Definir quem executa", "Decidir 2 adicionais", "Pedir a confirmação do cliente", "Acompanhar". Quem fatura (`financeiro.medicoes` com o módulo Financeiro) vê "Faturar" ou "Gerar medição". O que a pessoa não pode fazer vai para "Também falta". O botão só leva ao lugar; cada ação continua conferida no servidor, como antes (nenhuma rota mudou).
