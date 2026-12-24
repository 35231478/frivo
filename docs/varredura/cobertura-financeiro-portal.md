# Cobertura: Financeiro e Portal do cliente

Caçada a pontas soltas no Financeiro e no Portal do cliente (pedido do Edione, 18/12). Os prints do Conta Azul (CA) servem só de
referência: nenhum entra no repositório nem em PR.

O que conta como ponta solta:
- botão que não faz nada;
- cadastro sem editar ou excluir;
- filtro que não filtra;
- total que não bate com a soma das linhas;
- saldo que não fecha entre telas (painel, extrato, fluxo, DRE, relatórios);
- tela que quebra no celular;
- texto com cara de IA.

## Como foi feita

- **Base de QA local** `frivo_qa`: schema por `prisma db push`, empresa A pelo `scripts/vendas/seed-demo.ts` (Polar
  Climatização, dados fictícios) e empresa B "Gelo Sul" criada pelo mesmo código da tela de admin (`criarEmpresa`). Nada contra
  a produção.
- **Usuário de outra empresa:** cada tela foi aberta pelo administrador da Gelo Sul (empresa sem dados de partida, que lança os
  próprios registros) e pelo administrador da Polar (empresa com um mês de operação). A Gelo Sul nunca deve ver nada da Polar.
- **Portal:** dois acessos na Polar, no mesmo cliente: Administrador e Usuário de local (detalhes na seção do portal).
- **Build de produção** (`next build` + `next start`), telas em 1440x900 e 390x844 (Chromium com emulação de celular).
- **Robô** (script fora do repositório): carrega cada rota nas duas larguras, registra erro de página, console, HTTP ≥ 400,
  rolagem horizontal, emoji e frases de IA, tira o print e clica em até 30 controles por tela no desktop. Toda gravação
  (POST, PUT, PATCH, DELETE) é interceptada e não chega ao servidor. "Sem efeito" é o clique que não muda a tela, não abre nada,
  não navega, não baixa e não chama o servidor.
- **Totais:** cada total da tela foi refeito à mão sobre os registros do banco (SQL só de leitura).

**Legenda das células:**
- **ok**: testado e certo.
- **VF-nn / VP-nn**: achado (financeiro / portal), detalhado na seção de achados.
- **—**: a tela não tem essa ação (e o CA também não tem, ou não faz sentido).
- **D-nn**: falta a ação, mas incluir muda regra ou fluxo: está em Decisões.
- **pend.**: ainda não testado (a varredura segue até não sobrar nenhum).

**Gravidade:**
- **Alta:** dinheiro ou data errados, perda de dado, fluxo travado.
- **Média:** confunde ou pede contorno.
- **Baixa:** acabamento.

## Mapa

Colunas: Criar · Ver · Editar · Excluir ou cancelar · Buscar · Filtros e período · Ordenar · Lote · Exportar · Imprimir ou
PDF · "..." (menu da linha) · Permissão · 1440 · 390.

### Contas a receber e a pagar, extrato e competência

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Contas a receber | ok, VF-22 | ok | ok | ok | ok | ok (15 de 15), VF-01 | ok (7 colunas) | ok (10 ações) | ok (CSV) | ok | ok (10 itens) | ok (sem Contas a receber: bloqueia) | ok, VF-03 | ok |
| Informar recebimento | ok (total e parcial com juros) | — | — | — | — | — | — | ok | — | ok (recibo) | — | ok | ok | ok |
| Cards do receber | — | VF-02 | — | — | — | ok (5 cards) | — | — | — | — | — | — | ok | ok |
| Contas a pagar | ok, VF-22 | ok | ok | ok (Cancelar; o Excluir do CA é o Cancelar) | ok | ok (15 de 15), VF-01 | ok (6 colunas) | ok (9 ações) | ok (CSV) | ok | ok (7 itens) | ok (sem Fluxo de caixa: só ver), D-08 | ok | ok |
| Informar pagamento | ok (total e parcial) | — | — | — | — | — | — | ok | — | — | — | ok (some do menu sem Fluxo de caixa) | ok | ok |
| Encargos no pagamento parcial | — | — | VF-05 | — | — | — | — | — | — | — | — | — | — | — |
| Ações em lote, receber | — | — | ok | ok | — | — | — | ok (Recebido, Em aberto, Vencimento, Valor, Conta, Cancelar, Renegociar), VF-06 | — | — | — | ok (API pede Contas a receber) | ok | ok |
| Ações em lote, pagar | — | — | ok | ok | — | — | — | ok (Agendar gravado) | — | — | — | ok (API pede Fluxo de caixa) | ok | ok |
| Extrato | ok (Receita, Despesa, Transferência) | ok | ok (Editar lançamento e transferência; Clonar: VF-17) | ok (Excluir lançamento e transferência) | ok | ok (16 de 16) | ok | ok (6 ações: quitado, em aberto, agendado, data prevista, conta) | ok (CSV) | ok (página própria) | ok (4 itens) | ok (pede Fluxo de caixa; Nova só Despesa sem Contas a receber) | ok | ok |
| Transferências | ok | ok | ok | ok, VF-08 | ok (pelo extrato) | ok (filtro Tipo do extrato) | ok (pela data, como o extrato e o CA) | — | ok (CSV com as duas pontas) | ok (Imprimir do extrato) | ok (2 itens) | ok (pede Fluxo de caixa) | ok | ok |
| Visão de competência | ok (Receita, Despesa, Transferência) | ok | ok | ok | ok | ok (4 de 4) | ok (3 colunas) | ok (Excluir lançamentos) | ok (CSV) | ok (página própria) | ok (2 itens) | ok (pede Fluxo de caixa) | ok | ok |
| Juros e multa da baixa na DRE e na competência | — | VF-04 | — | — | — | — | — | — | — | — | — | — | — | — |
| Importar receitas e despesas por planilha | ok (11 e 9 linhas de teste) | ok (prévia), VF-27 | — | ok (Desfazer o lote; a que teve movimento fica) | — | — | — | ok | — | — | — | ok (pede Contas a receber / Fluxo de caixa) | ok | ok |
| Repetir lançamento (receber e pagar) | ok (mensal a partir de 31/01, com postergar) | ok | VF-26 | ok | — | — | — | — | — | — | — | ok | ok | ok |
| Histórico do financeiro | — | ok (conciliação, transferência, edição, exclusão) | — | — | ok | ok (período) | ok (data) | — | — | — | — | ok (pede Fluxo de caixa) | ok | ok |

Planilhas, conta à mão (Gelo Sul, 21/12):
- **Receitas:** 11 linhas, 4 gravadas. Recusadas: a repetida, 29/02/2027, 31/04/2027, ano com 2 dígitos, 3 casas decimais, conta inativa e CNPJ inválido. Caixa: 450 + 300 (a recebida) = 750. Importar de novo: as 11 recusadas ("Já lançada").
- **Desfazer:** saíram 3; a que recebeu 34,56 depois da importação ficou, com o motivo. Caixa voltou a 450.
- **Despesas:** "-154,00" entra como 154; código de referência repetido com outra descrição é barrado; pagamento futuro é barrado. Caixa: 450 − 200 = 250; desfazer volta a 450.
- **Repetição:** 31/01/2027 (domingo) vai para 01/02; fevereiro fecha em 28/02 (domingo), que vai para 01/03. Igual no receber e no pagar.

### Contas financeiras

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Contas financeiras | ok (caixinha com saldo inicial) | ok | ok | ok (com movimento: barrado, com "Inativar"), VF-07 | ok | ok (Ativas, Inativas) | ok (Banco, Nome), VF-21 | — | — | — | ok (Ver extrato, Importar, Padrão, Inativar) | D-08 (saldo sem Fluxo de caixa) | ok | ok |

### Faturar o mês e faturas (Polar)

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Faturar o mês | ok (Gerar faturas; o cliente desmarcado fica para depois) | ok | ok (marcar e desmarcar cliente e item) | — | — | ok (mês ±) | — | ok (todos os clientes de uma vez) | — | — | — | ok (pede Faturas) | ok | ok |
| Faturas | ok (Nova fatura manual) | ok | ok | ok (Excluir o rascunho; Cancelar a liberada) | ok | ok (status, tipo, nota, cliente, canceladas, período) | ok (VF-13; cliente: VF-16) | ok (VF-13) | ok (VF-13, CSV) | D-05 | ok (Mais ações no detalhe) | ok (pede Faturas; exportar pede Relatórios › Exportar) | ok | ok |
| Faturamento de contratos | — | ok ("falta gerar" e a fatura de cada contrato) | — | — | — | ok (mês) | — | — | — | — | — | ok (pede Faturas) | ok | ok |
| Categoria da fatura de contrato | — | VF-12 | — | — | — | — | — | — | — | — | — | — | — | — |

