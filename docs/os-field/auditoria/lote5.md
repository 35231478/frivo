# Auditoria de padrão Field, lote 5

Telas: Solicitações, Tickets e chat, Linha do tempo, Mapa, Rotas, Contratos e PMOC pelo lado operacional, Painel
operacional, Relatórios operacionais e Configurações da operação.

**Base da comparação:** entre os prints do Field enviados pelo Edione (que não entram no repositório), estas telas só
aparecem no menu lateral do Field: Início, Relatórios, Operações (Atividades, Atividades do dia, Calendário, Contratos,
Linha do tempo, Mapa, Orçamentos, Ordens de serviço) e o Field.Chat. A tela aberta só aparece nos prints em dois
casos: o botão Otimizador no alto da lista de Atividades e o padrão das listas (lote 2). O resto foi comparado com o
caminho no menu, a contagem de cliques e o padrão das listas: topo numa linha, Editar na ponta, 25 por página e o
rodapé do Field.

Regra: o Frivo não pode pedir mais cliques que o Field.

**Depois da auditoria (#1664):** a lista de PMOC passou a ter o menu de ações na linha, pelo print da lista do Field. Vale o menu, e não mais só o Editar.

## Contagem de cliques

| Tarefa | Field | Frivo | Resultado |
|---|---|---|---|
| Abrir o painel | 1 (Início) | 1 (Painel) | Igual |
| Ver as solicitações que esperam triagem | Sem print | 2 (Painel; o número no cartão) | Sem comparação |
| Abrir o chat | 1 (Field.Chat) | 1 (o balão no alto, ou Atendimento) | Igual |
| Abrir a Linha do tempo | 1 | 1 | Igual |
| Abrir o Mapa | 1 | 1 | Igual |
| **Abrir o otimizador de rotas (da lista de Atividades)** | 1 (Otimizador, no alto) | Antes, 2 (Mais ações; Otimizador de rotas). Agora, 1 | **Corrigido** |
| Abrir os contratos | 1 (Operações › Contratos) | 1 (Comercial › Contratos) | Igual; a tela segue o Conta Azul |
| Editar um PMOC (da lista) | Não existe no Field | 1 (o lápis) | Melhor |
| Abrir um relatório da operação | 1 (Relatórios) | 1 (Relatórios › Cumprimento de prazos) | Igual |
| Abrir Configurações › Operação | Sem print | 2 (o ícone; a aba Operação) | Sem comparação |

## Resultado por tela

| Tela | Igual | Diferente | Melhor que o Field | Situação |
|---|---|---|---|---|
| Solicitações | Lista de OS filtrada, com as etiquetas dos filtros | **A etiqueta da origem mostrava o código** ("PORTAL_CLIENTE,WHATSAPP") | O número no Painel abre a lista já filtrada | **Corrigido**: "Portal do Cliente, WhatsApp" |
| Tickets e chat | Uma lista de conversas e a conversa ao lado | O Field.Chat é outro produto; no Frivo, as Conversas ficam dentro do sistema | Conversa por pessoa e por OS | Mantido |
| Atendimento (WhatsApp) | - | Com o módulo desligado, um cartão com o aviso e o botão para ligar | - | Mantido: o aviso diz o problema e a ação |
| Linha do tempo | Uma linha por técnico, as atividades nas horas, a legenda das situações | Uma segunda linha com "Permitir arrastar" e "Atualizar a cada minuto" | Arrastar para reagendar, Nova OS no alto | Mantido; a primeira linha de dado aparece sem rolar |
| Mapa | Técnicos e atividades no mapa | Uma linha curta embaixo do título ("Última posição conhecida…"), dentro do limite de uma linha | Lista ao lado com a última posição, Enquadrar todos | Mantido |
| Rotas | O Otimizador no alto da lista de Atividades | **Estava no Mais ações** | Sugere a ordem sem mudar os horários | **Corrigido**: botão Otimizador no alto (no celular, só o ícone) |
| Contratos | Lista, Editar na ponta | Contadores em R$ e o progresso | - | Segue o Conta Azul (exceção do Edione) |
| PMOC | Não existe no Field | **A linha tinha 3 ícones** (editar, criar cópia, inativar), 50 por página e o rodapé antigo | Plano, cumprimento e OS atrasadas por plano | **Corrigido**: só o Editar na linha; Criar cópia e Inativar ficam no "Mais" do PMOC aberto; 25 por página e o rodapé do Field |
| Painel operacional | - | Sem print do Field | Atrasadas, solicitações, operação do dia, equipe hoje, "Personalizar" | Mantido |
| Relatórios (Cumprimento de prazos) | Lista com filtros e PDF no Mais ações | Uma legenda das quatro situações acima da tabela | Prazo de comparecer, de resolver e de execução | Mantido: a legenda foi decidida no PR 5 dos prazos e tem teste |
| Configurações da operação | - | Sem print do Field | Busca nas configurações, cartões por assunto | Mantido |

## Prints (Frivo)

Ficam em `docs/os-field/prints/auditoria/`. Os prints do Field nunca entram aqui.

| Print | O que mostra |
|---|---|
| `e1-pmoc-lista-1440-antes-depois.png` e `e1-pmoc-lista-390-depois.png` | Três ícones na linha, antes; só o Editar e o rodapé do Field, depois |
| `e2-atividades-otimizador-1440-antes-depois.png` e `e2-atividades-390-depois.png` | O Otimizador no alto da lista |
| `e3-solicitacoes-etiqueta-1440-antes-depois.png` e `e3-solicitacoes-390-depois.png` | A etiqueta da origem com o nome |

## Testes

- `tests/unit/auditoria-field-lote5.test.ts`: a etiqueta da origem, o Otimizador fora do Mais ações e a linha do PMOC.
- `tests/unit/atividades-lista-ui.test.ts`: o Otimizador abre pelo botão do alto.
- Medido no navegador: o Otimizador antes levava 2 cliques.
