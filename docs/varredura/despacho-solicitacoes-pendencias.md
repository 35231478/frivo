# Despacho, parte 3: solicitações, ocorrências, retornos e pendências de hoje

Continuação de `despacho-12-equipes.md` (Agenda e Linha do tempo). Base de QA local com 12 equipes, 60 OS no dia, 24
solicitações do portal, 30 pendências técnicas e 90 retornos. Dois despachantes ao mesmo tempo.

## Defeitos corrigidos

| Nº | O que acontecia | Como reproduzir | Agora | Teste |
| --- | --- | --- | --- | --- |
| DE-18 | Um despachante aceitava e o outro recusava a mesma solicitação: os dois recebiam "deu certo" e a OS já agendada era cancelada | Duas telas na mesma solicitação, Aceitar numa e Recusar na outra no mesmo instante | Só o primeiro grava. O segundo recebe o aviso de que ela já foi tratada | `despacho-pendencias-pg` |
| DE-19 | Pendências de hoje: "Atividades esquecidas", "Atividades pausadas por impedimento", "Visitas não concluídas", "Cliente sem contato para receber relatório" e "Cliente não avisado da chegada" mostravam vários e abriam um só | Pendências de hoje com 2 ou mais em qualquer um deles | Um registro: abre ele. Vários: a lista só com eles, com o mesmo número | `despacho-pendencias-pg`, `pendencias-regras` |
| DE-20 | A solicitação ainda não aceita contava em "OS sem técnico", e o painel não tinha o item dela | 24 solicitações do portal: o item passava de 29 para 53 | "Solicitações de clientes" é o primeiro item do painel, e "OS sem técnico" deixa de contar as pendentes | `despacho-pendencias-pg` |
| DE-21 | Aceitar a solicitação na Agenda não avisava do choque de horário e não tinha duração: toda visita valia 1 hora | Aceitar para uma equipe às 08:30 com visita às 08:00 | O aviso de choque aparece antes de aceitar, como na Nova OS, e a duração é gravada na visita | `despacho-pendencias-pg` |
| DE-22 | A gaveta Solicitações aberta ficava com o que o outro despachante já tratou | Gaveta aberta em duas telas, aceitar numa | A lista acompanha em até 1 minuto e ao voltar do aceite | conferido na tela |

O aviso de choque não impede: o encaixe de emergência continua possível.

## Conferido, sem defeito

- Retornos: adiar, desistir e gerar a OS ou o orçamento já têm trava. Dois cliques fecham uma vez só.
- Pendências técnicas: dois despachantes agendando a corretiva da mesma pendência geram uma OS só.
- Dois despachantes aceitando a mesma solicitação: uma visita só.
- Os outros itens do painel (OS atrasadas, manutenção a confirmar, contratos, despesas de campo, contas) já batiam com a lista.

## Com outra sessão

- "Sem laudo da qualidade do ar", "Laudo vencido" e "Laudo vencendo" também abrem um plano só. A lista do PMOC está
  no [PR 1664](https://github.com/35231478/frivo/pull/1664); o filtro entra depois dele.

## Decisão

- **D-49**: a solicitação pendente sai da conta de "OS sem técnico" (painel, sino e o filtro "Sem técnico" da lista de OS).
  Recomendação: manter assim, porque ela já tem o aviso próprio e estava contada duas vezes no sino.