Conta à mão, janeiro de 2027:
- **A faturar:** 2.450 + 2.100 + 980 + 9.800 + 1.650 + 4.300 = 21.280.
- **Sem o Hotel Ipê Real:** 16.980. Gerou 5 faturas de 16.980.
- **Receber de janeiro:** 16.980 + 6.548,80 (o orçamento ORC-2410) = 23.528,80, igual ao DRE de janeiro.
- **Depois de cancelar a fatura 4:** a conta volta a "previsto" e o Faturar o mês mostra 4.300 + 1.650 = 5.950.

Todos conferem.

### Conciliação bancária (detalhe da conta financeira)

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Importar extrato (.OFX) | ok (5 linhas; o lançamento já baixado é achado sozinho) | ok | — | — | — | — | — | — | — | — | — | ok (sem Fluxo de caixa: bloqueia) | ok | ok |
| Conciliações pendentes | ok (Novo lançamento e Nova transferência a partir da linha do banco) | ok | — | ok (Arquivar, Restaurar, Desfazer conciliação) | ok | ok (Todos, Recebimentos, Pagamentos; mês) | ok (data e valor) | ok (Conciliar em lote) | — | — | ok (Ações da conta: 5 itens) | ok (sem Fluxo de caixa: bloqueia) | ok | ok |
| Configurar conciliação | ok (automação: a categoria vem sugerida na linha) | ok | ok (preferências gravam) | ok (Excluir automação, com confirmação) | — | — | — | — | — | — | — | ok (pede Fluxo de caixa) | ok | ok |

Cartão de crédito (21/12): a conta que paga a fatura de outra empresa é recusada ("Conta não encontrada."); despesa de
120 paga no cartão: "Cartões de crédito −120,00" e total 11.109,10 − 120 = 10.989,10; a fatura paga por transferência do BB
zera o cartão e mantém o total. Confere.

Conta à mão (BB, arquivo com +1.500, −860, −45,90, +250 e −12):
- **Pendente ao importar:** 832,10, a soma das linhas.
- **Depois de cada passo:** conciliar 1.500 e 860 → 192,10; criar a tarifa → 238 e saldo 10.455 − 45,90 = 10.409,10;
  arquivar o IOF → 250.
- **Transferência de 250 a partir do Caixa:** BB 10.659,10, Caixa 450 e total 11.109,10 (11.155 − 45,90).

Todos conferem.

### Categorias e centros de custo

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Categorias financeiras | ok (no grupo, com cor) | ok (árvore por grupo, receita e despesa) | ok | ok (sem uso: Excluir; usada: Inativar e Reativar) | ok | ok (Ativas, Inativas, Todas) | — (ordem do plano) | — | — | — | ok (ícones na linha) | ok (sem Configurações: só ver) | ok | ok |
| Centros de custo | ok | ok | ok | VF-10 | ok | ok (Ativos, Inativos, Todos) | ok (2 colunas) | ok (Exportar, Inativar, Reativar) | ok (pela seleção) | — | ok (ícones na linha) | ok (sem Configurações: só ver) | ok | ok |
| Filtro "Centro de custo" | — | — | — | — | — | ok no receber, pagar, extrato, competência, DRE e Visão de caixa | — | — | — | — | — | — | ok | ok |

Conta à mão com o centro "Obra Shopping Norte" ligado a uma conta a receber (3.200,50, recebidos 1.000 + 15 de juros) e a
uma a pagar (330, em aberto):
- **DRE:** 3.200,50 − 330 = 2.870,50. Confere.
- **Visão de caixa:** 1.015. Confere.

### Cadastros financeiros

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Fornecedores | ok | ok (a linha abre a leitura) | ok, VF-14 | ok (Inativar, com o aviso de uso), VF-10, D-09 | ok | ok (Ativos, Inativos, Todos) | ok (3 colunas) | ok (Exportar, Inativar, Reativar) | ok (pela seleção) | — | ok (ícones na linha) | ok (sem Fluxo de caixa: só ver) | VF-14 | ok |
| Despesas de campo | ok (o app do técnico; no escritório, Adicionar despesa na OS) | ok (Polar: cards 127,40 = 42 + 85,40) | — (o colaborador corrige pelo app; o escritório aprova, recusa e desaprova) | ok (Recusar com motivo, Desaprovar) | ok, VF-19 | ok | — (a mais nova primeiro) | ok (Marcar as sem alerta) | ok (CSV), VF-20 | — | ok (Detalhes, Cupom, Antecipar, Desaprovar) | ok | ok | ok |
| Custo de pessoal | — (vem dos colaboradores) | ok (vazio sem colaborador) | — | — | — | ok (mês) | — | — | — (não tem; a folha sai pelo Fechar mês) | — | — | ok (pede Custo de pessoal) | ok | ok |
| Modelos de encargos | ok | ok (4 modelos) | ok | D-09 (só Inativar) | ok | ok (Ativos, Inativos, Todos) | ok (3 colunas) | ok (Exportar, Inativar, Reativar) | ok (pela seleção) | — | ok (Editar, Inativar) | ok (pede Custo de pessoal) | ok | ok |

### Relatórios

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Hub de relatórios | — | ok (14 relatórios, todos abrem) | — | — | — | ok (seções e Favoritos; a estrela grava e volta depois de recarregar) | — | — | — | — | — | ok (cada relatório some ou bloqueia) | ok | ok |
| Relação de contas a receber/pagar | — | ok (abre a linha) | — | — | — | ok (A pagar ou a receber, Origem, Categoria, Centro, período por vencimento, competência ou baixa, mês) | — (agrupada por data, como o CA) | — | ok (CSV, XLS) | ok (PDF) | — | ok (só o lado permitido), D-08 | ok | ok |
| Análise de inadimplentes | — | ok (o cliente leva ao receber filtrado) | — | — | ok | — | — (do maior valor vencido) | — | ok (CSV), VF-11 | — | — | ok (pede Contas a receber) | ok | ok |
| Retenções na fonte | — | ok (vazio sem nota com retenção) | — | — | — | ok (ano, mês, situação da nota, cliente) | — | — | ok (XLSX), VF-11 | — | — | ok (pede Contas a receber) | ok | ok |
| DRE e Visão de caixa | — | ok | — | — | — | ok (ano, centro de custo) | — | — | ok (CSV), VF-11 | — | — | ok (pede Fluxo de caixa) | ok | ok |
| Análise por categorias | — | ok | — | — | — | ok | — | — | ok (CSV), VF-11 | — | — | ok (pede Fluxo de caixa) | ok | ok |

Conta à mão na Relação de contas, Gelo Sul, dezembro por vencimento:
- **Em aberto:** −1.400 + 2.200,50 + 1.000 − 330 = 1.470,50.
- **A vencer:** 1.000 − 330 = 670.
- **Vencido:** −1.400 + 2.200,50 = 800,50.
- **Baixado:** 1.500 − 860 − 1.000 + 1.015 = 655.

Com filtro:
- **Só o receber:** 3.200,50 em aberto e 2.515 baixado.
- **Só o centro "Obra Shopping Norte":** 1.870,50 em aberto.
- **Só a categoria "Adiantamento Salarial":** −330.

Todos conferem. Inadimplentes: 2.200,50 com 3 dias de atraso (venceu em 15/12). Confere.

### Saldos entre telas (Gelo Sul, 18/12, depois das gravações)

Conta feita à mão sobre os registros:
- **Bancos:** saldo inicial 10.000 + caixa 500, mais 2.515 recebidos (1.500 + 1.000 + 15 de juros), menos 1.860 pagos
  (860 + 1.000).
- **Em aberto:** 2.200,50 + 1.000 a receber e 1.400 + 330 a pagar.

| Número | Conta à mão | Painel | Extrato | Fluxo de caixa | Contas financeiras | DRE / competência |
|---|---|---|---|---|---|---|
| Saldo de hoje | 11.155,00 | — | 11.155,00 (saldo da linha) | 11.155,00 (18/12) | 11.155,00 | — |
| Recebido no mês | 2.515,00 | 2.515,00 | 2.515,00 | 2.515,00 | — | 5.700,50 por competência, VF-04 |
| Pago no mês | 1.860,00 | — | 1.860,00 | 1.860,00 | — | 3.575,40 por competência |
| A receber em aberto | 3.200,50 | 3.200,50 | 3.200,50 | — | — | — |
| A pagar em aberto | 1.730,00 | — | 1.730,00 | — | — | — |
| Resultado por competência | 5.700,50 − 3.575,40 = 2.125,10 | — | — | — | — | 2.125,10 nas duas |
| Saldo final previsto do mês | 11.155 + 1.000 − 330 = 11.825,00 | — | — | 11.825,00 | — | — |

