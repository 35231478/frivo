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
  4) e em `docs/financeiro/paridade-demais-telas.md`. **Não foi possível clicar no CA ao vivo daqui**: o que pedia
  essa conferência ficou marcado "conferir ao vivo".
- **Conferido no CA (11/12).** O usuário abriu no CA o Relatórios ▾ e as Ações em lote do Extrato e o Acessar
  relatório avançado ▾ do Fluxo diário (prints só de referência, fora do repositório). O resultado está nas
  Diferenças, e as Ações em lote foram igualadas no PR das Ações em lote.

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
| Importar ▾ › Por planilha manualmente | Abre a importação de receitas por planilha (`/financeiro/contas-receber/importar?de=extrato`): modelo, prévia, confirmação e resultado. O voltar e o botão "Ver extrato" do fim levam de volta ao Extrato. Só para quem pode lançar receita (a permissão do Nova receita) | 🔧 PR do Importar (passagem, item 3) |
| Período (‹, rótulo, ›) | Como na Análise por categorias | ✅ |
| Conta | Como no diário | ✅ |
| Mais filtros ▾ | Lista os 16 nomes em ordem alfabética, como o CA; escolher um faz o campo dele aparecer embaixo (Baixa, Categoria, Centro de custo, Cliente/Fornecedor, Data de cadastro, Forma de pagamento, Origem do lançamento, Previsão de pagamento/recebimento, Recorrência, Situação, Situação da conciliação, Situação do agendamento, Tipo, Valor em aberto, Valor pago/recebido, Vencimento original). O ✕ do campo tira o filtro | ✅ |
| Mais filtros › Data de cadastro (de / até) | Só as receitas e despesas cuja conta foi cadastrada no intervalo (dia de Brasília). Transferência e saldo inicial saem | ✅ 🔧 PR dos filtros do lançamento |
| Mais filtros › Forma de pagamento | Só as contas com a forma escolhida (Boleto, PIX, Transferência, Dinheiro, Cartão, Cheque). Ao vivo: PIX 7 + Boleto 11 = as 18 linhas de dezembro | ✅ 🔧 idem |
| Mais filtros › Origem do lançamento | As 12 origens das listas do receber e do pagar (Lançamento manual, Contrato, Medição, OS ou orçamento, Renegociação, Repetição, Obra, Nota de compra, Pedido de compra, Despesa de campo, Despesa de veículo, Fechamento de comissão), pela mesma regra da coluna Origem de cada lista. Ao vivo: Contrato 6 + Lançamento manual 12 = 18 | ✅ 🔧 idem |
| Mais filtros › Previsão de pagamento/recebimento (de / até) | Só as contas com previsão gravada no intervalo; sem previsão, fica de fora | ✅ 🔧 idem |
| Mais filtros › Recorrência | Com recorrência (a conta veio de uma repetição) ou Sem recorrência | ✅ 🔧 idem |
| Mais filtros › Situação do agendamento | Agendado: a despesa em aberto marcada com "Marcar como agendado". Não agendado: o resto (receitas, pagamentos feitos e despesas não marcadas) | ✅ 🔧 idem |
| Colunas › Origem do lançamento, Recorrência, Forma de pagamento | Desmarcadas; ligadas, mostram a origem, "Sim"/"Não" e a forma de cada linha (a transferência fica em branco) | ✅ 🔧 idem |
| Limpar filtros | Limpa; apagado quando não há filtro | ✅ |
| Cards (Receitas em aberto, realizadas, Despesas em aberto, realizadas) | Filtram a lista; clicar de novo tira | ✅ |
| ⓘ Total do período | Dica | ✅ |
| Colunas | Mostra, esconde e reordena as colunas; Restaurar padrão | ✅ (ver diferenças) |
| Cabeçalho Data | Inverte a ordem | ✅ |
| Caixa de marcar (linha / página) | Marca; aparece a barra do lote | ✅ |
| Ações em lote ▾ | As seis do Conta Azul, na ordem dele: Definir como quitado, Definir como em aberto, Marcar como agendado, Desmarcar como agendado, Alterar data prevista, Alterar conta. Cada uma abre a janela com o resumo do que entra e do que fica de fora (`extrato-lote`). Detalhe de cada uma em "Ações em lote, clique a clique" | ✅ (ordem e as duas do agendado: 🔧 PR das Ações em lote) |
| Linha ou cartão | Receita: painel "Detalhes da receita"; despesa: "Detalhes da despesa" (PR 6 da paridade); transferência: gaveta | ✅ |
| Ações ▾ da linha | Editar, Desfazer conciliação, Ver comprovante, Ver detalhes, Clonar, Excluir (tabela da Parte 1 da paridade) | ✅ |
| Itens por página, páginas | Paginam | ✅ |

