# Caçada: a virada do ano (42ª volta, 24/12/2026)

O sistema inteiro foi aberto com o relógio em outros dias: 31/12/2026 às 9h e às 22h, e 04/01/2027 às 9h (Brasília). Às
22h de 31/12 o servidor já está em 2027, e é nessa hora que uma data errada aparece. Só na cópia descartável da base de
QA, com dados fictícios.

## Corrigidos

| Nº | Defeito | Como reproduzir | Depois |
|---|---|---|---|
| AF1 | O contrato gerado de uma proposta sem data de início perde o primeiro mês de cobrança | Em 31/12, depois das 21h, gere o contrato de uma proposta aprovada sem início. A ficha diz início em 31/12/2026, mas o primeiro vencimento é 31/01/2027 e dezembro nunca é cobrado. Acontece no último dia de qualquer mês | O contrato começa no dia de Brasília: a cobrança de dezembro nasce, com vencimento em 31/12/2026 |
| AF2 | Quem é admitido depois das 21h do último dia do mês não entra na folha daquele mês | Conclua uma admissão digital em 31/12 às 22h, sem data de admissão no cadastro, e abra o Custo de pessoal de dezembro: a pessoa não aparece. Nos outros dias, perde um dia no salário proporcional | A admissão grava o dia de Brasília e a pessoa aparece na folha de dezembro |
| AF3 | O mesmo período das Métricas do app muda de número ao longo do dia | Abra Equipes, App do colaborador, Métricas, de manhã e à noite: 40 OS às 9h e 37 às 22h, sem nada ter mudado | O período conta dias inteiros, com hoje, como em todos os outros "Últimos 30 dias" |

## Conferido, e está certo

- Mais de 200 páginas do escritório nas três datas, e as do portal em 31/12 às 9h e às 22h: nenhuma virou o ano antes da
  hora. A única diferença sem motivo foi a das métricas (AF3).
- Quase 300 consultas da API e as exportações, às 9h e às 22h do mesmo dia: a única diferença é a hora em "Gerado em".
- 87 situações de fazer e desfazer às 22h (baixa, estorno, fatura, obra, reajuste, reembolso): no banco, nenhuma data
  de vencimento, competência ou recebimento caiu em 2027.
- Recebimento com boleto valendo no banco e fatura separada por retenção, novidades de ontem: lidas no código, sem defeito.
- As contas de conferência entre baixa, fatura e estoque: nenhuma divergência nova depois de tudo isso. As que há vêm de
  dados de teste e do caso da D-46.
- Tipos sem erro, build completo e 931 testes ligados ao que mudou.

## Decisão para o Edione

- **D-52: a retenção de PIS e COFINS acaba em 01/01/2027.** É a Lei Complementar 214/2025: o art. 509 muda os arts. 30,
  31 e 34 da Lei 10.833, e fica só a CSLL, de 1%. O art. 502 muda a retenção dos órgãos federais, com IR e CSLL. A vigência
  está nos arts. 542 e 544, com a redação da LC 227/2026.
  - **Hoje:** a regra automática e as sugestões do Frivo usam 4,65% (0,65 + 3 + 1). A tela de Dados fiscais não aceita
    alíquota zero. Em janeiro, a fatura e o boleto de quem retém sairiam com 3,65% de desconto a mais.
  - **Quem é afetado:** só a empresa com a regra automática ligada, com serviço marcado para reter PIS ou COFINS, ou que
    marca a retenção à mão.
  - **Recomendação:** nas faturas e receitas com data a partir de 01/01/2027, reter só a CSLL de 1%, em nota acima de
    R$ 1.000,00 (o limite de R$ 10,00 de imposto). A marca de PIS e COFINS do serviço deixa de valer, com um aviso na
    tela, e a pessoa ainda pode mudar à mão.
  - **Para o contador confirmar:** a nota de dezembro paga em janeiro, porque a lei fala na data do pagamento; e o limite.
  - **Enquanto não muda:** em Dados fiscais, escolher "Nunca" para PIS/COFINS/CSLL e marcar só a CSLL no serviço.

## Fica registrado

- Contrato gerado assim antes desta correção guarda a data antiga. Abrir em Editar e salvar acerta o início; a cobrança
  do mês perdido é lançada à mão, se for devida.
- Manutenção de veículo registrada e depois excluída: a próxima revisão que o veículo tinha antes não volta.
