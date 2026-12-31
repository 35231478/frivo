# Contas a pagar: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md`, as perguntas em `perguntas.md` e o que precisa
ser combinado com a sessão de Contas a receber em `componente-comum.md`.

**Decidido.** O Edione respondeu as oito perguntas, todas como a sugestão (1 a 6 em 09/12; 7 e 8 em 10/12). Onde
esta proposta cita "pergunta N", é o decidido. As perguntas novas se resolvem igual ao Conta Azul (Edione,
10/12, 06:33), registradas em `perguntas.md`.

**Regra desta fase (Edione, 09/12).** Contas a pagar segue o Conta Azul de perto: a mesma ordem, os mesmos
campos, o mesmo caminho e as mesmas opções. O que muda é a casca: componentes, cores e identidade do Frivo, sem
a marca e sem os textos de ajuda deles. As melhorias próprias do Frivo ficam para depois que o financeiro
estiver 100% concluído. Na prática:

- **não se inventa** nada que o Conta Azul não tenha;
- **não se tira** o que o Frivo já tem e o Conta Azul não (boleto colado, origem com link, obra, reembolso,
  juros e multa, estorno, "a confirmar", repetir uma conta que já existe): fica onde está, sem crescer;
- onde o Frivo não tem como fazer igual, a diferença fica escrita, com o motivo (fim de cada parte);
- prints do Conta Azul nunca entram no repositório;
- **um jeito só**: o formulário, a repetição, o rateio, o anexo, o "N/M", a lista e o lote são as mesmas peças
  do Contas a receber (`docs/contas-receber/proposta.md`), com o tipo como parâmetro. Nada desta proposta cria
  um segundo caminho.

| Parte | O quê | Banco |
|---|---|---|
| 0 | Conta de pagamento: o contas a pagar passa a saber de onde sai o dinheiro | Sim |
| 1 | Nova despesa: o formulário comum, no modo despesa | Sim |
| 2 | Lista: barra, cards, colunas e Mais filtros como no Conta Azul, com a previsão | Sim (previsão) |
| 3 | Ações em lote, com agendado | Sim (agendado) |
| 4 | Relatórios, Importar, Exportar e Imprimir | Não |
| 5 | Identidade e vocabulário (corre junto das outras) | Não |

## Parte 0. Conta de pagamento

É o que destrava três itens do Conta Azul (campo, filtro "Conta" e "Alterar conta"). Vem antes de tudo e é
pequena.

- `contas_pagar.conta_bancaria_id` e `pagamentos_conta_pagar.conta_bancaria_id`, os dois opcionais, para o
  cadastro de Contas bancárias, conferidos como da empresa ao gravar (`ref-empresa`), como no Contas a receber.
- **Conta de pagamento** na conta: de onde a despesa vai sair. Já vem a conta padrão da empresa (#636), a
  mesma do recebimento (pergunta 6).
- **Registrar pagamento** e **Definir como pago** (lote): o campo "Banco utilizado" / "Banco / conta" vira o
  seletor de Contas bancárias, já com a conta de pagamento da conta. É o mesmo campo do recebimento.
- As contas e os pagamentos de hoje ficam sem conta (nenhum UPDATE). O texto antigo continua aparecendo onde
  aparece hoje e entra na busca.
- As contas que o Frivo cria sozinho (nota de compra, despesa de campo, veículo, comissão, repetição) nascem
  com a conta padrão.

## Parte 1. Nova despesa

### 1.1 Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. Os estados se trocam pelo endereço (`#a-vista`,
`#parcelado`, `#repetir`; os da lista na Parte 2) ou clicando no Parcelamento e na chave Repetir lançamento. Prints gerados por `node docs/contas-pagar/rascunho/prints.mjs`.