### Ações em lote, clique a clique (PR das Ações em lote)

Marque uma ou mais linhas; a barra de baixo mostra quantas e o botão **Ações em lote ▾**. Cada ação abre uma
janela com o formulário, o resumo (quantas entram, quantas ficam de fora e por quê) e o botão de confirmar, que
mostra quantas vão. Depois, o resultado: as feitas e as de fora, com o motivo. Fechar recarrega o extrato.

| Clique | O que acontece | Quem entra | Fluxo que já existia |
|---|---|---|---|
| Definir como quitado | Pede a data (hoje) e a conta. Sem conta escolhida vale a de cada lançamento, e o que não tem conta fica de fora com "Sem conta de pagamento/recebimento: escolha a conta no lote" (regra do Edione, pergunta 7: quitar pede a conta). O resumo já mostra isso antes de confirmar | Receita e despesa em aberto | O lote "Informar pagamento/recebimento" de Contas a pagar e a receber |
| Definir como em aberto | Pede o motivo (3 letras ou mais) e estorna o recebimento ou o pagamento | O realizado (recebimento, pagamento, baixa antiga) | O estorno da conta, com o motivo no histórico |
| Marcar como agendado | Marca quando e quem. No Contas a pagar, a situação mostra "Agendado" até a despesa ser paga; no Extrato a linha continua "Em aberto" (o Extrato não tem a situação do agendamento, ver Diferenças). Não mexe em saldo nem nos cards. A que já está agendada fica de fora. Conferido ao vivo na demonstração: CP-631 agendada e desmarcada pelo lote do Extrato | Só a despesa em aberto. A receita fica de fora com "Agendado só existe na despesa." | O "Marcar como agendado" do lote de Contas a pagar (P7) |
| Desmarcar como agendado | Tira a marca. A que não está agendada fica de fora | Só a despesa em aberto | O "Desmarcar como agendado" do lote de Contas a pagar |
| Alterar data prevista | Pede a nova data | Receita e despesa em aberto | O "Alterar vencimento" do lote das listas |
| Alterar conta | Pede a nova conta | Em aberto e realizado (a baixa antiga, sem registro do recebimento, fica de fora) | A conta da conta em aberto ou do recebimento/pagamento |

Transferência e saldo inicial ficam de fora de todas; sem acesso a Contas a receber, as receitas também.

## Diferenças com o Conta Azul

| Tela | Diferença | Onde |
|---|---|---|
| Diário | Rótulo do mês clicável sem ação | 🔧 corrigido aqui (vale também para Faturamento de contratos e a página da conta financeira, que usam o mesmo "só mês") |
| Extrato | **Mais filtros**: o Frivo tem 15 dos 16 do CA (12/12: Baixa, Valor em aberto e Valor pago/recebido; depois Data de cadastro, Forma de pagamento, Origem do lançamento, Previsão de pagamento/recebimento, Recorrência e Situação do agendamento). Depois, o Vencimento original (decisão 1 do Edione: SQL aditivo `vencimento_original`, gravado na primeira troca de vencimento) | 🔧 corrigido (passagem, item 1 e "Próximo passo" 6) |
| Extrato | **Colunas**: as 14 do CA (entraram Origem do lançamento, Recorrência e Forma de pagamento, desmarcadas) | 🔧 corrigido (passagem, item 2) |
| Extrato e Competência | **Importar ▾**: no CA tem "Com ajuda da IA (Novidade)" e "Por planilha manualmente", e não OFX (print de 11/12; o OFX do CA fica na conciliação da conta, como no Frivo). No CA ele fica depois do Imprimir no Extrato e entre Relatórios e Exportar na Competência | 🔧 PR do Importar: "Por planilha manualmente" com a importação de receitas que já existia, voltando para a tela de origem. **Fica de fora:** "Com ajuda da IA" (não existe no Frivo) e a planilha de **despesas** (o Frivo só importa receitas por planilha; a despesa entra pela nota de compra XML, no Contas a pagar). Decisão do Edione: criar a importação de despesas por planilha e a da IA |
| Extrato | **Relatórios ▾**: o CA tem dois itens, "Fluxo de caixa mensal" e "Relatórios financeiros" (conferido em 11/12). O Frivo não tem página de relatórios financeiros: o `/financeiro` é o Painel financeiro (o mês em números), não uma lista de relatórios | fica só o primeiro. O segundo entra quando houver a página de relatórios do financeiro |
| Extrato | **Ações em lote**: o CA tem, na ordem, Definir como quitado, Definir como em aberto, Marcar como agendado, Desmarcar como agendado, Alterar data prevista e Alterar conta (conferido em 11/12). O Frivo tinha quatro, sem as duas do agendado. O "Pagar pelo CA de Bolso", ao lado, é do banco do CA | 🔧 PR das Ações em lote: as seis, na ordem e com os nomes do CA. O "Pagar pelo CA de Bolso" não entra |
| Diário | Tela vazia sem "Gerar relatório" | fica: o Frivo calcula na hora (proposta, 4.1) |
| Mensal | Sem o botão "Filtrar relatório" | fica: os filtros valem na hora, como no resto do Frivo (proposta, 4.2) |
| Diário | **Acessar relatório avançado ▾**: no CA tem um item só, "Análise por categorias" (conferido em 11/12) | igual: o Frivo tem o mesmo item, que abre a análise do mesmo mês e das mesmas contas |
| Análise por categorias | O menu que leva até ela é igual ao do CA. A página em si foi feita pelo rascunho: o print de 11/12 mostra só o menu, não a página aberta | falta o print da página da análise no CA para comparar o conteúdo |

