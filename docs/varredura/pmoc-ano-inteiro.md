# PMOC: o ano inteiro, de ponta a ponta (24/12/2026)

Base de QA local, dados fictícios (Polar Climatização e Colégio Horizonte Azul). Nada foi feito em produção.

## O ano simulado

- Um plano de 01/01 a 31/12/2026, com 40 equipamentos em 3 locais: Unidade Centro (16), Unidade Sul (14) e Ginásio e Auditório (10).
- Quatro serviços no cronograma: mensal (todos), trimestral (cassetes), semestral (todos) e anual (fancoils).
- A publicação gerou 40 OS, com 480 manutenções. As visitas foram executadas pela sincronização do app, com fotos, medições e assinatura.
- Em abril, o AC-005 foi trocado pelo AC-041. Em julho, o AC-011 parou e abriu uma corretiva (OS-41); na visita de agosto, ainda estava parado. Também em agosto, entrou o AC-042.
- A visita de maio da Unidade Sul foi remarcada para 02/06 (OS-17). A de outubro do Ginásio foi perdida (OS-33) e a de dezembro do Ginásio não aconteceu (OS-39).
- Relatório mensal aprovado mês a mês, laudos da qualidade do ar nos 3 locais (um não conforme), ART vencida em 30/09, cobrança de R$ 4.800,00 por mês, portal do cliente e renovação para 2027.

## A conta

| | Calculado à mão | No Frivo |
|---|---|---|
| OS geradas na publicação | 40 | 40 |
| Manutenções na publicação | 480 | 480 |
| Manutenções no ano, com a troca e o acréscimo | 484 | 484 |
| Atrasadas (Ginásio, outubro e dezembro) | 20 | 20 |
| Não realizadas (AC-011 parado em agosto) | 1 | 0 antes, 1 depois |
| Realizadas | 463 | 464 antes, 463 depois |
| Cobrança do ano | R$ 57.600,00 | R$ 57.600,00 |

## O que foi corrigido (um PR por assunto)

| PR | Assunto | O que acontecia |
|---|---|---|
| #1719 | Renovação | O plano novo nascia sem quem executa e sem os ambientes climatizados. As OS de 2027 sairiam sem técnico. |
| #1720 | Não atendido | O equipamento que o técnico marcou como não atendido contava como manutenção realizada: agosto saía com 100%. |
| #1721 | Portal | A visita que passou sumia de "Próximas manutenções" ou aparecia na data antiga. O filtro por local escondia o plano dos outros locais. |
| #1722 | Relatório e documento | O PDF dizia só o primeiro local. O equipamento que saiu do plano perdia a TAG e o nome nos meses em que foi atendido. |
| este | Ficha do plano | Sem aviso da ART vencida; "Renovar" só no menu "Mais"; laudos de um local só; visita atrasada como "Agendada"; equipamento tirado do plano continuava nas OS futuras; plano já renovado pedia para renovar. |

## Regras de RT e decisões de negócio (não alteradas)

1. **Visita feita em outro mês.** A visita de maio, feita em 02/06, conta em maio. O relatório de junho não a menciona. Recomendação: um quadro informativo "Feitas neste mês, de meses anteriores", sem mudar a conta. Decide: RT.
2. **Aprovar o mês com visita pendente.** O sistema permite e depois avisa "alterado depois da aprovação". Recomendação: manter, mas pedir confirmação com a lista do que está pendente. Decide: RT.
3. **Equipamento que entra depois da semestral ou da anual.** Quem entra depois da data desses serviços só os recebe no ciclo seguinte: um fancoil incluído em dezembro ficaria sem a revisão anual até novembro do outro ano. Recomendação: ao incluir, perguntar se a primeira visita dele já faz o serviço de maior intervalo. Decide: RT.
4. **Tabela do cronograma no documento.** Mostra o equipamento novo com os meses de antes da entrada (492 previstas na tabela, 484 geradas) e não mostra o que saiu. Recomendação: marcar a data de entrada e a de saída em vez de mudar a tabela. Decide: RT.
5. **ART renovada pelo link do RT.** Todos os planos com a ART antiga passam para a nova, inclusive os encerrados. Um documento de 2026 reemitido em 2027 sairia com a ART de 2027. Recomendação: mudar só os planos ainda vigentes. Decide: RT.
6. **"PMOC em dia" no portal com visita perdida.** A preventiva do mês seguinte cobre a perdida, e a do mês corrente ainda está no prazo. O cliente lê "Em dia" ao lado de duas visitas "A reagendar". Recomendação: "Em dia, com 2 visitas a reagendar". Decide: Edione.
7. **Trocar equipamento.** Hoje são três passos: cadastrar o novo, incluir no plano e inativar o antigo. Recomendação: um botão "Trocar" na linha do equipamento, que faça os três e guarde a ligação entre o antigo e o novo. Exige um campo novo no banco. Decide: Edione.
8. **Cobrança depois do acréscimo.** O contrato continua dizendo "40 equipamentos" e cobrando 40 × R$ 120,00 com 41 no plano. Recomendação: avisar no contrato quando a quantidade do plano for diferente da cobrada, sem alterar o valor. Decide: Edione.
9. **Visita atrasada no app do técnico.** A OS-33 e a OS-39 não aparecem no "Meu dia" nem na agenda dos próximos dias; dependem de o escritório remarcar. Recomendação: um bloco "Atrasadas" no app. Decide: Edione.
10. **Duas ocorrências para o mesmo equipamento parado.** Uma nasce do checklist do app e outra da OS corretiva. Recomendação: a corretiva seguir a ocorrência já aberta do mesmo equipamento. Decide: RT.

## Para outras frentes

- A lista de PMOCs mostra só o primeiro local do plano (a lista está em outro PR).
- No contrato, "Próximo vencimento" mostra a cobrança em aberto mais antiga, mesmo vencida: em dezembro, dizia 04/02/2026.
- Em Pendências, os itens de laudo (ausente, vencido, vencendo) contam vários planos e abrem um só, porque a lista de PMOCs não tem filtro por laudo. Fica para depois dos PRs da lista (#1664) e das pendências (#1675).
