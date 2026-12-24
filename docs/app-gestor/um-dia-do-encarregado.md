# Um dia do encarregado, só pelo celular

Quinze tarefas de quem coordena três equipes, com o perfil Supervisor, em 390 × 844 e 360 × 800, com a barra do relógio e a de
início do iPhone simuladas. Empresa de demonstração, dados fictícios. Cada tarefa começa na Agenda. Rolagem é o que a pessoa
precisa rolar para achar o próximo toque.

Sinal fraco: 400 kb/s e 400 ms de espera, em 360. Os segundos vão do toque no ícone até o fim da tarefa, com a primeira tela.
Em Ver quem está atrasado e em Abrir a ficha, contam até o último toque, sem esperar a tela seguinte.

| Tarefa | Toques antes | Toques depois | Segundos antes | Segundos depois |
|---|---|---|---|---|
| Abrir o dia | 1 | 1 | 20 | 18 |
| Ver quem está atrasado | 3 | 3 | 23 | 21 |
| Trocar o técnico de uma visita | 5 | 5 | 31 | 29 |
| Encaixar uma urgência | 11 + 3 rolagens | 9 + 3 rolagens | 40 | 37 |
| Remarcar porque o cliente não estava | 5, sem registrar o motivo ¹ | 7, com o motivo ¹ | 27 ² | 29 |
| Acompanhar a OS em andamento, até a visita | 5 + 1 rolagem (360: 5 + 2) | 4 | 42 | 37 |
| Corrigir uma resposta | 7 | 7 | 52 | 49 |
| Reabrir uma OS concluída | não existia | 5 | – | 35 |
| Pedir material | 8 + 5 rolagens | 8 + 2 rolagens | 45 | 41 |
| Aprovar uma despesa de campo, com a permissão ligada | não existia | 5 + 1 rolagem | – | 25 |
| Ver os horários da equipe | 2, sem o horário de cada um | 3, com o horário de cada um | 20 | 22 |
| Olhar o veículo | 4 + 1 rolagem | 4 + 1 rolagem | 24 | 23 |
| Responder no chat | 4 | 4 | 23 | 23 |
| Registrar que o cliente não estava para assinar | não existia | 6 | – | 40 |
| Abrir a ficha de um colaborador | 4 + 2 rolagens (360: 3) | 4 + 2 rolagens (360: 3) | 24 | 24 |

¹ Inclui o segundo Salvar, que confirma o conflito de horário do exemplo. Sem conflito é um toque a menos. O motivo é opcional e
custa dois toques.

² Sem o segundo Salvar.

Foi uma medição de cada: diferença de poucos segundos não quer dizer nada.

## O que o perfil Supervisor vê

- CPF, RG e documentos dos colaboradores: não aparecem na tela nem na resposta da API.
- Botão que aparece e depois diz "sem permissão": havia dois, Exportar para o Excel em Colaboradores e a volta "Relatórios" do
  Giro ABC e das Movimentações do estoque. Corrigidos.
- Reabrir OS concluída: pede o motivo, que fica no histórico.

## Decisões anotadas

- "Cliente ausente" registra quem informou, o dia e a hora. Ninguém assina no lugar do cliente, e a confirmação continua pendente.
- Não há registro de ponto no Frivo. Atividades do dia › Equipe mostra a jornada do cadastro e a hora em que a pessoa começou,
  pelo deslocamento ou pela visita.
- A Agenda (Mês e Semana) não mudou.
