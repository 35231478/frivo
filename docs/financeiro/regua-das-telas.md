# A régua das telas

O que os 61 prints do Conta Azul têm em comum, escrito como regra para as telas sem print. Quem vem do Conta Azul não
pode perceber que mudou de tela. Vale para financeiro, compras, estoque, contratos, orçamentos e cadastros. OS,
equipamentos, veículos, colaboradores e as filas da OS seguem o Field.

## 1. A régua

| Item | Regra | Componente |
|---|---|---|
| Topo | Só o nome da tela, a ⓘ e o total; voltar é a seta antes do nome; botões **à direita**, o principal por último | `CabecalhoLista`, `BotaoNovo`, `PageHeader` |
| Cartão único | Pesquisa, quadros, seleção, lista e páginas no mesmo cartão branco, separados por linha fina | `PainelDaLista` |
| Pesquisa e filtros | Rótulo em cima; período, pesquisa e Mais filtros (Filtrar no operacional e em contratos) | `LinhaPesquisa`, `BarraPeriodo`, `MaisFiltros` |
| Quadros | Uma faixa só; rótulo com a quantidade, valor embaixo, traço de cor no escolhido; o clique filtra | `FaixaResumo`, `FaixaQuantidade` |
| Seleção | "0 registros selecionados" e Ações em lote sempre à vista | `BarraSelecao` |
| Lista | Coluna de Ações no fim, valores à direita, altura da linha atual | `TabelaPro`, `Paginacao` |
| Menus | Só texto, todos na mesma cor; na linha, "Ações ▾" | `MenuAcoes` dentro de `AcoesComBotao`, ou `semIcones` |
| Estado | O mesmo selo em toda tela, na lista e no registro aberto | `StatusPill` |
| Registro aberto | Tela cheia; blocos na ordem: informações, itens, condição, notas e parcelas, anexos e histórico | `TelaCheia`, `Bloco`, `Campo`, `ValorGrande` |
| Formulário | Tela cheia; rótulo em cima do campo; quatro campos por linha no computador e um ou dois no celular | `TelaCheia`, `FormSection`, `FormGrid`, `FormField` |
| Rodapé | Fixo: Voltar (ou Cancelar) à esquerda; Outras ações, Editar e o principal à direita | `RodapeTelaCheia`, `RodapeAcoes`, `OutrasAcoes` |
| Relatório | Nome, filtros, quadros e tabela num cartão só; Exportar e Tela cheia à direita do nome | `CabecalhoRelatorio` |
| Valores | À direita, com algarismos da mesma largura; o total em destaque | `formatarMoeda` com `tabular-nums` |
| Cadastro curto | Lista no cartão único e formulário na gaveta | `CadastroPadrao` com `padraoContaAzul` |

Tela nova: escolher um dos três moldes (lista, relatório ou tela cheia). O teste `tests/unit/regua-das-telas.test.ts`
reprova a página sem molde e diz o que usar. A diferença de propósito entra em `POR_MOTIVO`, com o motivo.

## 2. Tela por tela

**Igual**: já estava na régua. **Corrigido**: ajustado no PR indicado. **Motivo**: diferente de propósito.

Resultado, por linha da tabela: 15 iguais, 24 corrigidas e 8 diferentes por motivo.

