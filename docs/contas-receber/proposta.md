# Contas a receber: proposta

Fase 1, só documento. O diagnóstico está em `diagnostico.md` e as perguntas em `perguntas.md`.

**Regra desta fase (Edione, 09/12, 19:17).** Contas a receber segue o Conta Azul de perto: a mesma ordem, os
mesmos campos, o mesmo caminho e as mesmas opções, porque o Edione e a equipe já trabalham assim. O que muda é
só a casca: componentes, cores e identidade do Frivo, sem a marca e sem os textos de ajuda deles (as dicas ⓘ
são escritas pelo Frivo). As melhorias próprias do Frivo ficam para depois que o financeiro estiver 100%
concluído. Na prática:

- **não se inventa** nada que o Conta Azul não tenha;
- **não se tira** o que o Frivo já tem e o Conta Azul não (perda, renegociação, boleto com Pix, recibo, origem
  com link, histórico): fica onde está, sem crescer;
- onde o Frivo não tem como fazer igual, a diferença fica escrita, com o motivo (seção 1.7 e o fim de cada
  parte);
- prints do Conta Azul nunca entram no repositório.

As respostas do Edione às perguntas estão em `perguntas.md` e já estão aplicadas aqui. Inadimplentes ficou
para depois (resposta 8).

| Parte | O quê | Banco |
|---|---|---|
| 1 | Nova receita: a tela do Conta Azul, com competência, código, rateio, repetir, anexo e o plano de categorias | Sim |
| 2 | Lista: barra, cards, colunas e Mais filtros como no Conta Azul, com a previsão | Sim (previsão) |
| 3 | Ações em lote e seleção como no Conta Azul | Não |
| 4 | Relatórios, Exportar e Imprimir | Não |
| 5 | Identidade e vocabulário (corre junto das outras) | Não |

## Parte 1. Nova receita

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

**Entrada.** O botão da lista vira **Nova receita ▾**, igual ao do Conta Azul (pergunta 9, Edione 09/12, 23:25),
e a tela se chama **Nova receita**. Cada opção leva a um lugar que existe no Frivo:

| Opção | Leva a |
|---|---|
| Receita de serviço | A fila **OS a faturar** (`/ordens?faturar=os`). A venda de serviço com nota nasce do Faturar da OS (ou do orçamento); não há venda avulsa de serviço. Sem acesso às OS, a opção fica apagada, com o motivo |
| Receita de produto | Esta tela, já com a categoria de venda de produtos ("Receita de Produtos" no plano padrão), quando a empresa tem uma. O Frivo não emite nota de produto. Confirmado pelo Edione (10/12) |
| Receita diversa | Esta tela |

O "Preencher com a ajuda da IA" do Conta Azul fica de fora por enquanto.

### 1.2 A tela

```
‹ Nova receita                                                          ×
┌ Informações do lançamento ─────────────────────────────────────────────┐
│ Cliente *                                                              │
│ Data de competência * ⓘ │ Descrição *                       │ Valor *  │
│ [ ] Habilitar rateio │ Categoria *  │ Centro de custo     │ Código de referência ⓘ │
│   ligado: "Categoria e centro de custo" com linhas Categoria │ Valor │ % │   │
│           Centro de custo │ Rateio de centro de custo, e "+ Adicionar categoria" (1.6)  │
└────────────────────────────────────────────────────────────────────────┘
  [ ] Repetir lançamento? ⓘ
┌ Condição de pagamento ──────────────────────────────────────────────────┐
│ Desligado: Parcelamento * │ Vencimento * │ Forma de pagamento │ Conta de recebimento (padrão) │
│            [ ] Informar NSU?                                            │
│   parcelado: 1º vencimento, Intervalo entre parcelas, "Parcelas (3)"   │
│ Ligado:    Configurações de repetição * (usadas por último + Personalizar…) │
│            Cobrar sempre no │ 1º vencimento * │ Forma │ Conta de recebimento │
│            "Recorrências previstas (12)"                                │
└────────────────────────────────────────────────────────────────────────┘
┌ Observações │ Anexo ────────────────────────────────────────────────────┐
└────────────────────────────────────────────────────────────────────────┘
[Voltar]                                              [Salvar | ▾]  (rodapé fixo)
```

No celular: a mesma ordem, numa coluna, com as colunas curtas lado a lado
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
  passam a receber a categoria padrão de cada operação (1.5).
- **Habilitar rateio**: chave à esquerda da Categoria. Ligada, Categoria e Centro de custo dão lugar ao bloco
  de rateio (1.6).
- **Centro de custo**: opcional, como hoje.
- **Código de referência**: opcional, até 60 caracteres. ⓘ "Número que o cliente usa para identificar a
  cobrança, como o pedido de compra." Aparece na gaveta da conta e entra na pesquisa da lista.

**Condição de pagamento**

- **Parcelamento**: um seletor só, como no Conta Azul: À vista, 1x, 2x … 48x. Sai a dupla de botões "À vista /
  Parcelado". 1x é uma parcela só com vencimento próprio.
- **À vista**: Vencimento obrigatório, padrão igual à data de competência (muda junto enquanto ninguém mexeu
  nele).
- **Parcelado**: o Vencimento vira **1º vencimento** (padrão: competência + 30 dias, como no Conta Azul) e aparece **Intervalo entre
  parcelas**: "Mensal, mesmo dia" (padrão, o de hoje) ou "A cada N dias" (com o campo de dias, padrão 30).
  Mensal, mesmo dia: dia 31 em mês curto cai no último dia, como hoje. A tabela "Parcelas (N)", que o Frivo já tem, fica recolhida e mostra "1/3",
  vencimento, valor e a soma; continua editável, com a mesma validação do servidor (`motivoPlanoInvalido`).
