# Varredura: Fluxo de caixa e Extrato de movimentações (11/12)

Item 2 da `docs/financeiro/paridade-passagem.md`. Cobre Fluxo de caixa diário, mensal, Análise por categorias e
Extrato: filtros, colunas, relatórios, importar, imprimir e lote.

## Como foi feita

- **Clicar em tudo no Frivo.** O script `docs/financeiro/varredura-cliques.mjs` abre cada tela na demonstração (servidor
  local) e acha cada botão, link, seletor e caixa de marcar do conteúdo. Nas tabelas, olha só as duas primeiras
  linhas. Para cada controle, carrega a tela de novo, clica e anota o que aconteceu: endereço novo, janela ou menu
  aberto, arquivo baixado, aba nova, ou nada. Quando abre um menu, clica em cada item, também com a tela carregada de
  novo. Foram **88 controles**, e cada "nada" foi conferido à mão (no código ou clicando de novo).
- **Comparar com o Conta Azul.** A base foi o que está escrito do CA em `docs/fluxo-extrato/proposta.md` (Partes 2 e
  4) e em `docs/financeiro/paridade-demais-telas.md`. **Não foi possível clicar no CA ao vivo daqui**: o que pede essa
  conferência está marcado "conferir ao vivo".

```
node docs/financeiro/varredura-cliques.mjs /tmp/varredura.json diario,mensal,categorias,extrato
```

## O que cada clique faz

### Fluxo de caixa diário (`/financeiro/fluxo-caixa`)

| Clique | O que acontece | Situação |
|---|---|---|
| Acessar relatório avançado ▾ › Análise por categorias | Abre a análise do mesmo mês e das mesmas contas | ✅ |
| Exportar ▾ › Planilha | Baixa `fluxo-de-caixa-AAAA-MM.csv` | ✅ |
| Exportar ▾ › PDF | Abre a página de impressão numa aba nova (`/financeiro/fluxo-caixa/imprimir`), com o mês e as contas | ✅ |
| Diário / Mensal | Diário é a tela atual; Mensal abre `?visao=mensal&ano=` | ✅ |
| ‹ e › | Mês anterior e seguinte | ✅ |
| Rótulo do mês | Era um botão que não fazia nada (o menu de atalhos não existe no "só mês"). **Corrigido aqui:** virou texto | 🔧 este PR |
| Filtrar por conta | Abre a lista das contas (Selecionar todas, Em branco, cada conta); marcar e Aplicar filtra | ✅ |
| Barra de um dia no gráfico | Marca o dia e mostra os cinco números dele (passar o mouse faz o mesmo) | ✅ |
| Linha de um dia na tabela | Abre o extrato daquele dia com o mesmo filtro de conta | ✅ |
| Colunas | Mostra, esconde e reordena as colunas da tabela (arrastar); Restaurar padrão | ✅ |

### Fluxo de caixa mensal (`?visao=mensal`)

| Clique | O que acontece | Situação |
|---|---|---|
| Exportar | Baixa `fluxo-de-caixa-mensal-AAAA.csv`, com as categorias abertas | ✅ |
| Diário / Mensal | Troca a visão, levando o filtro de conta | ✅ |
| Ano | Troca o ano na hora | ✅ |
| Filtrar por conta | Como no diário | ✅ |
| Mostrar (Previsto e Realizado, Previsto, Realizado) | Troca as colunas na hora | ✅ |
| Barra de um mês no gráfico | Marca o mês e mostra os números dele | ✅ |
| Expandir/Recolher ▾ › Expandir tudo, Recolher tudo | Abre e fecha as categorias de todos os blocos | ✅ |
| Total de recebimentos / Total de pagamentos | Abre e fecha as categorias do bloco | ✅ |

### Análise por categorias (`/financeiro/fluxo-caixa/categorias`)

| Clique | O que acontece | Situação |
|---|---|---|
| ← Voltar | Volta ao diário do mesmo mês | ✅ |
| Exportar | Baixa `analise-por-categorias-<de>-a-<ate>.csv` | ✅ |
| Período (‹, rótulo, ›) | ‹ e › trocam o mês; o rótulo abre os atalhos (Hoje, Esta semana, Este mês, Este ano, Últimos 30 dias, Últimos 12 meses, Período personalizado com De/Até) | ✅ |
| Filtrar por conta | Como no diário | ✅ |
| Realizado / Previsto | Troca o lado na hora | ✅ |
| Uma categoria | Abre o extrato com a categoria, o período e as contas (no realizado, o card "realizadas" junto). Sem categoria cadastrada ("Sem categoria"), a linha não é link | ✅ |

