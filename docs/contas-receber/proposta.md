# Contas a receber: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md` e as perguntas em `perguntas.md`.

O Conta Azul é a referência: o Frivo pega o que ele resolve bem (caminho curto, colunas que respondem
"quando entrou e de quem é", ações em lote amplas, plano de categorias com rateio) e faz com as peças e a identidade
do Frivo, sem copiar tela. Cada parte vira um ou mais PRs de código, na ordem abaixo, e a Nova conta vem
primeiro. As respostas do Edione de 09/12 às perguntas estão em `perguntas.md` e já estão aplicadas aqui.
A tela de Inadimplentes ficou para depois (resposta 8) e saiu desta rodada.

| Parte | O quê | Banco |
|---|---|---|
| 1 | Nova conta a receber: tela nova, competência, código, "1 de 12", repetir, anexo, plano de categorias, rateio | Sim |
| 2 | Lista: colunas, filtros, conta bancária na barra, previsão de recebimento | Sim (previsão) |
| 3 | Ações da linha e em lote | Não |
| 4 | Gaveta com ações | Não |
| 5 | Relatórios (Exportar ▾) | Não |
| 6 | Padrão visual e vocabulário (corre junto das outras) | Não |

## Parte 1. Nova conta a receber

### 1.1 Rascunho

HTML estático com dados fictícios: `rascunho/index.html`. Os estados se trocam pelo endereço (`#a-vista`,
`#parcelado`, `#rateio`, `#repetir`, `#personalizar`, `#salvar`, `#anexo`) ou clicando no Parcelamento, nas chaves Habilitar
rateio e Repetir lançamento e nas abas. Prints gerados por `node docs/contas-receber/rascunho/prints.mjs`.

| | 1366 | 390 |
|---|---|---|
| À vista | ![](prints/rascunho-a-vista-1366.png) | <img width="240" src="prints/rascunho-a-vista-390.png"> |
| Parcelado 3x | ![](prints/rascunho-parcelado-1366.png) | <img width="240" src="prints/rascunho-parcelado-390.png"> |
| Rateio | ![](prints/rascunho-rateio-1366.png) | <img width="240" src="prints/rascunho-rateio-390.png"> |
| Repetir lançamento | ![](prints/rascunho-repetir-1366.png) | <img width="240" src="prints/rascunho-repetir-390.png"> |
| Personalizar… | ![](prints/rascunho-personalizar-1366.png) | <img width="240" src="prints/rascunho-personalizar-390.png"> |
| Salvar ▾ | ![](prints/rascunho-salvar-1366.png) | <img width="240" src="prints/rascunho-salvar-390.png"> |
| Anexo | ![](prints/rascunho-anexo-1366.png) | <img width="240" src="prints/rascunho-anexo-390.png"> |

O rascunho mostra só a área de conteúdo; na tela real a barra lateral e o topo continuam como hoje.

**Entrada.** O botão continua "Nova conta" e leva direto a esta tela, sem escolher tipo. Venda de serviço
com nota já tem caminho (Faturar na OS ou no orçamento, medição de contrato) e não ganha um segundo; venda de
produto com nota não existe no Frivo. Um jeito só para cada coisa.

### 1.2 A tela

```
‹ Nova conta a receber
┌ Informações do lançamento ─────────────────────────────────────────────┐
│ Cliente *                                                              │
│ Data de competência * ⓘ │ Descrição *                       │ Valor *  │
│ [ ] Habilitar rateio │ Categoria *  │ Centro de custo     │ Código de referência ⓘ │
│   ligado: "Categoria e centro de custo" com linhas Categoria │ Valor │ % │   │
│           Centro de custo │ Rateio de centro de custo, e "+ Adicionar categoria" (1.6)  │
└────────────────────────────────────────────────────────────────────────┘
┌ Condição de pagamento   [ ] Repetir lançamento ⓘ ───────────────────────┐
│ Desligado: Parcelamento * │ Vencimento * │ Forma de pagamento │ Conta bancária (padrão) │
│   parcelado: + 1º vencimento, Intervalo entre parcelas, "Parcelas (3)"  │
│ Ligado:    Configurações de repetição * (atalhos + Personalizar…)       │
│            Cobrar sempre no │ 1º vencimento * │ Forma │ Conta bancária  │
│            "Recorrências previstas (12)"                                │
└────────────────────────────────────────────────────────────────────────┘
┌ Observações │ Anexo ────────────────────────────────────────────────────┐
└────────────────────────────────────────────────────────────────────────┘
[Voltar]                                              [Salvar | ▾]  (rodapé fixo)
```