- **Forma de pagamento**: como hoje.
- **Conta de recebimento** (o nome do Conta Azul; é a conta bancária do cadastro): já vem a padrão da empresa
  (#636), com a marca "Padrão". Sem padrão cadastrada, vazia.
- **Informar NSU?**: caixa que abre o campo NSU (até 40 caracteres), como no Conta Azul. O Frivo só guarda e
  mostra; não concilia cartão.
- **Repetir lançamento?** (chave acima do título "Condição de pagamento", na posição do Conta Azul, igual nos
  dois lados; `docs/contas-pagar/componente-comum.md`, item 3): ligada, troca o parcelamento pela repetição. Os dois não
  se combinam.
  - **Configurações de repetição**: o mesmo seletor do contas a pagar (`CamposRecorrencia`), **sempre com
    fim** (resposta 1). Como no Conta Azul, a lista mostra as configurações que a empresa usou por último
    (por exemplo "Mensal: 12 vezes") e **Personalizar…**: repetir a cada N, a frequência, e término após N
    ocorrências. Sem "sem data para terminar" e sem "até mês/ano". As frequências seguem as do Conta Azul
    (prints listados em `perguntas.md`). O componente recebe as opções por parâmetro; o
    contas a pagar continua como está. Limite de 120 ocorrências, numa constante do módulo.
  - **Cobrar sempre no** e **1º vencimento** andam juntos, como no contas a pagar; fim de semana segue o
    ajuste da regra.
  - **Recorrências previstas (N)**: a prévia que o componente do contas a pagar já tem, recolhida, com
    "1/12", vencimento, descrição com a competência e valor.

**Observações e Anexo**: duas abas. Anexo aceita PDF e imagem, mais de um arquivo, no armazenamento fora do
banco (`docs/arquivos-fora-do-banco.md`), pelas rotas que conferem empresa e permissão.

**Como ficou no PR 5.**

- **Banco** (`prisma/sql/2027-05-22_conta_receber_anexos.sql`): a tabela `conta_receber_anexos`, no desenho de
  `os_anexos` e `orcamento_anexos` com o arquivo fora do banco: empresa e conta em CASCADE, nome, tipo (lido dos
  bytes), tamanho, `chave_arquivo`, `sha256`, `conteudo` vazio, `arquivo_pendente`, quem enviou (SET NULL) e
  quando. Índices com os nomes que o Prisma daria (`…_conta_receber_id_idx`, `…_empresa_id_idx`,
  `…_chave_arquivo_idx`). Sem armazenamento ligado, o arquivo fica no banco e a linha sai pendente, como nos
  outros anexos. Só cria; nenhum INSERT nem UPDATE.
- **Rotas**: `GET` e `POST /api/contas-receber/[id]/anexos` (lista; envia um ou mais no campo `arquivo`) e `GET` e
  `DELETE /api/contas-receber/[id]/anexos/[anexoId]` (baixa; apaga), com a permissão das contas a receber. A conta
  e o anexo são sempre da empresa da sessão: outra empresa, outra conta ou conta excluída dão 404. A conta
  cancelada, a recebida e o lançamento parcelado aceitam anexo (o comprovante chega depois e o registro continua).
  PDF e imagem (JPG, PNG, WEBP, HEIC, GIF), até 5 MB cada, os limites dos anexos do Frivo, com o tipo decidido
  pelos bytes. Um arquivo recusado recusa o envio inteiro, com o nome dele no campo `anexos`. Apagar tira a linha
  e deixa o arquivo no armazenamento, como os anexos da OS e da proposta (Fase 1; a limpeza é a Fase 3). Enviar e
  apagar entram na linha do tempo da conta ("Anexo adicionado", "Anexo removido").
- **Nova receita**: o bloco de Observações vira as abas "Observações" e "Anexo" (o componente
  `components/financeiro/lancamento/bloco-anexos.tsx`). Na aba Anexo, escolher ou arrastar, mais de um, e a lista
  com nome, tamanho e [x]. O tipo e o tamanho fora da regra ficam no campo, com o nome do arquivo. Os arquivos
  sobem depois que a conta é criada, um por pedido, na conta que o POST devolve (no parcelado, o lançamento). Se
  um falhar, a conta fica e o aviso diz qual arquivo não foi e que dá para anexar em Editar. "Salvar e clonar"
  reabre sem os anexos. A despesa fica só com Observações até o contas a pagar ter a tabela (o critério do
  rateio, `temAnexo` em `lib/financeiro/lancamento.ts`).
- **Editar**: as mesmas abas, e a aba Anexo conta os arquivos da conta, como na Nova receita. Na aba Anexo, os
  anexos da conta com baixar e [x], e o escolher/arrastar. Cada arquivo é gravado na hora, como na OS; o [x]
  pergunta antes. Salvar e Cancelar valem para os campos.
- **Gaveta**: a seção "Anexos", com nome, tamanho e o link de baixar. Na parcela, os do lançamento aparecem
  também, marcados "do lançamento".
- **Repetir lançamento (PR 4) com anexo**: os arquivos vão para a 1ª ocorrência. O POST da repetição devolve as
  contas criadas, sem um lançamento que as junte, e a 1ª é a que o usuário está vendo ao salvar. As outras
  ocorrências não copiam o arquivo (um contrato anexado uma vez não vira doze).
- **Fica para depois**: a aba Anexo na despesa (falta a tabela do contas a pagar). Abrir o arquivo na própria
  tela (visualizar) em vez de baixar. Apagar o arquivo do armazenamento ao tirar o anexo (Fase 3).

Prints (banco de demonstração, dados e arquivos fictícios):

| | 1366 | 390 |
|---|---|---|
| Nova receita, antes: só Observações | ![](prints/anexo-antes-nova-receita-1366.png) | <img width="240" src="prints/anexo-antes-nova-receita-390.png"> |
| Nova receita: a aba Anexo com dois arquivos escolhidos | ![](prints/anexo-depois-nova-receita-1366.png) | <img width="240" src="prints/anexo-depois-nova-receita-390.png"> |
| Gaveta: a seção Anexos e o histórico | ![](prints/anexo-depois-gaveta-1366.png) | <img width="240" src="prints/anexo-depois-gaveta-390.png"> |
| Editar: a aba Anexo com os arquivos da conta | ![](prints/anexo-depois-editar-1366.png) | <img width="240" src="prints/anexo-depois-editar-390.png"> |

**Salvar**

| Botão | Faz | Aviso |
|---|---|---|
| Salvar | Grava e volta para a lista | "Receita criada." / "3 parcelas criadas." / "12 receitas criadas." |
| ▾ Salvar e clonar | Grava e reabre a tela com tudo preenchido, menos o anexo | o mesmo |
| ▾ Salvar e nova em branco | Grava e reabre a tela vazia (competência hoje, conta de recebimento padrão) | o mesmo |
| Voltar | Volta para a lista; com algo digitado, a pergunta de sair sem salvar que já existe (`ProtegerSaida`) | |

Erro de validação fica no campo (padrão `erro-no-campo`), nunca em toast.

### 1.3 O número da conta no conjunto ("1/12")

O formato é o do Conta Azul e já é o do Frivo de hoje: **"2/3"**. O conteúdo é o da pendência do Edione: toda
conta gerada, parcela ou repetição, mostra o número dela no conjunto. Um formato e uma função só,
`rotuloNoConjunto(n, total)` em `lib/financeiro/parcelas.ts`. Ela é usada na lista, na gaveta, no editor de
parcelas, na prévia da repetição, na mensagem de cobrança (e-mail e WhatsApp) e na mensagem do boleto Inter
(`lib/financeiro/boleto-server.ts`) (resposta 7).

Na lista, como no Conta Azul, o número vem **no começo** do resumo do lançamento: "2/3 - Manutenção
corretiva…". Assim ele nunca some quando o texto é cortado.

**Como ficou no PR 1.** A descrição gravada continua com o sufixo: assim o e-mail e o WhatsApp de cobrança
(que mandam a descrição), a exportação e o recibo continuam com o número sem mexer em cada um. A lista e a
gaveta mostram "2/3 - descrição" (o sufixo é tirado só na tela) e a mensagem do boleto Inter começa por
"Parcela 2/3" (`mensagemBoletoDaConta`).

| | Parcela | Ocorrência da repetição |
|---|---|---|
| Número da conta | "CR-950/2" (como hoje) | número próprio, "CR-951" (cada ocorrência é uma conta independente) |
| Na descrição gravada | A descrição digitada com o sufixo "— parcela 2/3", como hoje (o e-mail, o WhatsApp, a exportação e o recibo levam o número por ela). Na lista e na gaveta o sufixo sai da exibição: o número vem na frente, pelo rótulo (`resumoDoLancamento`) | A descrição digitada; a competência fica no campo de competência |
| Rótulo | "2/3" | "5/12" (sempre com o total: a repetição tem fim) |
| De onde vem | `parcela_numero` / `parcela_total` (já existem) | `recorrencia_numero` (novo) e o número de ocorrências da regra |

### 1.4 Como a repetição gera as contas

O motor do contas a pagar, espelhado, sem caminho paralelo para as datas:

- a regra guarda o que se repete: cliente, descrição, valor de cada ocorrência, categoria, centro de custo,
  conta de recebimento, forma de pagamento, código de referência, observação, rateio, a cada N, a
  frequência (as do Conta Azul), dia, ajuste de fim de semana, início e número de ocorrências;
- cada ocorrência é uma **conta a receber inteira e independente**, "em aberto" (`A_RECEBER`), com número,
  boleto, recebimento e histórico próprios; receber ou cancelar uma não mexe nas outras;
- competência da ocorrência n = competência inicial + (n − 1) × passo, que vai para a data de competência;
- como sempre há fim, nascem todas de uma vez, na mesma transação. Não precisa de horizonte nem de cron;
- trava contra conta em dobro: índice único (regra, número da ocorrência). Vale para qualquer frequência,
  mesmo se o Conta Azul tiver uma menor que o mês;
- editar uma ocorrência pergunta o alcance ("só esta" ou "esta e as próximas em aberto"); cancelar também.
  Conta recebida nunca muda. Isso vem no PR 4 (seção 7).

As funções de data (`somarMeses`, `diaDoMes`, `ajustarFimDeSemana`) e as de regra (`validarRegra`,
`previaDaRegra`, `atalhoDaRegra`, `textoRepeticao`) saem de `conta-pagar-recorrencia.ts` para um módulo comum
`lib/financeiro/recorrencia.ts`, usado pelos dois lados. O servidor de cada lado continua seu.

**Como ficou no PR 4.**

- **Módulo comum** (`lib/financeiro/recorrencia.ts`): as funções de data e de regra saíram de
  `conta-pagar-recorrencia.ts`, que agora reexporta as mesmas (o contas a pagar não muda). A regra com fim é
  nova: a cada N dias, semanas, meses ou anos, de 2 a 120 ocorrências. Mês e ano vencem no dia do 1º
  vencimento (dia 31 em mês curto cai no último dia); dia e semana contam a partir dele.
- **Banco** (`prisma/sql/2027-05-21_contas_receber_recorrencias.sql`): a tabela `contas_receber_recorrencias`
  (o rateio vai nela em %) e, em `contas_receber`, `recorrencia_id` e `recorrencia_numero` com o índice único
  (regra, número). Apagar a regra não apaga as contas (SET NULL).
- **Criar**: `repeticao` no POST de `/api/contas-receber`, que não se combina com parcelas. A regra e todas as
  ocorrências nascem numa transação, com os números reservados de uma vez. Cada uma grava o rateio dela e o
  evento "Repetição 5/12". A descrição fica como foi digitada. O boleto começa por "Cobrança 5/12", o e-mail e o
  WhatsApp levam "descrição — 5/12", e a lista, a gaveta e a exportação mostram "5/12".
- **Tela**: a chave "Repetir lançamento?" acima de Condição de pagamento, só na receita por enquanto. Ligada,
  o Parcelamento sai, o valor vira "Valor de cada ocorrência", e entram "Configurações de repetição" (as usadas
  por último neste navegador, os atalhos e "Personalizar…"), "Cobrar sempre no" ao lado do "1º vencimento"
  (só com mês e ano; escolher o dia leva o 1º vencimento para ele, e a data nova traz o dia dela) e a prévia
  recolhida "Recorrências previstas (N)".
  As peças ficam em `components/financeiro/lancamento/bloco-repeticao.tsx`, sem lógica de receita.
- **Editar e Cancelar**: na ocorrência com próximas em aberto, a pergunta "Só esta" ou "Esta e as próximas em
  aberto". A mudança vai para as seguintes sem recebimento, boleto emitido ou nota, e para a regra. As datas
  e o cliente não vão junto.
- **Fica para depois**: a despesa adotar a regra com fim (a chave e o encaixe "Valor a confirmar" já estão
  prontos no formulário). O ajuste de fim de semana não aparece na tela, como no Conta Azul: a regra guarda
  "manter" e a rota aceita o campo.

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Nova receita, antes | ![](prints/repetir-antes-nova-receita-1366.png) | <img width="240" src="prints/repetir-antes-nova-receita-390.png"> |
| Repetir lançamento? ligado, com a prévia aberta | ![](prints/repetir-depois-nova-receita-1366.png) | <img width="240" src="prints/repetir-depois-nova-receita-390.png"> |
| Personalizar… | ![](prints/repetir-depois-personalizar-1366.png) | <img width="240" src="prints/repetir-depois-personalizar-390.png"> |
| Lista: "1/12" … "12/12" | ![](prints/repetir-depois-lista-1366.png) | <img width="240" src="prints/repetir-depois-lista-390.png"> |
| Gaveta: Repetição 5/12 | ![](prints/repetir-depois-gaveta-1366.png) | <img width="240" src="prints/repetir-depois-gaveta-390.png"> |
| Editar a 5/12: a pergunta do alcance | ![](prints/repetir-depois-editar-1366.png) | <img width="240" src="prints/repetir-depois-editar-390.png"> |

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
- **Quem vê o quê**: a receita (Nova receita, Editar, lote, filtro da lista) só oferece categorias de receita;
  contas a pagar, compras, despesas de campo e fornecedor só oferecem as de despesa.
- **Configurar categorias padrão** (o botão ao lado do Cadastrar): uma gaveta com uma linha por operação e
  o seletor de categoria do lado certo (receita ou despesa). No Conta Azul, a tela lista as operações
  financeiras: fretes recebidos e pagos, impostos retidos em vendas, descontos incondicionais obtidos e
  concedidos, descontos financeiros obtidos e concedidos, multas recebidas e pagas, juros recebidos e pagos,
  tarifas e perdas. O Frivo tem as mesmas, na mesma ordem, e na frente as quatro que ele lança sozinho:
  mensalidade de contrato, medição aprovada, orçamento aprovado e recebimento de obra. Logo depois vêm as
  quatro despesas que o Frivo lança sozinho (componente comum do pagar, item 5): nota de compra, despesa de
  campo, despesa de veículo e fechamento de comissão. Elas ficam gravadas desde já, e o Contas a pagar passa a
  usar cada uma quando ligar aquela despesa. A nota de compra continua usando antes a categoria aprendida do
  fornecedor, e a despesa de campo continua usando antes o mapa que já existe em Configurações. Hoje a conta
  de contrato procura uma categoria com o
  nome exato "Contrato" (`lib/financeiro-server.ts`), e esse nome fixo sai.
- **Plano padrão**: a mesma estrutura de grupos e a mesma numeração que a equipe usa hoje no Conta Azul:
  17 grupos, três de receita (3.01 a 3.03) e catorze de despesa (4.01 a 4.11 e 5.01 a 5.03), com as
  categorias genéricas de cada um. Ficaram de fora o que era próprio de uma empresa (nomes de pessoas, de
  bancos e de contratos) e os dois grupos sem número de lá, que são de uso interno do sistema deles. Fica em
  código (`PLANO_PADRAO` em `lib/financeiro/plano-categorias.ts`), como as categorias de estoque. Empresa
  nova recebe ao nascer; empresa que já existe recebe pelo botão "Criar o plano padrão" (ou "Completar com o
  plano padrão", que só cria o que falta e pula o nome que já existe). Depois, tudo pode ser renomeado,
  renumerado ou apagado.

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
     desfeito. **Fica para depois do PR 2**: espera o resultado do script (passo 2) e o OK do Edione. Se
     nenhuma categoria for usada nos dois lados, não precisa existir.
5. **O que o Frivo cria sozinho** já nasce com tipo: a categoria de despesa de campo
   (`lib/reembolso/servidor.ts`) nasce como despesa. A conta de contrato passa a usar a categoria padrão
   (acima). Ao publicar, um INSERT, sem UPDATE, liga o padrão "contrato" à categoria "Contrato" de cada
   empresa que já tem uma. Assim nada muda no comportamento de hoje.

**Como ficou no PR 2.**

- **Onde fica**: Financeiro → Cadastros → Categorias financeiras (`/financeiro/categorias`), e a mesma tela em
  Configurações. Ver qualquer usuário vê; cadastrar, editar, classificar e configurar os padrões é de quem
  gerencia as configurações, como hoje.
- **Cadastrar ▾**: Categoria de receita, Categoria de despesa, Grupo de receita, Grupo de despesa e
  "Completar com o plano padrão". O grupo pede número e nome; a categoria pede nome, grupo e cor.
- **Excluir**: grupo com categoria dentro não sai (primeiro mova ou exclua as categorias). Categoria já usada
  em alguma conta, nota, fornecedor ou repetição é inativada em vez de apagada, e o aviso diz isso.
- **O seletor** (Nova receita, Editar, gaveta, conta a pagar, nota de compra) mostra as categorias do lado
  certo em seções por grupo ("3.01 …"), depois "Sem grupo" e "A classificar". Se a conta já tem uma
  categoria do outro lado, ela aparece no fim, sob "Categorias de despesa", para não sumir; gravar uma
  categoria do outro lado ou um grupo é recusado pelo servidor. O "Nova categoria…" do seletor cria já do
  lado certo, com o grupo. O lápis de editar a categoria por dentro do seletor saiu: editar é na tela do
  plano.
- **Categorias padrão**: as quatro operações do Frivo já valem (a conta de contrato, a de medição, a de
  orçamento e a de obra nascem com a categoria configurada; sem configuração, nascem sem categoria, como
  hoje). As quatro despesas automáticas (nota de compra, despesa de campo, veículo e comissão) ficam
  gravadas, e o Contas a pagar as ligou no P2 (`docs/contas-pagar/p2-categorias.md`). As treze operações financeiras ficam gravadas, mas ainda não têm efeito: entram quando o Frivo
  lançar juros, multa, desconto e tarifa como contas separadas. Sem nada gravado, a gaveta sugere a categoria
  do plano padrão de mesmo nome.
- **A classificar**: a aba mostra o uso de cada categoria e a sugestão (receita, despesa ou usada nos dois),
  e o grupo sugerido pelo nome. "Aplicar" grava tipo e grupo só das marcadas.
- **Despesas de campo**: o mapa de Configurações só oferece categorias de despesa (ou ainda a classificar), e
  a categoria que o reembolso cria nasce como despesa.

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
- **Rateio de centro de custo** divide o valor da linha entre centros (centro, valor e %, somando o valor da
  linha), do jeito que o Conta Azul abre esse botão.
- **Parcelado**: cada parcela recebe o rateio na proporção do valor dela. A sobra de centavos de cada parcela vai para a
  linha mais atrás da proporção, e as parcelas somadas fecham com o rateio da conta, por categoria e por centro (VF-25).
  **Repetir**: a regra guarda o rateio em %, e cada ocorrência recebe as linhas dela.
- **Na lista**, a etiqueta de categoria mostra "2 categorias" no lugar do nome, como no Conta Azul, e a gaveta
  mostra o rateio inteiro.
  O filtro por categoria ou por centro acha a conta por qualquer linha do rateio. Os relatórios por
  categoria somam pelas linhas.
- **Compatibilidade**: a conta com rateio guarda em `categoria_id` e `centro_custo_id` os de maior valor (no
  empate, o primeiro), para as telas e exportações que leem um só. Sem rateio, nada muda.
- O cálculo (dividir e conferir) fica numa função pura, `lib/financeiro/rateio.ts`. O contas a pagar vai usar
  a mesma quando ganhar rateio (PROP-FN1).

**Como ficou no PR 3.**

- **Banco** (`prisma/sql/2027-05-20_rateio_contas_receber.sql`): as duas tabelas do mapa, com os nomes de
  índice que o Prisma daria (`…_conta_receber_id_categoria_id_key`, `…_categoria_id_idx`,
  `…_rateio_id_centro_custo_id_key`, `…_centro_custo_id_idx`). Apagar a conta (ou a linha) leva o rateio
  junto. A categoria e o centro de custo são RESTRICT: a categoria usada só numa linha de rateio conta como
  uso, e "Excluir" a inativa em vez de apagar. O centro de custo já só é inativado.
- **Cálculo**: `lib/financeiro/rateio.ts` (puro) confere e divide. A conferência no servidor, a gravação e a
  redistribuição ficam em `lib/financeiro/rateio-receber-server.ts`. A tela confere com as mesmas mensagens, e o
  servidor confere de novo (categoria de receita e centro da empresa, linha a linha). O erro vai para o campo
  `rateio` do resumo de erros.
- **Tela**: o bloco `components/financeiro/lancamento/bloco-rateio.tsx` não sabe de receita. A Nova receita
  liga a chave (a despesa ainda não, sem tabelas no contas a pagar). Ligar leva a categoria e o centro
  escolhidos para a 1ª linha. Desligar, ou remover até sobrar uma linha, traz de volta os da maior linha.
  Mudar o valor da conta leva o rateio junto, na proporção.
- **Editar**: a conta com rateio abre com as linhas. Mudar só o valor não manda o rateio: o servidor
  redistribui na proporção. Mudar só a categoria ou o centro de uma conta com rateio é recusado (409): é nas
  linhas. Desligar manda `rateio: null` e a categoria e o centro escolhidos.
- **Parcelado**: cada parcela grava o rateio dela, na proporção, com a mesma regra de centavos. A parcela
  pequena demais para as linhas é recusada com o motivo. Reajustar as parcelas, mudar o valor pelas retenções
  da medição e acertar o valor das contas vinculadas também redistribuem.
- **Lista e gaveta**: a etiqueta "2 categorias", com os nomes no título. A gaveta mostra a seção "Rateio"
  (categoria, %, valor e centros). O filtro por categoria acha a conta por qualquer linha. O filtro por centro
  de custo é novo na lista e também olha as linhas.
- **Fica para depois**: Repetir com rateio (PR 4). Os relatórios por categoria somando pelas linhas: hoje não
  há um relatório de contas a receber por categoria num lugar só, e ele entra junto com a Parte 4. Outras
  mudanças automáticas de valor fora das já citadas não redistribuem ainda. As tabelas do contas a pagar
  também ficam para depois.
- **Modal**: no Editar, a largura é a do modal e não a da tela, então o bloco vai com `compacto` (linhas
  sempre empilhadas). No "Rateio de centro de custo", no celular, o centro fica sozinho na linha.

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Nova receita, antes | ![](prints/rateio-antes-nova-receita-1366.png) | <img width="240" src="prints/rateio-antes-nova-receita-390.png"> |
| Nova receita com "Habilitar rateio" | ![](prints/rateio-depois-nova-receita-1366.png) | <img width="240" src="prints/rateio-depois-nova-receita-390.png"> |
| Lista: "2 categorias" | ![](prints/rateio-depois-lista-1366.png) | <img width="240" src="prints/rateio-depois-lista-390.png"> |
| Gaveta: seção Rateio | ![](prints/rateio-depois-gaveta-1366.png) | <img width="240" src="prints/rateio-depois-gaveta-390.png"> |
| Editar com rateio | ![](prints/rateio-depois-editar-1366.png) | <img width="240" src="prints/rateio-depois-editar-390.png"> |
| Rateio de centro de custo | ![](prints/rateio-depois-centros-1366.png) | <img width="240" src="prints/rateio-depois-centros-390.png"> |

### 1.7 Onde a Nova receita fica diferente do Conta Azul

| Item | Por quê |
|---|---|
| Consultar cliente no Serasa | Depende de contrato com o Serasa. Fica para depois |
| Receita de serviço e de produto no Nova receita ▾ | Levam à fila OS a faturar e à receita com a categoria de produtos (acima): o Frivo não tem venda avulsa de serviço nem nota de produto |
| Tabela "Parcelas (N)" e "Recorrências previstas" | Já existem no Frivo. Ficam, recolhidas |
| Intervalo entre parcelas com "Mensal, mesmo dia" | Resposta 3 do Edione. "A cada N dias" é o jeito do Conta Azul |
| Textos das dicas ⓘ | Escritos pelo Frivo |

Também fora: nota fiscal e boleto automático por ocorrência (o boleto continua pela lista, conta a conta).

### 1.8 Um formulário só para receita e despesa

Pedido da sessão de Contas a pagar (`docs/contas-pagar/componente-comum.md`): a Nova despesa usa o mesmo
formulário. Desde o PR 1 ele é um componente só, `components/financeiro/lancamento/form-lancamento.tsx`, com o
tipo como parâmetro (`tipo="receita"` ou `"despesa"`). O que o tipo decide fica em `lib/financeiro/lancamento.ts`:

| | Receita | Despesa |
|---|---|---|
| Contraparte | Cliente, obrigatório | Fornecedor, opcional. Os colaboradores num grupo no fim do seletor entram com a Nova despesa (P1 do pagar), que usa as seções do seletor do PR 2 |
| Categorias | as de receita | as de despesa |
| Conta | Conta de recebimento | Conta de pagamento |
| NSU | Sim | Não |
| Grava em | `/api/contas-receber` | `/api/contas-pagar` |
| Avisos | "Receita criada." | "Despesa criada." ("3 parcelas criadas." nos dois) |

**Encaixes da despesa.** O componente não tem lógica de despesa; ele tem lugares onde quem liga a despesa põe
os campos dela e manda o que eles gravam (`extras`):

- ao lado da contraparte: Pedido de compra;
- no fim de Informações do lançamento: Obra;
- abaixo da forma de pagamento: Linha digitável do boleto;
- dentro da repetição: Valor a confirmar. Entra com a repetição, no PR 4.

**Peças comuns dos próximos PRs**, todas com o tipo como parâmetro: o rateio (PR 3), a repetição, sempre com fim
nos dois lados e até 120 vezes (PR 4), o anexo (PR 5), a lista, com a barra vermelha fina à esquerda na linha
vencida nos dois lados (PR 6), e o lote, com "Agendado" só no pagar (PR 7). A conta padrão é uma só para os dois
lados. O "N/M" (`rotuloNoConjunto`) aceita total vazio e mostra só o número.

**Conta obrigatória na baixa** (pergunta 7 do pagar, 10/12). Ao informar recebimento ou pagamento, na linha e
no lote, a conta bancária é obrigatória nos dois lados: é o que faz o saldo das contas bancárias fechar. A regra
é a mesma nos dois lados (`lib/financeiro/conta-obrigatoria.ts`, uma chave por lado), com o mesmo campo
(`CampoContaBancaria`), e o servidor recusa a baixa sem conta. No receber, a janela já vem com a conta (a da
própria conta, senão a padrão da empresa), inclusive ao recuperar uma perda. No lote, "A de cada conta" usa a
conta de cada uma, e a que não tem fica de fora, com o motivo. Os recebimentos antigos sem conta ficam como estão,
e a baixa automática do boleto continua com a conta que o banco informa.

| Tela | Antes | Depois |
|---|---|---|
| Informar recebimento | ![](prints/antes-baixa-receber-1366.png) | ![](prints/depois-baixa-receber-1366.png) |
| Dar como recebido (lote) | ![](prints/antes-lote-receber-1366.png) | ![](prints/depois-lote-receber-1366.png) |
| Informar recebimento (390) | <img width="240" src="prints/antes-baixa-receber-390.png"> | <img width="240" src="prints/depois-baixa-receber-390.png"> |
| Dar como recebido (390) | <img width="240" src="prints/antes-lote-receber-390.png"> | <img width="240" src="prints/depois-lote-receber-390.png"> |

## Parte 2. Lista

A lista segue a do Conta Azul na barra, nos cards, nas colunas e em Mais filtros:

```
Contas a receber
[Nova receita] [Relatórios ▾] [Importar ▾] [Exportar] [Imprimir]
Vencimento                      Pesquisar no período selecionado     Conta
[‹ Dezembro de 2026 ›]          [Pesquisar                    ]     [Selecionar todas ▾]   [Mais filtros ▾]
┌ Vencidos (R$) ┬ Vencem hoje (R$) ┬ A vencer (R$) ┬ Recebidos (R$) ┬ Total do período (R$) ┐
│ 0,00          │ 0,00             │ 36.633,36     │ 0,00           │ 36.633,36             │
└───────────────┴──────────────────┴───────────────┴────────────────┴───────────────────────┘
0 registro(s) selecionado(s)   Renegociar   Ações em lote ▾                               [Colunas]
☐ Vencimento ↕  Recebimento ↕  Resumo do lançamento ↕                    Total (R$) ↕  A receber (R$) ↕  Situação  Forma de pagamento  ⋮
☐ 15/12/2026    —              1/3 - Manutenção corretiva: troca do…         616,68        616,68  A vencer  Pix
                               [Serviços avulsos] Academia Movimento
☐ 10/12/2026    10/12/2026     Contrato de manutenção                        980,00          0,00  Recebido  Boleto
                               [2 categorias] Cond. Bosque dos Ipês · Contrato CT-43
```

| Peça | Hoje | Como fica (igual ao Conta Azul) |
|---|---|---|
| Botões do topo | Exportar, Nova conta | Nova receita (▾ conforme a pergunta 9), Relatórios ▾, Importar ▾, Exportar, Imprimir (Parte 4) |
| Período | "Vencimento", com setas e atalhos | Igual: já é como no Conta Azul |
| Conta | "Banco" em Mais filtros, texto livre no campo antigo | **Conta**, seletor do cadastro na barra ("Selecionar todas" ou algumas). Sai o filtro de texto. O texto antigo entra na busca, para as contas velhas que só têm ele |
| Busca | Número, descrição, cliente | Mais o código de referência |
| Cards | 5 cards soltos, com ícones coloridos e ⓘ | Uma faixa só, com os mesmos 5 rótulos em "(R$)". Sem ícones, com o valor na cor do significado (Parte 5). Continuam filtrando e o selecionado fica marcado |
| Seleção | Barra flutuante no rodapé, com aviso laranja permanente | Em cima da tabela: "N registro(s) selecionado(s)", "Renegociar" e "Ações em lote ▾" (Parte 3). Sem o aviso permanente |
| Colunas | Vencimento, Nº, Cliente, Descrição, Situação, Valor, Em aberto | **Vencimento, Recebimento, Resumo do lançamento, Total (R$), A receber (R$), Situação, Forma de pagamento**, todas ordenáveis. Resumo: em cima "1/3 - descrição"; embaixo a etiqueta da categoria (ou "2 categorias") e o cliente. O link de origem do Frivo (contrato, medição, OS) fica no fim da linha de baixo |
| Colunas a mais do Frivo | — | Nº, Categoria, Centro de custo, Competência e Previsão ficam no "Colunas", desligadas |
| Mais filtros | Cliente, categoria, forma, banco, valor, status, aviso, cancelados | Os do Conta Azul: **cliente, categoria, centro de custo, data do lançamento, forma de recebimento, origem, previsão**. Os que o Frivo já tem e o Conta Azul não (valor, status, aviso ao cliente, cancelados) ficam, depois deles |

**Previsão de recebimento** (resposta 2): data opcional em que o cliente disse que paga. Não mexe no
vencimento, no status nem nos juros do boleto. Entra no Editar, no lote ("Alterar vencimento ou previsão"),
no filtro e no "Colunas".

**Origem**, no filtro: lançamento manual, contrato, medição, OS ou orçamento, renegociação e repetição. É a
origem que a conta já grava e que a gaveta já mostra.

**Como ficou no PR 6.**

- **Banco** (`prisma/sql/2027-05-23_previsao_recebimento.sql`): uma coluna, `contas_receber.previsao_recebimento`
  (`DATE`, vazia). Só cria; nenhum INSERT nem UPDATE. Idempotente (`ADD COLUMN IF NOT EXISTS`).
- **Previsão de recebimento**: entra no Editar (o campo ao lado do vencimento, com a dica), na gaveta (a linha
  depois do Vencimento), em Mais filtros ("Previsão de recebimento", de/até) e no "Colunas" ("Previsão",
  desligada). Gravar muda só a previsão: o status, o vencimento e o boleto ficam. A troca entra na linha do tempo
  ("Previsão de recebimento: — → 20/12/2026"). O lote ("Alterar vencimento ou previsão") fica para o PR 7.
- **Topo**: Nova receita ▾ e Exportar. O "Sincronizar boletos" do Frivo fica ao lado. No celular, Exportar e
  Sincronizar vão para o menu "Mais opções". Relatórios, Importar e Imprimir entram com a Parte 4.
- **Conta**: o seletor do extrato (`SeletorContas`), na barra, com as contas do cadastro (as inativas marcadas) e
  "(Em branco)" para a conta sem conta de recebimento. O parâmetro é `contas`, porque `conta` já abre a gaveta. O
  filtro de texto "Banco" saiu; o texto antigo entra na busca, que também acha o código de referência.
- **Faixa**: `components/financeiro/faixa-resumo.tsx`, os 5 rótulos em "(R$)", o valor na cor do significado, a
  quantidade embaixo ("3 contas"), ⓘ só no Total. Clicar filtra e o escolhido fica marcado. No celular, a faixa
  rola para o lado. O `CardResumo` e a `GradeCards` comuns não mudaram.
- **Seleção**: em cima da tabela, na faixa do "Colunas": "N registro(s) selecionado(s)", Renegociar (link; o
  aviso de clientes diferentes só aparece ao clicar e some quando a seleção muda) e "Ações em lote ▾", com as
  três ações de hoje. Sem barra flutuante e sem aviso permanente. No celular, a mesma faixa aparece em cima dos
  cartões quando há conta marcada.
- **Colunas**: Vencimento, Recebimento, Resumo do lançamento, Total (R$), A receber (R$), Situação e Forma de
  pagamento, todas ordenáveis (clicar de novo inverte). Nº, Categoria, Centro de custo, Competência e Previsão
  ficam desligadas no "Colunas". A ordem por A receber, Situação e Forma segue a regra da tela (a situação vai da
  vencida há mais tempo à cancelada); as outras, o banco. As colunas que o usuário tinha escondido ou alargado
  na lista antiga são trazidas uma vez para a nova (`migrarPreferenciaReceber` em
  `lib/financeiro/lista-receber.ts`); a ordem antiga não vem, porque as colunas são outras.
- **Mais filtros**: cliente, categoria, centro de custo, data do lançamento (o dia em que a conta foi criada),
  forma de recebimento, origem e previsão; depois valor, situação, aviso ao cliente e cancelados. A origem tem as
  seis da proposta e "Obra", que a gaveta também mostra. A parcela é achada pela origem do lançamento.
- **Menu ⋮**: na ordem do Conta Azul (Acessar cobrança, Download do boleto, Enviar cobrança por WhatsApp e por
  e-mail, Cancelar cobrança, Informar recebimento, Editar, Marcar como perda, Ver detalhes, Ver detalhes do
  lançamento na parcela, Excluir, Renegociar); depois, separados, os extras do Frivo (parcelar, estornar,
  desfazer renegociação, conferir boleto, recibo). Cada item numa linha, alinhado à esquerda. Um item que a conta
  não aceita fica de fora, como antes.
- **Gaveta**: clicar no resumo do lançamento abre "Detalhes da receita", com Voltar, Editar e Informar
  recebimento (os mesmos modais da linha; Informar recebimento só quando a linha permitiria).
- **Parte 5 na lista**: sem ícone no título, dinheiro na cor do texto (a cor fica no chip), "contas" no lugar
  de "cobranças" e o celular com os botões num menu. No celular, o título quebra em duas linhas em vez de cortar
  ao lado do Nova receita.
- **Fica para depois**: a barra vermelha fina na linha vencida (é da lista comum com o pagar e a guarda do
  design-system ainda a proíbe). Relatórios, Importar e Imprimir (Parte 4). O lote e os nomes dele (PR 7). As
  ações da gaveta aberta por link (`?conta=`) de uma conta fora da página: a gaveta abre, sem os botões.

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Lista, antes | ![](prints/lista-antes-lista-1366.png) | <img width="240" src="prints/lista-antes-lista-390.png"> |
| Lista: faixa em "(R$)", seleção em cima, colunas novas | ![](prints/lista-depois-lista-1366.png) | <img width="240" src="prints/lista-depois-lista-390.png"> |
| Duas marcadas e "Ações em lote ▾" | ![](prints/lista-depois-selecao-1366.png) | <img width="240" src="prints/lista-depois-selecao-390.png"> |
| Mais filtros | ![](prints/lista-depois-mais-filtros-1366.png) | <img width="240" src="prints/lista-depois-mais-filtros-390.png"> |
| Conta | ![](prints/lista-depois-conta-1366.png) | <img width="240" src="prints/lista-depois-conta-390.png"> |
| Menu ⋮ da linha | ![](prints/lista-depois-menu-linha-1366.png) | <img width="240" src="prints/lista-depois-menu-linha-390.png"> |
| Detalhes da receita | ![](prints/lista-depois-detalhes-1366.png) | <img width="240" src="prints/lista-depois-detalhes-390.png"> |
| Editar: previsão de recebimento | ![](prints/lista-depois-editar-previsao-1366.png) | <img width="240" src="prints/lista-depois-editar-previsao-390.png"> |
| Colunas | ![](prints/lista-depois-colunas-1366.png) | (só na tabela) |

## Parte 3. Seleção e ações em lote

As do Conta Azul, com os nomes dele:

| Ação | Hoje | Como fica |
|---|---|---|
| Renegociar (na barra da seleção) | Botão fixo, desabilitado, com aviso laranja permanente | Link na barra. Com clientes diferentes, o aviso aparece só ao clicar |
| Download de cobrança | Só na linha (Baixar boleto PDF) | Baixa os boletos das marcadas num PDF só. As sem boleto são contadas e ficam de fora |
| Definir como recebido | "Dar como recebido" | Com data, forma e conta de recebimento, como hoje |
| Definir como em aberto | Só na linha (Estornar recebimento) | Em lote, com motivo |
| Alterar vencimento ou previsão | "Editar vencimento", por data ou ±dias | Uma janela: escolhe vencimento ou previsão, e a data (ou ±dias) |
| Alterar valor | Não existe | Novo valor para as marcadas. Só as em aberto, sem recebimento parcial e sem boleto emitido |
| Alterar conta | Não existe | A conta de recebimento, pelo cadastro |
| Cancelar | "Cancelar cobranças" | Fica (o Frivo já tem), com o nome "Cancelar" |

Regras do lote, as que já valem hoje para as três ações (`lib/financeiro/acoes-lote.ts`) e passam a valer
para as novas:

- cada ação pega só as contas que a ação da linha aceitaria; as outras entram no resumo com o motivo, que a
  janela mostra antes de confirmar;
- tela e servidor usam as mesmas regras puras: não nasce um segundo caminho;
- cada conta grava no próprio histórico, como se a ação fosse feita nela;
- permissão igual à da ação da linha;
- a peça é comum com o contas a pagar; as ações novas só entram lá quando o contas a pagar for feito pelo Conta
  Azul.

**Linha e gaveta.** O menu ⋮ da linha e o que abre ao clicar na conta seguem o Conta Azul (os prints chegaram e
entram no PR 6). Até lá ficam como hoje, com duas correções: o item "Enviar cobrança por
WhatsApp" não quebra mais em duas linhas, e a gaveta mostra os campos novos (competência, código, NSU,
previsão, rateio e anexos). As ações dentro da gaveta ficam para depois.

**Como ficou no PR 7.**

- **Banco**: não muda. As ações usam as colunas que já existem (a previsão é do PR 6).
- **Menu "Ações em lote ▾"**, na ordem e com os nomes do Conta Azul: Download de cobrança, Definir como recebido,
  Definir como em aberto, Alterar vencimento ou previsão, Alterar valor, Alterar conta e Cancelar. Renegociar continua o
  link da faixa, fora do menu. Cada janela mostra, antes de confirmar, quantas entram e quais ficam de fora, com o motivo
  (as regras puras de `lib/financeiro/acoes-lote.ts`, as mesmas no servidor). O erro de preenchimento fica no campo.
- **Download de cobrança**: os boletos das marcadas num PDF só, juntados no servidor com o `pdf-lib`
  (`lib/financeiro/lote-cobranca-server.ts`, rota `POST /api/contas-receber/lote/cobranca`). Cada boleto vem do banco
  pelo mesmo caminho do "Download do boleto" da linha, com a mesma permissão. A conta sem boleto emitido fica de fora e
  é contada no resumo; a que o banco não devolveu também, com o motivo. Baixar não grava nada na conta.
- **Definir como recebido**: o "Dar como recebido" de antes, com data, forma e conta de recebimento. A conta padrão da
  empresa vem marcada, como no Informar recebimento da linha; "A de cada conta" continua possível.
- **Definir como em aberto**: com motivo. Cada recebimento que vale passa pelo `estornarRecebimento` da linha (o
  "Estornar recebimento"), um por um; sem histórico de recebimentos, a baixa antiga. O pago pelo boleto no banco, a conta
  em perda, a renegociada e a sem recebimento ficam de fora, com o motivo da linha. A linha do tempo de cada conta ganha o
  estorno, com "(ação em lote)".
- **Alterar vencimento ou previsão**: uma janela, com "Vencimento" ou "Previsão de recebimento", e a data única ou ±dias.
  O vencimento segue a regra de antes (boleto emitido fica de fora). A previsão muda só ela, como no Editar: entra a
  conta em aberto, mesmo com boleto; ±dias parte da previsão de cada uma (a sem previsão fica de fora). Histórico
  "Previsão de recebimento: — → 20/12/2026 (ação em lote)".
- **Alterar valor**: só onde o Editar deixaria mudar o valor (`travasDaConta`): em aberto, sem recebimento, sem boleto
  emitido, sem nota fiscal e não parcela. Com rateio, as linhas vão para o valor novo na proporção
  (`redistribuirRateioDaConta`, a mesma conta do Editar); se uma linha ficaria sem valor, a conta fica de fora ("Tem
  rateio que não fecha no valor novo: altere em Editar"). Histórico "Valor: R$ 1.000,00 → R$ 1.200,00".
- **Alterar conta**: a conta de recebimento do cadastro (ativa, da empresa). Entra toda conta que o Editar deixa trocar
  a conta, menos a parcelada e a de boleto emitido (como no Conta Azul: o dinheiro do boleto entra no banco que o
  emitiu); a que já está na conta escolhida fica de fora. Os recebimentos já lançados ficam onde
  entraram. Histórico "Conta bancária: Inter PJ → Caixa da loja", o mesmo texto do Editar.
- **Cancelar**: o "Cancelar cobranças" de antes, com o nome "Cancelar".
- **Contas a pagar**: igual. A peça é comum, mas cada lista tem as ações dela (`ACOES_DA_LISTA`); a rota do pagar recusa
  as ações novas e a previsão.

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Antes: o menu do PR 6 (três ações, nomes antigos) | ![](prints/lista-depois-selecao-1366.png) | <img width="240" src="prints/lista-depois-selecao-390.png"> |
| O menu com as 7 ações | ![](prints/lote-depois-menu-1366.png) | <img width="240" src="prints/lote-depois-menu-390.png"> |
| Download de cobrança (sem boleto: ficam de fora, com o motivo) | ![](prints/lote-depois-cobranca-1366.png) | <img width="240" src="prints/lote-depois-cobranca-390.png"> |
| Definir como recebido | ![](prints/lote-depois-definir-recebido-1366.png) | <img width="240" src="prints/lote-depois-definir-recebido-390.png"> |
| Definir como em aberto | ![](prints/lote-depois-definir-em-aberto-1366.png) | <img width="240" src="prints/lote-depois-definir-em-aberto-390.png"> |
| Alterar vencimento ou previsão | ![](prints/lote-depois-vencimento-previsao-1366.png) | <img width="240" src="prints/lote-depois-vencimento-previsao-390.png"> |
| Alterar valor | ![](prints/lote-depois-valor-1366.png) | <img width="240" src="prints/lote-depois-valor-390.png"> |
| Alterar conta | ![](prints/lote-depois-conta-1366.png) | <img width="240" src="prints/lote-depois-conta-390.png"> |
| Cancelar | ![](prints/lote-depois-cancelar-1366.png) | <img width="240" src="prints/lote-depois-cancelar-390.png"> |

## Parte 4. Relatórios, Importar, Exportar e Imprimir

Os botões do topo da lista, como no Conta Azul:

| Botão | O quê |
|---|---|
| Relatórios ▾ | **Relação de contas a receber** (PDF), da lista filtrada, agrupada por vencimento, com subtotais e o filtro no cabeçalho, gerada com o `pdf-lib`, que o Frivo já usa. A análise de inadimplentes fica para depois (resposta 8). Relatórios financeiros gerais são de outra sessão |
| Importar ▾ | Importar receitas de planilha, com as opções que o Conta Azul oferece nesse menu (print listado em `perguntas.md`). É o último PR desta rodada |
| Exportar | A planilha (CSV) de hoje, com as colunas novas |
| Imprimir | A lista como está na tela, pronta para imprimir |

**Como ficou no PR 8.**

- **Banco**: não muda (sem SQL).
- **Topo**: Nova receita ▾, Relatórios ▾, Exportar e Imprimir, na ordem do Conta Azul; o "Sincronizar boletos" do Frivo fica
  ao lado. No celular, os três vão para o menu "Mais opções", com o Sincronizar. O Importar ▾ é o PR 9.
- **Um filtro só** (`lib/financeiro/lista-receber-server.ts`): `filtroListaReceber` (o período pelo vencimento, o
  `whereListaReceber` e a ordem da URL) e `consultaNaOrdemReceber` (uma janela na ordem da tela; "A receber", "Situação" e
  "Forma" ordenam os ids do filtro inteiro, como a página já fazia). A página, o Exportar e a Relação usam as duas: o que a
  tela mostra é o que sai na planilha e no PDF, na mesma ordem.
- **Relatórios ▾ › Relação de contas a receber**: `GET /api/contas-receber/relatorios/relacao?<a query da tela>`, com a
  permissão do Exportar (Financeiro › Contas a receber) e a empresa da sessão. O link leva a query da tela, sem a conta
  aberta na gaveta e sem a página. PDF em A4 deitado, com o `pdf-lib` e a maquinaria comum dos PDF (`lib/pdf/desenho.ts`:
  cabeçalho corrido com a empresa e o título, rodapé com "Emitido em" e "Página N de M"). Na 1ª folha: o título, a empresa,
  "Gerado em 15/11/2026 às 12:00" e o filtro em texto, o período e cada filtro ligado, com os nomes do cadastro (conta,
  cliente, categoria, centro; um id de outra empresa sai como "(conta não encontrada)").
- **A tabela da Relação**: Número (com "2/3" ou "5/12"), Cliente, Descrição, Categoria ("2 categorias" no rateio), Situação
  ("Vencido 3 dias", "(parcial)" na baixa parcial), Valor, Recebido e Em aberto ("—" na cancelada, na perda e na
  renegociada, como a coluna "A receber"). Agrupada pelo dia do vencimento, do mais antigo ao mais novo, com "Sem
  vencimento" no fim; dentro do dia, a ordem da tela. Subtotal por grupo e total geral, somados em centavos. As somas são
  as do "Total do filtro" da tela: o Valor não soma a renegociada (o saldo dela está na renegociação, e o PDF diz isso no
  fim); o Em aberto é o saldo.
- **Os cuidados do PDF**: todo texto passa por `paraWinAnsi`. Traço longo, aspas curvas, reticências e setas viram o
  equivalente simples, a letra fora do Latin-1 perde a marca ("ő" → "o") e o emoji some. A fonte padrão do PDF não escreve
  o resto, e o `pdf-lib` recusaria o PDF inteiro. O que não cabe na coluna é cortado com "...", pela largura medida na
  fonte. A tabela repete o cabeçalho em cada folha; o cabeçalho do grupo nunca fica sozinho no pé da folha, e o grupo que
  continua na folha seguinte repete o cabeçalho com "(continuação)". Teto de 2.000 contas (`MAX_LINHAS_RELACAO`): passou
  disso, o fim do PDF diz "A relação mostra 2.000 das 2.345 contas do filtro" e que as somas são das mostradas. Filtro
  sem conta: o PDF sai, com "Nenhuma conta neste filtro.".
- **Modelo e desenho separados**: `lib/financeiro/relacao-receber.ts` tem as regras puras (o filtro em texto, os grupos e
  as somas, a normalização, o corte e a paginação); `relacao-receber-pdf.ts` só desenha o que a paginação mandou;
  `relacao-receber-server.ts` busca.
- **Exportar**: o mesmo filtro e agora a mesma ordem da tela (antes, sempre pelo vencimento). As 11 colunas de antes ficam
  no lugar. No fim entram Previsão de recebimento, Data do recebimento, Forma de recebimento, Conta de recebimento (a do
  cadastro; a conta antiga mostra o texto do banco), Competência, Código de referência, Centro de custo (no rateio, os
  centros das linhas), Rateio ("Manutenção: 600 (60%); Peças: 400 (40%)"), Origem (os rótulos do filtro, pelas mesmas
  regras: filtrar pela origem da planilha traz a conta), Documento de origem ("Contrato CT-43"), Data do lançamento e NSU.
  BOM, ";" e a proteção contra fórmula como antes.
- **Imprimir**: `window.print()` da lista como está na tela, com as classes `print:` do Tailwind, como o resto do app (o
  menu lateral, o topo do app e o menu de baixo já saíam do papel). Saem os botões do topo, a barra de filtros, a faixa da
  seleção com o "Colunas", as caixas de marcar, as ações da linha, os cartões do celular, o painel de totais e a paginação.
  Ficam o título, o filtro em texto (o mesmo do PDF, mais "Contas 26 a 50 de 61" quando a lista tem outras páginas), a
  faixa do resumo, a tabela com as colunas visíveis e o "Total do filtro". A folha sai deitada e janela aberta (gaveta,
  modal) não vai ao papel.
- **Peças comuns**: a `TabelaPro` ganhou o papel. Na impressão vai sempre a tabela (a folha A4 é mais estreita que o "md"
  da tela e mostraria os cartões), sem a faixa de cima e sem as colunas de serviço (`fixa`: caixa de marcar e ações). Vale
  para todas as listas, o contas a pagar incluído (os testes dele passam). A `FaixaResumo`, que é só do receber, mostra as
  5 partes lado a lado no papel.
- **Fica para depois**: o Importar ▾ (PR 9) e a análise de inadimplentes (resposta 8).

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Antes: o topo do PR 7 | ![](prints/relatorios-antes-topo-1366.png) | <img width="240" src="prints/relatorios-antes-topo-390.png"> |
| Topo: Relatórios ▾, Exportar e Imprimir | ![](prints/relatorios-depois-topo-1366.png) | <img width="240" src="prints/relatorios-depois-topo-390.png"> |
| Relatórios ▾ aberto (no celular, "Mais opções") | ![](prints/relatorios-depois-menu-1366.png) | <img width="240" src="prints/relatorios-depois-menu-390.png"> |
| A Relação de contas a receber (PDF, o mesmo nas duas larguras): a 1ª página e a última, com o total geral | ![](prints/relatorios-depois-pdf-1366.png) | ![](prints/relatorios-depois-pdf-390.png) |
| Imprimir (a prévia da impressão) | ![](prints/relatorios-depois-imprimir-1366.png) | <img width="240" src="prints/relatorios-depois-imprimir-390.png"> |

**Como ficou no PR 9.**

- **Banco**: não muda (sem SQL). A receita importada é uma conta a receber como as outras; o lote é o da Implantação
  (`ImportacaoLote`), que já existia.
- **O que entrou do menu do Conta Azul**: lá, o Importar ▾ tem "Com ajuda da IA" e "Por planilha manualmente". Entra só
  **Por planilha manualmente**. O item da IA não aparece: ele abre a tela de Importações (o arquivo ao lado dos lançamentos
  que a IA extraiu, para confirmar), a mesma que o contas a pagar deixou para depois na pergunta 2 de
  `docs/contas-pagar/perguntas.md`. Quando ela entrar lá, entra aqui junto.
- **Topo**: Nova receita ▾, Relatórios ▾, **Importar ▾**, Exportar e Imprimir (o Sincronizar boletos ao lado). Importar ▾
  abre com um item, "Por planilha manualmente", que leva a `/financeiro/contas-receber/importar`. No celular, "Importar por
  planilha" fica no "Mais opções", depois da Relação. Só aparece para quem pode lançar conta a receber (Financeiro ›
  Contas a receber, a mesma permissão do Nova receita e da rota de importação); sem ela, a página manda para
  `/sem-permissao` e a rota responde 403. Módulo Financeiro desligado: a página e a rota recusam.
- **A tela**: o assistente de importação de sempre (o motor da Implantação, `lib/importacao`), com a entidade nova
  `receitas`: baixar o modelo (Excel ou CSV, com a aba de instruções), enviar, a prévia linha a linha (nada é gravado antes
  da confirmação; a confirmação analisa a planilha de novo), o resultado com a planilha de erros e o botão "Ver contas a
  receber". As receitas não entram na Implantação nem no pacote de exportação dos cadastros (`ENTIDADES_DA_IMPLANTACAO`).
  Como a planilha só lança, a prévia não mostra o contador "serão atualizados" nem "0 atualização(ões)", e o resultado
  não diz "0 atualizado(s)". Isso vale para toda planilha que só cadastra (`soCadastra`: contratos e PMOCs também), onde
  esse número era sempre 0.
- **A planilha** (`lib/importacao/entidades.ts`, regras puras em `lib/importacao/receitas.ts`). Uma linha é uma receita à
  vista, com as regras da Nova receita:

  | Coluna | Obrigatória | Regra |
  |---|---|---|
  | cnpj_cpf | Sim | Cliente já cadastrado **nesta** empresa (o de outra empresa é erro na linha: "cadastre o cliente antes") |
  | descricao | Sim | Até 500 caracteres |
  | valor | Sim | Em reais, maior que zero, até duas casas (centavos); "1.250,00", "1250.5" ou o número do Excel |
  | vencimento | Sim | dd/mm/aaaa ou aaaa-mm-dd |
  | data_de_competencia | Não | Vazia = o vencimento |
  | categoria | Sim | Categoria de receita ativa (ou "A classificar"), pelo nome ou pelo código; grupo, despesa e inativa são recusadas com o porquê; nome repetido pede o código. Obrigatória como no formulário da Nova receita |
  | centro_de_custo | Não | Centro ativo, pelo nome |
  | conta_de_recebimento | Não | Conta bancária ativa, pelo nome. Vazia = a conta padrão (a que a Nova receita já traz marcada) |
  | forma_de_pagamento | Não | Boleto, PIX, Transferência, Dinheiro, Cartão, Cheque (e o que se costuma digitar: "TED", "crédito"…) |
  | codigo_de_referencia | Não | Até 60 caracteres |
  | nsu | Não | Até 40 caracteres |
  | observacao | Não | Até 2.000 caracteres |
  | data_do_recebimento | Não | A receita entra **recebida** pelo valor inteiro nesse dia, na conta de recebimento (obrigatória nesse caso) |

  Sem rateio, parcelamento nem repetição: o modelo, a ajuda da página e a prévia dizem que esses continuam na Nova
  receita. A importação não emite boleto nem envia e-mail ao cliente.
- **O mesmo caminho da Nova receita**: `lib/financeiro/nova-receita-server.ts` (`criarReceita`) agora é usado pela rota
  do formulário e pela importação: o número CR- da mesma sequência da empresa, a conta em aberto e o evento "Criada" na
  mesma transação (na importação, o detalhe diz "Importada por planilha (arquivo, linha N)"). Categoria, centro e conta
  passam pelas mesmas funções de `lib/ref-empresa` da rota. A data do recebimento usa o `registrarRecebimento` do
  "Informar recebimento" da linha (origem manual, comentário "Recebimento importado por planilha"), na mesma transação.
- **Sem duplicar**: a chave é o cliente, o **código de referência** e o vencimento; sem código, o cliente, a **descrição**
  (sem acento e maiúsculas), o vencimento e o **valor** em centavos. Duas parcelas do mesmo pedido (vencimentos
  diferentes) entram; a mesma linha duas vezes, não. A planilha só lança: a receita que já existe, de qualquer origem
  (Nova receita, contrato, importação anterior), vira erro na prévia com o número dela ("Já lançada: CR-…"), e a linha
  repetida na própria planilha também. Para mudar uma receita, Editar na lista. Duas rodadas ao mesmo tempo: cada linha
  trava o cliente no dia do vencimento (`pg_advisory_xact_lock`) e confere de novo antes de criar; a segunda vira erro
  "enquanto você importava". A excluída não conta: desfeito o lote, a mesma planilha entra de novo.
- **Desfazer** (Implantação › Importações, como os outros lotes): conta lançada não se apaga, então o desfazer **exclui**
  cada receita como o Excluir da linha (`excluirContaReceber`, agora a função única da rota e do desfazer: sai da lista e
  dos totais; o registro, o motivo e o histórico ficam). A que entrou recebida pela planilha tem esse recebimento
  estornado antes, como o "Estornar recebimento". Fica, com o motivo no resumo, a receita que teve movimento depois da
  importação: outro recebimento, boleto, nota fiscal, renegociação, perda, anexo, rateio, parcelas, edição ou
  cancelamento. A tela do lote diz "Será excluído (o histórico fica)" e "Excluir N registros" para as receitas.
- **Testes**: as regras puras (colunas, valor, chave, padrões, recusas, modelo), o PostgreSQL real (o mesmo caminho da Nova
  receita, a 2ª rodada e duas rodadas ao mesmo tempo sem duplicar, cliente/categoria/centro/conta de outra empresa,
  recebida igual ao "Informar recebimento", o desfazer com e sem movimento, 403, a prévia sem gravar) e a tela num DOM de
  verdade (o Importar ▾, a permissão, o celular, o modelo, a prévia e o resultado).

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Antes: o topo do PR 8 | ![](prints/importar-antes-topo-1366.png) | <img width="240" src="prints/importar-antes-topo-390.png"> |
| Importar ▾ aberto (no celular, "Mais opções") | ![](prints/importar-depois-menu-1366.png) | <img width="240" src="prints/importar-depois-menu-390.png"> |
| A tela de importação: o modelo | ![](prints/importar-depois-tela-1366.png) | <img width="240" src="prints/importar-depois-tela-390.png"> |
| A prévia, com uma linha já lançada | ![](prints/importar-depois-previa-1366.png) | <img width="240" src="prints/importar-depois-previa-390.png"> |
| O resultado | ![](prints/importar-depois-resultado-1366.png) | <img width="240" src="prints/importar-depois-resultado-390.png"> |

## Parte 5. Identidade e vocabulário

O desenho e as opções são os do Conta Azul. A casca é do Frivo (`docs/design-system.md`): tokens, componentes,
fonte, petróleo como acento e a cor do status com função.

| Hoje | Como fica |
|---|---|
| Ícone decorativo ao lado do título | Sai, como no Conta Azul |
| Cada card com ícone de uma cor e ⓘ | Faixa sem ícones. Valor na cor do significado, com os tokens do Frivo: Vencidos em vermelho (atrasado), Vencem hoje em âmbar (atenção), A vencer em petróleo, Recebidos em verde (ok), Total em `text-ink`. Um ⓘ só, no Total, como lá |
| Valor em verde para conta a vencer, no cartão do celular e na gaveta | Na lista, dinheiro na cor do texto; a cor fica no chip da situação |
| Celular: título, dois botões, filtros e cinco cards antes da primeira conta | Mesmo conteúdo, compacto: botões do topo num menu, faixa dos cards rolando para o lado, a primeira conta na primeira tela |
| Menu com texto quebrado e centralizado | Item numa linha, alinhado à esquerda |

Vocabulário: os nomes do Conta Azul nas telas de receber, um nome por coisa.

| Coisa | Nome | Sai |
|---|---|---|
| Criar | Nova receita (botão e título) | "Nova conta", "Nova conta a receber" |
| Aviso ao salvar | "Receita criada." | "Conta a receber criada." |
| Seleção | "N registro(s) selecionado(s)" | "N contas · falta R$ …" |
| Contagem nos cards e nos totais | contas | "cobranças" |
| Registrar o recebimento em lote | Definir como recebido | "Dar como recebido" |
| Desfazer o recebimento em lote | Definir como em aberto | — |
| Mudar datas | Alterar vencimento ou previsão | "Editar vencimento" |
| Onde entra o dinheiro | Conta de recebimento (no filtro, "Conta") | "Banco", "Banco / conta", "Conta bancária" nas telas de receber |

Os nomes da linha (por exemplo "Informar recebimento") mudam quando vier o print do menu da linha.

**Como ficou no PR 10 (peças comuns).**

- **Banco**: não muda (sem SQL).
- **Painel de totais** (`components/listagem/painel-totais.tsx`): o título da seleção concorda com a unidade. Uma
  marcada sai sem o "1": "Total da conta selecionada", "Total do orçamento selecionado"; várias, "Total das 3 contas
  selecionadas", "Total dos 2 orçamentos selecionados" (antes, "Total dos 3 contas selecionadas"). O aviso de parte
  fora da página também: "a soma é só delas" ou "só deles". O gênero vem do fim da palavra ("conta" e "nota",
  femininas; "orçamento", masculino), que acerta as quatro listas de hoje: contas a receber e a pagar ("conta"),
  notas fiscais ("nota") e orçamentos ("orçamento"). Para a palavra que engana ("OS", "ordem de serviço") há a
  opção `feminino`.
- **Menu ⋮ e os menus com botão** (`components/ui/menu-acoes.tsx`): o `ItemMenu` já nasce numa linha e alinhado à
  esquerda, sem o chamador pedir; as classes que o receber passava item a item saíram. O menu cresce até caber o item
  mais longo, sem passar da tela (1rem de folga, 374px no celular de 390); a largura que cada tela pedia (`w-56`,
  `w-64`, `w-72`) virou a mínima (`min-w-*`), então nenhum menu ficou mais estreito. Portal, posição, Esc, voltar
  do aparelho e teclado não mudaram.
- **Menus conferidos** (os 32 arquivos que usam o `MenuAcoes`, a largura de cada item medida com a fonte do app em
  14px): admissão, atendimento, fotos do chat, Novo do cliente, documentos do colaborador, envios de documentação,
  documentos da empresa, montador de equipes, competência, conciliação (Ordenar), Ações da conta, contas a pagar,
  contas a receber (⋮ da linha, Relatórios ▾ e Mais opções), despesas de campo, extrato, fluxo diário e mensal, Nova
  receita ▾, Salvar ▾ do lançamento, Nova ▾, plano de categorias, notas fiscais, fechamento da folha, licitações e
  datas, ficha da OS, PMOC, planilha da obra, etapas, OS e Mais da obra. Todos cabem em 390. Ficam mais largos que
  antes, porque o texto quebrava: "Ver o envio e a linha do tempo" (envios de documentação, de 240 para ~250px), e
  os que levam um nome do cadastro: "Assumir no lugar de …" (atendimento), "Abrir …" da medição (notas fiscais) e
  "Mover para …" e "Nenhuma equipe…" (montador de equipes, até ~325px). Um nome maior que a tela rola dentro do menu,
  sem cortar. Os três menus da ficha da OS (Compartilhar, Mais opções e Outras formas de pedir a confirmação) usam um
  item próprio com uma segunda linha de explicação, que deve quebrar: ficam com a largura fixa de antes.
- **Faixa do resumo**: `FaixaResumo` foi para `components/listagem/faixa-resumo.tsx`, ao lado do `periodo-cards.tsx`
  e do `painel-totais.tsx`, com a mesma API. Não sabe de que lista é: rótulos, cores, dicas e unidade vêm de quem
  usa. O receber e o contas a pagar (o P6 dele, que entrou na master antes deste PR) importam do lugar novo.
- **Ainda com o `CardResumo` (cards soltos, com ícone)**, para decidir depois: extrato,
  competência, despesas de campo, faturamento de contratos, reajustes de contratos, notas fiscais e orçamentos. O
  `CardResumo` e a `GradeCards` não mudaram.
- **Fica para depois**: os menus de lote que não usam o `MenuAcoes` (o "Ações em lote ▾" das contas já é numa linha;
  o do extrato tem a largura fixa de antes).

Prints (banco de demonstração, dados fictícios):

| | 1366 | 390 |
|---|---|---|
| Antes: "Total dos 3 contas selecionadas" | ![](prints/pecas-antes-totais-1366.png) | <img width="240" src="prints/pecas-antes-totais-390.png"> |
| Depois: "Total das 3 contas selecionadas" | ![](prints/pecas-depois-totais-1366.png) | <img width="240" src="prints/pecas-depois-totais-390.png"> |

Sem print do menu: no banco de demonstração nenhum menu tem item que quebrava (os que mudam são o dos envios de
documentação e os que levam um nome do cadastro, e o banco de demonstração não tem envio nem nome desse tamanho), então
o antes e o depois saem iguais. O teste da tela confere o item numa linha, à esquerda, e o menu que cresce até a tela.

## 6. Mapa do banco

Tudo aditivo e idempotente: um arquivo em `prisma/sql/` por PR, rodado antes do merge, com o teste que roda
o arquivo duas vezes sobre o schema do Prisma (como `sql-contas-pagar-recorrentes.test.ts`). Nenhuma coluna
existente muda e nenhum dado é reescrito. Quando um PR tem dados para gravar (INSERT ou UPDATE), eles vão num
arquivo separado, `…_dados.sql`, que só roda com o OK do Edione, e o PR funciona sem ele. No PR 2 é
`2027-05-17_plano_categorias_dados.sql`: grava a categoria padrão de contrato (1.5, passo 5) e classifica pelo uso
as categorias usadas de um lado só.

| PR | Tabela | O que entra | Para quê |
|---|---|---|---|
| 1 | `contas_receber` | `data_competencia` DATE e índice (`empresa_id`, `data_competencia`) | Competência. As contas antigas ficam vazias; onde precisar de data, vale o vencimento |
| 1 | `contas_receber` | `codigo_referencia` VARCHAR(60) | Código de referência |
| 1 | `contas_receber` | `nsu` VARCHAR(40) | Informar NSU |
| 2 | `categorias_financeiras` | `tipo` TEXT (RECEITA ou DESPESA; vazio = a classificar), `grupo` BOOLEAN NOT NULL DEFAULT false, `grupo_id` TEXT (FK para a própria tabela, RESTRICT), `codigo` VARCHAR(20), índice (`empresa_id`, `tipo`) | Plano de categorias. As existentes ficam vazias: "A classificar" |
| 2 | `categorias_padrao` (nova) | `empresa_id`, `operacao` (as 4 do Frivo: CONTRATO, MEDICAO, ORCAMENTO, OBRA; e as 13 financeiras do Conta Azul), `categoria_id` (CASCADE), `atualizado_em`; único (`empresa_id`, `operacao`) | Categorias padrão. As despesas de campo continuam no mapa de Configurações |
| 3 | `conta_receber_rateios` (nova) | `empresa_id`, `conta_receber_id` (CASCADE), `categoria_id`, `valor`, `percentual`, `ordem` | Rateio por categoria |
| 3 | `conta_receber_rateio_centros` (nova) | `empresa_id`, `rateio_id` (CASCADE), `centro_custo_id`, `valor`, `percentual` | Rateio de centro de custo dentro da linha |
| 4 | `contas_receber_recorrencias` (nova) | a regra, sempre com `ocorrencias`, e o rateio em % (JSONB) | Repetir lançamento |
| 4 | `contas_receber` | `recorrencia_id` (FK, SET NULL), `recorrencia_numero` INT, único (`recorrencia_id`, `recorrencia_numero`) | "5/12" e trava contra conta em dobro. Nulos não conflitam: as contas de hoje não são alcançadas |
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
    "operacao" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "categorias_padrao_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "categorias_padrao_empresa_id_operacao_key" ON "categorias_padrao" ("empresa_id", "operacao");
-- Arquivo final: prisma/sql/2027-05-17_plano_categorias.sql
-- Sem INSERT nem UPDATE. Os dados (CONTRATO → a categoria ativa "Contrato"; tipo pelo uso) ficam em
-- prisma/sql/2027-05-17_plano_categorias_dados.sql, separado, com o OK do Edione. Sem ele, o contrato usa a
-- ativa chamada "Contrato" enquanto a empresa não grava nenhuma categoria padrão (a regra de hoje).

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
--   "ocorrencias" INTEGER NOT NULL (1 a 120), "passo" INTEGER e "frequencia" TEXT (as do Conta Azul),
--   "rateio" JSONB; sem fim_ano/fim_mes e sem pausa.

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
   roda com o OK do Edione, na tela (1.5). O sufixo "— parcela 2/3" sai só das descrições novas.
5. **Ação na publicação?** Rodar o SQL do PR antes do merge. Antes do PR 2, rodar o script de uso das
   categorias e mandar o resultado ao Edione.

## 7. Como entra (fase 2)

Um PR por vez, na ordem:

| PR | O quê | Banco |
|---|---|---|
| 1 | Parte 1, a tela: "Nova receita", blocos e ordem do Conta Azul, campo de dinheiro, competência, código de referência, Parcelamento À vista/1x…48x, 1º vencimento, intervalo, NSU, conta de recebimento, "2/3" com a função única (lista, gaveta, e-mail, WhatsApp, boleto), rodapé com Salvar ▾, Editar com os campos novos | Sim |
| 2 | Parte 1, plano de categorias: tipo, grupos numerados, abas, Cadastrar ▾, A classificar, plano padrão, configurar categorias padrão, seletores filtrando por tipo | Sim |
| 3 | Parte 1, rateio: chave, linhas, rateio de centro de custo, "2 categorias", filtros e gaveta | Sim |
| 4 | Parte 1, repetir lançamento: módulo comum de recorrência, configurações usadas por último e Personalizar, regra com fim, geração de todas de uma vez com trava, editar e cancelar com alcance, "5/12" | Sim |
| 5 | Parte 1, anexo | Sim |
| 6 | Parte 2, lista: botões do topo, Conta, faixa dos cards, seleção em cima, colunas, Mais filtros, previsão | Sim |
| 7 | Parte 3, ações em lote | Não |
| 8 | Parte 4, Relatórios ▾, Exportar e Imprimir | Não |
| 9 | Parte 4, Importar ▾ (por planilha; a IA fica com a do contas a pagar) | Não |
| — | A Parte 5 vai junto de cada PR, na tela que ele toca. As peças comuns (`CardResumo`, `MenuAcoes`) vão num PR próprio, com as outras listas conferidas | Não |

Prints antes e depois em 1366 e 390 em cada PR. Testes no padrão do contas a pagar: regras puras, PostgreSQL
real (gerar sem duplicar, duas rodadas ao mesmo tempo, conta recebida intocada, isolamento por empresa, lote
que pula as contas que não servem, rateio fechando em centavos nas parcelas), o SQL rodando duas vezes e a tela num DOM de verdade.
