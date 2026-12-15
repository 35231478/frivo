# Contratos, item 4: a lista (cartões em R$, Próximo vencimento, Término e Progresso)

Sai da master sem depender dos itens de serviço (PR1). Não tem SQL: tudo é derivado do que já está gravado.

## O que muda na tela

- **Cartões no alto** (a `FaixaResumo`, a mesma peça do Contas a Receber), como no CA: Encerrados, Vencidos,
  Próximos do término, Ativos e Todos. Cada um traz a quantidade e a soma em R$ por mês (o equivalente por mês do
  valor de cada cobrança, a regra D1). O clique filtra a lista pelo status, e clicar de novo volta para Todos.
  Os cartões são da empresa inteira (os filtros não mexem neles). O que a lista filtrada soma continua na faixa da
  tabela. A cor só aparece quando há o que alertar (Vencidos e Próximos do término).
  - Vencidos ficou entre os cartões, além dos quatro do CA. No Frivo, vencido é o contrato ativo com o fim já
    passado (D14), que continua ativo até alguém renovar ou encerrar. Tirar o cartão esconderia esses contratos.
  - Os contadores compactos que estavam na faixa da tabela saíram: os cartões fazem o mesmo papel, com o R$.
- **Próximo vencimento** (coluna nova): a cobrança em aberto mais antiga do contrato (previsão, a receber ou
  atrasada). Vencida aparece em vermelho; a dica mostra o valor.
- **Término** (a antiga coluna Fim, mesmo id `fim`, então a preferência de colunas de cada pessoa continua valendo):
  a data e, embaixo, quanto falta ("Restam 5 meses"; abaixo de um mês, em dias). Em amarelo nos dias de aviso da
  empresa. Sem fim: "Indeterminado". Encerrado e cancelado: só a data.
- **Progresso** (coluna nova, como no Field): a barra da vigência já corrida, do início ao término, em %.
- 1366: Frequência, Valor/ano, Início e Próxima OS passam a vir escondidas (ligam no menu Colunas). O Valor da
  cobrança já mostra "a cada N meses" quando não é mensal.

## Regras

- `lib/contratos/termino.ts` (puro, em dia civil): `textoRestante`, `progressoDaVigencia`, `mesesInteirosEntre`.
- "Hoje" vem do servidor (`hoje` nas props), então o Restam e o progresso não dependem do relógio do navegador.
- Os cartões usam as condições de `lib/contratos/vigencia` (ativo, vencido, vencendo); Todos é a lista padrão (sem
  cancelados). Contagem e soma saem da mesma consulta (`groupBy` por periodicidade com `_count` e `_sum`).

## Testes

- `tests/unit/contrato-termino.test.ts`: a regra pura.
- `tests/unit/contratos-lista-item4-pg.test.ts`: a página com PostgreSQL real (cartões, sem a vizinha, filtros não
  mexem neles; próximo vencimento ignora recebida e cancelada).
- `tests/unit/decisoes-contratos-ui.test.ts`: Término, Restam (amarelo), Progresso e Próximo vencimento na linha.
- Ajustados de propósito (os contadores viraram cartões): `padronizacao-leva6a-ui`, `decisoes-contratos-ui`,
  `despoluicao-onda2` e `decisoes-contratos` (a consulta dos cartões).
