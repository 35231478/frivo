# Varredura: o resto do financeiro (11/12)

Item 4 da leva 6 da `docs/financeiro/paridade-passagem.md`. A varredura do Fluxo de caixa e do Extrato está em
`docs/financeiro/varredura-fluxo-extrato.md`; esta cobre as outras telas do financeiro: Competência, Contas a receber,
Contas a pagar, Relatórios, Contas financeiras, Histórico, Categorias financeiras, Centros de custo e Fornecedores.

**Resultado: nenhum botão morto.** Foram **194 controles e 169 itens de menu**. Cada "nada" do script foi conferido
à mão: ou o efeito acontece na própria tela (o script só enxerga endereço, janela, menu, arquivo e aba), ou o
controle está desabilitado e diz por quê, ou é o Imprimir do navegador.

## Como foi feita

- **Clicar em tudo.** O mesmo script, `docs/financeiro/varredura-cliques.mjs`, agora com as telas acima. Para cada
  controle, carrega a tela de novo, clica e anota o efeito. Quando abre um menu, clica em cada item, também com a tela
  carregada de novo. Nas tabelas, olha só as duas primeiras linhas.
- **Contra um build de produção.** No servidor de desenvolvimento cada clique levava perto de um minuto, e uma
  navegação mais lenta que a espera do script saía como "nada" (o Período anterior, por exemplo). A varredura rodou
  contra `next build` e `next start -p 3301`:

```
E2E_BASE_URL=http://localhost:3301 node docs/financeiro/varredura-cliques.mjs /tmp/varredura.json competencia,receber,pagar,relatorios,contas-financeiras,historico,categorias-financeiras,centros-custo,fornecedores
```

- **Cada clique parte da tela no padrão.** O script agora apaga os filtros lembrados
  (`lib/listagem/filtros-lembrados.ts`) antes de carregar a tela. Sem isso, um período escolhido num clique anterior
  ficava lembrado e mudava os botões dos cliques seguintes. No Histórico, por exemplo, Colunas e as páginas davam
  "não achou o botão".
- **Conferência à mão.** Os "nada" foram clicados de novo, um a um, olhando a tela: atributos (`aria-expanded`,
  `aria-sort`, `aria-selected`), campos que aparecem, ordem das colunas, linhas marcadas.

## O que cada clique faz

### Competência (`/financeiro/competencia`)

| Clique | O que acontece | Situação |
|---|---|---|
| Nova ▾ › Receita, Despesa, Transferência | Abrem a receita nova, a despesa nova e a janela da transferência | ✅ |
| Relatórios ▾ › Relação de contas a receber/pagar | Abre a janela da relação; Relatórios financeiros abre `/financeiro/relatorios` | ✅ |
| Importar ▾ › Por planilha manualmente | Abre a importação (`?de=competencia`) | ✅ |
| Exportar | Baixa `competencia.csv` | ✅ |
| Imprimir | Abre `/financeiro/competencia/imprimir` numa aba nova | ✅ |
| ‹ e › do período | Mês anterior e seguinte | ✅ |
| Rótulo do período ▾ | Hoje, Esta semana, Este mês, Este ano, Últimos 30 dias, Últimos 12 meses mudam o endereço. Período personalizado abre os campos De e Até, e o Aplicar leva a `?de=&ate=` | ✅ |
| Mais filtros ▾ | Cada opção (Categoria, Centro de custo, Cliente/Fornecedor, Origem) abre a caixa do filtro na barra | ✅ |
| Limpar filtros | Desabilitado sem filtro ("Nenhum filtro aplicado"); com um filtro aberto, habilita | ✅ |
| Colunas | Mostra e esconde colunas. A alça de cada coluna reordena (arrastar, ou as setas do teclado). Restaurar padrão fica desabilitado até mudar algo; depois volta a ordem e fecha o menu | ✅ |
| Cabeçalhos COMPETÊNCIA, ORIGEM, VALOR | Ordenam (`?ordenar=`, `?dir=`) | ✅ |
| Caixa de cada linha e "Selecionar todos desta página" | Marcam as linhas na tela | ✅ |
| Ações do lançamento ▾ | Editar abre o painel de edição; Excluir abre a confirmação | ✅ |
| Itens por página | 25, 50 ou 100, lembrado; a demonstração cabe numa página | ✅ |
| Página anterior, Próxima | Desabilitadas com uma página só; "1" é a página atual | ✅ |

### Contas a receber (`/financeiro/contas-receber`)

