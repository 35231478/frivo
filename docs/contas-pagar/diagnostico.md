# Contas a pagar: diagnóstico

Fase 1, só documento. Contas a pagar do Frivo, tela por tela e ação por ação, contra o que o Conta Azul faz.
Regra desta fase (Edione, 09/12): seguir o Conta Azul de perto, com a mesma ordem, os mesmos campos, o mesmo
caminho e as mesmas opções, mas com a identidade do Frivo. As melhorias próprias ficam para depois do
financeiro concluído. A coluna "Falta" diz o que o Frivo precisa para ficar igual; o como está em
`proposta.md`.

Prints com a empresa de demonstração (dados fictícios, `scripts/vendas/seed-demo.ts`), banco local, master
`bda6c938`. Nenhum print do Conta Azul entra aqui. Do Conta Azul ficou de fora tudo o que é do banco dele
(pagar pela conta digital deles, a conta digital como conta de pagamento, o ícone do pagamento feito por lá).

Legenda da última coluna: **Tela** = só tela; **Banco** = precisa de coluna ou tabela nova (sempre aditiva);
**Já tem** = o Frivo já resolve; **Comum** = a peça é a mesma do Contas a receber (`docs/contas-receber/`) e
entra uma vez só; **Fora** = não entra (motivo ao lado).

## O achado que muda o resto: contas a pagar não sabe de onde sai o dinheiro

No Conta Azul, toda despesa tem a **conta de pagamento** (a conta bancária de onde o dinheiro sai), com a
conta padrão já escolhida. Ela aparece no formulário, no filtro "Conta" da barra e em "Alterar conta" no lote.

No Frivo, o contas a pagar **não tem ligação nenhuma com Contas bancárias**:

- a conta a pagar tem só `banco`, um texto livre chamado "Banco do fornecedor" (o banco de quem recebe, não o
  de quem paga);
- o pagamento tem `banco`, texto livre, "Banco utilizado";
- o lote "Dar como pago" pede "Banco / conta", texto livre.

