# A régua: medidas do Conta Azul e do Frivo

Medidas em pixels de tela, na mesma largura: 1536 × 791. As do Conta Azul saem dos prints em tamanho real; as do Frivo, da
tela aberta com dados fictícios. A folga aceita é de 2 px. Os prints do Conta Azul são só consulta e não estão aqui.

Onde vale: financeiro, vendas (Orçamentos), compras, estoque, serviços e clientes, a partir de 1024 px de largura. O
operacional segue o Field e não muda. No papel e no celular as medidas são outras (letra da folha e toque de 44 px).

Onde fica no código: a marca `data-regua` no conteúdo (`lib/layout/largura-conteudo.ts`) e as folhas `app/regua/listas.css`,
`formularios.css`, `janelas.css` e `celular.css`. Nenhuma tela tem medida própria.

## Listas

| Medida | Conta Azul | Frivo antes | Frivo depois |
|---|---|---|---|
| Título da página | 24 a 25 | 24 | 24 |
| Botões do topo: altura e letra | 24 e 13 | 36 a 42 e 14 | 24 e 13 |
| Botões do topo: espaço entre eles | 16 | 8 | 16 |
| Margem por dentro do painel | 16 | 12 | 16 |
| Rótulo do filtro: letra e peso | 13 e 400 | 12 e 500 | 13 e 400 |
| Campo de filtro: altura e letra | 40 e 13 | 36 e 14 | 40 e 13 |
| Espaço entre os campos | 16 | 10 | 16 |
| Faixa de totais: altura | 59 | 55 | 59 |
| Faixa de totais: rótulo e valor | 13 e 18 a 19 | 12 e 16 | 13 e 18 |
| Barra de seleção: altura | 41 | 34 a 52 | 37 a 41 (46 em Orçamentos) |
| Barra de seleção: contagem e botões | 11 e 24 | 14 e 28 a 34 | 11 e 24 |
| Cabeçalho da tabela: altura | 40 | 28 a 45 | 40 (45 em Estoque, com título em duas linhas) |
| Cabeçalho da tabela: letra e peso | 13 e 600 | 12 e 600 | 12 e 600 |
| Linha da tabela | 57 | 25 a 50 | 25 a 50 (decisão em aberto) |
| Letra do valor na linha | 13 | 13 | 13 |
| Letra de apoio na linha | 11 | 11 | 11 |
| Botão Ações da linha | 24 | 28 | 24 |
| Selo de situação | 20 a 21 | 18 | 18 a 24 |

### Linha da tabela: a decisão em aberto (24/12/2026)

A altura fica num ponto só: `--regua-linha`, em `app/regua/listas.css`. Com `auto`, valor atual, cada lista mantém a altura que
já tinha. Com `57px`, todas passam para a medida do Conta Azul. O resto da régua não depende dessa escolha.

Linhas inteiras à vista, sem rolar, em 1536 × 791:

| Lista | Altura atual (px) | Conta Azul | Frivo, altura atual | Frivo, 57 px |
|---|---|---|---|---|
| Extrato | 45 | 7 | 10 | 7 |
| Orçamentos | 43,5 | 6 | 9 | 7 |
| Competência | 45 | sem print | 8 | 7 |
| Contas a receber | 49,5 | sem print em tamanho real | 5 | 4 |
| Contas a pagar | 49,5 | sem print em tamanho real | 6 | 5 |
| Clientes | 33 | sem print | 11 | 6 |
| Histórico | 25,5 | sem print | 20 | 9 |

Prints das duas alturas: `prints/regua-linha-extrato-1536.png` e `prints/regua-linha-receber-1536.png`.

## Formulários

