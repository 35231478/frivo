# O dia de quem despacha: 12 equipes e 60 OS

Base de QA com 24 técnicos em 12 equipes e 60 visitas por dia útil. Referência de organização: Field Control.

## Parte 1: Agenda

| Nº | O que acontecia | Como reproduzir | Agora |
|---|---|---|---|
| DE-01 | O segundo despachante desfazia o primeiro sem aviso | Duas telas abertas; a primeira move a visita e a segunda, com a tela antiga, move a mesma | A segunda recebe aviso, e a tela se atualiza |
| DE-02 | Duas visitas no mesmo horário da mesma equipe passavam sem aviso (2 de 8 tentativas) | Dois despachantes movem ao mesmo tempo para o mesmo horário | Uma passa e a outra pergunta (0 de 8) |
| DE-05 | A segunda visita da mesma OS no dia não aparecia nem era achada pelo filtro | OS com visita de manhã e à tarde, de equipes diferentes | Um cartão por visita |
| DE-06 | A mudança de outra pessoa só aparecia ao clicar em Atualizar | Duas telas abertas | Aparece sozinha em até 20 s |
| DE-07 | O feriado não aparecia | 25/12 na Agenda | Nome do feriado no dia e no aviso ao mover |
| DE-08 | O encaixe não avisava o choque de horário | Nova OS num horário ocupado da equipe | Aviso antes de salvar |
| DE-09 | Em 390 px o período da Semana saía cortado | Agenda, Semana, celular | "27 dez – 2 jan 2027" |

### Tela nova: visão Dia por equipe (espera a decisão do Edione)

| Nº | O que acontecia | Como reproduzir | Agora |
|---|---|---|---|
| DE-03 | Não havia visão Dia: o endereço abria o Mês | Abrir a Agenda com 60 OS no dia | Dia, com uma coluna por equipe e o ausente no topo da coluna |
| DE-04 | Não dava para filtrar por equipe | Agenda, Filtrar | Filtro Equipe |
| DE-10 | Não dava para mudar a duração nem a equipe pela Agenda | Arrastar o cartão | Borda de baixo muda a duração; outra coluna muda a equipe |

## Parte 2: Linha do tempo e Mapa

| Nº | O que acontecia | Como reproduzir | Agora |
|---|---|---|---|
| DE-11 | O técnico de férias ou afastado aparecia como os outros, com visitas no dia, sem aviso | Colaborador em Férias com visita no dia; Linha do tempo | Aviso no topo, motivo na linha |
| DE-12 | Para cobrir quem falta, era arrastar visita por visita ou sair para a lista de Atividades | Técnico com 5 visitas falta de manhã | "Passar visitas": todas de uma vez, com quem recebe na ordem de quem tem menos choque |
| DE-13 | O deslocamento que não cabe entre duas visitas não aparecia | Visita às 8h (1 h) e outra às 9h10 a 11 km | Triângulo na barra, com os minutos estimados e o intervalo |
| DE-14 | A tela só se atualizava com a caixa marcada, e a caixa vinha desmarcada | Duas telas abertas | "Atualizar periodicamente" vem ligado; busca só quando algo mudou |
| DE-15 | Em 390 px o nome do técnico saía cortado ("Adrian o...") por um botão invisível ao lado | Linha do tempo no celular | Nome inteiro |
| DE-16 | O feriado não aparecia na Linha do tempo | 01/01 | "Feriado: ..." ao lado da data |
| DE-17 | Arrastar para um técnico ausente não avisava | Soltar a visita na linha de quem está de férias | Aviso na confirmação, sem impedir |

O Mapa já se atualizava a cada minuto e ao voltar para a tela, com as atividades do dia. Não mudou.

## Decisões para o Edione

- **D-48 Falta com data (atestado, folga, falta do dia)?** Hoje o cadastro só tem "Férias" e "Afastado", sem período: alguém
  precisa marcar e desmarcar. Recomendação: período de ausência no colaborador (de, até, motivo), usado pela Agenda, Linha do
  tempo, Nova OS e "quem está livre". Até lá, "Passar visitas" funciona para qualquer técnico, ausente ou não.

- **D-46 Feriado estadual e municipal na Agenda?** Hoje só os nacionais são conhecidos. Recomendação: um cadastro curto em
  Configurações (data, nome, repete todo ano), usado pela Agenda e pelo PMOC. Até lá, só os nacionais aparecem.
- **D-47 Agenda com fim de semana escondido e coluna de OS sem data, como no Field?** A ordem anterior é manter a Agenda como
  está, então nada mudou. Recomendação: a coluna de OS sem data ajuda quem despacha; esconder o fim de semana, não, porque
  esconde plantão.
