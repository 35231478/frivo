# Caçada de defeitos: conciliação sem poder de lançar (CO-1, 22/12/2026)

**Decisão do Edione (22/12):**
- Criar ou baixar receita pela conciliação exige Contas a receber.
- Criar ou baixar despesa pela conciliação exige Contas a pagar.
- Conciliar sozinho não dá poder de lançar. Quem só concilia liga a linha do banco a um lançamento que já foi baixado.

Era o D-xx registrado na caçada do financeiro 2 (#1359).

## CO-1. Quem só tinha Conciliar criava e baixava receita
- **Reproduzir (antes):**
  1. Crie um perfil com Financeiro › Fluxo de caixa e Conciliar extrato, **sem** Contas a receber.
  2. Na conciliação, numa entrada do extrato, use "Novo lançamento". Isso criava a conta a receber já recebida.
  3. Ou concilie a entrada com uma conta a receber em aberto, o que registrava o recebimento.
  - O lote do extrato e o Desfazer já pediam Contas a receber. Só a conciliação deixava passar.
- **Correção:**
  - **Servidor:** `conciliar`, `conciliarLote` e `novoLancamento` recebem o que a pessoa pode lançar (`poderesDeLancar`, em `conciliacao-permissao.ts`).
    - Sem Contas a receber, recusam com 403 e a explicação a conta a receber em aberto (`cr:`) e o Novo lançamento numa entrada.
    - O lote devolve o par recusado com o motivo e concilia os outros.
  - **Despesa:** o Frivo não tem uma permissão própria de "Contas a pagar". Criar e pagar a conta a pagar pede o Fluxo de caixa (`app/api/contas-pagar`), e o Conciliar já exige o Fluxo de caixa.
    - A mesma verificação fica escrita para a despesa (`podePagar`), para valer sozinha se um dia a permissão for separada.
  - **Tela:** sem o poder de lançar daquele lado, o "Novo lançamento" troca o formulário pela explicação. O par com a conta em aberto mostra o aviso, e o Conciliar fica desabilitado, com a dica.
    - Ligar a um recebimento ou pagamento já baixado e a Nova transferência seguem livres.
- **Teste:** `conciliacao-lancar-pg`, com rotas reais.
  - Sem Contas a receber: o Novo lançamento numa entrada e o `cr:` são recusados e nada é gravado.
  - O `r:` já baixado concilia, a despesa segue e o lote devolve o motivo.
  - Com Contas a receber, tudo como antes.
  - No master, quatro dos cinco casos falham.
- **Prints (QA, perfil "Concilia sem receber"):** `prints/cacada-conciliacao/{antes,depois}-novo-lancamento-entrada-{1440,390}.png`.

## Fica para depois
- O "Pesquisar lançamento" ainda lista a conta a receber em aberto para quem não pode baixá-la. Escolhida, o servidor recusa com a explicação. Esconder da lista é melhoria de tela.
