# Caçada de defeitos: Faturar o mês, Faturas, Categorias e Centros de custo, 2ª volta

Varri o Faturar o mês (A faturar e Gerar faturas), a lista e o detalhe das faturas, as retenções, as rotas de fatura, o plano de categorias, os grupos da DRE e os centros de custo. Procurei:
- total que não bate;
- conta em dobro;
- vencimento e fuso;
- permissão e outra empresa;
- duplo clique;
- valores fora do tamanho da coluna;
- filtro e ordenação.

Os números da fatura aparecem na tela sem o "MED-". A base de QA foi atualizada com `prisma db push` (faltavam colunas do master). Os prints usam a base de QA com dados fictícios, a Polar Climatização, na competência 12/2026, com hoje em 22/12/2026. O script cria dois clientes ("Aurora Condomínio" com três contratos e "Aurora Padaria" com uma OS de R$ 800) e três faturas, e apaga tudo no fim.

## FA-1: a fatura só de OS do Faturar o mês vencia no dia em que era gerada

**O que acontecia:**
- Sem mensalidade de contrato, a fatura do Faturar o mês nasce com o vencimento avulso, que é o próximo dia de faturamento do cliente. É o mesmo do botão "Faturar" da OS.
- Logo depois vem a aprovação, no cliente sem aprovação. Ela recalculava o vencimento pelo dia do cliente dentro da competência, e o "nunca antes de hoje" o puxava para hoje.
- A conta a receber nascia vencendo no próprio dia.

**Como reproduzir:**
1. Hoje é 22/12, e o cliente tem o dia 20.
2. No Faturar o mês de 12/2026, marque só a OS de R$ 800 e gere.
3. A conta vence em 22/12/2026, quando deveria vencer em 20/01/2027.

**Correção:** na aprovação, a fatura sem contrato mantém o vencimento que já tem (nunca antes de hoje). A fatura de contrato segue a regra do contrato, como antes.

**Teste:** `tests/unit/cacada-faturas2-pg.test.ts` › FA-1. Falhava no master: `expected '2026-12-05' to be '2026-12-20'`.

**Prints:** `antes|depois-vencimento-fatura-os-{1440,390}.png`.

## FA-2: o contrato desmarcado sumia do A faturar

**O que acontecia:**
- No cliente com vários contratos, a fatura gerada fica sem contrato único, com `contratoId` vazio.
- O A faturar escondia todos os contratos de um cliente que tivesse qualquer fatura assim na competência. Isso incluía o contrato desmarcado, sobre o qual o resumo diz "fica para o próximo faturamento".
- A "Nova fatura" sem contrato também tinha esse efeito, com o tipo padrão da tela, "Mensal fixo".
- A mensalidade desmarcada deixava de ser cobrada, sem aviso.

**Como reproduzir:**
1. O cliente tem os contratos CT1 (R$ 1.000), CT2 (R$ 2.000) e CT3 (R$ 500).
2. Desmarque o CT3 e gere.
3. Reabra o A faturar de 12/2026: o CT3 não aparece.

**Correção:**
- O filtro por cliente saiu.
- Desde o C6, a fatura gerada liga a previsão de cada contrato que cobra, e `cobrancaDoContrato` já enxerga essa ligação. O contrato cobrado continua fora, e o desmarcado continua a faturar.
- A geração confere de novo cada contrato dentro da transação, então não há cobrança em dobro.

**Teste:** `cacada-faturas2-pg` › FA-2. Falhava no master: `expected undefined to deeply equal [ 'contrato:ct12' ]`.

**Prints:** `antes|depois-contrato-desmarcado-{1440,390}.png`.

**Fica igual, registrado:** a rota antiga `POST /api/medicoes/gerar-mes` tem o mesmo filtro. Ela está sem tela hoje.

## FA-3: retenção mudava o valor de conta com recebimento parcial

**O que acontecia:**
- As retenções da fatura reescrevem o valor da conta a receber. A rota recusava conta recebida, em perda, renegociada ou com boleto emitido, mas não a conta com baixa parcial.
- O Contas a receber recusa mudar o valor dessa conta: "Já tem recebimento".

**Como reproduzir:**
1. Pegue uma fatura de R$ 800 com R$ 750 já recebidos.
2. Marque IR 15%.
3. A conta vai a R$ 680, com R$ 750 recebidos: saldo negativo, e a conta segue "A receber".

**Correção:**
- Com recebimento, a rota recusa (409) com "A conta já tem recebimento: as retenções não mudam mais. Estorne o recebimento antes.".
- A gravação também confere `valorRecebido = 0`, para o caso de um recebimento no meio-tempo.
- A tela da fatura está em oito PRs abertos, por isso a regra entrou só no servidor. A mensagem aparece no salvar.