A transferência de 200 entre as duas contas aparece no extrato (entrada e saída) e no fluxo e não muda nenhum total. A conta
vencida em aberto fica fora do saldo do extrato e do fluxo, como no CA (regra já decidida em `docs/fluxo-extrato`).

Polar (empresa com dados de partida), dezembro:
- **Painel:** a receber 14.850 = 9.220 em aberto + 5.630 a faturar; recebido 24.980; a pagar 11.700; saldo previsto 3.150.
- **Pagar:** 21.000 é a soma das 7 linhas.
- **Extrato:** total 13.200.
- **Fluxo:** saldo inicial 79.360, saldo de hoje 95.040, igual a contas financeiras e ao painel.
- **DRE:** dezembro 13.200, igual à competência; julho a novembro somam 79.360, igual ao saldo inicial do fluxo; 2026 fecha
  em 92.560.

Todos conferem.

### Renegociar, perda e parcelar contra os relatórios (21/12)

Gelo Sul e Polar, base local. Cada tela foi lida antes e depois da gravação, e tudo foi desfeito no fim.

| Gravação | O que mudou | Conferido |
|---|---|---|
| Renegociar CR-3 (1.000) com juros 100, multa 50 e desconto 20, em 2 parcelas de 565 | Abertos 3.200,50 → 2.200,50 em dez; 565 em jan e em fev | ok: a DRE e a competência de dez seguem com os 1.000 da original, sem contar duas vezes |
| Receber a parcela 1 (565) | Extrato, fluxo e relação "baixa" +565 | ok. Os 130 de juros, multa e desconto entram inteiros na categoria da conta; a DRE não os mostra (a mesma pergunta da D-03) |
| Desfazer a renegociação | Com dinheiro na parcela: "Já entrou dinheiro em CR-30/1"; depois do estorno, desfaz | ok: CR-3 volta a receber, saldos 11.109,10 |
| Marcar a perda de CR-2 (2.200,50) | Abertos, painel e inadimplência −2.200,50; "Valor da perda" 2.200,50 | DRE sem a perda: D-13 |
| "O cliente pagou" 500 da perda | Caixa +500; 1.700,50 voltam a vencido | D-13 |
| Parcelar CR-3 | Recusa soma 999,99, parcela zero ou negativa e 30/02 | Aceita vencimentos fora de ordem (a 1/2 vence depois da 2/2), no receber e no pagar. Nota, sem achado |
| Portal (Colégio): parcelar 450,50 em 2 e renegociar 300 com juros 30 | "Em aberto" 750,50 → 780,50 (225,25 + 330 + 225,25) | ok. Com a perda de uma parcela: 555,25, e a parcela some do portal |
| Transferência BB → Caixa de 100 | Saldos por conta mudam; total igual; fora da DRE e da visão de caixa | ok |
| Perfil sem Perdas (Ana) | "Marcar como perda" e "Renegociar" desabilitados, com o motivo | ok |
| Valor grande (12.345.678,90) em 390 | Cards, painel e listas | ok, sem rolagem lateral |

A conta nova da renegociação nasce sem data de competência. Todos os relatórios usam o vencimento no lugar, e a
competência não conta a renegociação, então nada muda nos números.

### Robô nas rotas do financeiro

42 rotas, 1440 e 390, como Gelo Sul e como Polar, sem cliques:
- nenhum erro de página;
- nenhum HTTP ≥ 400;
- nenhuma rolagem horizontal no celular;
- nenhum emoji nem frase de IA.

Exceção: VF-09.

### Relatório do robô de varredura (18/12), financeiro e portal

