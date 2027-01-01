# Chamado que se resolve

A solicitação do cliente (portal, QR Code ou Atendimento) já abre com quem vai e quando. Visão aprovada em 26/12/2026.

## O que a tela mostra

- **Sugestão de agendamento**, no alto da solicitação: dia, hora, colaborador e o motivo em uma linha.
- **Aceitar e agendar** grava a opção marcada, pela mesma rota do aceite de sempre.
- Até duas **outras opções**. Tocar em uma só a marca; nada é gravado.
- **Escolher horário** abre o agendamento completo, como antes.
- Nada é agendado sem a confirmação de quem tem Ordens de serviço › Editar.

## Quem entra na sugestão

| Regra | De onde vem |
|---|---|
| Habilidade no tipo de OS, férias, afastamento | `lib/despacho/quem-pode` |
| Primeira hora livre: agenda, jornada, almoço, feriado, folga entre visitas e deslocamento | `lib/calendario/fila-de-visitas` |
| Distância até o local | `lib/despacho/quem-pode`, da última visita ou da posição, para quem pode ver o Mapa |
| Prazo do contrato | `limitesPrometidos`, em `lib/atendimento/prazo-server`: o mesmo que o aceite grava na OS |
| Equipe do contrato | Só nos tipos de OS que a usam. Corretiva não usa: vale quem está livre e perto |

Nenhuma conta nova de horário nem de distância foi criada.

## A ordem

Chamado urgente ou crítico com a empresa fechada: antes de todos, quem está de plantão. Depois, e nos outros casos:

1. Quem chega dentro do prazo do contrato, quando ele promete um.
2. A equipe do contrato, só nos tipos de OS que a usam.
3. O dia mais cedo. Com prioridade alta ou urgente, também a hora mais cedo.
4. O mais perto, em faixas de 15 minutos de deslocamento.
5. Na mesma faixa, quem já concluiu visita no cliente nos últimos 12 meses.
6. A distância, a hora, a carga do dia e o nome.

Quando ninguém cumpre o prazo, a sugestão continua e a tela mostra "Depois do prazo do contrato", com a data e a hora.

## Dois aceites ao mesmo tempo

O aceite confere o horário e grava com o dia de quem executa travado, como a Agenda e a Linha do tempo. O segundo aceite não
grava: a sugestão é refeita com a próxima hora livre. No agendamento completo, a tela diz qual OS ocupa a hora, e o encaixe
precisa ser confirmado. A trava veio no #2514.

## Casos conferidos

- Mais de um contrato no local e nenhum sugerido: o botão passa a ser "Escolher o contrato" e abre o agendamento preenchido.
- Ninguém com a habilidade: a tela diz isso e oferece "Escolher horário".
- Tela aberta até a hora sugerida passar: a sugestão é refeita, sem gravar.
- Outra pessoa aceitou ou recusou antes: aviso e volta à lista.
- Perfil sem Ordens de serviço › Editar não vê a sugestão. Outra empresa recebe "não encontrada".

## O que não mudou

- Os avisos: o colaborador recebe "Nova OS" e o cliente acompanha pelo portal, como em qualquer aceite.
- A gaveta de solicitações da Agenda.
- A visita sugerida ocupa 60 minutos, a duração padrão da Agenda.

## Decisões de 01/01

- **D-74 não.** A Nova OS continua só avisando o choque de horário, porque encaixe é rotina. A trava é só do aceite da solicitação.
- **D-75 sim.** Chamado urgente ou crítico com a empresa fechada sugere primeiro quem está de plantão. Sem ninguém de plantão, a
  sugestão é a de antes: o primeiro horário do próximo dia de expediente. O "Urgente" que o cliente marca no portal vira
  prioridade Alta e também chama o plantão; a Alta escolhida pelo escritório, não.

## De onde vem o plantão

O Frivo não tem cadastro de plantão. Vale a jornada do colaborador (Equipes › Colaborador) que passa do expediente da empresa
(Configurações › Horário comercial) em duas horas ou mais. Exemplos com a empresa aberta de segunda a sexta, das 08:00 às 18:00:

| Jornada do colaborador | Plantão |
|---|---|
| Sábado, das 08:00 às 14:00 | Sábado, no horário todo |
| Segunda a sexta, das 22:00 às 06:00 | Toda noite, até as 06:00 do dia seguinte |
| Segunda a sexta, das 07:00 às 17:00 | Nenhum: uma hora antes de abrir não é plantão |
| Escala em texto livre ("12x36") | Nenhum: o texto não diz o dia |

- No feriado, a jornada do expediente está de folga. Conta só a faixa que não se cruza com ele.
- Férias e afastamento tiram a pessoa do plantão. A agenda dela, a habilidade e a distância valem como nas outras opções.
- O plantão em que não cabe mais uma visita de 60 minutos não é sugerido.

## Decisão para o Edione

- **D-77 Cadastro de plantão com revezamento?** A jornada se repete toda semana: quem reveza sábado sim, sábado não, aparece de
  plantão em todos. Recomendação: uma lista simples de dia, horário e colaborador, que passa a valer no lugar da jornada.

## Prints

Dados fictícios, em `prints/chamado-sugestao/`: solicitação antes e depois, em 1440 e 390.