## Prints (1366 e 390, demonstração)

O rótulo do mês do Diário, depois de passar o mouse e clicar: antes era um botão (fundo de destaque no hover, e o
clique não fazia nada); depois é texto, e só as setas navegam.

| Antes | Depois |
|---|---|
| `varredura-antes-diario-mes-1366.png`, `varredura-antes-diario-mes-390.png` | `varredura-depois-diario-mes-1366.png`, `varredura-depois-diario-mes-390.png` |

As Ações em lote do Extrato (PR das Ações em lote), com uma receita e uma despesa em aberto marcadas: antes, quatro
ações; depois, as seis do Conta Azul, na ordem dele. A janela de "Marcar como agendado" só existe depois do PR.

| Antes | Depois |
|---|---|
| `antes-extrato-lote-1366.png`, `antes-extrato-lote-390.png` | `depois-extrato-lote-1366.png`, `depois-extrato-lote-390.png` |
| (não existia) | `depois-extrato-lote-agendar-1366.png`, `depois-extrato-lote-agendar-390.png`: a despesa entra; a receita fica de fora com "Agendado só existe na despesa." |

Gerados com `node docs/financeiro/paridade-prints.mjs antes extrato-lote` (no master) e
`node docs/financeiro/paridade-prints.mjs depois extrato-lote,extrato-lote-agendar` (neste PR).

Os Mais filtros e as colunas que olham o lançamento (passagem, itens 1 e 2), só em 1366 pela regra de 12/12:

| Antes | Depois |
|---|---|
| `antes-extrato-filtros-todos-1366.png`: 9 filtros | `depois-extrato-filtros-todos-1366.png`: os 15, em ordem alfabética |
| `antes-extrato-filtro-forma-1366.png`: `?forma=PIX` era ignorado, vinham as 18 linhas | `depois-extrato-filtro-forma-1366.png`: as 7 linhas em PIX, com o campo Forma de pagamento aberto |
| `antes-extrato-colunas-1366.png`: o menu Colunas não tinha as três | `depois-extrato-colunas-1366.png`: Origem do lançamento, Recorrência e Forma de pagamento ligadas |

Gerados com `node docs/financeiro/paridade-prints.mjs antes|depois extrato-filtros-todos,extrato-filtro-forma,extrato-colunas`
(o "antes" com o código do PR guardado no stash). O print das colunas desliga as três de novo no fim.

O Importar ▾ (PR do Importar), no Extrato e na Competência: antes, o topo sem ele; depois, o menu aberto com
"Por planilha manualmente". E a importação aberta pelo Extrato: o voltar leva ao Extrato (antes, ao Contas a receber).

| Antes | Depois |
|---|---|
| `antes-extrato-importar-1366.png`, `-390.png` | `depois-extrato-importar-1366.png`, `-390.png` |
| `antes-competencia-importar-1366.png`, `-390.png` | `depois-competencia-importar-1366.png`, `-390.png` |
| `antes-importar-do-extrato-1366.png`, `-390.png` | `depois-importar-do-extrato-1366.png`, `-390.png` |

Gerados com `node docs/financeiro/paridade-prints.mjs <antes|depois> extrato-importar,competencia-importar,importar-do-extrato`.
Conferido no servidor local: nas duas telas, Importar ▾ › Por planilha manualmente abriu "Importar receitas", o
modelo baixou e o voltar levou de volta à tela de origem.