O relatório do robô (`docs/varredura/robo/relatorio.md`, PR #1055) foi o ponto de partida. Cada achado do financeiro e do
portal foi conferido à mão na base de QA:

| Achado do robô | Tela | Conferido à mão | Situação |
|---|---|---|---|
| Botão "Banco" e "Nome da conta" sem efeito | Contas financeiras e contas bancárias | ordena, mas só no título | VF-21, corrigido (#1104) |
| `POST /api/contas-pagar` aceita 29/02/2027 (ROBO-04) | API do pagar | grava 01/03/2027 | VF-22, corrigido (#1104) |
| "Mais filtros › Baixa" sem efeito | Detalhe da conta financeira | a caixa "Baixa" abre com as duas datas | ok (falso positivo) |
| Detalhe dos valores, Observações, Anexos, Categoria e centro de custo, Histórico sem efeito | Detalhe da despesa | os 6 abrem e fecham (`aria-expanded` muda) | ok (falso positivo) |
| `GET /api/contas-pagar/[id]/editar` responde 409 | Competência, "Editar lançamento" de despesa cancelada | o painel mostra "Conta cancelada não muda." A paga abre com categoria, competência e centro de custo | ok (regra da conta paga) |
| `GET /api/fiscal/municipio` responde 404 | Notas fiscais e Dados fiscais | a busca do código IBGE usa ViaCEP e BrasilAPI, que o robô bloqueia; a tela mostra o aviso e deixa digitar o código | ok (sem rede de fora) |
| Hidratação do React (#418) | 13 telas do financeiro e 2 do portal | não reproduziu | VF-09, observação |
| Fluxo contrato, Faturar o mês, fatura, NFS-e, boleto e baixa | ponta a ponta | ok no robô | ok |
| Fluxo conta a pagar, pagamento e extrato | ponta a ponta | ok no robô | ok |
| Portal: local e administrador não veem outro local nem outro cliente | 14 GET e 6 telas | ok no robô e na minha varredura | ok |
| Portal no Safari (WebKit, 390, toque), relatório do #1108 | 15 telas por perfil, administrador e local | nenhum achado; só no Safari, nada | ok |
| Rotas que o robô não abriu: editar a conta financeira, editar a despesa, recibo e editar a fatura | abertas direto, em 390 | abrem, sem rolagem lateral; a fatura já recebida volta ao detalhe, porque não se edita | ok |
| `GET /api/categorias-financeiras` só pede login | API | só os nomes do plano de contas; o seletor de categoria também aparece em contratos, compras e documentos do colaborador | ok (fica como está) |

### Exportar contra a tela (20/12, Polar)

O CSV do Exportar foi comparado com a quantidade da lista, com os mesmos filtros na URL. Foram 17 combinações:
- 10 no receber: padrão, todo o período, Recebido, Vencido + A vencer, cartão Vencido, pesquisa "Colégio", com
  cancelados, novembro, PIX e valor mínimo;
- 7 no pagar: padrão, todo o período, Pago, cartão Vencido, pesquisa "Posto", com cancelados e novembro.

As 17 bateram: 11 = 11, 57 = 57, 47 = 47, 3 = 3, 1 = 1, 14 = 14, 57 = 57, 9 = 9, 16 = 16, 48 = 48, 7 = 7, 28 = 28,
22 = 22, 0 = 0, 7 = 7, 28 = 28, 4 = 4.

### Isolamento entre empresas, pelo endereço direto (20/12)

Cada empresa chamou as rotas com os ids da outra (Gelo Sul contra a Polar e o contrário), fora das telas. Na gravação, o
corpo ia válido, para passar da validação e chegar à checagem da empresa. Depois, o banco foi comparado com o de antes
(hash das 13 tabelas do financeiro).

| O que | Chamadas | Resultado |
|---|---|---|
| Leitura: contas a receber e a pagar, recebimentos, pagamentos, anexos, medições, despesas de campo, categorias, contas financeiras, centros, fornecedores, transferências, linha do extrato | 41 | 404 ou lista vazia; nenhum dado da outra empresa |
| Gravação: editar, excluir, receber, pagar, estornar, perda, renegociação, pular, tornar recorrente, aprovar e recusar despesa, ação da medição, conciliar, transferência | 60 | 404 ou recusa; o banco não mudou |
| Telas com o id da outra empresa (conta financeira, despesa, medição) | 4 | "Página não encontrada" ou "Conta não encontrada." no painel |
| Portal: chamado, equipamento, foto, contrato, PMOC e comentário de outro cliente e, no local, do "Anexo QA" | 38 | 404; o administrador vê o "Anexo QA", o local não; o comentário não gravou |
| Perfis restritos da Gelo Sul pela API: Paulo (sem Contas a receber, Faturas, Perdas, Fiscal) e Ana (sem Fluxo de caixa, Perdas, Fiscal) | 42 | o que a tela esconde a API recusa (403); o que a tela mostra a API entrega |
| Sessão do Portal nas rotas do escritório, e o contrário | 13 | Portal vai para a entrada do escritório; escritório recebe 401 nas rotas do Portal |

Nas gravações, a conta, a categoria, o centro e o fornecedor do corpo passam por `lib/ref-empresa` (o id de outra empresa é
recusado). Nenhum achado.

### NFS-e, dados fiscais e configurações do financeiro (Polar)

Área da Reforma Tributária: foi só testada, sem correção. Revista de novo depois que o #1057 entrou; o #1109 (grupo
IBS/CBS na emissão) segue aberto em outra sessão. A emissão de NFS-e não foi feita, porque o emitente da base de QA não
tem certificado.

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Notas fiscais de serviço (central) | — (a nota sai da fatura) | ok ("Em aberto" 15.330,00 = as 4 faturas sem nota: 980 + 2.100 + 2.450 + 9.800) | — | — | ok | ok (mês, 5 cards) | — | — | — | — | — | ok | ok | ok |
| Dados fiscais (NFS-e) | — | ok (lista o que falta para o emissor) | ok (Salvar: 200) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Classificação do IBS/CBS (padrão da empresa) | — | ok (13 CSTs; o resumo conta os serviços com classificação própria) | ok (sem cClassTrib pede a classificação; CST, cClassTrib e cIndOp voltam depois de recarregar; outra empresa segue vazia) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Serviço › classificação do IBS/CBS | — | ok (mostra o padrão que vai na nota) | ok | — | — | — | — | — | — | — | — | ok | ok | ok |
| Faturar o mês (configuração) | — | ok | ok (dia de corte grava e volta depois de recarregar) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Despesas de campo e reembolso | — | ok | ok (Salvar: 200) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Portal do cliente (configuração) | ok (Novo tipo de problema: 201) | ok | ok (Salvar: 200; Editar o tipo) | D-09 (tipo de problema só Inativar) | — | ok (Ativos, Inativos, Todos) | — | — | — | — | ok (Editar, Inativar) | ok | ok | ok |
| Integrações bancárias | — | ok | — (boleto: só registrado) | — | — | — | — | — | — | — | — | ok | ok | ok |

### Portal do cliente (Polar, cliente Colégio Novo Horizonte)

Dois acessos no mesmo cliente:
- **Administrador:** todos os locais, com o financeiro.
- **Usuário de local:** só a Matriz.

Para testar o recorte por local, a base de QA ganhou o local "Anexo QA", com 3 equipamentos e 4 OS. Assim, a Matriz ficou com
10 equipamentos e 13 OS. Cada célula vale para os dois perfis, salvo quando a célula diz outra coisa. O portal não tem
equivalente no CA, então a referência é o próprio sistema.

| Tela | Criar | Ver | Editar | Excluir/cancelar | Buscar | Filtros e período | Ordenar | Lote | Exportar | Imprimir/PDF | "..." | Permissão | 1440 | 390 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Início | — | ok (administrador: "2 faturas em aberto", 750,50 = 300 + 450,50; local: sem o card de faturas) | — | — | — | ok (local) | — | — | — | — | — | ok | VP-02 | ok |
| Chamados | ok (Abrir chamado, nos dois perfis) | ok (detalhe e linha do tempo) | ok (Enviar resposta aparece na linha do tempo; Adicionar anexo) | D-10 | ok ("1263" acha 1) | ok (abas 2, 3, 12 e 17 no administrador, que somam 17; 2, 3, 8 e 13 no local; local "Anexo QA": 4) | — (o mais novo primeiro) | — | — | — | — | ok (o local vê só a Matriz) | ok | ok |
| Registrar reclamação | ok | — | — | — | — | — | — | — | — | — | — | ok | ok | ok |
| Equipamentos | — (cadastro da empresa) | ok (detalhe com histórico; o local vê só as OS do seu local) | — | — | ok ("auditório" 2, "AeroClima" 2, "PAT-146" 1, iguais ao banco) | ok (local "Anexo QA": 3; tipo "Piso-Teto": 2; agrupar por local) | — | — | — | — | — | ok (administrador 13, local 10) | ok | ok |
| Agenda | — | ok (4 próximas visitas) | — | — | — | ok (local) | — | — | — | — | — | ok | ok | ok |
| Documentos | — | ok | — | — | — | ok (mês do relatório) | — | — | — | ok (PDF do relatório mensal baixa) | — | ok | ok | ok |
| Faturas | — | ok (10 pagamentos = os 10 recebidos do banco, 21.500,00; "Em aberto" 750,50 = 300 + 450,50; "1 vencido") | — | — | — | — | — | — | — | — (boleto: só registrado) | — | ok (o local vê "Sem permissão") | VP-01 | ok |
| Orçamentos | — | ok (abre a proposta com Imprimir / PDF) | — | — | — | ok (local) | — | — | — | ok | — | ok (o local vê "Sem permissão") | ok | ok |
| Obras, Pedido de compra | — | ok (vazios, com a frase do que aparece ali) | — | — | — | — | — | — | — | — | — | ok | ok | ok |
| Pessoas | ok (Convidar; sem e-mail configurado, oferece o link pelo WhatsApp; o contador vai a 3 de 3) | ok | ok (Trocar locais) | ok (Inativar com confirmação na linha; a vaga volta: 2 de 3) | — | — | — | — | — | — | — | ok (só o administrador, com a autogestão ligada na ficha do cliente) | ok | ok |
| Minha conta | — | ok | ok (Cargo grava e volta depois de recarregar) | — | — | — | — | — | — | — | — | ok | ok | ok |
| Trocar a senha | — | — | ok (senha atual errada: "Senha atual incorreta.") | — | — | — | — | — | — | — | — | ok | ok | ok |
| Entrar, Esqueci a senha, Sair | — | ok | — | — | — | — | — | — | — | — | — | ok (depois de Sair, o painel volta para a entrada) | ok | ok |

Conta à mão no financeiro do portal: o Colégio tem 12 contas a receber.
- **10 recebidas:** 6 de 2.100 + 950 + 4.250 + 1.050 + 2.650 = 21.500. A lista "Pagamentos" mostra as mesmas 10.
- **2 previstas:** 2.100 do contrato, para janeiro, e 6.548,80 do orçamento aprovado. Não aparecem no portal, porque
  previsão não é cobrança. Está certo.
- **2 contas de QA em aberto,** uma vencida (300) e uma a vencer (450,50). Aparecem com "Em aberto: R$ 750,50 · 1 vencido",
  e o painel mostra o mesmo valor.

Robô do portal: 16 rotas, nos dois perfis, em 1440 e 390. Nenhum erro de página, nenhum HTTP ≥ 500 e nenhuma rolagem
horizontal. O endereço inexistente mostra "Página não encontrada".

## Achados

### VF-01: cards e "Totais do período" ignoram os filtros no receber e no pagar
- **Gravidade:** Média. **Situação:** Decisão D-01.
- **Problema:** a lista filtra, mas os cards e a linha "Totais do período" continuam somando o mês inteiro. Só o rodapé
  "Total do filtro" segue a lista. O extrato faz o contrário: os cards seguem busca e filtro.
- **Como reproduzir:**
  1. Gelo Sul › Contas a receber › Dezembro de 2026.
  2. Mais filtros › Cliente: Mercado Bom Preço.
  3. A lista mostra 2 contas (2.480,00), mas o card Total e os "Totais do período" seguem em 5.680,50.

### VF-02: os cards do receber não fecham com o Total quando há recebimento parcial
- **Gravidade:** Média. **Situação:** corrigido, pela recomendação da D-02 (`docs/financeiro/conferencia-numeros.md`).
- **Problema:** o card "Recebidos" soma só a conta recebida por inteiro. O que já entrou na parcial não aparece em card nenhum.
- **Como reproduzir:**
  1. Informar recebimento de 1.000 numa conta de 3.200,50.
  2. Os cards ficam assim: Vencidos 2.200,50 + A vencer 1.000 + Recebidos 1.500 = 4.700,50.
  3. O Total do período mostra 5.700,50. Os 1.000 recebidos na parcial ficam de fora dos cards.

### VF-03: selo "Parcial" invade a coluna Forma de recebimento
- **Gravidade:** Baixa. **Situação:** corrigido no PR #1091, aberto depois que o #1051 (número da parcela) entrou.
- **Problema:** em 1440, na conta com recebimento parcial e vencida, os selos "Vencido 3 dias" e "Parcial" não cabem nos 136 px
  da coluna e o "Parcial" fica por cima do "PIX".
- **Correção:** o selo desce de linha.
- **Conferido:** a borda direita do selo passou de 1224 px (a célula acaba em 1191) para 1108 px.
- **Print:** `prints/cobertura/receber-parcial-antes-1440.png` e `...-depois-1440.png`.

### VF-04: juros, multa e desconto da baixa ficam fora da DRE e da competência
- **Gravidade:** Média. **Situação:** corrigido, pela decisão de 22/12 sobre a D-03 (`docs/financeiro/conferencia-numeros.md`).
- **Problema:** o extrato, o fluxo e o painel contam o que entrou (1.015,00, com 15 de juros). A DRE e a competência mostram só
  a conta (3.200,50). O resultado do caixa e o da DRE diferem nos encargos, e a linha "Receitas financeiras" da DRE fica
  vazia.
- **Como reproduzir:**
  1. Informar recebimento de 1.000 com 15 de juros.
  2. Comparar o extrato (recebido 1.015) com a DRE de dezembro (receitas financeiras vazias).

### VF-05: o pagar não aceita juros ou multa em pagamento parcial; o receber aceita
- **Gravidade:** Baixa. **Situação:** Decisão D-04.
- **Como reproduzir:**
  1. Informar pagamento de 1.000 com multa de 20 numa conta de 2.400.
  2. Aparece "Juros e multa entram só no pagamento do saldo inteiro".
  3. No receber, 1.000 com 15 de juros passa.

### VF-06: lote do receber fala em "Pagas"
- **Gravidade:** Baixa. **Situação:** corrigido no PR 1.
- **Problema:** no lote do receber, "Alterar vencimento" dizia "Pagas e canceladas ficam como estão". O certo no receber é
  "Recebidas".

### VF-07: conta financeira inativa não tem Excluir
- **Gravidade:** Baixa. **Situação:** corrigido no PR 1.
- **Problema:** na aba Inativas, a linha só oferece editar, reativar e ver extrato. Para excluir uma conta sem uso, era preciso
  reativá-la antes.
- **Correção:** "Excluir" no "..." da inativa. A conta com lançamentos continua barrada pelo servidor, com a explicação e o
  "Inativar".

### VF-08: excluir transferência pergunta com o título "Confirmar"
- **Gravidade:** Baixa. **Situação:** corrigido no PR 1.
- **Correção:** o título passa a ser "Excluir transferência?", como o Excluir das outras telas.

### VF-09: erro de hidratação do React (#418) intermitente
- **Gravidade:** Baixa. **Situação:** observação, sem correção.
- **Problema:** o React avisa que o HTML do servidor não bateu com o do navegador e refaz a tela no navegador. A tela não
  quebra.
  - Na minha varredura, o erro apareceu duas vezes: em `/financeiro/medicoes` (redireciona para as faturas) e em
    `/financeiro/custo-pessoal/colaborador` (redireciona para Custo de pessoal).
  - No relatório do robô (18/12), apareceu em 35 telas. No financeiro: receber, pagar, nova receita, nova despesa, detalhe
    da despesa, extrato, competência, categorias, centros de custo, fornecedores, despesas de campo, faturamento de
    contratos e detalhe da conta financeira. No portal: Documentos (perfil local, 1440) e Financeiro (perfil local, 390).
- **Como reproduzir:** não reproduziu aqui, nas mesmas condições do robô:
  - servidor em UTC e navegador em Brasília, inclusive depois da meia-noite em UTC, com as datas diferentes;
  - as telas abertas direto;
  - a sequência do robô, que clica em cada botão, aperta Esc e reabre a rota.
- **Recomendação:** o robô guardar a mensagem completa do React (rodando em modo de desenvolvimento numa das telas). A
  mensagem diz qual elemento diferiu, e aí a correção fica pontual.

### VF-10: centro de custo sem Excluir, e o aviso de uso só conta o pagar
- **Gravidade:** Média. **Situação:** o aviso foi corrigido (#1110); o Excluir é a decisão D-09.
- **Problema:**
  - A linha do centro de custo só tem Editar e Inativar, e um centro criado por engano não sai da lista. No CA, o centro
    sem uso se exclui.
  - O aviso antes de inativar contava só as contas a pagar, mesmo com o centro usado em contas a receber, contratos e
    rateios.
- **Como reproduzir:** Financeiro › Centros de custo, num centro ligado só a uma conta a receber, clique em Inativar. O aviso
  diz "Não está em uso em nenhum registro".
- **Correção (#1110):** o aviso conta todos os usos:
  - contas a pagar e a receber, incluindo as linhas de rateio, com quantas estão em aberto;
  - contratos ativos;
  - repetições;
  - regras da conciliação;
  - fornecedores que têm o centro como padrão;
  - notas não lançadas.
- **Conferido:** na base de QA, o centro "Eventos QA", que está na CR-1, passou de "Não está em uso" para "Usado em 1 conta a
  receber".
- **Prints:** `prints/cobertura/centro-uso-antes-1440.png` e `...-depois-1440.png`.

### VF-11: cada relatório exporta num formato
- **Gravidade:** Baixa. **Situação:** Decisão D-05.
- **Problema:** o mesmo botão Exportar faz coisas diferentes em cada relatório:

  | Relatório | O que o Exportar oferece |
  |---|---|
  | Relação de contas | um menu: Imprimir (PDF), CSV e XLS |
  | Fluxo diário | CSV e PDF |
  | Fluxo mensal, DRE, Visão de caixa, inadimplentes e Análise por categorias | baixa um CSV direto, sem PDF |
  | Retenções | baixa um XLSX direto |

  Quem quer o DRE em PDF para o contador não tem como.
- **Reproduzir:** abra cada relatório do hub e clique em Exportar.

### VF-12: a fatura de contrato sai sem categoria quando a empresa não escolheu a padrão
- **Gravidade:** Média. **Situação:** Decisão D-06.
- **Problema:** sem a categoria padrão de "Contrato" (Categorias › Configurar categorias padrão) e sem categoria no
  contrato, a conta nasce só com o texto "Contrato". Na lista aparece "Contrato (sem cadastro)", e a dica fala em
  "categoria antiga", mas a conta é nova. No DRE ela cai em "Outras receitas". O Faturar o mês não avisa antes de gerar.
- **Reproduzir:** Polar, Faturar o mês de janeiro de 2027 › Gerar faturas › Contas a receber de janeiro.

### VF-13: lista de faturas sem ordenar, seleção, exportar e imprimir
- **Gravidade:** Baixa. **Situação:** ordenar, seleção e exportar corrigidos; imprimir fica com a D-05.
- **Problema:** as outras listas do financeiro ordenam pelo cabeçalho, selecionam linhas e exportam. Na de faturas, nada
  disso existia.
- **Reproduzir:** Financeiro › Faturas.
- **Correção:**
  - todas as colunas ordenam pelo cabeçalho; a coluna "Criada" fica escondida em "Colunas";
  - os checkboxes e "Selecionar todos os N que batem no filtro" usam o mesmo filtro da lista;
  - Exportar gera um CSV com: número, cliente, CPF/CNPJ, tipo, referência, situação (a mesma da lista: "Liberada",
    "A emitir"), valor, retenções, a receber e criação;
  - quem não tem "Relatórios › Exportar" não vê os checkboxes;
  - nenhuma ação em lote altera fatura: cancelar continua no detalhe, uma por vez.
- **Conferido (Polar):**
  - a soma das linhas exportadas bate com a lista: 980 + 2.100 = 3.080 nas duas selecionadas;
  - com a busca "vitta", "Selecionar todos" marca 1.
- **Prints:** `prints/cobertura/faturas-antes-1440.png` e `faturas-depois-1440.png` (390 também).

### VF-16: "Cliente" ordena pela razão social, e a lista mostra o nome fantasia
- **Gravidade:** Baixa. **Situação:** Decisão D-07.
- **Problema:** a lista mostra o nome fantasia, mas ordena pela razão social.
  - Na Polar, "Cliente" crescente mostra Edifício Atrium Office, Clínica Vitta, Colégio Novo Horizonte e Cond. Bosque
    dos Ipês, porque a razão social do primeiro é "Atrium Office Empreendimentos S.A.".
  - O mesmo acontece em orçamentos, OS e contratos.
- **Reproduzir:** Financeiro › Faturas › clicar em "Cliente".

### VF-14: fornecedor com CNPJ cortado e telefone sem máscara
- **Gravidade:** Baixa. **Situação:** corrigido; a lista no #1067 e o formulário no #1110.
- **Problema:** em 1440 a coluna CNPJ / CPF cortava o número ("11.222.333/000…") e o telefone saía só com os números
  ("62988887777"). No formulário de edição, CNPJ e telefone também aparecem sem máscara.
- **Reproduzir:** Financeiro › Fornecedores › Novo fornecedor com CNPJ e telefone › ver a lista.
- **Correção (lista):** a coluna do CNPJ tem 168 px, e o telefone com DDD sai como "(62) 98888-7777". O 0800 e o +55
  ficam como foram digitados.
- **Prints:** `prints/cobertura/fornecedores-antes-1440.png` e `fornecedores-depois-1440.png` (390 também).
- **Correção (formulário, #1110):** o CNPJ/CPF e o telefone gravados aparecem com a máscara. Prints:
  `prints/cobertura/fornecedor-form-antes-1440.png` e `...-depois-1440.png`.

### VF-15: conciliação mostra "— · Banco do Brasil" na despesa sem fornecedor
- **Gravidade:** Baixa. **Situação:** corrigido neste PR.
- **Problema:** no lançamento encontrado de uma despesa sem fornecedor, o traço da lista entrava como nome:
  "— · Banco do Brasil 1234-5".
- **Reproduzir:** importe um OFX com uma linha da despesa criada pela conciliação (sem fornecedor) e veja o par.
- **Correção:** sem fornecedor, o nome fica vazio e sai só a conta.
- **Prints:** `prints/cobertura/conciliacao-sem-fornecedor-antes.png` e `-depois.png`.

## Decisões

### D-01: cards e totais seguem os filtros? (VF-01)
- **Hoje:** no receber e no pagar, os cards são do mês, e a busca e o Mais filtros só mexem na lista e no rodapé. No extrato,
  os cards seguem tudo.
- **Recomendação:** os cards e os "Totais do período" seguem busca e filtros, como no extrato e no CA, e o rodapé "Total do
  filtro" sai.

### D-02: o que o card "Recebidos" soma? (VF-02): feita pela recomendação
- **Hoje:** soma o valor das contas recebidas por inteiro.
- **Recomendação:** somar o que foi recebido nas contas do período, a parcial também. Assim Vencidos + Vencem hoje + A vencer
  + Recebidos dá o Total, como no CA. O mesmo vale para o "Pagos" do pagar.

### D-03: juros, multa e desconto da baixa na DRE (VF-04): feita em 22/12, na categoria padrão de cada um
- **Recomendação:** lançar os encargos da baixa na DRE, na data da baixa:
  - juros e multa recebidos em "Receitas financeiras";
  - juros e multa pagos e desconto concedido em "Despesas financeiras";
  - desconto obtido em "Receitas financeiras".
- O CA faz assim, e o resultado da DRE passa a fechar com o caixa.

### D-04: encargos no pagamento parcial (VF-05)
- **Recomendação:** o pagar aceita juros e multa no parcial, como o receber já aceita, e o saldo em aberto segue pelo principal.

### D-05: um Exportar igual em todos os relatórios (VF-11)
- **Recomendação:** todos com o menu da Relação de contas: Imprimir (PDF), CSV e XLS. O DRE e a Visão de caixa em PDF são
  o que o contador pede.

### D-06: fatura de contrato sem categoria (VF-12)
- **Recomendação:** o Faturar o mês avisa no rodapé quando falta a categoria padrão de contrato, com o link para
  escolher, e a etiqueta da conta diz "Sem categoria" em vez de "(sem cadastro)". Não bloquear: o CA deixa salvar e
  pede a categoria depois.

### VF-17: a despesa criada pela conciliação fica sem competência, e o Clonar dela abre com o campo vazio
- **Gravidade:** Baixa. **Situação:** corrigido.
- **Problema:** em "Novo lançamento" da conciliação, a receita nasce com a competência na data do banco, mas a despesa
  nasce sem ela.
  - Os relatórios já usam o vencimento no lugar, então o valor não mudava.
  - Mas o Clonar dessa despesa abria a Nova despesa com a competência vazia e não salvava ("Informe a data de
    competência").
- **Reproduzir:** Contas financeiras › Banco do Brasil › linha do OFX › Novo lançamento (despesa) › no extrato,
  Clonar lançamento › Salvar.
- **Correção:**
  - a despesa da conciliação grava a competência na data do banco, como a receita;
  - o clone de uma conta sem competência já vem com o vencimento, o mesmo valor que os relatórios usam.
- **Prints:** `prints/cobertura/clonar-competencia-antes.png` e `-depois.png`.

### VF-18: o reembolso do colaborador aparece como fornecedor "(sem cadastro)"
- **Gravidade:** Baixa. **Situação:** corrigido.
- **Problema:** a conta de reembolso de despesa de campo mostrava "Rafael Moura (sem cadastro)".
  - A dica dizia "escolha o cadastro na edição", mas o favorecido é o colaborador, que está cadastrado.
- **Reproduzir:** Polar › Despesas de campo › Aprovar uma despesa do bolso › Contas a pagar de janeiro.
- **Correção:** com o colaborador ligado, sai só o nome, sem o aviso. A conciliação continua mostrando o nome.
- **Prints:** `prints/cobertura/reembolso-sem-cadastro-antes.png` e `-depois.png`.

### VF-19: a busca de despesas de campo só acha o número da OS
- **Gravidade:** Média (busca que não busca). **Situação:** corrigido.
- **Problema:** na Polar, com duas despesas do Rafael Moura, a busca "Rafael" e "Pedágio" voltava vazia; só "1180"
  achava.
- **Correção:**
  - a busca acha pelo número da OS ou do chamado, pelo colaborador, pela descrição e pela categoria ("Pedagio", sem
    acento, acha "Pedágio");
  - o campo diz "OS, colaborador ou descrição".
- **Conferido:** "Rafael" acha 2, "Pedagio" acha 1 e "1180" acha 1.
- **Print:** `prints/cobertura/despesas-campo-busca-depois.png`.

### VF-20: despesas de campo sem exportar
- **Gravidade:** Baixa. **Situação:** corrigido.
- **Problema:** a lista não tem Exportar. As outras listas do financeiro exportam.
- **Correção:**
  - o "..." do topo ganha "Exportar planilha", também para quem só vê o financeiro (antes o menu nem aparecia);
  - o arquivo leva o recorte da tela inteiro (situação, colaborador, busca, período, categoria, alerta), sem paginar;
  - a lista e o arquivo leem os filtros pela mesma função.
- **Conferido:** Polar, "Todas": o CSV traz as 2 linhas da tela, 42,00 + 85,40 = 127,40, o mesmo do card.
- **Print:** `prints/cobertura/despesas-campo-exportar-antes-1440.png` e `...-depois-1440.png`.

### VF-21: clicar no meio do cabeçalho não ordena
- **Gravidade:** Baixa. **Situação:** corrigido. **Origem:** robô.
- **Problema:** nas listas que ordenam pelo cabeçalho, só o título e a seta ordenavam. Em Contas financeiras, o título
  "Banco" ocupava 55 px de uma célula de 190 px. O clique no resto da célula não fazia nada. O robô achou isso em Contas
  financeiras, Contas bancárias, Estoque e PMOC.
- **Correção:** o botão de ordenar ocupa a célula inteira (o componente das tabelas e o cabeçalho das listas antigas).
  Nada muda na aparência.
- **Conferido:** em Contas financeiras, o botão passou a ocupar 174 de 190 px. Um clique a 3/4 da célula ordena:
  `aria-sort` vai para "ascending".
- **PR:** #1104 (sem print: a aparência não muda).

### VF-22: vencimento que não existe vira o dia seguinte
- **Gravidade:** Média. **Situação:** corrigido. **Origem:** robô (ROBO-04).
- **Problema:** a API aceitava a data e gravava outro dia, sem avisar.
  - O robô mandou `POST /api/contas-pagar` com vencimento 2027-02-29.
  - A conta foi gravada com vencimento 01/03/2027.
  - A tela usa o seletor de data e não deixa digitar o dia; o furo é de quem chama a API (importação, integração).
- **Como reproduzir:** na base de QA, a CP-6 foi gravada com vencimento 01/03/2027.
- **Correção:** a conta a pagar e a receber, ao criar e ao editar, recusam com "Data de vencimento inválida" (ou "Data de
  competência inválida"). O dia 29/02/2028, de ano bissexto, continua valendo. Datas fora do formato AAAA-MM-DD seguem como
  antes.
- **Conferido:** 2027-02-29 responde 400 com a mensagem no campo; 2028-02-29 responde 201 e grava 29/02/2028.
- **PR:** #1104.

### VF-23: filtro com valor desconhecido na URL derruba a tela e o Exportar
- **Gravidade:** Média. **Situação:** corrigido. **Origem:** robô de parâmetros (20/12).
- **Problema:** um link antigo ou digitado à mão com uma situação, forma, tipo ou prioridade que não existe abria
  "Algo deu errado"; o Exportar respondia 500. O valor ia cru para o banco.
- **Onde:** Contas a pagar (`status`, `forma`), Contas a receber (`forma`), Faturas (`status`, `tipo`), Orçamentos
  (`tipo`) e Ordens de serviço (`status`, `prioridade`, `origem`). São 9 telas e 7 exportações. O valor mínimo e o máximo
  que não são número (`valorMin=abc`) derrubavam também Contas a receber (tela e Exportar) e Contratos.
- **Como reproduzir:** `/financeiro/contas-pagar?status=NADA`.
- **Correção:** o valor desconhecido é ignorado e a lista abre sem esse filtro. Na OS, a origem desconhecida continua sem
  achar nada, que já era a regra.
- **Conferido:** 17 endereços × 14 parâmetros de enum com `=NADA` e × 30 parâmetros de número e data com valor inválido,
  nenhuma falha; os filtros válidos seguem iguais.
- **PR:** #1145.

### VF-24: a API grava fatura sem itens, que a tela não deixa
- **Gravidade:** Baixa. **Situação:** corrigido. **Origem:** corpos malformados nas rotas de gravação (20/12).
- **Problema:** a tela exige ao menos um serviço ou produto; a API não.
  - `POST /api/medicoes` sem itens gravava uma fatura de R$ 0,00 em rascunho.
  - `PUT /api/medicoes/[id]` com `itens: []` apagava todos os itens do rascunho.
- **Correção:** as duas rotas respondem 400, com a frase da tela no campo `itens`. A fatura com um item segue igual.
- **Conferido:** nas outras 20 rotas de gravação do financeiro, 11 corpos malformados (nulo, lista, texto, JSON quebrado,
  tipos trocados, valores enormes): nenhum erro 500. Duas rotas aceitam corpo vazio de propósito: o editar parcial da
  conta e a perda, cujo motivo é opcional também na tela.
- **PR:** #1150.

### VF-25: as parcelas somadas não fecham com o rateio do lançamento
- **Gravidade:** Baixa. **Situação:** corrigido. **Origem:** totais contra os
  registros, parcelado com rateio (21/12).
- **Problema:** cada parcela dividia o rateio sozinha e jogava a sobra de centavos na 1ª linha. Somadas, as parcelas
  davam outro valor por categoria e por centro. Exemplo: despesa de R$ 1.000,00 em 7x, rateio 333,33 / 333,33 / 333,34,
  gravava 333,42 / 333,29 / 333,29. No receber, o mesmo caso dá o mesmo resultado.
- **Correção:** a sobra de cada parcela vai para a linha mais atrás da proporção, e a diferença passa de uma parcela
  para a próxima. Cada parcela fecha com o valor dela, e a soma das parcelas fecha com o rateio, por categoria e por
  centro.
- **Receber:** a mesma troca, em `lib/financeiro/parcelas-server.ts`, depois dos PRs da Conciliação (#1179 e #1182).
  O reajuste das parcelas (retenções, valor da medição) segue redistribuindo cada parcela pelas linhas dela.
- **PR:** #1184 (pagar) e #1195 (receber).

### VF-26: despesa recorrente, o dia novo nas próximas ignora o "fim de semana" da série
- **Gravidade:** Baixa. **Situação:** corrigido. **Origem:** cliques, "esta e as próximas" na despesa recorrente (21/12).
- **Problema:** trocar o vencimento com "esta e as próximas" gravava o dia novo nas próximas sempre como "manter".
  Série mensal com "postergar", 3/6 editada para 27/03/2027: a 6/6 ficou em 27/06/2027, domingo.
- **Correção:** as próximas usam o ajuste da própria série (o mesmo das ocorrências geradas depois). O dia é lido da
  data civil gravada, sem o fuso do servidor. A data digitada na conta editada fica como foi digitada.
- **Receber:** "esta e as próximas" não leva as datas às próximas, por regra escrita na rota. Sem mudança.
- **PR:** #1199.

### VF-27: a prévia da importação diz "1 serão criados"
- **Gravidade:** Baixa (texto). **Situação:** corrigido. **Origem:** importar receitas por planilha, 1440 e 390 (21/12).
- **Problema:** o contador da prévia não concordava com a planilha nem com o número; o resumo do fim já dizia "1 criada".
- **Correção:** "1 será criada", "4 serão criadas" (receitas, despesas); "4 serão criados" nos cadastros masculinos.
- **PR:** #1200.

### VF-28: data da baixa que não existe vira outro dia
- **Gravidade:** Média (data errada no caixa). **Situação:** corrigido. **Origem:** API do recebimento e do pagamento (21/12).
- **Problema:** "2026-02-30" no recebimento, no pagamento, em "O cliente pagou", na previsão e nos lotes virava 02/03/2026
  calado. No pagamento do pagar, texto na data ("abc", "21/12/2026") dava erro 500. A tela não deixa digitar o dia
  errado; a brecha era a API.
- **Correção:** a API recusa com 400 e a mensagem no campo; nada é gravado. É a regra do VF-22 levada à baixa.
- **PR:** #1202.

### VF-29: buscar "%" traz todas as contas
- **Gravidade:** Baixa. **Situação:** corrigido. **Origem:** busca do receber, do pagar e das medições (21/12).
- **Problema:** o Prisma não escapa "%" e "_" no LIKE. "%" trazia as 3 contas do mês; "50%" achava "500". O extrato e a
  competência acertavam (a busca deles é no código).
- **Correção:** o texto é procurado como está. As buscas de OS, clientes, orçamentos, contratos e compras têm o mesmo
  curinga e ficam fora desta frente.
- **PR:** #1203.

### VF-30: valor abaixo de um centavo vira conta de R$ 0,00

- Pela API, 0,004 passava no "maior que zero" e o banco gravava R$ 0,00. Afetava:
  - criar conta a pagar e a receber;
  - o pagamento do pagar;
  - editar o valor;
  - alterar valor em lote;
  - o valor da nota na retenção avulsa.
- A conta ficava em aberto e não fechava. O recebimento e a transferência já recusavam.
- Correção: PR #1211 (o valor precisa chegar a um centavo). A tela não muda, porque a máscara já limita a duas casas.
- No mesmo teste, baixas e estornos simultâneos na mesma conta: só um passa e o saldo fica certo.

### VF-31: encerrar a despesa recorrente apaga a observação das contas futuras

- Ao cancelar com "Esta e as próximas" (ou pular uma ocorrência), o texto fixo ia por cima da observação da conta, e o
  motivo do cancelamento ficava vazio.
- Correção: PR #1214. A observação fica, e o texto do sistema vem na linha de baixo. O campo do motivo continua só
  com o que a pessoa digitou (D12).
- As contas canceladas antes da correção continuam com o texto fixo.
- Visto no mesmo teste e deixado como está (é regra, coberta pelo teste da recorrência): retomar uma despesa
  recorrente pausada não reabre as contas que a pausa cancelou. Pausar e retomar só existem na API.

### VF-32: régua de cobrança trava ao salvar com um modelo de WhatsApp que sumiu

- Com o WhatsApp da régua desligado, um modelo excluído ou inativo impedia salvar até os dias do e-mail.
- Correção: PR #1247. Desligado, o modelo que sumiu vira "Não mandar" ao salvar. Ligado, segue recusado.

### VF-33: fatura do cartão não troca de mês nem atualiza depois de pagar

- Na conta do cartão, aba Faturas, as setas, o histórico e o "Pagar fatura" mudavam a URL, mas a tela ficava
  na fatura anterior, sem erro no console.
- Causa: o Next 15.5 não termina a navegação quando um componente de cliente recebe como filho uma marcação de
  servidor grande. A aba agora é um componente de cliente que recebe os dados.
- Correção: PR #1282.
- Outras telas que passam muita marcação de servidor para dentro de um componente de cliente podem ter o mesmo
  travamento. Nas navegações testadas entre telas grandes (competência, contas a receber, extrato), não houve.

### VF-34: convite do Contador por WhatsApp sem telefone dá "número inválido"

- Sem telefone, o link ia para `wa.me/55`. Agora abre o WhatsApp para a pessoa escolher o contato.
- Correção: PR #1288.

### VF-35: chave da verificação em duas etapas quebra no meio de um grupo no celular

- Em 390, a chave para digitar no aplicativo quebrava dentro de um grupo de 4 letras. Agora quebra entre grupos.
- Correção: PR #1298.

### Varrido sem defeito (régua, inadimplentes, cartão, Contador, duas etapas, notas recebidas, relatórios novos)

- Contador:
  - convite, limite de 2, revogar e reenviar;
  - permissões e isolamento pela API;
  - aceite pelo link e navegação só de leitura em 25 telas, em 1440 e 390.
- Duas etapas:
  - ativação e login com código e com código de recuperação;
  - código repetido recusado e bloqueio depois de 5 erros;
  - zerar pelo administrador e perfil que exige.
- Notas recebidas:
  - gerar a conta a pagar, que usa o valor líquido;
  - vincular e desfazer, em 1440 e 390;
  - nota cancelada, "Parece com", download do XML;
  - isolamento entre empresas e 403 sem permissão.
  - O rótulo "Importada automaticamente" aparece também quando a pessoa gerou a conta pelo botão. É o nome do
    Conta Azul e ficou como está.
- Análise de pagamentos e recebimentos:
  - recebimentos (2.515,00) e pagamentos (2.335,90) de dezembro conferidos com o banco;
  - filtro por conta, troca de mês e exportar.
- DRE por centro de custo: o total (184,40) fecha com a DRE do mês.
- Margem por OS: o clique na linha filtra o mês a mês, "Limpar" volta e o link abre a OS.
- Só registrados:
  - na margem vazia, o card mostra "Receita 0,00" e os outros, "–";
  - na análise, em 390, o nome da conta quebra em várias linhas na tabela Por conta;
  - as mensagens da API de duas etapas em inglês ("Required");
  - API sem sessão responde HTML 200.

### VP-01: "Boletos em aberto" lista conta sem boleto
- **Gravidade:** Baixa. **Situação:** só registrado (área de boleto).
- **Problema:** em Faturas, a seção se chama "Boletos em aberto", mas lista toda conta em aberto. A conta sem boleto aparece
  com "Boleto indisponível · fale com a empresa". No Início, o mesmo grupo se chama "faturas em aberto".
- **Recomendação:** chamar a seção de "Em aberto" quando a mexida na área de boleto for liberada.

### VP-02: "Vencimento" ao lado de "1 vencida" parece a data de todas
- **Gravidade:** Baixa. **Situação:** corrigido.
- **Problema:** no Início do administrador, o card "2 faturas em aberto" mostrava "1 vencida" e "Vencimento 05/01/2027". A
  vencida era de 10/12; 05/01 é a próxima.
- **Correção:** com mais de uma fatura, o texto passa a ser "Próximo vencimento". Com uma só, continua "Vencimento".
- **PR:** #1088. **Print:** `prints/cobertura/portal-inicio-vencimento-antes-1440.png` e `...-depois-1440.png`.

### D-07: ordenar pelo nome que aparece na lista (VF-16)
- **Hoje:** as listas ordenam o cliente pela razão social e mostram o nome fantasia.
- **Recomendação:** ordenar pelo nome que aparece (o fantasia, ou a razão social quando não há fantasia), como o CA.
  - Precisa de uma coluna calculada no banco (SQL aditivo) ou de ordenar na página.
  - Por isso fica para decidir junto, em todas as listas de uma vez.

### D-08: o que cada perfil vê do financeiro (coluna "Permissão")
- **Como foi testado:** dois usuários da Gelo Sul na base de QA.
  - "Ana Restrita QA", com o perfil Administrativo: ver o financeiro, Faturas e Contas a receber; sem Fluxo de caixa e
    sem Relatórios.
  - "Paulo Pagar QA", com um perfil só do pagar: ver o financeiro, Fluxo de caixa e Relatórios; sem Faturas e sem
    Contas a receber.
  - As 42 rotas do financeiro foram abertas com os dois.
- **O que está certo:**
  - cada tela bloqueia ou abre conforme o perfil;
  - os menus mostram só o que a pessoa pode fazer (o "..." do pagar, o Nova do extrato);
  - a API recusa a gravação sem a permissão.
- **O que não é uniforme hoje:**
  1. O Exportar do receber e do pagar não pede "Relatórios › Exportar". As outras listas (clientes, orçamentos e agora
     faturas) pedem.
  2. O painel mostra os números do receber (A receber, Recebido, Vencido a receber) para quem não tem Contas a receber:
     só o link sai (auditoria de 05/12, N4).
  3. Contas financeiras mostra o saldo de cada conta para quem não tem Fluxo de caixa, mas o extrato dessa mesma conta
     fica bloqueado.
- **Recomendação:** quem não pode abrir a tela também não vê os números dela, como no CA, onde o perfil esconde o
  módulo inteiro.
  - Os cards do receber no painel e o saldo das contas pedem a mesma permissão da lista.
  - O Exportar do financeiro passa a pedir "Relatórios › Exportar", como o resto do sistema.
  - Isso muda o que perfis já em uso enxergam, então fica para decidir, e não entra como correção.

### D-09: excluir cadastro sem uso (VF-10)
- **Hoje:** fornecedores, centros de custo e modelos de encargos só têm Inativar, mesmo sem nenhum uso. Só dois
  cadastros do sistema excluem.
- **Recomendação:** como no CA, Excluir quando não há uso e Inativar quando há. A contagem de uso é a mesma do aviso de
  Inativar, que o #1110 deixou completa para o centro de custo.
- **Bloqueio:** o #1057 já entrou, então `lib/cadastros/registro.ts` está livre. Falta só a decisão.

### D-10: o cliente cancelar o chamado que abriu (portal)
- **Hoje:** o chamado aberto pelo portal só pode ser cancelado pela empresa. O cliente que abriu por engano escreve
  na linha do tempo.
- **Recomendação:** "Cancelar chamado" no detalhe enquanto o chamado não tem visita agendada, com o motivo indo para a
  linha do tempo. Depois de agendado, só pela empresa.
  - Muda o fluxo de atendimento (quem pode encerrar), por isso fica para decidir.

### D-11: DRE e Análise por categorias pelas linhas do rateio
- **Hoje:** a conta com rateio entra na DRE inteira na categoria da maior linha. Essa diferença foi aceita em
  `docs/financeiro/relatorios.md`. A proposta do receber dizia que os relatórios por categoria somariam pelas linhas,
  e isso ficou para depois.
- **Exemplo (base de QA):** receita de R$ 1.000,00 com Receita de Produtos 333,33, Receitas de Serviços 333,33 e
  Rendimentos de Aplicações 333,34. A DRE põe os R$ 1.000,00 em Receitas financeiras, e a Receita bruta fica vazia.
- **Recomendação:** a DRE, a Visão de caixa e a Análise por categorias somam pelas linhas do rateio (e o filtro de
  centro de custo, pelos centros das linhas).
  - Muda o resultado dos relatórios de quem já usa rateio, por isso fica para decidir.

### D-12: a busca das listas acha pelo valor?
- **Hoje:** "Pesquisar no período" do receber, do pagar, do extrato e da competência procura no número, na descrição, no
  cliente ou fornecedor e no código de referência. Digitar "1.500,00" ou "1500" não acha nada. Só as conciliações
  pendentes acham pelo valor.
- **Recomendação:** as quatro listas acham também pelo valor exato ("1.500,00", "1500", "1500,00"), como a conciliação.
  - É comportamento novo na busca, por isso fica para decidir.

### D-13: a perda aparece na DRE? E a recuperação parcial?
- **Hoje:** marcar a perda tira o saldo dos abertos, do painel, da inadimplência e do portal do cliente, e a relação de
  contas mostra o valor na coluna "Valor da perda". Mas a DRE continua com a receita inteira e não mostra a perda.
  - Exemplo: CR-2 de 3.200,50, com 1.000 recebidos; a perda de 2.200,50 não aparece em nenhuma linha da DRE.
- **Recuperação parcial:** em "O cliente pagou" com 500 dos 2.200,50 perdidos, a conta volta inteira para "em aberto"
  (1.700,50 a receber, vencida) e sai da perda.
- **Recomendação:**
  - A perda entra na DRE como despesa, numa linha própria de perdas com recebíveis.
  - Na recuperação parcial, o que não foi pago continua como perda.
  - As duas mudam regra de negócio, por isso ficam para decidir.

### D-14: a baixa aceita data futura?
- **Hoje:** a importação recusa o pagamento ou recebimento com data futura, como o Conta Azul ("baixa em data futura"). A
  tela "Informar pagamento" e "Informar recebimento" e a API aceitam: um pagamento de 01/06/2027 entra no extrato e no
  saldo desse dia.
- **Recomendação:** recusar a data futura também na tela e na API, com a mesma mensagem da importação. O que ainda vai
  ser pago fica como "agendado" ou com a data prevista.

### D-15: inativar conta financeira com saldo
- **Hoje:** inativar não confere o saldo. A "Reserva QA" (Gelo Sul) ficou inativa com 100,00 de saldo inicial, e esses
  100 saem do "Saldo de todas as contas", do painel, do fluxo e do extrato, sem aviso.
- **Recomendação:** ao inativar, mostrar o saldo na confirmação e pedir uma transferência antes quando ele não for zero.
  Muda o que o usuário pode fazer, por isso fica para decidir.

## Fora desta frente

- Boleto (Inter em produção): só registrado, sem correção.
- `components/layout/header.tsx`: não mexido.
- Número da parcela, Reforma Tributária (NFS-e e dados fiscais), segurança e Frivo IA no topo: outras sessões; ficam por
  último e só depois de conferir os PRs abertos.
