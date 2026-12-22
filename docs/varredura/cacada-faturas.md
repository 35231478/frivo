# Caçada de defeitos: Faturas e faturamento (22/12/2026)

Varredura de Faturas, Faturar o mês, Faturamento de contratos, Custo de pessoal, Despesas de campo, Competência,
Histórico e Notas fiscais. Os testes rodam em PostgreSQL real (`frivo_teste`), um teste por vez. Cada teste novo
falha no master e passa neste ramo.

Ficaram de fora, porque o #1318 (sessão "Fluxos ponta a ponta") já corrige:
- "Cancelar fatura" com boleto emitido na conta direta, ou com a fatura paga;
- "Informar recebimento" deixando a fatura paga com conta em aberto.

Os outros pontos da mesma ação foram passados àquela sessão:
- a conta bancária obrigatória e a data como dia civil: corrigidas no #1339 (FX-20);
- a permissão de Contas a receber: **D-xx, decisão do Edione.**
  - Hoje basta Faturas › Medições para "Informar recebimento", e isso dá baixa no Contas a receber.
  - Recomendação, seguindo o Conta Azul (quem baixa recebimento precisa do acesso ao contas a receber): exigir também Contas a receber.

## Corrigidos

### FA-1. Editar uma fatura em rascunho apagava o vínculo dos itens com a OS, o orçamento e o material de campo
- **Reproduzir:**
  1. Na OS concluída, clique em "Gerar medição". Também serve o rascunho que a rotina de contratos deixa para conferir o material de campo.
  2. Abra a fatura e vá em Mais ações › Editar › Salvar, sem mudar nada.
  3. Os itens perdem `ordemServicoId`, `orcamentoId` e `osItemId`, porque a tela não manda esses campos e o servidor apaga e recria os itens.
  4. A trava "já faturada" não vê mais a OS nem o material: os dois voltam ao "A faturar" e podem ser cobrados de novo.
  5. No rascunho da rotina, a pendência "conferir materiais" some.
- **Correção:**
  - A tela manda o `id` de cada item.
  - O servidor copia os vínculos do item que já estava nesta fatura.
  - O item novo entra sem vínculo.
  - Um `id` de item de outra fatura não empresta nada.
- **Teste:** `decisoes-medicao-pg` › "caçada FA-1…". Falha no master, porque o vínculo vinha nulo.
- **Prints (QA, OS-1247 → Gerar medição → Editar → Salvar):** `prints/cacada-faturas/{antes,depois}-a-faturar-os-{1440,390}.png`.
  - Antes: a OS volta ao "A faturar" de dezembro.
  - Depois: ela não aparece.
  - O detalhe da fatura editada está em `{antes,depois}-fatura-editada-detalhe-{1440,390}.png`.

### FA-4. Fatura manual "Mensal fixo" do mesmo mês do contrato podia nascer duas vezes
- **Reproduzir:**
  1. Faça dois "Salvar" de faturas Mensal fixo do mesmo contrato e mês, ao mesmo tempo (duas abas). Também acontece com um salvar no mesmo instante da rotina.
  2. A conferência do mês já cobrado rodava fora da transação, sem trancar o contrato.
- **Correção:**
  - Dentro da transação, o contrato é trancado (`FOR UPDATE`) e o mês é conferido de novo, como no caminho automático.
  - Vale na criação e na edição.
- **Teste:** `qa49-qa50-medicao-contrato-pg` › "caçada FA-4…" (três ao mesmo tempo: uma 201 e duas 409). No master, eram três 201.

### FA-5. A fatura aceitava o contrato de outro cliente da mesma empresa
- **Reproduzir:**
  1. Mande `POST /api/medicoes` com o cliente A e o contrato do cliente B, tipo Mensal fixo.
  2. A fatura de A ocupa o mês do contrato de B, e esse mês some do "A faturar" de B.
  3. A tela zera o contrato ao trocar o cliente; o buraco é da API.
- **Correção:** o contrato precisa ser do cliente da fatura, na criação e na edição. Sem isso, a resposta é 400 "Contrato inválido: escolha um contrato deste cliente."
- **Teste:** `qa49-qa50-medicao-contrato-pg` › "caçada FA-5…". Falha no master (201).

