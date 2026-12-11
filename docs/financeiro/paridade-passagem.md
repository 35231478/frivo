# Passagem: financeiro, paridade com o Conta Azul (11/12, segunda sessão)

Esta sessão juntou as duas frentes: o "Detalhe do lançamento" (`docs/financeiro/detalhe-do-lancamento.md` e
`detalhe-do-lancamento-passagem.md`) e a paridade das demais telas (`docs/financeiro/paridade-demais-telas.md`).
Parou aos 85% do contexto, como pedido.

## Situação dos PRs

| PR | O quê | Base | Situação |
|---|---|---|---|
| #742 | Detalhe no Contas a pagar (PR C) | master | No master |
| #743 | Pagar: desconto e multa à parte no pagamento (PR D) | master | Aberto. O SQL `2027-05-28_pagamento_multa_desconto.sql` já foi aplicado em produção |
| #744 | Pagar: Editar lançamento empilhado (PR E) | branch do #743 | Aberto. Depois do #743, mudar a base para master |
| #745 | Receber: máscara de moeda no Valor do Editar (pendência do #737) | master | Aberto |
| PR 6 da paridade | A despesa abre o painel comum no Extrato e na Competência (`?despesa=ID`) | branch do #744 | Aberto (branch `claude/despesa-painel-extrato`). Depois do #744, mudar a base para master |
| Varredura | Fluxo de caixa e Extrato: a tabela "o que cada clique faz", as diferenças com o CA e o rótulo do mês sem ação, corrigido | master | Aberto (branch `claude/varredura-fluxo-extrato`; é o PR desta passagem) |

Ordem de merge: #743 → #744 → PR 6. O #745 e a varredura são independentes.

## O que falta

1. **Extrato: Mais filtros e Colunas do CA** (`varredura-fluxo-extrato.md`, Diferenças):
   - Faltam 10 dos 16 filtros: Baixa, Forma de pagamento, Origem, Previsão, Recorrência, Situação do agendamento,
     Valor em aberto, Valor pago/recebido, Vencimento original e Data de cadastro.
   - Faltam 3 das 14 colunas: Origem, Recorrência e Forma de pagamento.
   - Cabe num PR pequeno: os dados já estão nas linhas do extrato, menos o agendamento.
2. **Extrato: Importar ▾** com "Importar extrato (.OFX)":
   - leva à janela da conta (`/financeiro/contas-financeiras/{id}?aba=pendentes&importar=1`);
   - com uma conta filtrada, vai direto;
   - com várias, pede a conta.
3. **Conferir ao vivo no Conta Azul** (não dá daqui):
   - o Relatórios ▾ do Extrato: se lista o diário e a análise por categorias, é só ligar;
   - a ordem das ações em lote do Extrato;
   - a Análise por categorias, feita sem print;
   - as linhas "conferir ao vivo" da varredura do receber e do pagar (`detalhe-do-lancamento.md`).
4. **Achado antigo, ainda aberto:** o erro de hidratação do React no cartão do celular (`ResumoLancamento`) na
   Competência e no Extrato. Acontece no master. Vale um PR à parte.

## Decisões desta sessão

- **Despesa no Extrato e na Competência:** vai em `?despesa=ID` (`PARAM_DESPESA`), e a receita continua em
  `?conta=ID`. Nessas telas, o id sozinho não diz a lista. O `painel` de cima é o mesmo.
- **Ações › Editar lançamento** (Extrato e Competência, receita e despesa): abre o detalhe e, por cima, o Editar.
  Voltar cai no detalhe. Quando a conta não se edita (a despesa paga), o Editar mostra o motivo.
- **Editar do pagar:** usa o mesmo formulário da página (`EditarDespesa` no modo `noPainel`), e não um formulário novo.
- **Máscara de moeda:** todo campo de dinheiro usa `InputDinheiro`. O #745 trocou os três que restavam em
  `conta-receber-acoes.tsx`.
- **"Só mês" da BarraPeriodo:** o rótulo é texto, e não botão, porque o menu de atalhos não existe nesse modo.

## Como conferir (servidor local)

- **Banco e login:**
  - banco `frivo_prints` (usuário frivo/frivo), com o seed da demonstração e o SQL do #743 aplicado;
  - login marina@polarclima.exemplo / demo-prints-polar.
- **Servidor:** `NODE_OPTIONS=--max-old-space-size=3072 npx next dev -p 3300`. Pare o servidor antes da suíte inteira.
- **Prints:**
  - `docs/financeiro/detalhe-prints.mjs`, para o detalhe;
  - `docs/financeiro/paridade-prints.mjs`, para a paridade. As telas novas são `extrato-despesa`,
    `extrato-despesa-editar` e `competencia-despesa`, no PR 6.
- **Varredura:** `node docs/financeiro/varredura-cliques.mjs <saida.json> diario,mensal,categorias,extrato`. Um "nada"
  no resultado pede conferência à mão. O script não percebe:
  - a caixa de marcar que espera o Aplicar;
  - a linha que abre no lugar;
  - a rota que ainda está compilando no servidor de desenvolvimento.
- **Testes com PostgreSQL:** um arquivo por vez, com `PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_prints`.
