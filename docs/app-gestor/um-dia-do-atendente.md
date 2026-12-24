# Um dia de quem atende o cliente, no computador

Doze casos de quem atende no escritório, em 1440 × 900 e 1366 × 768. Empresa de demonstração, dados fictícios. Nenhuma mensagem,
nota ou boleto foi enviado. Medido sobre a master `cfbbc6746`.

O Frivo não tem um perfil Atendente pronto. A medição usou um perfil montado na tela de Perfis, com criar cliente, criar e editar
OS, aceitar solicitação, atender o WhatsApp, tratar reclamação e ver contas a receber. O Administrativo de fábrica foi medido à parte.

Cada caso começa em qualquer tela. Abrir um item do menu conta um toque. Os segundos incluem digitar, no ritmo de uma pessoa
(0,8 s por toque e 0,06 s por letra). "Depois" é com os quatro PRs do atendente juntos.

| Caso | Toques antes | Toques depois | Segundos antes | Segundos depois | Telas antes | Telas depois |
|---|---|---|---|---|---|---|
| Cliente novo com o ar parado: cadastro e OS agendada | 14 | 14 | 36 | 36 | 3 | 3 |
| Cliente antigo cobra a visita | 3, pelo nome ¹ | 2, pelo telefone | 10 | 5 | 1 e a aba Histórico | 1 |
| Cliente quer remarcar | 5 | 5 | 16 | 15 | 2 | 2 |
| Solicitação do portal: aceitar e agendar | 8 | 8 | 18 | 17 | 1 | 1 |
| Solicitação do QR Code: aceitar e agendar | 8 | 8 | 16 | 15 | 1 | 1 |
| Pedido pelo chat: abrir a OS e chegar ao aceite | 7 + 1 rolagem | 5 + 1 rolagem | 15 | 12 | 3 | 3 |
| OS que atrasou: ver quais são | 2 | 2 | 5 | 5 | 2 | 2 |
| Técnico faltou: trocar em uma visita ² | 6 + 1 rolagem | 6 + 1 rolagem | 16 | 16 | 2 | 2 |
| Garantia de um serviço de 2 meses atrás | 7 | 7 | 16 | 15 | 2 | 2 |
| Segunda via do relatório | 6 + 1 rolagem | 4 | 14 | 8 | 3 | 2 |
| Segunda via do boleto | 4 | 4 | 12 | 12 | 2 | 2 |
| Cliente reclama | 6, sem passar pela ficha | 6; com a ficha aberta, 4 | 15 | 16 | 2 | 3 |

¹ Pelo telefone, a pesquisa não achava ninguém.

² Até o aviso de conflito de horário do exemplo. Mover mesmo assim é mais um toque.

Em 1366 os toques são os mesmos, e os segundos mudam no máximo 1. Foi uma medição de cada: diferença de 1 ou 2 segundos não quer
dizer nada.

## O que está à vista sem sair da tela

- **Pesquisa do topo:** o cliente pelo telefone; na OS, a situação e o dia; na conta, a situação ou o vencimento.
- **Ficha do cliente:** a próxima visita ou a atrasada, com o dia, a hora e quem vai, ao lado do contrato e do que está vencido.
- **Nova OS:** ao escolher o local, o aviso da garantia, com "Abrir como garantia, sem cobrar" e "Usar o técnico do serviço". Já existia.
- **Conversa do WhatsApp:** a OS aberta dali tem "Aceitar e agendar".

## "Sem permissão"

- Perfil do atendente: nenhum botão levou a "sem permissão" e o servidor não recusou nada, nos doze casos.
- Administrativo de fábrica: não cria cliente nem OS, não abre o Atendimento nem as Pendências técnicas (o endereço direto diz
  "Sem permissão para esta ação"). Aceita solicitação, remarca, troca técnico e acha as segundas vias.

## Comparação com o Field

| Tela | No Frivo | Diferença |
|---|---|---|
| Atividades do dia | Mesma linha: número, cliente, situação, tipo, local, endereço, descrição, técnico e horário | A mais: setas do dia, resumo das concluídas, remarcar e trocar técnico em lote |
| Solicitações | Lista à esquerda e detalhe à direita, com aceitar e recusar | Sem a visão em quadro |
| Reembolsos | Em Despesas de campo: a pagar e histórico de pagamentos | Pede acesso ao Financeiro |
| Mapa | Dia, filtros, otimizador, tela cheia e legenda das situações | Pede a permissão de gerenciar equipes: o atendente não vê |

As listas do Frivo se atualizam sozinhas a cada minuto e não têm o botão Atualizar.

## Para decidir

- Um perfil pronto de atendimento para as empresas novas. Hoje o dono precisa montar.
- Mostrar o Mapa a quem atende, para dizer se o técnico está a caminho.
- No Histórico do cliente, as visitas futuras do contrato vêm antes das feitas, que ficam longe.
- O Início de quem atende mostra cobrança e faturamento antes das visitas do dia.