O Contas a receber já tem a conta bancária do cadastro, na conta e em cada recebimento, com a conta padrão
(#636). O contas a pagar precisa do mesmo, nos dois lugares. É a primeira coisa do mapa do banco
(`proposta.md`, seção 6) e destrava três itens do Conta Azul: o campo, o filtro e a ação em lote.

## 1. A lista

| 1366 | 390 |
|---|---|
| ![Lista](prints/antes-lista-1366.png) | <img width="240" src="prints/antes-lista-390.png"> |

| O que o Conta Azul faz | Frivo hoje | Falta | |
|---|---|---|---|
| Botões do topo: **Nova despesa ▾**, Relatórios ▾, Importar ▾, Exportar, Imprimir | Exportar, "Lançar a partir de NF", "Nova conta" | Os botões e a ordem (Partes 1 e 4) | Tela |
| Período "Vencimento" com setas | `BarraPeriodo`, igual | Nada | Já tem |
| Busca no período | Busca no fornecedor, na descrição e no número | Entrar o código de referência | Tela |
| **Conta** na barra ("Selecionar todas") | Não existe: o contas a pagar não tem conta bancária | Conta de pagamento (achado acima) | Banco |
| Mais filtros | Status, Fornecedor, Categoria, Centro de custo, Origem, Mostrar cancelados | Ver seção 2 | Tela |
| Cards Vencidos, Vencem hoje, A vencer, Pagos, Total do período (R$), que filtram | Os mesmos 5, clicáveis, cada um com um ícone de cor diferente | Faixa única, sem ícones (Parte 5) | Comum |
| "N registro(s) selecionado(s)" e **Ações em lote ▾** em cima da tabela | Barra flutuante no rodapé: "N contas · falta R$ …" | A barra em cima da tabela | Comum |
| Coluna Vencimento | Vencimento | Nada | Já tem |
| Coluna **Pagamento**, com ⓘ: a data do pagamento; nas em aberto, a data prevista (que nasce igual ao vencimento) | Não existe. A data do pagamento só aparece no detalhe | Coluna Pagamento, com a previsão | Banco (previsão) |
| **Resumo do lançamento**: em cima "5/13 - descrição", com o ícone de repetição quando a conta se repete; embaixo a etiqueta da categoria, uma segunda etiqueta curta (aparenta ser o centro de custo) e o fornecedor | Colunas separadas: Nº/Doc, Fornecedor, Descrição (com a origem NF/Pedido e a marca "recorrente"), Categoria. Nenhum "N/M" | A coluna "Resumo do lançamento", com o número no conjunto na frente | Comum |
| "3/3 - Compra de produto (NFe …)": a parcela da nota de compra com o número no conjunto | A conta da duplicata grava "NF 123/1 — parcela 2/3" na descrição, sem coluna própria | Número da parcela em coluna (Parte 1) | Banco |
| **Total (R$)** e **A pagar (R$)** | Valor (R$), com "falta R$ …" embaixo quando pago em parte | A coluna "A pagar" | Tela |
| Situação: Pago, Em aberto (e as do Conta Azul) | Situação com a paleta de status | Agendado (seção 4) | Banco |
| Vencida: barra vermelha fina à esquerda da linha | A linha inteira em fundo vermelho claro | Decisão de padrão visual (pergunta 3) | Tela |
| Escolher colunas | "Colunas" | Nada | Já tem |
| (não tem) | Painel "Totais do período" no rodapé e o "Total do filtro" | Fica, sem crescer | O Frivo a mais |

## 2. Mais filtros

| 1366 | 390 |
|---|---|
| ![Mais filtros](prints/antes-mais-filtros-1366.png) | <img width="240" src="prints/antes-mais-filtros-390.png"> |

| O que o Conta Azul filtra | Frivo hoje | |
|---|---|---|
| Fornecedor | Fornecedor | Já tem |
| Categoria | Categoria (mistura receita e despesa) | Comum: o plano de categorias separa os dois lados |
| Centro de custo | Centro de custo | Já tem |
| Data do lançamento (quando foi criada) | Não existe | Tela: o período ganha "por criação" |
| Forma de pagamento | Não existe na lista (existe na conta) | Tela |
| Origem do lançamento | Origem: Manual, Recorrente, Pedido de compra, Nota de compra | Já tem. Faltam as origens que o Frivo já grava e o filtro não conhece: despesa de campo (reembolso), despesa de veículo, fechamento de comissão |
| Previsão de pagamento | Não existe | Banco (previsão) |
| A lista do Conta Azul rola: há mais filtros abaixo | | Print pendente (`perguntas.md`) |
| (não tem) | Status e Mostrar cancelados | O Frivo a mais: ficam, depois dos do Conta Azul |

## 3. Nova despesa

| Vazia | Repetir ligado |
|---|---|
| ![](prints/antes-nova-1366.png) | ![](prints/antes-nova-repetir-1366.png) |
| <img width="200" src="prints/antes-nova-390.png"> | <img width="200" src="prints/antes-nova-repetir-390.png"> |

Peças: `app/(dashboard)/financeiro/contas-pagar/nova/page.tsx`, `components/financeiro/conta-pagar-form.tsx`,
`components/financeiro/campos-recorrencia.tsx`, `lib/financeiro/conta-pagar-recorrencia.ts`,
`app/api/contas-pagar/route.ts`.

### 3.1 O botão

O Conta Azul abre o botão com duas escolhas: **preencher com a ajuda da IA** e **preencher manualmente**. O
Frivo tem "Nova conta" (manual) e, ao lado, "Lançar a partir de NF", que leva para a importação do XML em
Estoque. O que a opção de IA do Conta Azul faz não aparece nos prints (pergunta 2).

### 3.2 Campo por campo

O formulário do Conta Azul é **o mesmo da Nova receita**, com três trocas: Fornecedor no lugar de Cliente,
Conta de pagamento no lugar de Conta de recebimento, e sem o "Informar NSU?". Os campos abaixo estão na ordem
de lá.

| O que o Conta Azul pede | Frivo hoje | Falta | |
|---|---|---|---|
| Tela cheia, blocos "Informações do lançamento" e "Condição de pagamento" | Coluna estreita (`max-w-3xl`), blocos "Fornecedor", "Pagamento" e "Repetir" | O formulário comum | Comum |
| **Fornecedor**, opcional | Obrigatório (a rota recusa sem). Com Repetir ligado, vira "Favorecido": fornecedor ou colaborador | Pergunta 4 | Tela |
| **Data de competência**, obrigatória, padrão hoje | Não existe. `ref_ano`/`ref_mes` existem só nas contas que vêm de uma repetição | Campo obrigatório | Banco |
| Descrição, obrigatória | Descrição, obrigatória | Nada | Já tem |
| Valor com R$ e máscara | Campo numérico cru com as setinhas do navegador; "Valor total" | O campo de dinheiro da casa | Comum |
| Habilitar rateio | Não existe | Rateio por categoria e centro de custo | Comum + Banco |
| **Categoria**, obrigatória, só de despesa | Opcional. A lista mistura receita e despesa, sem grupos | Obrigatória aqui; plano de despesa com grupos | Comum + Banco |
| Centro de custo | Centro de custo | Sobe para junto da categoria | Tela |
| Código de referência | Não existe | Campo opcional | Banco |
| **Repetir lançamento?** (chave acima de "Condição de pagamento") | "Repetir esta conta", no fim, depois da observação | Sobe para o lugar do Conta Azul | Comum |
| **Parcelamento**: À vista, 2x, 3x… | Não existe. A conta a pagar é sempre uma só; parcela só nasce da duplicata da nota | Parcelamento, com o número da parcela | Comum + Banco |
| **Vencimento**, obrigatório, padrão hoje | Opcional | Obrigatório, com padrão | Tela |
| Forma de pagamento | Forma de pagamento | Nada | Já tem |
| **Conta de pagamento**, já com a padrão | Não existe | O achado do topo | Banco |
| Observações e Anexo, em abas | "Observação". Sem anexo | Abas Observações e Anexo | Comum + Banco |
| Rodapé fixo: Voltar e **Salvar ▾** | "Cancelar" e "Criar conta a pagar" no fim da página | Rodapé fixo com Salvar ▾ | Comum |
| (não tem no formulário) | Boleto: colar a linha digitável, com a leitura do valor e do vencimento | Fica (seção 3.4) | O Frivo a mais |
| (não tem) | Obra, para o custo real da obra (módulo Projetos) | Fica (seção 3.4) | O Frivo a mais |
| (não tem) | Vincular a pedido de compra (aparece quando o fornecedor tem pedido) | Fica (seção 3.4) | O Frivo a mais |
| (não tem) | "Banco do fornecedor", texto livre | Sai do formulário novo (seção 3.4) | Tela |

### 3.3 Repetir lançamento

O contas a pagar do Frivo já tem a repetição inteira (`docs/contas-pagar-recorrentes*.md`): atalhos,
Personalizar, "Cobrar sempre no", 1º vencimento, ajuste de fim de semana, a prévia "Recorrências previstas",
valor "a confirmar", favorecido colaborador, editar e cancelar com alcance, "Repetir esta conta" numa conta
avulsa. Foi ela que serviu de modelo para a receita.

| | Frivo hoje (pagar) | Receita (decidido em 09/12) | |
|---|---|---|---|
| Término | Por número de ocorrências, por mês/ano **ou sem data para terminar** (horizonte de 12 meses rolando no cron) | **Sempre com fim**, por número de ocorrências, até 120 | Pergunta 1 |
| Geração | As do horizonte na hora; o cron diário abre as seguintes | Todas de uma vez, na mesma transação, sem cron | Pergunta 1 |
| Número na conta | Só a competência no nome ("Aluguel — jan/2027") | "5/12" no começo do resumo | Comum |
| Intervalo | A cada N meses (1 a 60) | As frequências do Conta Azul | Comum |
| Trava contra conta em dobro | Índice único (regra, ano, mês) | Índice único (regra, número da ocorrência) | Banco |

### 3.4 O que o Frivo tem no formulário e o Conta Azul não

| Campo | Onde fica no formulário comum |
|---|---|
| Boleto (linha digitável) | Em "Condição de pagamento", quando a forma é Boleto, à vista. É o "DDA manual" do Frivo; o print mostra que é usado na hora de pagar |
| Obra | Em "Informações do lançamento", depois do Código de referência, só com o módulo Projetos |
| Pedido de compra | Em "Informações do lançamento", ao lado do Fornecedor, só quando o fornecedor escolhido tem pedido |
| Valor "a confirmar" | Na repetição, como hoje |
| Favorecido colaborador | Pergunta 4 |
| "Banco do fornecedor" | Sai do formulário: o nome confunde com a conta de pagamento. A coluna fica e o detalhe continua mostrando o que já foi digitado |

## 4. Ações em lote

![Lote](prints/antes-lote-1366.png)

| O que o Conta Azul faz em lote | Frivo hoje | |
|---|---|---|
| Definir como pago | "Dar como pago", com data, forma e "Banco / conta" em texto | Já tem (renomear; conta do cadastro) |
| Definir como em aberto (desfazer o pagamento) | Só na linha, um pagamento por vez (Estornar pagamento, com motivo) | Tela |
| **Marcar como agendado** / **Desmarcar como agendado** | Não existe | Banco (pergunta 5) |
| Alterar vencimento e/ou previsão | "Editar vencimento", por data ou ±dias | Já tem o vencimento; a previsão é Banco |
| Alterar valor | Não existe | Tela |
| Alterar conta | Não existe | Banco (conta de pagamento) |
| A lista do Conta Azul rola: há mais ações abaixo | | Print pendente |
| (não tem nos itens visíveis) | "Cancelar contas", com motivo | Fica |

As regras do lote já são comuns com o Contas a receber (`lib/financeiro/acoes-lote.ts`,
`components/financeiro/acoes-lote.tsx`): cada ação só pega as contas que a ação da linha aceitaria e mostra as
outras com o motivo antes de confirmar.

## 5. Linha e detalhe da conta

![Menu da linha](prints/antes-menu-linha-1366.png)

| 1366 | 390 |
|---|---|
| ![Detalhe](prints/antes-detalhe-1366.png) | <img width="240" src="prints/antes-detalhe-390.png"> |

O ⋮ da linha tem: Ver detalhes, Registrar pagamento, Histórico de pagamentos, Estornar pagamento, Editar,
Adicionar boleto, Repetir esta conta, Cancelar conta. Clicar na linha abre a página da conta (dados, boleto,
pagamentos).

O que o Conta Azul mostra no ⋮ e ao clicar numa despesa não está nos prints. Os dois seguem o de lá quando
vierem (`perguntas.md`), como no Contas a receber. Até lá, o que já se vê:

| Achado | |
|---|---|
| A página da conta tem ícone decorativo ao lado do número | Tela (Parte 5) |
| Competência, código de referência, conta de pagamento, previsão, rateio, parcela e anexos não aparecem (não existem) | Banco |
| O pagamento registra "Banco utilizado" em texto | Banco: a conta de pagamento do cadastro |
| "Repetir esta conta" na conta avulsa | Fica: é a mesma repetição, partindo de uma conta que já existe |

## 6. Relatórios, Importar, Imprimir

| O que o Conta Azul tem | Frivo hoje | |
|---|---|---|
| Relatórios ▾ | Não existe na tela. Exportar CSV | Comum (Parte 4 do receber) |
| Importar ▾ | "Lançar a partir de NF" (XML da nota, em Estoque) | O menu, com a nota de compra dentro (Parte 4). Print pendente |
| Exportar | Exportar (CSV com o filtro da tela) | Já tem |
| Imprimir | Não existe | Comum |

## 7. Padrão visual e vocabulário

| Achado | Onde |
|---|---|
| Ícone decorativo ao lado do título, na lista e na conta | Cabeçalho |
| Cada card com um ícone de uma cor e um ⓘ | Cards |
| "Pagos" em verde e "A vencer" no acento, mas o valor da linha sempre em negrito preto | Cards e lista |
| No celular, título, três botões, a barra e cinco cards antes da primeira conta | 390 |
| O nome muda: "Nova conta" (botão), "Nova conta a pagar" (título), "Criar conta a pagar" (botão de salvar); "Registrar pagamento" na linha e "Dar como pago" no lote; "Editar vencimento" | Lista e formulário |
| "Lançar a partir de NF" é o maior botão secundário da tela, com ícone no acento | Topo |
| A marca "recorrente" e a origem "NF 123" disputam a coluna Descrição | Lista |

## 8. O que o Frivo já tem a mais

Boleto colado com leitura do valor e do vencimento, origem com link (nota de compra, pedido), conta da nota
de compra criada sozinha com as duplicatas, reembolso de despesa de campo com os dados de pagamento do
colaborador, despesa de veículo, fechamento de comissão, obra, juros e multa somados no pagamento, estorno com
motivo, valor "a confirmar", favorecido colaborador e repetição a partir de uma conta que já existe. A
proposta não tira nada disso.
