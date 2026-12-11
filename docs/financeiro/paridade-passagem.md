# Passagem: financeiro, paridade com o Conta Azul (11/12, segunda sessão)

Esta sessão juntou as duas frentes: o "Detalhe do lançamento" (`docs/financeiro/detalhe-do-lancamento.md` e
`detalhe-do-lancamento-passagem.md`) e a paridade das demais telas (`docs/financeiro/paridade-demais-telas.md`).
Parou aos 85% do contexto, como pedido.

## Situação dos PRs

| PR | O quê | Base | Situação |
|---|---|---|---|
| #742 | Detalhe no Contas a pagar (PR C) | master | No master |
| #743 | Pagar: desconto e multa à parte no pagamento (PR D) | master | No master. O SQL `2027-05-28_pagamento_multa_desconto.sql` já foi aplicado em produção |
| #744 | Pagar: Editar lançamento empilhado (PR E) | master | No master |
| #745 | Receber: máscara de moeda no Valor do Editar (pendência do #737) | master | No master |
| #747 (PR 6 da paridade) | A despesa abre o painel comum no Extrato e na Competência (`?despesa=ID`) | master | No master |
| #748 (varredura) | Fluxo de caixa e Extrato: a tabela "o que cada clique faz", as diferenças com o CA e o rótulo do mês sem ação, corrigido | master | No master |
| Ações em lote | Extrato: as seis Ações em lote do CA, na ordem dele (as duas do agendado são novas no Extrato), e a varredura com o que foi conferido no CA em 11/12 | master | Aberto (branch `claude/extrato-relatorios-lote`; é o PR desta passagem) |

Falta entrar só o das Ações em lote (este PR).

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
3. **Conferido no Conta Azul em 11/12** (prints do usuário, fora do repositório):
   - ~~Relatórios ▾ do Extrato~~: o CA tem "Fluxo de caixa mensal" e "Relatórios financeiros". O Frivo não tem
     página de relatórios financeiros (o `/financeiro` é o Painel financeiro), então ficou só o primeiro. **Falta:**
     ligar "Relatórios financeiros" quando houver essa página;
   - ~~ordem das Ações em lote do Extrato~~: igualada no PR das Ações em lote (as seis do CA; sem o "Pagar pelo CA
     de Bolso", que é do banco deles);
   - ~~menu do relatório avançado do Fluxo~~: igual ao do CA (um item, "Análise por categorias");
   - **ainda falta:** o print da página da Análise por categorias aberta no CA, para comparar o conteúdo;
   - **ainda falta:** as linhas "conferir ao vivo" da varredura do receber e do pagar (`detalhe-do-lancamento.md`).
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