No celular: uma coluna (a Descrição vem logo depois do Cliente), as duas colunas curtas lado a lado
(competência e valor; centro de custo e código), e o rodapé fixo com Voltar e Salvar.

#### Regras

**Informações do lançamento**

- **Data de competência**: obrigatória, padrão hoje. ⓘ "Mês a que a receita pertence. O vencimento é quando o
  cliente paga."
- **Descrição**: obrigatória. Sai o "/ referência" do rótulo.
- **Valor**: campo de dinheiro com R$ e vírgula. É um componente novo em `components/ui`, o único para
  dinheiro dali em diante. Com a repetição ligada, o rótulo vira "Valor de cada ocorrência" (como no contas a
  pagar).
- **Categoria**: obrigatória nesta tela. O seletor mostra só as categorias de receita, agrupadas pelo grupo
  do plano (1.5). Continua opcional no servidor para as contas que nascem de fatura, medição e contrato, que
  passam a receber a categoria padrão de cada origem (1.5).
- **Habilitar rateio**: chave à esquerda da Categoria. Ligada, Categoria e Centro de custo dão lugar ao bloco
  de rateio (1.6).
- **Centro de custo**: opcional, como hoje.
- **Código de referência**: opcional, até 60 caracteres. ⓘ "Número que o cliente usa para identificar a
  cobrança, como o pedido de compra." Aparece na gaveta da conta e entra na pesquisa da lista.

**Condição de pagamento**

- **Parcelamento**: um seletor só, À vista, 2x … 48x. Sai a dupla de botões "À vista / Parcelado".
- **À vista**: Vencimento obrigatório, padrão igual à data de competência (muda junto enquanto ninguém mexeu
  nele).
- **Parcelado**: o Vencimento vira **1º vencimento** (padrão: competência + 1 mês) e aparece **Intervalo entre
  parcelas**: "Mensal, mesmo dia" (padrão, o de hoje) ou "A cada N dias" (com o campo de dias, padrão 30).
  Mensal, mesmo dia: dia 31 em mês curto cai no último dia, como hoje. A tabela "Parcelas (N)" fica recolhida e mostra "1 de 3", vencimento, valor e a
  soma; continua editável, com a mesma validação do servidor (`motivoPlanoInvalido`).
