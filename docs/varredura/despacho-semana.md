# A semana de quem despacha (05/01/2027, base fictícia)

Quatro equipes de campo, 15 contratos, 10 visitas de limpeza por dia de segunda a sexta. No meio: a chuva que deixou três
visitas de segunda para trás, uma preventiva de dois dias, um chamado urgente do portal, o técnico que falta, o cliente que
pede outra data e uma OS sem técnico nem data. Do Início e das Pendências até a Agenda, a Linha do tempo e o Mapa, em 1440 e
em 390. A base é `tests/robo/seed-semana.ts`, com o relógio na terça-feira às 09:40.

## Como foi medido

- **Cliques**: contados pelo roteiro que fez a tarefa inteira, até gravar, com o banco conferido depois. Campo digitado conta à parte.
- **Field**: só o que os prints de referência e `docs/os-field` mostram. "–" é o que eles não mostram; nada foi suposto.

## Cliques

| Tarefa | Antes | Depois | Field (pelos prints) |
|---|---|---|---|
| Chuva: três visitas de segunda para dias com vaga | 5 cliques e 1 campo até a recusa das três; o 6º punha duas na mesma hora | 14 cliques e 1 campo, as três com hora livre, em três dias | – |
| Chamado urgente, do Início até agendado | 6, sem tipo e sem saber quem está livre | 5, com tipo e quem está livre | – |
| Cliente pede outra data, pela gaveta | 2 e 1 campo até a recusa por choque; sem aviso ao cliente | 4 e 1 campo, na hora livre e com o aviso pedido (5 em 390) | – |
| Cliente pede outra data, arrastando na Agenda | 1, sem aviso ao cliente | 1, ou 2 com o aviso | – |
| Mudar a hora na Linha do tempo | 2, sem aviso ao cliente | 2, ou 3 com o aviso | Arrasta, com a hora opcional |
| Técnico que falta: visitas do dia para quem está livre | 6 (7 em 390) | 6 | – |
| Preventiva de dois dias: só o segundo dia, pela gaveta, em dia com choque | 2 e 1 campo até a recusa; faltava salvar de novo | 2 e 1 campo, gravado (3 em 390) | – |
| Preventiva de dois dias: só o segundo dia, arrastando | 1 | 1 | – |
| OS sem técnico, das Pendências ao formulário | 2 | 2 | – |
| Mapa: quem passou do horário, até abrir a OS | 3 | 3 | – |
| Marcar a página inteira em 390 | 2, pelo menu; o toque na caixa não marcava | 1 | – |

Na chuva, o "depois" tem mais cliques porque termina o trabalho: a quarta estava cheia para dois técnicos, e a quinta para um deles. Com vaga no
primeiro dia, são 6 cliques e 1 campo.

## Defeitos corrigidos

| Nº | O que acontecia | Como reproduzir | Agora | PR |
|---|---|---|---|---|
| DE-29 | No celular, tocar em Selecionar todos abria o menu ao lado e não marcava nada, em Atividades, OS e nas outras listas | 390, Atividades, tocar na caixa do alto da lista | A caixa marca. A área da setinha cresce só para a direita | [PR 2472](https://github.com/35231478/frivo/pull/2472) |
| DE-30 | Mudar a data pela Agenda ou pela Linha do tempo não dava como avisar o cliente. Só o lote da lista avisava | Arrastar a visita ou trocar o dia na gaveta | Caixa "Avisar o cliente por e-mail" na gaveta e na Linha do tempo, e "Avisar o cliente" no aviso depois de arrastar. O resultado fica no Histórico | [PR 2465](https://github.com/35231478/frivo/pull/2465) |
| DE-31 | Chuva em dia cheio: remarcar as visitas só deixava pôr duas na mesma hora ou desistir | Remarcar as três de segunda para quarta-feira | "Usar horários livres" põe cada uma na primeira hora livre do técnico e mostra a hora. Dia cheio: "Escolher outro dia" volta só com as que sobraram | [PR 2466](https://github.com/35231478/frivo/pull/2466) |
| DE-32 | Na gaveta, o choque de horário só aparecia depois de Salvar, sem dizer que hora estava livre | Trocar o dia para um em que o técnico já tem visita | O choque aparece ao escolher o dia, com a hora livre em um toque. Com o choque já na tela, um Salvar basta | [PR 2466](https://github.com/35231478/frivo/pull/2466) |
| DE-33 | O aceite da solicitação ignorava o Tipo de OS que já estava na OS, e a visita ficava sem tipo | Pôr o tipo na OS pendente e aceitar | O tipo da OS vem preenchido; sem ele, vale o do problema informado | [PR 2470](https://github.com/35231478/frivo/pull/2470) |
| DE-34 | O aceite não dizia quem está livre: escolher, ver o choque, trocar, ver de novo | Aceitar o chamado urgente | Os livres do mais perto ao mais longe, como na Nova OS, em um toque | [PR 2470](https://github.com/35231478/frivo/pull/2470) |
| DE-35 | Técnico que falta em dupla: quem já estava na visita era sugerido como "Livre", e a dupla virava uma pessoa só | Trocar técnico nas visitas de quem falta | Quem já está na visita aparece como "Já na visita", depois dos livres | [PR 2470](https://github.com/35231478/frivo/pull/2470) |

## Conferido, sem defeito

- Preventiva de dois dias: mover só o segundo dia não mexe no primeiro, pela gaveta e arrastando. A data prevista da OS acompanha o último.
- Linha do tempo: a visita movida grava a hora nova, e o choque pede confirmação.
- Mapa: "Passou do horário" filtra os marcadores, e o balão abre a OS.
- Lista, Agenda, Linha do tempo e Mapa mostram a mesma hora do banco para a mesma visita.
- Nenhuma tela passa da largura em 1440 nem em 390, e nenhum erro de tela.

## O que não mudou

- Na Agenda e na Linha do tempo, o cliente só recebe e-mail quando a pessoa pede. Sem e-mail da empresa configurado, a tela diz o motivo.
  A base fictícia não tem e-mail configurado: o envio foi conferido nos testes, com o envio simulado.
- A Agenda continua com a mesma cara. O veículo na troca de técnico é do [PR 2396](https://github.com/35231478/frivo/pull/2396).

## Decisões para o Edione

- **D-70 Atividades atrasadas nas Pendências?** O Início mostra "Atividades atrasadas" (as três da chuva), e as Pendências só
  têm "OS atrasadas", pelo prazo da OS. Recomendação: incluir o item com o mesmo filtro do Início, fora do número do sino para
  não contar duas vezes a OS que também está atrasada.
- **D-71 Visita de ontem sem fazer na cor de atraso da Agenda?** Hoje a Agenda pinta de atrasada pelo prazo da OS: a visita que
  a chuva deixou para trás fica igual às outras. Recomendação: usar a mesma regra do Início.
- **D-72 Avisar ao marcar visita em dia sem expediente?** Arrastar para sábado ou domingo grava sem aviso; no feriado, a Agenda
  avisa. Recomendação: o mesmo aviso do feriado, sem impedir, por causa do plantão.
- **D-73 Hora livre no almoço?** A primeira hora livre segue o expediente da empresa e não desconta o almoço: uma visita da chuva
  entrou às 12:15. Recomendação: descontar o almoço da jornada do técnico, como a fila do PMOC já faz.
- A falta com data do técnico segue na D-48.