| Clique | O que acontece | Situação |
|---|---|---|
| Nova receita ▾ | Receita de serviço abre as OS a faturar; Receita de produto e Receita diversa abrem a receita nova | ✅ |
| Relatórios ▾ | A relação baixa `relacao-contas-a-receber.pdf`; Relatórios financeiros abre a central | ✅ |
| Importar ▾, Exportar | A importação por planilha; `contas-a-receber.csv` | ✅ |
| Imprimir | Chama a impressão do navegador (`window.print`), que o script não enxerga | ✅ |
| Período (‹, ›, rótulo ▾, Período personalizado) | Como na Competência, mais "Todo o período" | ✅ |
| Ajuda do Período e do Total | Abrem a dica no lugar ("Pela data de vencimento." …) | ✅ |
| Contas ▾ (Selecionar todas) | Lista das contas; marcar e desmarcar muda `aria-selected` | ✅ |
| Mais filtros ▾ | As 14 opções abrem a caixa do filtro, Mostrar cancelados incluído | ✅ |
| Cartões Vencidos, Vencem hoje, A vencer, Recebidos, Total | Filtram (`?card=`) | ✅ |
| Renegociar sem seleção | Avisa "Selecione as contas que vão para a renegociação." | ✅ |
| Ações em lote | Desabilitado sem seleção; com linhas marcadas, abre o menu | ✅ |
| Colunas, cabeçalhos | Como na Competência; os sete cabeçalhos ordenam (`?ordem=`) | ✅ |
| Linha | Abre o painel de detalhe (`?conta=`) | ✅ |
| Mais ações ▾ (conta em aberto) | Acessar cobrança, WhatsApp, e-mail, Cancelar, Marcar como perda, Excluir, Renegociar, Parcelar abrem a janela de cada um. Informar recebimento e Editar abrem o painel. **Emitir recibo** fica desabilitado com o motivo: "O recibo sai depois de informar o recebimento." | ✅ |
| Mais ações ▾ (conta recebida) | Emitir recibo abre o PDF numa aba nova; Estornar abre a janela. **Excluir** fica desabilitado com o motivo: "Já tem recebimento: não pode ser excluída." | ✅ |
| Ver a quebra | Abre e fecha a quebra dos totais no rodapé | ✅ |
| Itens por página, paginação | Como na Competência | ✅ |

### Contas a pagar (`/financeiro/contas-pagar`)

Igual às Contas a receber, com estas diferenças:

| Clique | O que acontece | Situação |
|---|---|---|
| Nova despesa | Abre `/financeiro/contas-pagar/nova` | ✅ |
| Mais filtros ▾ | As opções da despesa (Fornecedor, Forma de pagamento, Situação do agendamento, Vinculado a boleto …) abrem a caixa do filtro | ✅ |
| Ações da conta ▾ (paga) | Ver detalhes, Histórico de pagamentos, Estornar pagamento e Repetir lançamento abrem o painel ou a janela | ✅ |

### Relatórios (`/financeiro/relatorios`)

| Clique | O que acontece | Situação |
|---|---|---|
| Favoritos e Padrão | Trocam a aba no lugar | ✅ |
| Cabeçalho de cada grupo (DRE, Fluxo de caixa, Análise financeira, Vendas, Estoque) | Abre e fecha o grupo no lugar | ✅ |

Os relatórios de cada grupo são conferidos nos testes de cada relatório (`tests/unit/relatorios-pagina.test.ts` e os
testes de cada um) e em `docs/financeiro/relatorios.md`.

### Contas financeiras (`/financeiro/contas-financeiras`)

| Clique | O que acontece | Situação |
|---|---|---|
| Nova conta financeira | Abre a janela do cadastro | ✅ |
| Colunas | Como nas listas acima | ✅ |
| Cabeçalhos BANCO e NOME DA CONTA | Ordenam na tela (`aria-sort` muda) | ✅ |
| Importar (na linha) | Abre a importação do extrato da conta (`?aba=pendentes&importar=1`) | ✅ |
| Editar, Excluir | Abrem a edição e a confirmação | ✅ |
| Integração bancária | Abre Configurações › Integração bancária | ✅ |

### Histórico (`/financeiro/historico`)

| Clique | O que acontece | Situação |
|---|---|---|
| Período (‹, ›, rótulo ▾) | Como na Competência | ✅ |
| Colunas, DATA E HORA | Colunas como acima; o cabeçalho inverte a ordem (`?dir=asc`) | ✅ |
| Páginas 2, 3, 4 e Próxima | `?pagina=` | ✅ |
| Limpar filtros, Página anterior | Desabilitados sem filtro e na primeira página | ✅ |

### Categorias financeiras, Centros de custo e Fornecedores

| Clique | O que acontece | Situação |
|---|---|---|
| Categorias: Cadastrar ▾ e Configurar categorias padrão | Abrem o menu e a janela | ✅ |
| Categorias: abas Receita e Despesa | Trocam a árvore no lugar (3.0x e 4.0x) | ✅ |
| Categorias: cabeçalho de cada grupo | Abre e fecha (`aria-expanded`) | ✅ |
| Categorias: Nova categoria em, Editar, Excluir | Abrem a janela de cada um, em todos os grupos | ✅ |
| Centros de custo e Fornecedores: abas | "Ativos" é a aba atual; Inativos e Todos mudam o endereço | ✅ |
| Fornecedores: Baixar planilha | Baixa `fornecedores-AAAA-MM-DD.xlsx` | ✅ |
| Importar planilha, Novo | Abrem a janela de cada um | ✅ |
| Voltar | Volta ao financeiro (às Contas a pagar, nos Fornecedores) | ✅ |

## Diferenças com o Conta Azul

Nenhuma diferença nova de clique. Não foi possível clicar no CA ao vivo daqui, então a base foi o que já está
escrito em `docs/financeiro/paridade-demais-telas.md`, onde continuam as diferenças de tela já anotadas. Um ponto
para conferir ao vivo: os itens que o Frivo deixa cinza com o motivo na dica (Emitir recibo antes do recebimento,
Excluir conta recebida). Falta ver se no CA eles somem do menu ou também ficam desabilitados.

## Prints

Esta varredura não muda nenhuma tela, então não tem prints de antes e depois.