**Teste:** `cacada-faturas2-pg` › FA-3. Falhava no master: `expected [ 200, undefined ] to deeply equal [ 409, … ]`.

**Prints:** `antes|depois-retencao-com-recebimento-{1440,390}.png`.

## FA-4: ordenar as faturas por Número ordenava como texto

**O que acontecia:** o número é "MED-9", "MED-10", sem zeros à esquerda. Por isso a ordem crescente dava MED-10, MED-11, MED-9.

**Correção:** "Número" ordena pela criação, como já fazem os projetos.

**Teste:** `cacada-faturas2-pg` › FA-4. Falhava no master: `expected { numero: 'asc' } to deeply equal { criadoEm: 'asc' }`.

**Prints:** `antes|depois-ordenar-numero-{1440,390}.png`.

## FA-5 e FA-6: valor e quantidade da fatura

**O que acontecia:**
- **FA-5:** um valor de bilhões (zeros a mais), "1e400" ou dois itens que juntos passam do tamanho da coluna derrubavam a gravação com erro 500 ("numeric field overflow").
- **FA-6:** a quantidade com três casas era gravada com duas, mas o total era calculado com três. Com 1,125 × R$ 80,00, a fatura gravava a quantidade 1,13 e o total R$ 90,00, quando o certo é R$ 90,40.

**Correção:**
- A quantidade e o valor vão para centavos antes do cálculo, com o meio para cima, como o banco: 1,125 vira 1,13.
- Um valor fora do tamanho da coluna, ou um total que passa dele, é recusado com 400 e a mensagem.

**Teste:** `cacada-faturas2-pg` › FA-5 e FA-6. Falhava no master: `expected [ 1.125, 90 ] to deeply equal [ 1.13, 90.4 ]`.

## FA-8: `POST /api/medicoes/gerar-mes` aceitava mês 13

**Correção:** o mês fora de 1 a 12, ou o ano fora de 2000 a 2100, é recusado com 400. A rota não tem tela hoje.

**Teste:** `cacada-faturas2-pg` › FA-8. Falhava no master: `expected [ 200, … ] to deeply equal [ 400, 'Mês ou ano inválido.' ]`.

## Registrado, sem correção neste PR

- **FA-7, aviso de "material a conferir" no detalhe da fatura:**
  - O fim do mês é calculado no fuso do servidor (UTC), com `new Date(ano, mes, 0, 23, 59…)`.
  - O material lançado no último dia depois das 21h de Brasília não conta no aviso do rascunho, mas entra na fatura.
  - A página `faturas/[id]/page.tsx` está em oito PRs abertos. A correção é uma linha: `new Date(inicioDiaBR(ano, mes, 1).getTime() - 1)`.
- **Faturar o mês em 390:** a barra de resumo corta o "Total líquido", e o botão "Gerar faturas" fica fora da tela (veja `depois-contrato-desmarcado-390.png`). Já corrigido nos PRs #1336 e #1400 (app do gestor no celular), por isso não mexi.
- **Contas a receber:** com a busca, os cards e os "Totais do período" não mudam. É de propósito ("os outros filtros não mexem nos cards"), e o "Total do filtro" no rodapé acompanha a busca.
- **Suspeitas, não confirmadas:**
  - Plano de categorias: o PATCH sem `codigo` apaga o código do grupo. A tela sempre manda o código.
  - As rotas genéricas de categoria pulam o tipo, o grupo e o nome repetido. Nenhuma tela usa, fora o Reativar.
  - "Registrar NF" confere o status antes do `update`, sem condição. O botão trava o duplo clique.
  - Criar centro de custo e grupo da DRE: o nome repetido é conferido fora da transação.
  - Lista de faturas: "Cliente" ordena pelo nome, mas a coluna mostra o nome fantasia (é o VF-16).

## Conferido sem defeito

- Todas as rotas de fatura pedem Financeiro › Medições, e as que mexem em dinheiro também pedem Contas a receber ou Fiscal. Todas filtram pela empresa.
- Cliente, contrato, serviço, OS e orçamento da fatura são da empresa.
- Contra cobrar duas vezes:
  - a OS e o orçamento ficam trancados;
  - o contrato é travado (FOR UPDATE);
  - a competência é conferida de novo na transação.
- Excluir só apaga rascunho sem conta e sem nota. Cancelar recusa com recebimento, boleto ou nota. Registrar pagamento não aceita data futura.
- A competência e o período do Faturar o mês usam o mês de Brasília. O Gerar tem trava, e os totais da tela, do diálogo e do resumo batem.
- Categorias:
  - a usada se inativa, e não se exclui;
  - o grupo só sai vazio;
  - o nome repetido é conferido com trava;
  - as contas só aceitam categoria da empresa, do lado certo.
- Grupos da DRE e centros de custo: a empresa é conferida, e o aviso de uso cobre pagar, receber, rateios, contratos e recorrências.