### Extrato (`/financeiro/extrato`)

| Clique | O que acontece | Situação |
|---|---|---|
| Nova ▾ › Receita, Despesa, Transferência | Nova receita, Nova despesa; Transferência abre a gaveta | ✅ |
| Relatórios ▾ › Fluxo de caixa mensal | Abre o mensal do ano | ✅ (ver diferenças) |
| Exportar | Baixa `extrato.csv` com os filtros da tela | ✅ |
| Imprimir | Abre a impressão numa aba nova (`/financeiro/extrato/imprimir`) com os filtros | ✅ |
| Período (‹, rótulo, ›) | Como na Análise por categorias | ✅ |
| Conta | Como no diário | ✅ |
| Mais filtros ▾ | Lista os nomes; escolher um faz o campo dele aparecer embaixo (Categoria, Centro de custo, Cliente/Fornecedor, Situação, Situação da conciliação, Tipo) | ✅ (ver diferenças) |
| Limpar filtros | Limpa; apagado quando não há filtro | ✅ |
| Cards (Receitas em aberto, realizadas, Despesas em aberto, realizadas) | Filtram a lista; clicar de novo tira | ✅ |
| ⓘ Total do período | Dica | ✅ |
| Colunas | Mostra, esconde e reordena as colunas; Restaurar padrão | ✅ (ver diferenças) |
| Cabeçalho Data | Inverte a ordem | ✅ |
| Caixa de marcar (linha / página) | Marca; aparece a barra do lote | ✅ |
| Lote | Definir como quitado, Definir como em aberto (pede motivo), Alterar conta, Alterar data, com o resumo do que entra e do que fica de fora (`extrato-lote`) | ✅ |
| Linha ou cartão | Receita: painel "Detalhes da receita"; despesa: "Detalhes da despesa" (PR 6 da paridade); transferência: gaveta | ✅ |
| Ações ▾ da linha | Editar, Desfazer conciliação, Ver comprovante, Ver detalhes, Clonar, Excluir (tabela da Parte 1 da paridade) | ✅ |
| Itens por página, páginas | Paginam | ✅ |

## Diferenças com o Conta Azul

| Tela | Diferença | Onde |
|---|---|---|
| Diário | Rótulo do mês clicável sem ação | 🔧 corrigido aqui (vale também para Faturamento de contratos e a página da conta financeira, que usam o mesmo "só mês") |
| Extrato | **Mais filtros**: o Frivo tem 6 dos 16 do CA. Faltam Baixa, Forma de pagamento, Origem do lançamento, Previsão de pagamento/recebimento, Recorrência, Situação do agendamento, Valor em aberto, Valor pago/recebido, Vencimento original e Data de cadastro | depois: PR pequeno (os dados já existem nas linhas, menos agendamento) |
| Extrato | **Colunas**: 11 das 14 do CA. Faltam Origem do lançamento, Recorrência e Forma de pagamento | depois: PR pequeno, junto com os filtros |
| Extrato | **Importar ▾** não existe; a importação de extrato (OFX) fica na conta financeira | depois: a sugestão da passagem (Importar ▾ › "Importar extrato (.OFX)", direto com uma conta filtrada, pedindo a conta com várias) |
| Extrato | **Relatórios ▾** só tem "Fluxo de caixa mensal" | conferir ao vivo se o CA lista o diário e a análise por categorias; se listar, é só ligar (os dois existem) |
| Extrato | Ordem e nomes das ações em lote | conferir ao vivo |
| Diário | Tela vazia sem "Gerar relatório" | fica: o Frivo calcula na hora (proposta, 4.1) |
| Mensal | Sem o botão "Filtrar relatório" | fica: os filtros valem na hora, como no resto do Frivo (proposta, 4.2) |
| Análise por categorias | Feita pelo rascunho, sem print do CA | conferir ao vivo |

## Prints (1366 e 390, demonstração)

O rótulo do mês do Diário, depois de passar o mouse e clicar: antes era um botão (fundo de destaque no hover, e o
clique não fazia nada); depois é texto, e só as setas navegam.

| Antes | Depois |
|---|---|
| `varredura-antes-diario-mes-1366.png`, `varredura-antes-diario-mes-390.png` | `varredura-depois-diario-mes-1366.png`, `varredura-depois-diario-mes-390.png` |