- **Forma de pagamento**: como hoje.
- **Conta bancária**: já vem a padrão da empresa (#636), com a marca "Padrão". Sem padrão cadastrada, vazia.
- **Repetir lançamento** (chave no título do bloco): ligada, troca o parcelamento pela repetição. Os dois não
  se combinam.
  - **Configurações de repetição**: o mesmo seletor do contas a pagar (`CamposRecorrencia`), **sempre com
    fim** (resposta 1): na receita não existe "sem data para terminar". Atalhos: Mensal 12 vezes, Mensal 24
    vezes; **Personalizar…**: a cada N meses, termina após N vezes ou num mês/ano (que vira o número de
    vezes). O componente recebe a lista de atalhos e se aceita "sem data"; o contas a pagar continua como
    está. Limite de 120 vezes, numa constante do módulo.
  - **Cobrar sempre no** e **1º vencimento** andam juntos, como no contas a pagar; fim de semana segue o
    ajuste da regra.
  - **Recorrências previstas (N)**: a prévia de todas, com "1 de 12", vencimento, descrição com a competência e
    valor.

**Observações e Anexo**: duas abas. Anexo aceita PDF e imagem, mais de um arquivo, no armazenamento fora do
banco (`docs/arquivos-fora-do-banco.md`), pelas rotas que conferem empresa e permissão.

**Salvar**

| Botão | Faz | Aviso |
|---|---|---|
| Salvar | Grava e volta para a lista | "Conta a receber criada." / "3 parcelas criadas." / "12 contas a receber criadas." |
| ▾ Salvar e clonar | Grava e reabre a tela com tudo preenchido, menos o anexo | o mesmo |
| ▾ Salvar e nova em branco | Grava e reabre a tela vazia (competência hoje, conta padrão marcada) | o mesmo |
| Voltar | Volta para a lista; com algo digitado, a pergunta de sair sem salvar que já existe (`ProtegerSaida`) | |

Erro de validação fica no campo (padrão `erro-no-campo`), nunca em toast.

### 1.3 O número da conta no conjunto ("1 de 12")

Um formato e uma função só, `rotuloNoConjunto(n, total)` em `lib/financeiro/parcelas.ts`, usada na lista, na
gaveta, no editor de parcelas, na prévia da repetição, na mensagem de cobrança (e-mail e WhatsApp) e na
mensagem do boleto Inter (`lib/financeiro/boleto-server.ts`) (resposta 7).

Na lista, o número vem **no começo** da linha do lançamento, antes da descrição ("2 de 3 · Manutenção
corretiva…"), para nunca sumir no corte do texto.

| | Parcela | Ocorrência da repetição |
|---|---|---|
| Número da conta | "CR-950/2" (como hoje) | número próprio, "CR-951" (cada ocorrência é uma conta independente) |
| Na descrição gravada | "… 2 de 3" (hoje "— parcela 2/3"; as antigas ficam como estão) | "… mai/2027" (competência, como no contas a pagar) |
| Rótulo na lista e na gaveta | "2 de 3" | "5 de 12" (sempre com o total: a repetição tem fim) |
| De onde vem | `parcela_numero` / `parcela_total` (já existem) | `recorrencia_numero` (novo) e o término da regra |

### 1.4 Como a repetição gera as contas

O motor do contas a pagar, espelhado, sem caminho paralelo para as datas:

- a regra guarda o que se repete: cliente, descrição, valor de cada ocorrência, categoria, centro de custo,
  conta bancária, forma de pagamento, código de referência, observação, rateio, passo em meses, dia, ajuste
  de fim de semana, início e número de vezes;
- cada ocorrência é uma **conta a receber inteira e independente**, "em aberto" (`A_RECEBER`), com número,
  boleto, recebimento e histórico próprios; receber ou cancelar uma não mexe nas outras;
- competência da ocorrência n = competência inicial + (n − 1) × passo; ela vai para a data de competência e
  para `ref_ano`/`ref_mes`;
- como sempre há fim, nascem todas de uma vez, na mesma transação. Não precisa de horizonte nem de cron;
- trava contra conta em dobro: índice único (regra, ano, mês), como na despesa;
- editar uma ocorrência pergunta o alcance ("só esta" ou "esta e as próximas em aberto"); cancelar também.
  Conta recebida nunca muda. Isso vem no PR 4 (seção 8).

As funções de data (`somarMeses`, `diaDoMes`, `ajustarFimDeSemana`) e as de regra (`validarRegra`,
`previaDaRegra`, `atalhoDaRegra`, `textoRepeticao`) saem de `conta-pagar-recorrencia.ts` para um módulo comum
`lib/financeiro/recorrencia.ts`, usado pelos dois lados. O servidor de cada lado continua seu.

### 1.5 Plano de categorias (resposta 5)

Receita e despesa passam a ter planos separados, cada um com grupos numerados e categorias dentro, numa
tela só:

```
Categorias financeiras                       [Cadastrar ▾]  [Categorias padrão]
[Pesquisar]
 Receita  |  Despesa  |  A classificar (6)
 ▾ 3.01 Receitas de serviços                                        [+] [editar]
     Contratos de manutenção                                        [+] [editar] [excluir]
     Serviços avulsos                                               [+] [editar] [excluir]
 ▸ 3.02 Receitas financeiras
 ▸ 3.03 Outras receitas
```

- **Dois níveis**: grupo (com código, "3.01") e categoria. A conta usa sempre a categoria; o grupo só agrupa
  (no seletor, no filtro e nos relatórios).
- **Cadastrar ▾**: Categoria de receita ou Categoria de despesa. O [+] na linha do grupo cria a categoria já
  nele.
- **Quem vê o quê**: a receita (Nova conta, Editar, lote, filtro da lista) só oferece categorias de receita;
  contas a pagar, compras, despesas de campo e fornecedor só oferecem as de despesa.
- **Categorias padrão** (o botão ao lado do Cadastrar): a categoria que entra sozinha em cada lançamento que
  o Frivo cria por conta própria. Contas de contrato, de fatura (OS e orçamento) e de medição; despesas de
  campo, pelo mapa que já existe em Configurações, mostrado aqui, sem guardar em outro lugar. Hoje a conta de
  contrato procura uma categoria com o nome exato "Contrato" (`lib/financeiro-server.ts`). Esse nome fixo sai.
- **Plano sugerido**: um modelo para empresa de climatização (grupos 3.xx de receita e 4.xx de despesa, com as
  categorias mais comuns), em código, como o de categorias de estoque (`lib/estoque/categoria.ts`). Empresa
  nova recebe ao nascer; empresa que já existe recebe pelo botão "Criar o plano sugerido". É só ponto de
  partida, e tudo pode ser renomeado, renumerado ou apagado. O modelo vai no PR para o Edione aprovar.

**Migração das categorias que já existem, sem perder nada e sem UPDATE sem o OK do Edione**

1. **O SQL só acrescenta** colunas (tipo, grupo, código) e todas começam vazias. Nenhuma categoria muda.
   Categoria sem tipo vai para a aba **A classificar** e, até ser classificada, aparece **nos dois lados**,
   no fim do seletor, sob "A classificar". Nada some de nenhuma tela no dia da publicação.
2. **Antes de publicar**, um script só de leitura (`scripts/financeiro/categorias-uso.ts`) lista, por empresa,
   cada categoria, onde é usada (contas a receber, contas a pagar, compras, despesas de campo, fornecedor) e
   a sugestão: só em receita vira Receita, só em despesa vira Despesa, nos dois lados fica "Usada nos dois",
   e sem uso fica sem sugestão. O resultado vai para o Edione.
3. **Classificar é na tela**. Na aba A classificar, cada categoria vem com a sugestão e o grupo para escolher.
   "Aplicar" grava o tipo e o grupo só das categorias marcadas. Quem aplica é a pessoa, e nenhuma conta muda.
4. **Usada nos dois lados**: duas saídas, escolhidas na tela, com a contagem antes de confirmar:
   - **Ficar de um lado**: a categoria vira desse lado. As contas do outro lado continuam ligadas a ela e
     aparecem com o aviso "categoria de receita numa despesa" até alguém trocar.
   - **Dividir**: nasce uma categoria igual do outro lado e as contas desse lado passam para ela. É o único
     passo que reescreve contas. Só roda com o OK explícito, fica no histórico de cada conta e pode ser
     desfeito.
5. **O que o Frivo cria sozinho** já nasce com tipo: a categoria de despesa de campo
   (`lib/reembolso/servidor.ts`) nasce como despesa. A conta de contrato passa a usar a categoria padrão
   (acima). Ao publicar, um INSERT, sem UPDATE, liga o padrão "contrato" à categoria "Contrato" de cada
   empresa que já tem uma. Assim nada muda no comportamento de hoje.

### 1.6 Rateio (resposta 6)

Com a chave **Habilitar rateio** ligada, o bloco "Categoria e centro de custo" substitui os dois campos:

```
Categoria *                  Valor *        %         Centro de custo
[Serviços avulsos       ▾]   R$ 1.200,00    64,86 %   [Manutenção ▾]     [Rateio de centro de custo]
[Venda de peças         ▾]   R$   650,00    35,14 %   [            ▾]    [Rateio de centro de custo]  [x]
[+ Adicionar categoria]                      Total R$ 1.850,00 de R$ 1.850,00
```

- Valor e % andam juntos: mexer num recalcula o outro sobre o valor da conta. A soma tem que fechar em
  centavos. Os centavos que sobram vão para a primeira linha, a mesma regra das parcelas.
- Categoria não repete. São no mínimo duas linhas: com uma só, a chave desliga.
- **Rateio de centro de custo** abre, dentro da linha, sublinhas de centro, valor e %, que somam o valor da
  linha. Sem ele, a linha tem um centro só (ou nenhum).
- **Parcelado**: cada parcela recebe o rateio na proporção do valor dela, com a mesma regra de centavos.
  **Repetir**: a regra guarda o rateio em %, e cada ocorrência recebe as linhas dela.
- **Na lista**, a linha de baixo mostra "2 categorias" no lugar do nome, e a gaveta mostra o rateio inteiro.
  O filtro por categoria ou por centro acha a conta por qualquer linha do rateio. Os relatórios por
  categoria somam pelas linhas.
- **Compatibilidade**: a conta com rateio guarda em `categoria_id` e `centro_custo_id` os de maior valor (no
  empate, o primeiro), para as telas e exportações que leem um só. Sem rateio, nada muda.
- O cálculo (dividir e conferir) fica numa função pura, `lib/financeiro/rateio.ts`. O contas a pagar vai usar
  a mesma quando ganhar rateio (PROP-FN1).

### 1.7 O que fica de fora da Nova conta

| Item | Por quê |
|---|---|
| Escolher tipo ao abrir (serviço, produto, diversa) | Serviço com nota já tem caminho; produto com nota o Frivo não emite |
| Consulta de crédito do cliente | Integração paga, fora do pedido |
| Parcelamento "1x" | É o À vista com outro vencimento |
| NSU da maquininha | O Frivo não concilia cartão |
| Atalhos de repetição pelo uso recente | Os atalhos são fixos e iguais para todos |

Também fora: nota fiscal, boleto automático por ocorrência (continua pela lista, conta a conta ou em lote) e
a lista por competência (entra na Parte 2, como opção do período).

## Parte 2. Lista

```
Contas a receber                                              [Exportar ▾]  [Nova conta]
[‹ Dezembro de 2026 ›] por Vencimento ▾   [Pesquisar no período      ]  [Conta bancária ▾]  [Mais filtros]
 Vencidos        Vencem hoje       A vencer           Recebidos        Total do período
 R$ 0,00         R$ 0,00           R$ 36.633,36       R$ 0,00          R$ 36.633,36
 0 contas        0 contas          12 contas          0 contas         12 contas
☐ Vencimento  Recebimento  Lançamento                                       Valor    A receber  Situação  ⋮
☐ 15/12/2026  —            Manutenção corretiva: troca do capacitor          616,68     616,68  A vencer
                           Academia Movimento · Serviços avulsos · 1 de 3 · CR-954/1
☐ 10/12/2026  10/12/2026   Contrato de manutenção                            980,00       0,00  Recebido
                           Cond. Bosque dos Ipês · Contratos · Contrato CT-43
```

| Peça | Hoje | Proposta |
|---|---|---|
| Período | Sempre pelo vencimento | "por" Vencimento, Recebimento, Competência ou Criação. Os cards seguem a escolha |
| Conta bancária | "Banco" em Mais filtros, texto livre no campo antigo | Seletor do cadastro na barra (uma, várias ou todas). O texto antigo entra na busca, para as contas velhas que só têm ele. Sai o filtro de texto |
| Busca | Número, descrição, cliente | + código de referência |
| Mais filtros | Cliente, categoria, forma, banco, valor, status, aviso, cancelados | + centro de custo, origem (lançamento manual, contrato, medição, OS ou orçamento, renegociação, repetição), previsão. Categoria e centro agrupados pelo grupo do plano e achando também pelo rateio |
| Colunas | Vencimento, Nº, Cliente, Descrição, Situação, Valor, Em aberto | Vencimento, **Recebimento**, **Lançamento** ("1 de 3" no começo e a descrição; embaixo cliente · categoria ou "2 categorias" · número · origem), Valor, A receber, Situação. Nº, Cliente, Categoria, Centro de custo, Competência e Previsão ficam no "Colunas" para quem quiser separadas |
| Ordenar | Pelos cabeçalhos | O cabeçalho Lançamento ordena por cliente ou descrição |
| Celular | Cartão com valor em verde e a primeira tela sem nenhuma conta | Ver Parte 6 |

**Previsão de recebimento** (resposta 2, entra): data em que o cliente disse que paga. Opcional, não
mexe no vencimento, no status nem nos juros do boleto; serve para o fluxo de caixa e para a cobrança. Entra
no Editar, no lote e como coluna e filtro.

## Parte 3. Ações da linha e em lote

### 3.1 Linha

O mesmo conjunto de hoje, em grupos, sem item morto. O que não se aplica à conta some do menu, em vez de
aparecer desabilitado com ⓘ.

```
Receber…
Editar
Duplicar
─────────────
Emitir boleto          (ou Baixar boleto, se já emitido)
Enviar cobrança…       (WhatsApp ou e-mail, uma janela)
Emitir recibo          (só recebida)
─────────────
Parcelar
Renegociar             (ou Desfazer renegociação)
─────────────
Estornar recebimento   (só com recebimento)
Cancelar
Excluir
```

- **Duplicar** é novo: abre a Nova conta preenchida com os dados da conta, sem anexo e sem recebimento.
- **Enviar cobrança…** junta os dois itens de hoje (WhatsApp e e-mail) numa janela com o canal e a
  mensagem. Some a linha quebrada em duas.
- Uma lista só de ações por conta, usada pela linha, pelo cartão do celular e pela gaveta (Parte 4).

### 3.2 Lote

| Ação | Hoje | Proposta |
|---|---|---|
| Receber | "Dar como recebido" | "Receber…": data, forma, conta bancária. Só as em aberto; as outras são contadas e ficam de fora |
| Estornar recebimento | Só na linha | Em lote, com motivo |
| Alterar vencimento | "Editar vencimento", por data ou ±dias | O mesmo, renomeado |
| Alterar previsão | Não existe | Uma data para todas, ou limpar (resposta 2) |
| Alterar valor | Não existe | Novo valor ou reajuste em %. Só as em aberto sem recebimento parcial e sem boleto emitido (boleto emitido pede cancelar o boleto antes) |
| Alterar conta bancária | Não existe | Seletor do cadastro |
| Alterar categoria e centro de custo | Não existe | Seletor do cadastro, só categorias de receita. Contas com rateio ficam de fora (o rateio se muda na conta) |
| Emitir boletos / Baixar boletos | Só na linha | Emitir para as marcadas sem boleto; baixar todos num PDF só |
| Enviar cobrança | Só na linha | Por e-mail, para as marcadas, uma mensagem por cliente |
| Renegociar | Botão fixo, desabilitado, com aviso laranja permanente | Fica no menu; com clientes diferentes, o aviso aparece só ao clicar |
| Exportar as marcadas | Não existe | CSV e relação em PDF (Parte 5) só das marcadas |
| Cancelar | "Cancelar cobranças", com motivo | "Cancelar contas", com motivo |

Regras do lote, as que já valem hoje para as três ações (`lib/financeiro/acoes-lote.ts`) e passam a valer
para as novas:

- cada ação pega só as contas que a ação da linha aceitaria; as outras entram no resumo com o motivo, que a
  janela mostra antes de confirmar;
- tela e servidor usam as mesmas regras puras: não nasce um segundo caminho;
- cada conta grava no próprio histórico, como se a ação fosse feita nela;
- permissão igual à da ação da linha;
- a peça é comum com o contas a pagar: as ações novas entram para os dois lados quando fizerem sentido lá
  (alterar valor, conta, categoria), com o rótulo de cada lado.

## Parte 4. Gaveta

A gaveta já mostra mais que o Conta Azul. Ela ganha ações e os campos novos:

```
Conta a receber CR-954/1                                        ×
Academia Movimento                               R$ 616,68  A vencer
Manutenção corretiva: troca do capacitor · 1 de 3
[Receber…]  [Emitir boleto]  [Editar]  [⋮]
DADOS DA CONTA   Competência · Vencimento · Previsão · Recebida em · Forma · Conta bancária
                 Categoria · Centro de custo · Código de referência
RATEIO · PARCELAS · RECEBIMENTOS · ANEXOS · DOCUMENTOS · HISTÓRICO
```

- Botões: a ação principal pelo estado (Receber se em aberto; Emitir recibo se recebida), a cobrança e o
  Editar. O ⋮ é o mesmo menu da linha (Parte 3).
- O valor fica na cor do texto; a cor fica só no chip da situação.
- "1 de 3" no lugar de "1/3" e de "parcela 1/3".
- Seção Anexos (Parte 1).

## Parte 5. Relatórios


O botão "Exportar" vira "Exportar ▾", com a lista filtrada:

| Opção | O quê |
|---|---|
| Planilha (CSV) | O de hoje, com as colunas novas |
| Relação de contas (PDF) | Para imprimir ou mandar ao contador: agrupada por vencimento ou por cliente, com subtotais e o filtro aplicado no cabeçalho. Gerada com o `pdf-lib`, que o Frivo já usa |

Relatórios gerais (resultado, DRE) são de outra sessão do financeiro. A tela de Inadimplentes e a análise de
inadimplentes ficaram para depois (resposta 8).

## Parte 6. Padrão visual e vocabulário

Vale para Contas a receber e, onde a peça é comum (`CardResumo`, `MenuAcoes`, `PainelTotais`), para todas as
listas que a usam, conferidas no mesmo PR. Regras do `docs/design-system.md` que a lista hoje não cumpre e o
que muda:

| Hoje | Proposta |
|---|---|
| Ícone decorativo ao lado do título | Sai |
| Cada card com ícone de uma cor e ⓘ | Sem ícone. Rótulo, valor em `text-ink`, quantidade em `text-ink-muted`. Só "Vencidos" acima de zero leva o valor em vermelho. Card ativo: borda do acento. A explicação vai no `title`, não num ⓘ por card |
| Valor em verde para conta a vencer | Dinheiro sempre na cor do texto; verde só no chip "Recebido" |
| Celular: título, dois botões, filtros e cinco cards antes da primeira conta | Título com "Nova conta" ao lado; Exportar no ⋮; período e busca numa linha; cards numa faixa de uma linha que rola para o lado; a primeira conta aparece na primeira tela |
| Menu com texto quebrado e centralizado | Item numa linha, alinhado à esquerda; texto longo encurta |
| Aviso laranja fixo na barra do lote | Só quando a ação pedida não serve |

Vocabulário único, o mesmo na lista, nos cards, no painel de totais, na paginação, no lote e na gaveta:

| Uma coisa | Um nome | Sai |
|---|---|---|
| O registro | conta | "cobrança" nos totais, paginação e lote |
| Registrar o dinheiro | Receber… | "Dar como recebido", "Informar recebimento" |
| Desfazer o recebimento | Estornar recebimento | "definir em aberto" |
| Mudar a data | Alterar vencimento | "Editar vencimento" |
| Tirar do jogo | Cancelar contas | "Cancelar cobranças" |
| A conta onde entra o dinheiro | Conta bancária | "Banco", "Banco / conta" |

## 7. Mapa do banco

Tudo aditivo e idempotente: um arquivo em `prisma/sql/` por PR, rodado antes do merge, com o teste que roda
o arquivo duas vezes sobre o schema do Prisma (como `sql-contas-pagar-recorrentes.test.ts`). Nenhuma coluna
existente muda e nenhum dado é reescrito. O único INSERT é o da categoria padrão de contrato (1.5, passo 5).

| PR | Tabela | O que entra | Para quê |
|---|---|---|---|
| 1 | `contas_receber` | `data_competencia` DATE e índice (`empresa_id`, `data_competencia`) | Competência. As contas antigas ficam vazias; onde precisar de data, vale o vencimento |
| 1 | `contas_receber` | `codigo_referencia` VARCHAR(60) | Código de referência |
| 2 | `categorias_financeiras` | `tipo` TEXT (RECEITA ou DESPESA; vazio = a classificar), `grupo` BOOLEAN NOT NULL DEFAULT false, `grupo_id` TEXT (FK para a própria tabela, RESTRICT), `codigo` VARCHAR(20), índice (`empresa_id`, `tipo`) | Plano de categorias. As existentes ficam vazias: "A classificar" |
| 2 | `categorias_padrao` (nova) | `empresa_id`, `origem` (CONTRATO, FATURA, MEDICAO), `categoria_id`; único (`empresa_id`, `origem`) | Categorias padrão. As despesas de campo continuam no mapa de Configurações |
| 3 | `conta_receber_rateios` (nova) | `empresa_id`, `conta_receber_id` (CASCADE), `categoria_id`, `valor`, `percentual`, `ordem` | Rateio por categoria |
| 3 | `conta_receber_rateio_centros` (nova) | `empresa_id`, `rateio_id` (CASCADE), `centro_custo_id`, `valor`, `percentual` | Rateio de centro de custo dentro da linha |
| 4 | `contas_receber_recorrencias` (nova) | a regra, sempre com `ocorrencias`, e o rateio em % (JSONB) | Repetir lançamento |
| 4 | `contas_receber` | `recorrencia_id` (FK, SET NULL), `recorrencia_numero` INT, único (`recorrencia_id`, `ref_ano`, `ref_mes`) | "5 de 12" e trava contra conta em dobro. Nulos não conflitam; o único de contrato (`contrato_id`, `ref_ano`, `ref_mes`) não é afetado |
| 5 | `conta_receber_anexos` (nova) | no desenho do `OsAnexo`, arquivo fora do banco | Aba Anexo |
| 6 | `contas_receber` | `previsao_recebimento` DATE | Previsão de recebimento |

Rascunho das partes que mudaram desde a primeira versão (o resto segue o padrão de
`2027-01-04_contas_pagar_recorrentes.sql`, com FK guardada por `conrelid` em `DO $$`):

```sql
-- PR 2: plano de categorias
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "tipo" TEXT;
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "grupo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "grupo_id" TEXT;
ALTER TABLE "categorias_financeiras" ADD COLUMN IF NOT EXISTS "codigo" VARCHAR(20);
CREATE INDEX IF NOT EXISTS "categorias_financeiras_empresa_id_tipo_idx" ON "categorias_financeiras" ("empresa_id", "tipo");
-- CHECK ("tipo" IS NULL OR "tipo" IN ('RECEITA','DESPESA')), guardado por conrelid
CREATE TABLE IF NOT EXISTS "categorias_padrao" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "categorias_padrao_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "categorias_padrao_empresa_id_origem_key" ON "categorias_padrao" ("empresa_id", "origem");
-- O único INSERT: liga "contrato" à categoria ativa chamada "Contrato" (a mais antiga), onde existir,
-- reproduzindo a regra de hoje. ON CONFLICT DO NOTHING: rodar de novo não muda nada.

-- PR 3: rateio
CREATE TABLE IF NOT EXISTS "conta_receber_rateios" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conta_receber_id" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "percentual" DECIMAL(7,4) NOT NULL,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "conta_receber_rateios_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "conta_receber_rateios_conta_categoria_key"
    ON "conta_receber_rateios" ("conta_receber_id", "categoria_id");
CREATE INDEX IF NOT EXISTS "conta_receber_rateios_empresa_categoria_idx" ON "conta_receber_rateios" ("empresa_id", "categoria_id");
CREATE TABLE IF NOT EXISTS "conta_receber_rateio_centros" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "rateio_id" TEXT NOT NULL,
    "centro_custo_id" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "percentual" DECIMAL(7,4) NOT NULL,
    CONSTRAINT "conta_receber_rateio_centros_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "conta_receber_rateio_centros_rateio_centro_key"
    ON "conta_receber_rateio_centros" ("rateio_id", "centro_custo_id");

-- PR 4: a regra da repetição sempre tem fim
--   "ocorrencias" INTEGER NOT NULL (1 a 120), "rateio" JSONB; sem fim_ano/fim_mes e sem pausa
--   (Personalizar "até mês/ano" vira o número de vezes na tela).

-- PR 6: previsão
ALTER TABLE "contas_receber" ADD COLUMN IF NOT EXISTS "previsao_recebimento" DATE;
```

Respostas do checklist de multiempresa, para cada PR de código:

1. **Os dados ficam isolados por empresa?** Sim. Tudo o que é novo tem `empresa_id`. Cliente, categoria,
   centro de custo e conta bancária são conferidos como da empresa ao gravar (`ref-empresa`), como hoje. O
   grupo de uma categoria é da mesma empresa e do mesmo tipo.
2. **Muda algo por empresa?** Plano de categorias, categorias padrão e conta padrão são de cada empresa. No
   código ficam só o plano sugerido (ponto de partida, editável) e os atalhos de repetição.
3. **Muda o banco?** Sim, só aditivo (acima).
4. **Afeta dados que já existem?** Não. Nenhum UPDATE na publicação. Categorias antigas ficam "A
   classificar" e aparecem nos dois lados. "Dividir categoria" é o único passo que reescreve contas, e só
   roda com o OK do Edione, na tela (1.5). "Parcela 2/3" vira "2 de 3" só nas contas novas.
5. **Ação na publicação?** Rodar o SQL do PR antes do merge. Antes do PR 2, rodar o script de uso das
   categorias e mandar o resultado ao Edione.

## 8. Como entra (fase 2)

Um PR por vez, na ordem:

| PR | O quê | Banco |
|---|---|---|
| 1 | Parte 1, a tela: blocos, ordem, campo de dinheiro, competência, código de referência, Parcelamento num seletor só, intervalo (mensal ou a cada N dias), "2 de 3" com a função única (lista, gaveta, e-mail, WhatsApp, boleto), rodapé fixo com Salvar ▾, Editar com os campos novos | Sim |
| 2 | Parte 1, plano de categorias: tipo, grupos, abas, Cadastrar ▾, A classificar, plano sugerido, categorias padrão, seletores filtrando por tipo | Sim |
| 3 | Parte 1, rateio: chave, linhas, rateio de centro, "2 categorias", filtros e gaveta | Sim |
| 4 | Parte 1, repetir lançamento: módulo comum de recorrência, regra com fim, geração de todas de uma vez com trava, editar e cancelar com alcance, "5 de 12" | Sim |
| 5 | Parte 1, anexo | Sim |
| 6 | Parte 2, lista: colunas, período "por", conta bancária, filtros novos, previsão (lista, Editar, lote) | Sim |
| 7 | Partes 3 e 4: menu agrupado, Duplicar, Enviar cobrança, lote novo, gaveta com ações | Não |
| 8 | Parte 5: Exportar ▾ com a relação em PDF | Não |
| — | Parte 6 vai junto de cada PR, na tela que ele toca. As peças comuns (`CardResumo`, `MenuAcoes`) vão num PR próprio, com as outras listas conferidas | Não |

Prints antes e depois em 1366 e 390 em cada PR. Testes no padrão do contas a pagar: regras puras, PostgreSQL
real (gerar sem duplicar, duas rodadas ao mesmo tempo, conta recebida intocada, isolamento por empresa, lote
que pula as contas que não servem, rateio fechando em centavos nas parcelas), o SQL rodando duas vezes e a tela num DOM de verdade.