### FA-6. Salvar a edição podia gravar por cima de uma fatura que outra aba acabara de enviar
- **Reproduzir:**
  1. Uma aba envia a fatura ao cliente e ela sai do rascunho.
  2. Ao mesmo tempo, outra aba salva a edição: a conferência do rascunho era feita antes e a gravação vinha sem condição.
  3. Os itens mudam depois do link enviado.
- **Correção:**
  - Dentro da transação, a fatura é conferida e trancada (`updateMany … status: RASCUNHO`).
  - Se a fatura já saiu do rascunho: 409 "Esta fatura já saiu do rascunho (outra aba). Atualize a página."
- **Teste:** coberto pelo código. A corrida depende do tempo entre as duas abas, e o caminho sem corrida continua coberto pelos testes de edição.

### FA-7. O "Faturar o mês" e o consolidado do contrato usavam o mês do relógio do servidor (UTC)
- **Reproduzir:**
  1. Conclua uma OS em 30/11 às 23h30 (Brasília). Em UTC, já é 1º/12.
  2. Em "Faturar o mês" de novembro, ela não aparece; em dezembro, aparece como do mês.
- **Correção:** os limites do mês são os de Brasília (`inicioDiaBR`) no "Faturar o mês" e no consolidado das OS do contrato.
- **Teste:** `faturar-mes-pr4-pg` › "caçada FA-7…". Falha no master: a OS não aparecia em novembro.

### FA-8. A busca da lista de faturas não achava pelo nome fantasia que a lista mostra
- **Reproduzir:**
  1. A lista mostra o nome fantasia do cliente.
  2. Pesquise por ele: "Nenhuma fatura encontrada".
- **Correção:** a busca cobre também o nome fantasia, na lista e em `GET /api/medicoes`.
- **Teste:** `cadastros-pontas2-regras` › "medições".
- **Prints (QA, busca "Cond. Bosque"):** `prints/cacada-faturas/{antes,depois}-busca-nome-fantasia-{1440,390}.png`.
  - Antes: "Nenhuma fatura encontrada".
  - Depois: a QA-CENT do Cond. Bosque dos Ipês.

### FA-9. `GET /api/medicoes?status=XYZ` dava erro 500
- **Reproduzir:** mande um status ou tipo que não existe. O Prisma recusa e a rota devolve 500.
- **Correção:** o status e o tipo só valem quando estão na lista conhecida; fora dela, o filtro é ignorado, como na tela.
- **Teste:** `qa49-qa50-medicao-contrato-pg` › "caçada FA-9…".

## Registrado, sem correção

- **Cancelar fatura com NFS-e autorizada:** o #1318 trata (pede a confirmação de que a nota foi cancelada na prefeitura).
- **Endereços livres na fatura:** `boletoUrl`, `nfUrl` e `pcAnexoUrl` aceitam qualquer texto. O link do boleto vai para o portal do cliente. Só usuário interno grava, e o React bloqueia `javascript:`. Recomendação: aceitar só http(s).
- **Reconsultar NFS-e com o módulo NFS-e desligado:** a consulta passa pela permissão de Medições. Leve.
- **Registrar NF, boleto ou pedido de compra em duas abas ao mesmo tempo:** a fatura confere o status antes e grava sem condição. A tela trava o botão. Leve.
- **Fechar o mês da folha em dobro ao mesmo tempo:** o segundo recebe erro 500 (registro único), sem dano ao dado.

## Sem defeito (conferido)

- **Permissão e módulo:** todas as rotas do escopo usam `exigirPermissao`, inclusive faturar o mês, faturamento de contratos, folha, despesas, competência e notas.
- **Empresa:** `empresaId` em todas as leituras e gravações da folha, das despesas, das NFS-e, das retenções, do histórico e da competência.
- **Duplo clique:**
  - emissão de NFS-e trancada na fatura;
  - aprovar despesa, aprovar e enviar fatura e excluir rascunho atômicos;
  - os formulários com o botão travado.
- **Totais:** competência, imprimir e exportar usam o mesmo cálculo, em centavos. Os indicadores do custo de pessoal batem com a tabela.
- **Filtros:** os da lista de faturas, das despesas, da competência e do histórico valem na lista e na exportação.