| | 1366 | 390 |
|---|---|---|
| À vista, com boleto | ![](prints/rascunho-a-vista-1366.png) | <img width="240" src="prints/rascunho-a-vista-390.png"> |
| Parcelado 3x | ![](prints/rascunho-parcelado-1366.png) | <img width="240" src="prints/rascunho-parcelado-390.png"> |
| Repetir lançamento | ![](prints/rascunho-repetir-1366.png) | <img width="240" src="prints/rascunho-repetir-390.png"> |

O formulário é o mesmo da Nova receita: rateio, Personalizar, Salvar ▾ e Anexo estão nos prints de
`docs/contas-receber/proposta.md` e não se repetem aqui.

### 1.2 O botão

No Conta Azul o botão é **Nova despesa ▾**, com "Preencher manualmente" e "Preencher com a ajuda da IA". A
opção de IA (print de 10/12) não é um formulário: leva a uma tela de **Importações**, com os arquivos recebidos
(inclusive os boletos que chegam pelo banco) ou enviados; ao lado, o documento, e embaixo os lançamentos que ela
extraiu (data, valor, fornecedor e categoria sugerida) para a pessoa confirmar, editar ou descartar. A IA fica
para depois do formulário (pergunta 2); até ela entrar, o botão é **Nova despesa**, sem ▾, e abre direto esta tela (o "preencher
manualmente"). Quando a IA entrar, o ▾ volta com as duas opções.

"Lançar a partir de NF" sai do topo e vai para **Importar ▾** (Parte 4), que é onde o Conta Azul põe a entrada
por arquivo.

### 1.3 A tela

O componente da Nova receita com `tipo="despesa"`. Só o que muda entre os dois:

| | Receita | Despesa |
|---|---|---|
| Título e botão | Nova receita | **Nova despesa** |
| Primeiro campo | Cliente, obrigatório | **Fornecedor**, opcional como no Conta Azul (pergunta 4) |
| Categoria | Só as de receita | **Só as de despesa**, agrupadas pelo plano |
| Conta | Conta de recebimento | **Conta de pagamento** |
| Informar NSU? | Sim | **Não** (no Conta Azul também não) |
| Boleto (linha digitável) | Não | **Sim**, o do Frivo de hoje (1.4) |
| Obra | Não | **Sim**, com o módulo Projetos, como hoje |
| Pedido de compra | Não | **Sim**, quando o fornecedor tem pedido, como hoje |
| Repetir: valor "a confirmar" | Não | **Sim**, como hoje |
| Aviso ao salvar | "Receita criada." | "Despesa criada." / "3 parcelas criadas." / "12 despesas criadas." |

```
‹ Nova despesa                                                          ×
┌ Informações do lançamento ─────────────────────────────────────────────┐
│ Fornecedor │ Data de competência * │ Descrição *            │ Valor *   │
│ [ ] Habilitar rateio │ Categoria * │ Centro de custo │ Código de referência │
│ Pedido de compra (só se houver) │ Obra (só com Projetos)                   │
└────────────────────────────────────────────────────────────────────────┘
┌ [ ] Repetir lançamento? ───────────────────────────────────────────────┐
│ Condição de pagamento                                                   │
│ Desligado: Parcelamento * │ Vencimento * │ Forma de pagamento │ Conta de pagamento (padrão) │
│            Boleto: Linha digitável (forma = Boleto, à vista)            │
│   parcelado: 1º vencimento, Intervalo entre parcelas, "Parcelas (3)"   │
│ Ligado:    Configurações de repetição * │ Cobrar sempre no │ 1º vencimento │ Forma │ Conta │
│            [ ] Valor a confirmar        "Recorrências previstas (12)"  │
└────────────────────────────────────────────────────────────────────────┘
┌ Observações │ Anexo ────────────────────────────────────────────────────┐
└────────────────────────────────────────────────────────────────────────┘
[Voltar]                                              [Salvar | ▾]  (rodapé fixo)
```

Na despesa do Conta Azul a chave **Repetir lançamento?** fica acima do título "Condição de pagamento", e não ao
lado dele. O componente comum segue o print de cada lado (`componente-comum.md`, item 3).

### 1.4 Regras próprias da despesa

As regras dos campos comuns (competência, valor, categoria, rateio, parcelamento, intervalo, repetição,
anexo, Salvar ▾) são as da receita, `docs/contas-receber/proposta.md` 1.2. As da despesa:

- **Fornecedor**: opcional (pergunta 4). Com o "+ Novo fornecedor…" no próprio seletor, como hoje. Sem
  fornecedor, a lista mostra só a categoria na linha de baixo.
- **Colaborador** (salário, pró-labore): hoje só aparece com Repetir ligado, num rádio "Fornecedor /
  Colaborador". No formulário comum, o seletor de Fornecedor mostra os colaboradores num grupo próprio, no fim.
  Sai o rádio; a conta continua gravando `tecnico_id`.
- **Boleto**: com a forma Boleto e À vista, aparece "Linha digitável" logo abaixo, com a leitura do valor e do
  vencimento que o Frivo já faz (`CampoBoleto`). Parcelado ou repetido, o boleto entra conta a conta, pelo
  "Adicionar boleto", como hoje.
- **Pedido de compra** e **Obra**: os campos de hoje, nas posições da tabela acima.
- **Parcelado** (novo no contas a pagar): cada parcela é uma conta a pagar inteira, com número próprio
  ("CP-640/2"), boleto, pagamento e histórico próprios, como no Contas a receber. Grava o número e o total
  (`parcela_numero`, `parcela_total`) e o lançamento de que veio (`lancamento_id`), no mesmo desenho do receber.
- **Nota de compra**: as contas das duplicatas passam a gravar `parcela_numero` e `parcela_total`. A descrição
  nova é "Compra NF 123/1"; o "2/3" vem do rótulo, na frente, como no Conta Azul ("3/3 - Compra … (NFe …)"). As
  contas antigas ficam como estão.
- **"Banco do fornecedor"**: sai do formulário. A coluna fica e o detalhe mostra o que já foi digitado.

### 1.5 O número da conta no conjunto ("5/13")

A função única da receita, `rotuloNoConjunto(n, total)`, vale para a despesa: parcela da Nova despesa,
duplicata da nota de compra e ocorrência da repetição. Na lista vem no começo do resumo, "5/13 - Aluguel do
galpão", com o ícone de repetição quando a conta vem de uma repetição, como no Conta Azul.

| | Parcela | Duplicata da nota | Ocorrência da repetição |
|---|---|---|---|
| De onde vem | `parcela_numero` / `parcela_total` (novos) | os mesmos | `recorrencia_numero` (novo) e as ocorrências da regra |
| Contas de hoje | não há parcela | "— parcela 2/3" na descrição: fica | nas regras com fim, o número é calculado pela competência; nas sem fim, sem total (pergunta 1) |

### 1.6 Repetição

O módulo comum `lib/financeiro/recorrencia.ts` (PR 4 do receber) nasce de `conta-pagar-recorrencia.ts`. O
contas a pagar passa a usá-lo, com o seu servidor.

O término está decidido (pergunta 1): **igual à receita, sempre com fim**:

- as opções sem data para terminar saem dos atalhos e do Personalizar; fica "termina após N ocorrências", até
  120;
- as contas nascem todas de uma vez, na mesma transação; a regra nova não depende do cron;
- **as regras sem fim que já existem continuam como estão**: o cron segue abrindo as delas, sem UPDATE. Ao
  editar uma delas ("esta e as próximas"), a tela pede o término. Quando não sobrar nenhuma regra sem fim, o
  passo do cron sai num PR próprio;
- antes do PR, um script só de leitura conta, por empresa, as regras sem fim ativas e quantas contas cada uma
  já abriu. O resultado vai para o Edione.

Fica como está: "Repetir esta conta" numa conta avulsa, editar e cancelar com alcance, conta paga intocada,
valor "a confirmar", ajuste de fim de semana.

### 1.7 Onde a Nova despesa fica diferente do Conta Azul

| Item | Por quê |
|---|---|
| Preencher com a ajuda da IA | Fica para depois do formulário (pergunta 2) |
| Boleto, obra, pedido de compra, colaborador, "a confirmar" | Já existem no Frivo. Ficam, nos lugares da tabela 1.3 |
| Tabela "Parcelas (N)" e "Recorrências previstas" | Já existem no Frivo. Ficam, recolhidas |
| Salvar e pagar pela conta digital | É do banco do Conta Azul. Fora. O Salvar ▾ fica com as duas opções da receita: "Salvar e clonar" e "Salvar e nova em branco" (print de 10/12) |
| Textos das dicas ⓘ | Escritos pelo Frivo |

## Parte 2. Lista

```
Contas a pagar
[Nova despesa] [Relatórios ▾] [Importar ▾] [Exportar] [Imprimir]
Vencimento                      Pesquisar no período selecionado     Conta
[‹ Dezembro de 2026 ›]          [Pesquisar                    ]     [Selecionar todas ▾]   [Mais filtros ▾]
┌ Vencidos (R$) ┬ Vencem hoje (R$) ┬ A vencer (R$) ┬ Pagos (R$) ┬ Total do período (R$) ┐
0 registro(s) selecionado(s)   Ações em lote ▾                                          [Colunas]
☐ Vencimento ↕  Pagamento ⓘ ↕  Resumo do lançamento ↕                 Total (R$) ↕  A pagar (R$) ↕  Situação  ⋮
☐ 05/12/2026    05/12/2026     ⟲ 12/12 - Aluguel do galpão               4.200,00          0,00   Pago
                               [Aluguel] Imobiliária Exemplo
▌ 08/12/2026    08/12/2026     2/3 - Compra NF 4471/1                    1.120,00      1.120,00   Vencido
                               [Peças e materiais] [Obras] Distribuidora Exemplo · NF 4471
```

| Peça | Hoje | Como fica (igual ao Conta Azul) |
|---|---|---|
| Botões do topo | Exportar, Lançar a partir de NF, Nova conta | Nova despesa (▾ conforme a pergunta 2), Relatórios ▾, Importar ▾, Exportar, Imprimir |
| Conta | Não existe | **Conta** na barra, seletor do cadastro ("Selecionar todas" ou algumas). Acha pela conta da despesa e, nas pagas, pela conta do pagamento |
| Busca | Fornecedor, descrição, número | Mais o código de referência |
| Cards | 5 cards com ícones de cor e ⓘ | A faixa comum com o receber (Parte 5) |
| Seleção | Barra flutuante no rodapé | Em cima da tabela: "N registro(s) selecionado(s)" e "Ações em lote ▾" |
| Colunas | Vencimento, Nº/Doc, Fornecedor, Descrição, Categoria, Situação, Valor | **Vencimento, Pagamento, Resumo do lançamento, Total (R$), A pagar (R$), Situação**, todas ordenáveis. Resumo: em cima "N/M - descrição" com o ícone de repetição; embaixo as etiquetas da categoria (ou "2 categorias") e do centro de custo, e o fornecedor. A origem do Frivo (NF, pedido, despesa de campo, veículo, comissão) fica no fim da linha de baixo |
| Coluna Pagamento | Não existe | Na conta em aberto, a previsão de pagamento (que nasce igual ao vencimento), em cinza; na paga, a data do último pagamento. É o que o ⓘ do Conta Azul diz (print de 10/12); o texto do ⓘ é do Frivo |
| Colunas a mais do Frivo | — | Nº, Categoria, Centro de custo, Competência, Forma de pagamento, Conta e Obra no "Colunas", desligadas |
| Vencida | Linha inteira em vermelho claro | Barra vermelha fina à esquerda e fundo branco, como exceção registrada no padrão visual, nos dois lados (pergunta 3) |
| Mais filtros | Status, fornecedor, categoria, centro, origem, cancelados | Os do Conta Azul, na ordem dele (lista inteira, print de 10/12): **fornecedor, categoria, centro de custo, data do lançamento, forma de pagamento, origem do lançamento, previsão de pagamento, pagamento, recorrência, situação, situação do agendamento, vinculado a boleto, valor da parcela, data de cadastro**. Depois deles, o do Frivo: mostrar cancelados |

| | 1366 | 390 |
|---|---|---|
| Lista | ![](prints/rascunho-lista-1366.png) | <img width="240" src="prints/rascunho-lista-390.png"> |
| Mais filtros | ![](prints/rascunho-mais-filtros-1366.png) | <img width="240" src="prints/rascunho-mais-filtros-390.png"> |
| Importar ▾ | ![](prints/rascunho-importar-1366.png) | no celular, dentro do ⋯ |

Rascunho: `rascunho/index.html#lista`, `#mais-filtros`, `#importar`. No celular, os botões do topo além de
Nova despesa vão para o ⋯, a faixa dos cards rola para o lado e a primeira conta aparece na segunda tela.

**Origem**, no filtro: lançamento manual, repetição, nota de compra, pedido de compra, despesa de campo,
despesa de veículo, fechamento de comissão. Todas já são gravadas hoje (pelas ligações da conta); o filtro só
passa a conhecê-las.

**Previsão de pagamento**: data opcional em que a empresa pretende pagar. Nasce vazia e a tela mostra o
vencimento no lugar. Não mexe no vencimento, no status nem nos cards. Entra no Editar, no lote, no filtro e na
coluna Pagamento.

## Parte 3. Seleção e ações em lote

| Ação (nome do Conta Azul) | Hoje | Como fica |
|---|---|---|
| Definir como pago | "Dar como pago", com "Banco / conta" em texto | Com data, forma e **conta de pagamento** do cadastro, obrigatória (pergunta 7): a escolhida vale para todas; sem escolha, a de cada conta, e a que não tem fica de fora com o motivo |
| Definir como em aberto | Só na linha, um pagamento por vez | Estorna os pagamentos das marcadas, com motivo. Cada estorno fica riscado no histórico, como o da linha |
| Marcar como agendado | Não existe | Entra (pergunta 5). Grava a data em que foi agendado e quem marcou; a situação mostra **Agendado** enquanto não for paga |
| Desmarcar como agendado | Não existe | Tira a marca |
| Alterar vencimento e/ou previsão | "Editar vencimento" | Uma janela: vencimento, previsão ou os dois, por data ou ±dias |
| Alterar valor | Não existe | Novo valor para as marcadas. Só as em aberto e sem pagamento. Numa conta que se repete, muda só ela: a regra não muda pelo lote |
| Alterar conta | Não existe | A conta de pagamento, pelo cadastro |
| Editar | Não existe em lote | Fica para depois do financeiro 100% (pergunta 8) |
| Excluir | — | No Frivo conta lançada não se apaga: é o **Cancelar** de hoje, com motivo, no lugar do Excluir (pergunta 8; em 30/12 o Excluir entrou e o Cancelar ficou) |

| 1366 | 390 |
|---|---|
| ![](prints/rascunho-lote-1366.png) | <img width="240" src="prints/rascunho-lote-390.png"> |

Rascunho: `rascunho/index.html#lote`. A lista inteira do Conta Azul (print de 10/12) é: Definir como pago, Definir
como em aberto, Marcar como agendado, Desmarcar como agendado, Alterar vencimento e/ou previsão, Alterar valor,
Alterar conta, Editar e Excluir, sempre todas no menu, apagadas quando não servem para o que está marcado (com
uma despesa em aberto, "Alterar valor" ficou apagado lá). As janelas de "Alterar vencimento e/ou previsão" e
"Alterar conta" são as mesmas do receber. Regras de sempre, as do receber:
cada ação pega só o que a ação da linha aceitaria, mostra as outras com o motivo antes de confirmar, grava no
histórico de cada conta e pede a permissão da ação da linha. É a mesma peça (`AcoesLote`) com o tipo como
parâmetro; "agendado" só existe no tipo pagar.

**Linha e detalhe** (prints de 10/12). O menu da linha da despesa em aberto, na ordem do Conta Azul (sem o
pagamento pela conta digital, que é do banco deles): **Informar pagamento, Editar lançamento, Marcar como
agendado, Ver detalhes do lançamento, Excluir lançamento** (no Frivo, também o Cancelar). "Ver detalhes" abre os dados do
lançamento em cima (fornecedor, competência, categoria, centro de custo, código, vencimento, descrição e valor
total) e embaixo a tabela das parcelas e pagamentos (vencimento, forma, conta, valor, juros e multa, desconto,
situação), com os totais em aberto e pagos; no rodapé, Editar e Informar pagamento. **Informar pagamento**:
resumo do lançamento em cima; embaixo valor da parcela, data, forma de pagamento, **conta** (obrigatória, nos
dois lados: pergunta 7; no pagar do Frivo já é), valor pago, juros, multa e desconto separados, o total pago, observação e anexo. A conta de
pagamento já entrou no P0; o resto segue no PR da lista (P6) e no do lote (P7).

## Parte 4. Relatórios, Importar, Exportar e Imprimir

| Botão | O quê |
|---|---|
| Relatórios ▾ | No Conta Azul (print de 10/12): gráfico de despesas por categoria, relação de contas a receber/pagar e o atalho para os relatórios financeiros. No Frivo: **Relação de contas a pagar** (PDF), a mesma peça da relação de contas a receber, e o atalho para os relatórios gerais (de outra sessão). O gráfico por categoria vem com os relatórios gerais |
| Importar ▾ | No Conta Azul: "Com ajuda da IA" (a tela de Importações da pergunta 2) e "Por planilha manualmente". No Frivo: **Nota de compra (XML)**, o "Lançar a partir de NF" de hoje, com a mesma permissão de Estoque. A planilha e a IA entram com a pergunta 2 |
| Exportar | O CSV de hoje, com as colunas novas |
| Imprimir | A lista como está na tela |

## Parte 5. Identidade e vocabulário

A casca é a do receber (`docs/contas-receber/proposta.md`, Parte 5): sem ícone decorativo no título, faixa de
cards sem ícones com o valor na cor do significado (Pagos em verde, Vencidos em vermelho, Vencem hoje em âmbar,
A vencer em petróleo), dinheiro da linha na cor do texto, celular com a primeira conta na primeira tela, menu
sem texto quebrado.

| Coisa | Nome | Sai |
|---|---|---|
| Criar | Nova despesa (botão e título) | "Nova conta", "Nova conta a pagar", "Criar conta a pagar" |
| Aviso ao salvar | "Despesa criada." | "Conta a pagar criada." |
| Seleção | "N registro(s) selecionado(s)" | "N contas · falta R$ …" |
| Pagar em lote | Definir como pago | "Dar como pago" |
| Desfazer em lote | Definir como em aberto | — |
| Mudar datas | Alterar vencimento e/ou previsão | "Editar vencimento" |
| De onde sai o dinheiro | Conta de pagamento (no filtro, "Conta") | "Banco utilizado", "Banco / conta" |
| Repetir | Repetir lançamento | "Repetir esta conta" (no formulário; no ⋮ da conta avulsa fica "Repetir lançamento") |
| Origem na lista | o ícone de repetição na frente do "N/M" | a palavra "recorrente" |
| Pagar uma conta | Informar pagamento (menu, botão e título da janela) | "Registrar pagamento", "Pagamento — CP-…" |
| Menu da linha | Editar lançamento, Ver detalhes do lançamento, Excluir lançamento (no Frivo, Cancelar lançamento) | "Editar", "Ver detalhes", "Cancelar conta" |

## 6. Mapa do banco

Tudo aditivo e idempotente: um arquivo em `prisma/sql/` por PR, rodado antes do merge, com o teste que roda o
arquivo duas vezes sobre o schema do Prisma. Nenhuma coluna existente muda e nenhum dado é reescrito.

| PR | Tabela | O que entra | Para quê |
|---|---|---|---|
| P0 | `contas_pagar` | `conta_bancaria_id` TEXT (FK SET NULL) e índice | Conta de pagamento |
| P0 | `pagamentos_conta_pagar` | `conta_bancaria_id` TEXT (FK SET NULL) e índice | De onde saiu cada pagamento |
| P0 | `contas_pagar_recorrencias` | `conta_bancaria_id` TEXT (FK SET NULL) | A conta que a repetição de hoje repete (veio do P4: sem ela, a conta escolhida se perderia nas ocorrências seguintes) |
| P1 | `contas_pagar` | `data_competencia` DATE e índice (`empresa_id`, `data_competencia`), `codigo_referencia` VARCHAR(60) | Competência e código |
| P1 | `contas_pagar` | `lancamento_id` TEXT (FK para a própria tabela, RESTRICT), `parcela_numero` INT, `parcela_total` INT | Parcelado e duplicatas, no desenho do receber |
| Comum | `categorias_financeiras` | o tipo, os grupos e o código do PR 2 do receber | Plano de despesa. As origens automáticas da despesa entram em `categorias_padrao` (`componente-comum.md`, item 5) |
| P3 | `conta_pagar_rateios`, `conta_pagar_rateio_centros` (novas) | o mesmo desenho das do receber | Rateio |
| P4 | `contas_pagar_recorrencias` | `rateio` JSONB, `codigo_referencia` VARCHAR(60) | O que a regra passa a repetir |
| P4 | `contas_pagar` | `recorrencia_numero` INT e único (`recorrencia_id`, `recorrencia_numero`) | "5/12" e a trava, para as regras novas. O único de hoje (regra, ano, mês) fica |
| P5 | `conta_pagar_anexos` (nova) | o desenho do anexo do receber, arquivo fora do banco | Aba Anexo |
| P6 | `contas_pagar` | `previsao_pagamento` DATE | Previsão |
| P7 | `contas_pagar` | `agendado_em` TIMESTAMP, `agendado_por_id` TEXT (FK SET NULL) | Agendado (pergunta 5) |

```sql
-- P0: conta de pagamento
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
CREATE INDEX IF NOT EXISTS "contas_pagar_conta_bancaria_id_idx" ON "contas_pagar" ("conta_bancaria_id");
ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;
-- FKs para "contas_bancarias"("id") ON DELETE SET NULL, guardadas por conrelid em DO $$ (como em
-- 2027-01-04_contas_pagar_recorrentes.sql)

-- P1: competência, código e parcelas
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "data_competencia" DATE;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "codigo_referencia" VARCHAR(60);
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "lancamento_id" TEXT;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "parcela_numero" INTEGER;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "parcela_total" INTEGER;
CREATE INDEX IF NOT EXISTS "contas_pagar_empresa_id_data_competencia_idx" ON "contas_pagar" ("empresa_id", "data_competencia");
CREATE INDEX IF NOT EXISTS "contas_pagar_lancamento_id_idx" ON "contas_pagar" ("lancamento_id");

-- P4: número da ocorrência (nulos não conflitam: as contas de hoje não são alcançadas)
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "recorrencia_numero" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS "contas_pagar_recorrencia_id_recorrencia_numero_key"
    ON "contas_pagar" ("recorrencia_id", "recorrencia_numero");

-- P6 e P7
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "previsao_pagamento" DATE;
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "agendado_em" TIMESTAMP(3);
ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "agendado_por_id" TEXT;
```

Respostas do checklist de multiempresa, para cada PR de código:

1. **Os dados ficam isolados por empresa?** Sim. Tudo o que é novo tem `empresa_id` ou pende de uma conta que
   tem. Conta bancária, fornecedor, categoria, centro de custo e obra são conferidos como da empresa ao gravar
   (`ref-empresa`), como hoje.
2. **Muda algo por empresa?** Conta padrão, plano de categorias e categorias padrão são de cada empresa. No
   código ficam só o plano sugerido e os atalhos de repetição.
3. **Muda o banco?** Sim, só aditivo (acima).
4. **Afeta dados que já existem?** Não. Nenhum UPDATE na publicação. Contas e pagamentos de hoje ficam sem
   conta bancária, sem competência e sem número de parcela; as regras sem fim continuam rodando.
5. **Ação na publicação?** Rodar o SQL do PR antes do merge. Antes do P4, o script de leitura das regras sem
   fim, com o resultado para o Edione.

## 7. Como entra (fase 2)

O formulário, a repetição, o rateio, o anexo e o lote são construídos uma vez, pela sessão de Contas a receber,
já com o tipo como parâmetro. Cada PR daqui liga a despesa na peça que o PR de mesmo número do receber
entregou, logo depois dele.

| PR | O quê | Depende de | Banco |
|---|---|---|---|
| P0 | Conta de pagamento: campo na conta, no pagamento e no "Dar como pago"; padrão; contas automáticas | — (pode ir já) | Sim |
| P0b | Conta obrigatória ao informar pagamento, na linha e no lote (pergunta 7), com o campo comum dos dois lados | P0 | Não |
| P1 | Nova despesa no formulário comum: botão ▾, competência, código, parcelado com "N/M", duplicatas da nota com número, colaborador no seletor, boleto, rodapé, Editar. Feito, `p1-nova-despesa.md` (colaborador no seletor e o Editar comum: P6) | Receber PR 1 | Sim |
| P2 | Categorias de despesa nos seletores e filtros; categorias padrão das origens automáticas. Feito, `p2-categorias.md` (seletores e filtros vieram com o PR 2 do receber; este liga nota de compra, despesa de campo, veículo e comissão) | Receber PR 2 | Comum |
| P3 | Rateio. Feito, `p3-rateio.md` (repetir com rateio: feito no P4) | Receber PR 3 | Sim |
| P4 | Repetição no módulo comum, com o término decidido (pergunta 1). Feito, `p4-repeticao.md` (colaborador no seletor e o Editar comum vão com o P6) | Receber PR 4 | Sim |
| P5 | Anexo. Feito, `p5-anexo.md` | Receber PR 5 | Sim |
| P6 | Lista: botões, Conta, coluna Pagamento, Resumo, Mais filtros, previsão. Feito, `p6-lista.md` (colaborador no seletor e o Editar comum: PR próprio depois do P8) | Receber PR 6 | Sim |
| P7 | Lote: definir como em aberto, agendado, alterar valor, alterar conta, vencimento e/ou previsão. Feito, `p7-lote.md` | Receber PR 7 | Sim |
| P8 | Relatórios ▾, Importar ▾ (nota de compra dentro), Imprimir. Feito, `p8-relatorios.md` | Receber PR 8 e 9 | Não |
| P9 | Colaborador no seletor de fornecedor, Editar no formulário comum, Valor a confirmar na repetição. Feito, `p9-editar.md` | P8 | Não |

Prints antes e depois em 1366 e 390 em cada PR. Testes no padrão do contas a pagar: regras puras,
PostgreSQL real (gerar sem duplicar, conta paga intocada, isolamento por empresa, lote que pula as contas que
não servem, parcelas fechando em centavos), o SQL rodando duas vezes e a tela num DOM de verdade, com os dois
tipos no mesmo teste do componente comum.
