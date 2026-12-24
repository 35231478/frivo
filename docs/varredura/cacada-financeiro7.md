# Caçada do financeiro, 7ª volta (23/12)

Folha lançada no financeiro e devolução de compra ao fornecedor. Base: a 6ª volta.
Prints em `docs/varredura/prints/cacada-financeiro7/` (base de QA, dados fictícios, 1440 e 390).
Cada teste abaixo falha com o código de antes e passa com a correção. Sem SQL.

| # | O que acontecia | Correção |
|---|---|---|
| F7-1 | Corrigir o regime do colaborador e refazer a folha oferecia o salário dele de novo, já marcado | A conta lançada vale para a pessoa, em qualquer regime |
| F7-2 | A compra lançada sem gerar conta a pagar nunca podia ser devolvida ao fornecedor | A mercadoria sai do estoque, sem abater nada |
| F7-3 | Devolver a compra inteira era recusado por centavos, ou deixava centavos em aberto | O valor sai do total da compra e fecha no centavo |
| F7-4 | A conta paga enquanto outra pessoa alterava a compra ficava cancelada, com o pagamento dentro | A alteração é recusada e nada muda |

## F7-1: salário em dobro

**Como reproduzir:** feche a folha com um colaborador como Autônomo e lance no financeiro. Corrija o regime para CLT e refaça a
folha. Em Custo de pessoal › Lançar no financeiro, o salário aparecia marcado, sem dizer que já havia uma conta.

Quem saiu da folha depois do lançamento também sumia da tela. Agora a linha continua, com a conta e o aviso de que a folha mudou.

**Teste:** `folha-financeiro-pg` › F7-1.

## F7-2: compra sem conta a pagar

**Como reproduzir:** receba uma compra com "Gerar financeiro" desligado e clique em Devolver. A resposta era "As parcelas em
aberto desta compra somam menos que o devolvido".

**Teste:** `cacada-financeiro7-pg` › F7-2.

## F7-3: centavos da devolução

**Como reproduzir:** receba 1.500 abraçadeiras a R$ 0,06 com R$ 10,00 de frete (total de R$ 100,00) e devolva todas. A tela dizia
R$ 100,05 e recusava, porque multiplicava o custo por unidade já arredondado. Com 3.000 peças a R$ 0,003 e R$ 1,00 de frete,
sobravam R$ 0,10 em aberto.

**Teste:** `cacada-financeiro7-pg` › F7-3, de uma vez e em três partes.

## F7-4: pagamento no meio da alteração

**Como reproduzir:** duas pessoas ao mesmo tempo, uma paga a conta e a outra salva a compra alterada. O teste faz o
pagamento entrar entre a leitura e o cancelamento.

**Teste:** `cacada-financeiro7-pg` › F7-4. Sem print: o caso só aparece com as duas ao mesmo tempo.

## Conferido sem defeito

- **Sigilo da folha:** sem Custo de pessoal, a pessoa vê o total, sem nome nem valor individual.
- **Folha:** duas abas lançando juntas, mês fechado, conta paga na reabertura e cadastro de outra empresa.
- **Exportação completa dos dados:** só o administrador, com senha ou código, link de 24 horas só para quem gerou e histórico.