### Contas a receber

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Faturas (lista) | Igual | — |
| Nova fatura e edição | Igual | — |
| Fatura aberta | Corrigido | tela cheia, blocos e rodapé; os painéis de nota, boleto e pagamento viraram janela ([2098](https://github.com/35231478/frivo/pull/2098)) |
| Faturar o mês | Corrigido | competência, seleção, clientes e páginas num cartão só; Voltar no rodapé ([2098](https://github.com/35231478/frivo/pull/2098)) |
| Faturamento de contratos | Corrigido | competência, quadros e lista num cartão só ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Importar receitas | Igual | — |

### Contas a pagar

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Importar despesas | Igual | — |
| Despesas possivelmente duplicadas | Corrigido | topo comum e um cartão só ([2098](https://github.com/35231478/frivo/pull/2098)) |
| Despesas de campo | Corrigido | filtros, quadros, seleção e lista num cartão só ([2098](https://github.com/35231478/frivo/pull/2098)) |

### Conferência

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Fechamento do mês | Motivo | uma ação só (o arquivo do mês), sem lista nem registro |
| Importações | Igual | conferida com print |
| Movimentações da conta | Igual | conferida com print |

### Pessoal

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Custo de pessoal | Corrigido | pesquisa com rótulo e lista no mesmo cartão ([2101](https://github.com/35231478/frivo/pull/2101)) |
| Dados financeiros do colaborador | Corrigido | tela cheia, blocos e rodapé ([2101](https://github.com/35231478/frivo/pull/2101)) |
| Modelos de encargos | Corrigido | cartão único, quadros e Ações só com texto ([2101](https://github.com/35231478/frivo/pull/2101)) |
| Importar colaboradores | Corrigido | tela cheia; confirmar no rodapé ([2101](https://github.com/35231478/frivo/pull/2101)) |
| Lançar a folha | Corrigido | competência e grupos num cartão só; Voltar no rodapé ([2101](https://github.com/35231478/frivo/pull/2101)) |
| Folha no financeiro (configurar) | Corrigido | tela cheia; Salvar no rodapé ([2101](https://github.com/35231478/frivo/pull/2101)) |

### Fiscal

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Dados fiscais | Motivo | a situação de cada emissor em blocos, sem lista nem registro |
| Notas recebidas | Igual | abre em Estoque › Notas de compras |

### Relatórios

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Catálogo, DRE, Visão de caixa, Relação de contas e configurar | Igual | — |
| DRE por centro, Análise por centros, Gráfico por categoria, Análise por categorias | Corrigido | um cartão só; Exportar no topo ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Recebimentos e pagamentos, Posição de contas, Margem, Retenções, Impostos por nota | Corrigido | um cartão só; Exportar no topo ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Vendas por cliente, item e vendedor; Relação de vendas | Corrigido | um cartão só; Exportar no topo ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Situação de orçamentos e de contratos; Compras por categoria | Corrigido | um cartão só; Exportar no topo ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Giro e curva ABC; Movimentações de estoque | Corrigido | um cartão só; Exportar no topo ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Agendador | Corrigido | topo comum, cartão único e Ações na linha ([2089](https://github.com/35231478/frivo/pull/2089)) |
| Novo agendamento e relatório personalizado | Igual | — |

### Compras

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Pedidos (lista), novo e edição | Igual | — |
| Pedido aberto | Corrigido | tela cheia, blocos na ordem do Conta Azul e rodapé ([2092](https://github.com/35231478/frivo/pull/2092)) |
| Notas de compras (lista) | Corrigido | pesquisa, quadros e lista num cartão só ([2002](https://github.com/35231478/frivo/pull/2002)) |
| Nota de compra aberta | Corrigido | tela cheia, blocos e rodapé ([2095](https://github.com/35231478/frivo/pull/2095)) |

### Estoque

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Produtos, Tabelas de preços e Movimentações | Igual | — |
| Nova movimentação, novo inventário e inventários (lista) | Igual | — |
| Produto aberto | Corrigido | tela cheia, blocos e rodapé ([2095](https://github.com/35231478/frivo/pull/2095)) |
| Inventário aberto e contagem | Corrigido | blocos, quadros numa faixa e rodapé ([2095](https://github.com/35231478/frivo/pull/2095)) |
| Categorias, marcas, unidades e locais | Corrigido | cartão único, quadros e Ações só com texto ([2095](https://github.com/35231478/frivo/pull/2095)) |
| Separação e devolução | Motivo | filas da OS: seguem o Field |
| Veículos | Motivo | saldo por veículo: segue o Field |

### Cadastros

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Novo e editar cliente e fornecedor | Igual | — |
| Serviços | Igual | — |
| Cliente aberto | Motivo | ficha em gaveta: segue o Field |

### Contratos e orçamentos

| Tela | Situação | O que mudou, ou por quê |
|---|---|---|
| Contratos (lista), aberto, novo e edição | Igual | na lista o botão é Filtrar, como no operacional |
| Reajustes a aplicar | Motivo | fila de decisão dos contratos, num painel único próprio |
| Relatório de manutenções | Motivo | acompanhamento da execução: segue o operacional |
| Orçamentos (lista) | Corrigido | pesquisa, quadros e lista num cartão só ([2002](https://github.com/35231478/frivo/pull/2002)) |
| Orçamento aberto | Motivo | painel por cima da lista: segue o Field, como a OS |

## 3. O que o teste não vê

O teste confere o molde da página. A ordem dos blocos, os quatro campos por linha e o texto dos menus são conferidos na
tela, em 1440 e 390.