| Medida | Conta Azul | Frivo antes | Frivo depois |
|---|---|---|---|
| Barra do topo | 64 | 64 | 64 |
| Título | 24 a 25 | 22 | 24 |
| Margem dos lados | 32 | 24 | 32 |
| Margem por dentro do cartão | 16 | 24 | 16 |
| Espaço entre os cartões | 16 | 20 | 16 |
| Título da seção: letra | 17 | 16 | 16 |
| Rótulo: letra e peso | 13 e 400 | 14 e 500 | 13 e 400 |
| Do rótulo ao campo | 4 | 6 | 4 |
| Campo: altura e letra | 40 e 13 | 42 e 14 | 40 e 13 |
| De uma linha de campos à outra | 92 | 88 | 92 |
| Rodapé | 65 | 67 | 65 (67 em Informar pagamento) |
| Botão do rodapé: altura e letra | 40 e 13 | 40 a 42 e 14 | 40 e 13 |

## Janelas, gavetas, menus e avisos

| Medida | Conta Azul | Frivo antes | Frivo depois |
|---|---|---|---|
| Janela de confirmação: largura | 710 | 480 | 710 |
| Janela: distância do alto | 30 | 40 | 31 |
| Janela: cabeçalho e rodapé | 64 e 64 | 57 e 77 | 64 e 65 |
| Janela: título e texto | 20 e 13 | 16 e 14 | 20 e 13 |
| Janela e gaveta: margem por dentro | 16 | 20 | 16 |
| Gaveta pequena e média: largura | 461 e 710 | 480 e 760 | 460 e 710 |
| Gaveta: cabeçalho e título | 64 e 24 a 25 | 65 e 16 | 64 e 24 |
| Item de menu: altura e letra | 40 e 13 | 36 e 14 | 40 e 13 |
| Item do menu da linha: recuo do texto | 32 | 12 | 32 |
| Aviso do canto: largura e margem | 300 e 16 | 352 e 20 | 300 e 16 |
| Aviso do canto: tarja e letra | 8 e 13 a 14 | 1 e 14 | 8 e 13 |
| Faixa de alerta: tarja e letra | 8 e 13 | 1 e 14 | 8 e 13 |

## Celular (390 px)

O topo segue o Extrato: o botão principal à vista e o resto no ⋮, com 44 px de toque.

| Tela | Antes | Depois |
|---|---|---|
| Competência | cinco botões em duas linhas | Nova e ⋮, na linha do título |
| Categorias financeiras | Cadastrar na largura toda e ⋮ | Cadastrar e ⋮ |
| Contas financeiras | Nova e dois ⋮ com o mesmo item | Nova e ⋮ |
| Centros de custo, Fornecedores e Notas de compras | ⋯ com borda antes do Novo | Novo e ⋮ |
| Notas fiscais de serviço | Nova venda e Mais ações | Nova venda e ⋮ |
| Faturas | dois botões | Nova fatura e ⋮ |
| Relatórios | dois botões em duas linhas | Novo e ⋮, na linha do título |
| Contas a receber e a pagar | ⋮ antes do botão | botão e ⋮ |

## O que continua diferente

- Barra do alto do Frivo: 63 px, contra 56. É a mesma do operacional.
- Botões do topo à direita: decisão do Edione.
- Letra do cabeçalho da tabela: 12, contra 13. Está dentro da folga.
- Menu da linha: o Conta Azul limita a 280 px, com rolagem. O Frivo mostra todos os itens.
- Janelas pequenas continuam em 480 px e as grandes em 1120. Só a de confirmação e a média passam a 710.
- Árvore de Categorias: falta print do Conta Azul com a altura da linha.

## Dia útil

Regra do Conta Azul (ajuda 115012701928, 45358360881165 e 44907418644621), em `lib/financeiro/dia-util-cobranca.ts`:

- Os lembretes saem só em dia útil: nem sábado, domingo, feriado nacional, Carnaval, Corpus Christi ou feriado da empresa.
- A etapa que cai em dia sem expediente sai no próximo dia útil. O feriado emendado não perde a etapa.
- O boleto que vence em dia sem banco pode ser pago no próximo dia útil sem multa nem juros. O lembrete "vence hoje" sai
  nesse dia, e a cobrança em atraso só depois dele.
- O Pix vale o vencimento. O lembrete do dia sai no dia útil anterior, se a régua não tiver outra etapa nele.
- A situação e os dias de atraso seguem o vencimento, como no Conta Azul. Contas a receber, Inadimplentes, Portal e o link
  do boleto mostram "sem juros até…".
