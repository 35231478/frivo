# Telas sem dado: os quatro casos, tela por tela

Toda lista, gaveta e relatório do sistema, do portal e do app tem quatro momentos sem dado. Cada um tem um componente só, em `components/ui/sem-dado.tsx`:

| Caso | O que a tela diz | Componente |
|---|---|---|
| Vazia pela primeira vez | "Nenhum cliente cadastrado." e o botão que começa | `PrimeiraVez` |
| Pesquisa ou filtro sem resultado | "Nenhum resultado para “split”." e Limpar filtros. No relatório: "Escolha outro período." | `SemResultado` |
| Sem permissão | "Sem permissão para ver os contratos." e quem libera | `SemPermissao` |
| Erro ou sem internet | "Não foi possível carregar os contratos.", o motivo e Tentar de novo | `ErroAoCarregar` |

Quem libera: no sistema, o administrador da empresa; no portal, o responsável pelo portal; no app, o escritório.
O botão que começa só aparece para quem pode criar.

## Como ler a tabela

- **sim:** a tela usa o componente do caso. Ao lado, a frase que aparece.
- **a mesma do período:** relatório com período; a primeira vez e o período vazio são a mesma tela.
- **sem pesquisa:** a lista não tem pesquisa nem filtro.
- **página:** a lista vem pronta com a página. A recusa e a falha são da página inteira, com o mesmo botão Tentar de novo. No app, os dados vêm do Meu dia, que mostra a falha e a falta de sinal.
- **não se aplica:** o motivo está escrito ao lado.

## Lista nova

1. Usar os quatro componentes.
2. Rodar `npm run sem-dado:tabela`, que põe a tela na tabela.
3. Na célula com "?", usar o componente que falta ou escrever "não se aplica: " e o motivo.

O teste `tests/unit/telas-sem-dado.test.ts` reprova a lista fora da tabela, a célula com "?" e o "sim" que o código não confirma.

<!-- tabela: npm run sem-dado:tabela -->

## App do colaborador

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| App · assinatura | `components/tecnico/minha-assinatura.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| App · cadastro equipamento | `components/tecnico/cadastro-equipamento.tsx` | não se aplica: o cadastro começa em branco | sem pesquisa | página | não se aplica: aviso de série repetida: sem ele, o cadastro continua |
| App · conferência rapida | `components/tecnico/conferencia-rapida.tsx` | sim: “Nenhuma foto da câmera rápida nesta OS.” | sem pesquisa | página | página |
| App · dados | `components/tecnico/primeiro-acesso.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| App · dados de pagamento | `components/tecnico/dados-pagamento-app.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| App · desempenho | `components/tecnico/desempenho.tsx` | sim: “Sem desempenho em ….” | sem pesquisa | sim | sim |
| App · despesas | `components/tecnico/despesas.tsx` | sim: “Nenhuma despesa lançada.” | sem pesquisa | página | página |
| App · execução | `components/tecnico/execucao.tsx` | sim: “Nenhum equipamento nesta OS.” | sim | página | página |
| App · ficha | `components/tecnico/qr-equipamento.tsx` | sim: “Nenhum atendimento anterior.” | sem pesquisa | sim | sim |
| App · ficha equipamento | `components/tecnico/ficha-equipamento.tsx` | sim: “Nenhum atendimento anterior.” | sem pesquisa | página | página |
| App · início dia | `components/tecnico/inicio-dia.tsx` | sim: “Nada agendado hoje.” | sem pesquisa | página | página |
| App · leitor etiqueta | `components/tecnico/leitor-etiqueta.tsx` | não se aplica: a câmera lê a etiqueta | sem pesquisa | página | não se aplica: aviso de série repetida: sem ele, a leitura continua |
| App · materiais | `components/tecnico/materiais.tsx` | sim: “Catálogo indisponível no aparelho.” | sim | página | página |
| App · materiais concluir | `components/tecnico/materiais-concluir.tsx` | sim: “Catálogo indisponível no aparelho.” | sim | página | página |
| App · meu dia | `components/tecnico/meu-dia.tsx` | sim: “Nenhuma OS agendada.” | sem pesquisa | página | sim |
| App · nova OS | `components/tecnico/nova-os.tsx` | não se aplica: a busca começa pelo cliente | sim | página | não se aplica: sem sinal, o tipo é opcional e a tela avisa na busca |
| App · o que levar | `components/tecnico/o-que-levar.tsx` | sim: “Nada previsto para levar neste dia.” | sem pesquisa | página | página |
| App · unidade externa | `components/tecnico/unidade-externa.tsx` | sim: “Nenhuma condensadora neste local.” | sim | página | página |

## Portal do cliente

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Portal · Agenda | `app/(portal)/portal/(protegido)/agenda/page.tsx` | sim: “Nenhuma visita agendada.” | sem pesquisa | página | página |
| Portal · Chamados (detalhe) | `app/(portal)/portal/(protegido)/chamados/[id]/page.tsx` | sim: “Nenhum comentário.” | sem pesquisa | página | página |
| Portal · chamados portal | `components/portal/chamados-portal.tsx` | sim: “Nenhum chamado registrado.” | sim | página | página |
| Portal · Equipamentos (detalhe) | `app/(portal)/portal/(protegido)/equipamentos/[id]/page.tsx` | sim: “Nenhum atendimento registrado.” | sem pesquisa | página | página |
| Portal · equipamentos portal | `components/portal/equipamentos-portal.tsx` | sim: “Nenhum equipamento cadastrado.” | sim | página | página |
| Portal · Financeiro | `app/(portal)/portal/(protegido)/financeiro/page.tsx` | sim: “Nenhum boleto em aberto.” | sem pesquisa | página | página |
| Portal · Início | `app/(portal)/portal/(protegido)/dashboard/page.tsx` | sim: “Nenhuma pendência.” | sem pesquisa | página | página |
| Portal · notas fiscais portal | `components/portal/notas-fiscais-portal.tsx` | sim | sem pesquisa | página | página |
| Portal · Obras | `app/(portal)/portal/(protegido)/obras/page.tsx` | sim: “Nenhuma obra.” | sem pesquisa | página | página |
| Portal · Orçamentos | `app/(portal)/portal/(protegido)/orcamentos/page.tsx` | sim: “Nenhum orçamento.” | sim | página | página |
| Portal · pedido compra portal | `components/portal/pedido-compra-portal.tsx` | sim: “Nenhum serviço aguardando pedido de compra.” | sem pesquisa | página | página |
| Portal · Pedidos de compra | `app/(portal)/portal/(protegido)/pedidos-compra/page.tsx` | sim: “Nenhum serviço aguardando pedido de compra.” | sem pesquisa | página | página |
| Portal · pessoas portal | `components/portal/pessoas-portal.tsx` | sim: “Nenhum usuário de local.” | sem pesquisa | página | não se aplica: a lista vem com a página; a leitura é só depois de gravar |
| Portal · PMOC portal | `components/portal/pmoc-portal.tsx` | sim: “Nenhum plano de manutenção (PMOC) publicado para os seus locais.” | sem pesquisa | página | página |
| Portal · Relatórios e documentos | `app/(portal)/portal/(protegido)/documentos/page.tsx` | sim: “Nenhum relatório de ….” | sem pesquisa | página | página |
| Portal · sem acesso | `components/portal/sem-acesso.tsx` | não se aplica: não é lista | sem pesquisa | sim | página |

## Início e relatórios

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Agendador de relatórios · agendador relatórios | `components/financeiro/agendador-relatorios.tsx` | sim: “Nenhum envio feito.” | sem pesquisa | página | página |
| Desempenho · comissões do mês | `components/comissoes/relatorio-comissoes.tsx` | a mesma do período | sim | página | sim |
| frivo ia | `components/config/telas/frivo-ia.tsx` | sim: “Nenhuma pergunta neste mês.” | sem pesquisa | página | página |
| Medição · relatório mensal do contrato | `components/medicao/relatorio-mensal-contrato.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Meu perfil · tela inicial | `components/inicio/preferencia-tela-inicial.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Ordem de serviço · relatório da OS | `components/os/os-relatorios.tsx` | sim: “Nenhuma atividade nesta OS.” | sem pesquisa | página | sim |
| Painel · operacao dia | `components/dashboard/operacao-dia.tsx` | sim: “Nenhuma atividade neste dia.” | sem pesquisa | página | página |
| Painel e Frivo IA · cartões da semana | `components/ia/sua-semana.tsx` | não se aplica: sem cartão, o bloco some | sem pesquisa | sim | sim |
| Painel e Painel financeiro · este bloco | `components/dashboard/ui.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Painel e Painel financeiro · secoes | `components/dashboard/secoes.tsx` | sim: “Nenhuma conta cadastrada.” | sem pesquisa | página | página |
| Relatório de manutenções · relatório contratos | `components/contratos/relatorio-contratos-client.tsx` | a mesma do período | sim | página | página |
| Relatórios · relatórios | `components/financeiro/relatorios-view.tsx` | sim: “Nenhum relatório favorito.” | sem pesquisa | página | página |
| Várias telas · cabecalho relatório | `components/relatorio/cabecalho-relatorio.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Várias telas · gráfico mensal | `components/relatorios/grafico-mensal.tsx` | a mesma do período | sim | página | página |

## Financeiro

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| acessos contador | `components/contador/acessos-contador.tsx` | sim: “Nenhum contador com acesso.” | sem pesquisa | página | página |
| Análise de inadimplentes · histórico | `components/financeiro/inadimplentes-view.tsx` | sim: “Nenhuma conta a receber vencida.” | sim | página | sim |
| Análise por categorias · análise categorias | `components/financeiro/analise-categorias-view.tsx` | a mesma do período | sim | página | página |
| Categorias financeiras · categorias | `components/financeiro/plano-categorias.tsx` | sim: “Nenhuma categoria ….” | sim | sim | sim |
| Categorias financeiras · categorias padrão | `components/financeiro/categorias-padrao.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Competência · competência | `components/financeiro/competencia-view.tsx` | a mesma do período | sim | página | página |
| Competência · impressão | `app/(dashboard)/financeiro/competencia/imprimir/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Conta financeira · aba pendentes | `components/financeiro/conciliacao/aba-pendentes.tsx` | sim: “Nenhum lançamento do banco pendente neste mês.” | sim | página | página |
| Conta financeira · faturas cartao | `components/financeiro/faturas-cartao.tsx` | sim | sem pesquisa | página | página |
| Conta financeira · lançamentos | `components/financeiro/conciliacao/buscar-lancamento.tsx` | a mesma do período | sim | sim | sim |
| Conta financeira · lançamentos arquivados | `components/financeiro/conciliacao/janelas.tsx` | sim: “Nenhuma automação cadastrada.” | sim | sim | sim |
| Conta financeira e Extrato · extrato | `components/financeiro/extrato-view.tsx` | a mesma do período | sim | página | página |
| Contas a pagar · campos recorrência | `components/financeiro/campos-recorrencia.tsx` | sim: “Nenhuma ocorrência com esta regra.” | sem pesquisa | página | página |
| Contas a pagar · contas pagar | `components/financeiro/contas-pagar-view.tsx` | sim: “Nenhuma conta a pagar lançada.” | sim | página | página |
| Contas a pagar · pagamentos | `components/financeiro/conta-pagar-acoes.tsx` | sim: “Nenhum pagamento registrado.” | sem pesquisa | sim | sim |
| Contas a receber · contas receber | `components/financeiro/contas-receber-view.tsx` | sim: “Nenhuma conta a receber lançada.” | sim | página | página |
| Contas a receber · recibo | `app/(impressao)/financeiro/contas-receber/[id]/recibo/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Contas a receber e Análise de inadimplentes · conta receber acoes | `components/financeiro/conta-receber-acoes.tsx` | sim: “Nenhum recebimento para estornar.” | sem pesquisa | página | sim |
| Contas a receber e Análise de inadimplentes · contas | `components/financeiro/renegociar-modal.tsx` | sim: “Nenhuma conta em aberto deste cliente.” | sem pesquisa | página | sim |
| Contas financeiras · contas financeiras | `components/financeiro/contas-financeiras-view.tsx` | sim: “ativas” | sim | página | página |
| Custo de pessoal | `app/(dashboard)/financeiro/custo-pessoal/page.tsx` | sim: “Nenhum colaborador com salário ou dados de folha.” | sim | página | página |
| Dados fiscais · cidades | `components/fiscal/iss-municipios.tsx` | sim: “Nenhuma cidade cadastrada.” | sem pesquisa | página | sim |
| Dados fiscais · classificação | `components/fiscal/ibscbs-padrao.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Dados fiscais · passo a passo | `components/fiscal/passo-a-passo-cidade.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Dados fiscais · regra de retenção | `components/fiscal/regra-retencao.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Despesas de campo · despesas | `components/financeiro/despesas-campo-view.tsx` | sim: “Nenhuma despesa excluída nos últimos 90 dias.” | sim | sim | sim |
| DRE e Visão de caixa · DRE | `components/financeiro/dre-view.tsx` | não se aplica: a DRE sempre mostra as linhas; o aviso fica no topo | sem pesquisa | página | página |
| DRE e Visão de caixa · grupos DRE modal | `components/financeiro/grupos-dre-modal.tsx` | sim: “Nenhum grupo cadastrado.” | sem pesquisa | página | página |
| Extrato · impressão | `app/(dashboard)/financeiro/extrato/imprimir/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Fatura · notas | `components/fiscal/nfse-notas.tsx` | sim: “Nenhuma nota emitida.” | sem pesquisa | sim | sim |
| Faturamento de contratos · faturamento contratos | `components/financeiro/faturamento-contratos-view.tsx` | sim: “Nenhum contrato com faturamento automático.” | sim | página | página |
| Faturar o mês · faturar mês | `components/financeiro/faturar-mes-view.tsx` | sim: “Nenhuma fatura gerada.” | sim | página | página |
| Faturas | `app/(dashboard)/financeiro/faturas/page.tsx` | sim: “Nenhuma fatura emitida.” | sim | página | página |
| Fechamento do mês · conferência do mês | `components/contador/fechamento-mes.tsx` | não se aplica: sem pendência, diz "Nada pendente" | sem pesquisa | página | sim |
| Fluxo de caixa · fluxo diário | `components/financeiro/fluxo-diario-view.tsx` | a mesma do período | sim | página | página |
| Fluxo de caixa · fluxo mensal | `components/financeiro/fluxo-mensal-view.tsx` | não se aplica: os meses aparecem sempre, com zero | sem pesquisa | página | página |
| Fluxo de caixa · impressão | `app/(dashboard)/financeiro/fluxo-caixa/imprimir/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Histórico · histórico | `components/financeiro/historico-view.tsx` | a mesma do período | sim | página | página |
| Notas fiscais · nfe central | `components/fiscal/nfe-central.tsx` | sim: “Nenhum orçamento aprovado com produtos sem NF-e.” | sim | página | página |
| Notas fiscais · nota | `components/fiscal/notas-central.tsx` | a mesma do período | sim | sim | sim |
| Notas recebidas · contas | `components/fiscal/recebidas-acoes.tsx` | sim: “Nenhuma conta deste fornecedor.” | sim | sim | sim |
| Notas recebidas · notas recebidas | `components/fiscal/notas-recebidas.tsx` | não se aplica: está na página de Notas recebidas | não se aplica: está na página de Notas recebidas | página | página |
| Notas recebidas | `app/(dashboard)/financeiro/notas-recebidas/page.tsx` | sim: “Nenhuma nota recebida.” | sim | página | página |
| Nova despesa e Frivo IA · ler documento | `components/financeiro/lancamento/ler-documento.tsx` | não se aplica: a leitura começa pelo documento | sem pesquisa | página | não se aplica: lê o arquivo do aparelho, não uma lista |
| Nova receita · bloco repeticao | `components/financeiro/lancamento/bloco-repeticao.tsx` | não se aplica: a prévia espera a repetição e o vencimento | sem pesquisa | página | página |
| Nova receita · editor parcelas | `components/financeiro/editor-parcelas.tsx` | não se aplica: a conta sempre tem parcela | sem pesquisa | página | página |
| Nova receita · form lançamento | `components/financeiro/lancamento/form-lancamento.tsx` | não se aplica: o formulário começa em branco | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Obra · plano de recebimento | `components/projetos/projeto-financeiro.tsx` | sim: “Nenhuma linha.” | sem pesquisa | página | sim |
| Orçamento · NF-e | `components/fiscal/emitir-nfe.tsx` | sim: “Nenhuma NF-e emitida.” | sem pesquisa | página | sim |
| pacote contador | `components/contador/pacote-contador.tsx` | sim: “Nenhum pacote enviado.” | sem pesquisa | página | página |
| Painel financeiro | `app/(dashboard)/financeiro/page.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Relatórios · análise por centro de custo | `components/financeiro/centros-analise-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · baixas | `components/financeiro/baixas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · categorias por mês | `components/financeiro/categorias-mensal-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · compras por categoria | `components/financeiro/compras-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · DRE por centro de custo | `components/financeiro/dre-centros-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · impostos das notas | `components/financeiro/impostos-notas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · lançamentos por centro de custo | `components/financeiro/centros-lancamentos-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · margem | `components/financeiro/margem-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · posição de contas | `components/financeiro/posicao-contas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · relação de contas | `components/financeiro/relacao-contas-view.tsx` | sim: “Nenhum valor neste mês.” | sim | página | página |
| Relatórios · retenções | `components/financeiro/retencoes-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · situação dos contratos | `components/financeiro/situacao-contratos-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · situação dos orçamentos | `components/financeiro/situacao-orcamentos-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · vendas por cliente | `components/financeiro/vendas-clientes-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · vendas por vendedor | `components/financeiro/vendas-vendedores-view.tsx` | a mesma do período | sim | página | página |
| Várias telas · conta | `components/financeiro/detalhe/detalhe-conta-pagar.tsx` | sim: “Nenhuma observação.” | sem pesquisa | sim | sim |
| Várias telas · conta | `components/financeiro/detalhe/detalhe-conta-receber.tsx` | sim: “Nenhuma observação.” | sem pesquisa | sim | sim |

## Vendas e contratos

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Agenda · solicitações | `components/calendario/solicitacoes-gaveta.tsx` | sim: “Nenhuma solicitação pendente.” | sem pesquisa | sim | sim |
| Configurações · comissões | `components/config/comissoes-client.tsx` | sim: “Nenhuma regra cadastrada.” | sem pesquisa | página | página |
| Contrato · acompanhamento contrato | `components/contratos/acompanhamento-contrato.tsx` | sim: “Nenhum chamado com prazo de atendimento.” | sem pesquisa | página | página |
| Contrato · contrato visualizacao | `components/contratos/contrato-visualizacao.tsx` | sim: “Nenhum local neste contrato.” | sem pesquisa | página | página |
| Contratos · contratos lista | `components/contratos/contratos-lista-client.tsx` | sim: “Nenhum contrato cadastrado.” | sim | página | página |
| Desempenho · estornos a revisar | `components/comissoes/revisoes-comissao.tsx` | não se aplica: o bloco só aparece com estorno a revisar | sem pesquisa | sim | sim |
| Editar contrato e Contrato · PMOC do contrato | `components/pmoc/pmoc-do-contrato.tsx` | sim: “Nenhum plano de manutenção ligado a este contrato.” | sem pesquisa | página | página |
| Editar contrato e Novo contrato · contrato form | `components/forms/contrato-form.tsx` | sim: “Nenhum local coberto.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Editar contrato e Novo contrato · prévia cobrança | `components/contratos/previa-cobranca.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Editar orçamento e Novo orçamento · materiais linha | `components/orcamento/materiais-linha.tsx` | sim: “Nenhum material.” | sem pesquisa | página | página |
| Editar orçamento e Novo orçamento · OS | `components/orcamento/os-vinculadas.tsx` | sim: “Nenhuma OS deste cliente.” | sem pesquisa | página | sim |
| Editar orçamento e Novo orçamento · proposta campos | `components/orcamento/proposta-campos.tsx` | sim: “Nenhum equipamento cadastrado para este cliente.” | sem pesquisa | página | página |
| Licitação · aba disputa | `components/licitacoes/ficha/aba-disputa.tsx` | sim: “Nenhum lance registrado.” | sem pesquisa | página | página |
| Licitação · aba execução | `components/licitacoes/ficha/aba-execucao.tsx` | sim: “Nenhum pedido contra a ata.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Licitação · aba habilitacao | `components/licitacoes/ficha/aba-habilitacao.tsx` | sim: “Nenhuma exigência cadastrada.” | sem pesquisa | página | página |
| Licitação · aba planilha | `components/licitacoes/ficha/aba-planilha.tsx` | sim: “Nenhum item cadastrado.” | sem pesquisa | página | página |
| Licitação · licitação | `components/licitacoes/ficha/ficha-licitacao.tsx` | não se aplica: os riscos só aparecem quando lidos do edital | sem pesquisa | sim | sim |
| Licitação e Licitações · datas | `components/licitacoes/datas-licitacao.tsx` | sim: “Nenhuma data cadastrada.” | sem pesquisa | sim | sim |
| Licitações · licitações | `components/licitacoes/licitacoes-tela.tsx` | sim: “Nenhuma data pela frente.” | sim | sim | sim |
| Meu perfil · comissões | `components/perfil/minhas-comissoes.tsx` | sim | sem pesquisa | página | sim |
| Orçamento · ajustes | `components/orcamento/ajustes-do-orcamento.tsx` | sim: “Nenhuma versão guardada.” | sem pesquisa | sim | sim |
| Orçamento · anexos | `components/orcamento/anexos-proposta.tsx` | sim: “Nenhum anexo na proposta.” | sem pesquisa | página | sim |
| Orçamento · compra faltantes | `components/orcamento/compra-faltantes.tsx` | não se aplica: o bloco só aparece quando falta material | sem pesquisa | página | não se aplica: aviso a mais no orçamento: sem ele, o orçamento continua |
| Orçamento · conversa | `components/orcamento/elaborar-com-ia.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Orçamento · documento | `components/orcamento/orcamento-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Orçamento · lista | `components/orcamento/lista-dos-documentos.tsx` | não se aplica: o bloco tem a explicação e o botão Montar a lista | sem pesquisa | sim | sim |
| Orçamento · marcadores contratante | `components/orcamento/marcadores-contratante.tsx` | sim: “Nenhum marcador cadastrado.” | sim | página | página |
| Orçamento | `app/(dashboard)/orcamentos/[id]/page.tsx` | sim: “Nenhuma OS gerada.” | sem pesquisa | página | página |
| Orçamento e Orçamentos · ciclo orçamento | `components/orcamento/ciclo-orcamento.tsx` | sim: “Nenhum envio registrado.” | sem pesquisa | página | página |
| Orçamentos · topo lista orçamentos | `components/orcamento/topo-lista-orcamentos.tsx` | sim: “Nada para escolher.” | sim | página | página |
| Orçamentos | `app/(dashboard)/orcamentos/page.tsx` | sim: “Nenhum orçamento cadastrado.” | sim | página | página |
| Ordem de serviço · dados do orçamento | `components/os/os-novo-orcamento.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Ordem de serviço · notas da OS | `components/os/os-notas-para-orcamento.tsx` | não se aplica: cada parte só aparece quando existe | sem pesquisa | sim | sim |
| Ordem de serviço · orçamentos | `components/os/os-orcamentos-vinculados.tsx` | sim: “Nenhum orçamento adicionado.” | sem pesquisa | página | sim |
| Ordem de serviço · OS orçamento | `components/os/os-orcamento.tsx` | sim: “Nenhum item na OS.” | sem pesquisa | página | página |
| Ordem de serviço · OS pendencia orçamento | `components/os/os-pendencia-orcamento.tsx` | não se aplica: o cartão só aparece quando há pendência | sem pesquisa | página | não se aplica: aviso a mais na OS: a pendência continua em Pendências |
| Proposta | `app/(impressao)/licitacoes/[id]/proposta/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Reajustes a aplicar · reajustes | `components/contratos/reajustes-view.tsx` | sim: “Nenhum reajuste para decidir.” | sem pesquisa | página | página |
| Tabela de preço · contratos | `components/cadastros/editores/contratos-da-tabela.tsx` | sim: “Nenhum contrato ativo para adicionar.” | sim | página | sim |
| Várias telas · contrato documentos | `components/forms/contrato-documentos.tsx` | sim: “Nenhum documento anexado.” | sem pesquisa | página | página |
| Várias telas · histórico contrato | `components/contratos/historico-contrato.tsx` | sim: “Nenhuma mudança de situação registrada.” | sem pesquisa | página | página |
| Várias telas · itens tabela | `components/orcamento/itens-tabela.tsx` | sim: “Nenhum item adicionado.” | sem pesquisa | página | página |
| Várias telas · medição documento | `components/medicao/medicao-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Várias telas · pedido | `components/pedido-cliente/gaveta-conferir.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Várias telas · pedido | `components/pedido-cliente/gaveta-pedido.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Várias telas · proposta documento | `components/orcamento/proposta-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |

## Compras, estoque e produtos

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| A devolver | `app/(dashboard)/estoque/devolucao/page.tsx` | sim: “Nada a devolver.” | sem pesquisa | página | página |
| A separar | `app/(dashboard)/estoque/separacao/page.tsx` | sim: “Nada a separar.” | sem pesquisa | página | página |
| Conferência da contagem · conferência | `components/estoque/contagem/conferencia.tsx` | sim: “Nenhuma diferença.” | sem pesquisa | página | página |
| Contagens de estoque | `app/(dashboard)/estoque/contagens/page.tsx` | sim: “Nenhuma contagem feita.” | sem pesquisa | página | página |
| Contar estoque · contagem | `components/estoque/contagem/contar.tsx` | não se aplica: não é lista | sim | sim | sim |
| Estoque · giro e curva ABC | `components/estoque/giro-abc-view.tsx` | a mesma do período | sim | página | página |
| Estoque · movimentações | `components/estoque/movimentacoes-view.tsx` | a mesma do período | sim | página | página |
| Estoque | `app/(dashboard)/estoque/page.tsx` | sim: “Nenhum produto no estoque.” | sim | página | página |
| Estoque dos veículos | `app/(dashboard)/estoque/veiculos/page.tsx` | sim: “Nenhum veículo cadastrado.” | sem pesquisa | página | página |
| Etiquetas de produto · etiquetas | `app/(dashboard)/configuracoes/produtos/etiquetas/etiquetas-client.tsx` | sim: “Nenhum produto selecionado para a etiqueta.” | sem pesquisa | página | página |
| Extrato do estoque | `app/(dashboard)/estoque/[produtoId]/page.tsx` | sim: “Nenhuma movimentação registrada.” | sim | página | página |
| Nota de compra · conciliação nota | `components/compras/conciliacao-nota.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | página | não se aplica: a pesquisa do produto repete a cada letra |
| Nota de compra | `app/(dashboard)/estoque/notas/[id]/page.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | página | página |
| Notas de compra · nota | `components/compras/gaveta-nota.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | sim | sim |
| Notas de compra · notas lista | `components/compras/notas-lista.tsx` | não se aplica: está na página de Notas de compra | sem pesquisa | página | página |
| Notas de compra | `app/(dashboard)/estoque/notas/page.tsx` | sim: “Nenhuma nota importada.” | sim | página | página |
| Orçamento · pedidos de compra | `components/compras/compras-secao.tsx` | sim: “Nenhum pedido de compra.” | sem pesquisa | sim | sim |
| Pedido de compra · cotacoes pedido | `components/compras/cotacoes-pedido.tsx` | sim: “Nenhuma cotação neste pedido.” | sim | página | página |
| Pedido de compra · documento | `components/compras/pedido-compra-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Pedido de compra e Pedidos de compra · pedido painel | `components/compras/pedido-painel.tsx` | sim: “Nenhum registro.” | sem pesquisa | página | página |
| Pedido de compra e Pedidos de compra · receber compra | `components/compras/receber-compra.tsx` | não se aplica: o pedido sempre tem item | sem pesquisa | página | página |
| Pedidos de compra | `app/(dashboard)/compras/pedidos/page.tsx` | sim: “Nenhum pedido de compra cadastrado.” | sim | página | página |
| Pedidos recorrentes · recorrentes lista | `components/compras/recorrentes-lista.tsx` | sim: “Nenhum pedido recorrente cadastrado.” | sem pesquisa | página | página |
| Produtos · reajustes | `components/produtos/acoes-produtos.tsx` | sim: “Nenhum reajuste feito.” | sem pesquisa | sim | sim |
| secao materiais servico | `components/servicos/secao-materiais-servico.tsx` | sim: “Nenhum material padrão.” | sem pesquisa | página | sim |
| secao material equipamento | `components/servicos/secao-material-equipamento.tsx` | sim: “Nenhum material do campo.” | sem pesquisa | página | sim |
| Separar material · separacao OS | `components/estoque/separacao-os.tsx` | sim: “Nenhum material nos itens desta OS.” | sem pesquisa | página | página |
| variações | `components/produtos/variacoes-produto.tsx` | não se aplica: as variações nascem dos atributos escolhidos | sem pesquisa | sim | sim |
| Várias telas · cidades | `components/servicos/servico-municipios.tsx` | sim: “Nenhuma cidade com regra própria.” | sem pesquisa | página | sim |

## OS e atividades

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Agenda · calendário grid | `components/calendario/calendario-grid.tsx` | sim: “Nenhuma OS neste dia.” | sem pesquisa | página | página |
| Agenda · OS | `components/calendario/gaveta-os.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Agenda · solicitação | `components/calendario/aceitar-na-gaveta.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Agenda e Ordem de serviço · editar OS | `components/os/central/editar-os.tsx` | sim: “Nenhum equipamento vinculado.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Atendimento · cliente | `components/atendimento/painel-cliente.tsx` | não se aplica: o painel mostra a contagem, com "Nenhuma em aberto" | sem pesquisa | página | sim |
| Atendimento · conversas | `components/atendimento/atendimento-tela.tsx` | sim: “Nenhuma conversa aberta.” | sim | sim | sim |
| Atendimento · modelos | `components/atendimento/enviar-modelo.tsx` | sim: “Nenhum modelo cadastrado.” | sem pesquisa | página | sim |
| Atendimento · OS e OS orçamentos | `components/atendimento/painel-os.tsx` | sim: “Nada ligado a esta conversa.” | sem pesquisa | página | sim |
| Atividades · atividades lista | `components/atividades/atividades-lista-client.tsx` | sim: “Nenhuma atividade agendada.” | sim | página | página |
| Atividades · rotas | `components/atividades/otimizador-rotas.tsx` | sim: “Nenhuma visita por fazer neste dia.” | sem pesquisa | sim | sim |
| Confirmar manutenção · confirmar manutenção | `components/retornos/confirmar-manutencao.tsx` | sim: “Nenhuma manutenção para confirmar.” | sem pesquisa | página | página |
| Conversas · conversas | `components/chat/conversas-escritorio.tsx` | sim: “Nenhum colaborador com acesso ao app.” | sim | sim | sim |
| Conversas e App · conversa | `components/chat/conversa.tsx` | sim: “Nenhuma mensagem.” | sem pesquisa | sim | sim |
| Cumprimento de prazos · cumprimento | `components/prazos/cumprimento-client.tsx` | a mesma do período | sim | página | página |
| Etapas com prazo | `app/(dashboard)/ordens/etapas/page.tsx` | sim: “Nenhuma etapa com prazo.” | sim | página | página |
| Executar atividade · equipamentos | `components/os/seletor-equipamentos.tsx` | sim: “Todos os equipamentos deste local já estão na atividade.” | sim | página | sim |
| Executar atividade · execução | `components/os/atividade-execucao.tsx` | sim: “Nenhum equipamento nesta atividade.” | sem pesquisa | página | sim |
| Linha do tempo · linha do tempo | `components/linha-do-tempo/linha-do-tempo.tsx` | sim: “Nenhum colaborador com atividade.” | sim | página | página |
| Mapa · mapa | `components/mapa/mapa-client.tsx` | sim: “Nenhuma posição recebida.” | sim | página | não se aplica: fica o último mapa, com "Sem conexão" e o horário |
| Minhas anotações · anotacoes lista | `components/anotacoes/anotacoes-lista.tsx` | sim: “Nenhuma anotação registrada.” | sim | página | página |
| Nova OS · equipamentos | `components/os/gaveta-equipamentos.tsx` | sim: “Nenhum equipamento em ${nomeLocal ??” | sim | página | sim |
| Nova OS | `app/(dashboard)/ordens/nova/page.tsx` | não se aplica: o formulário começa em branco | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Ordem de serviço · atendimento desta visita | `components/os/ficha/atendimento-visita.tsx` | não se aplica: a visita sem equipamento não mostra a lista | sim | página | sim |
| Ordem de serviço · comentários | `components/os/ficha/comunicacao-externa.tsx` | sim: “Nenhum comentário.” | sem pesquisa | página | sim |
| Ordem de serviço · despesas | `components/os/despesas-campo-os.tsx` | sim: “Nenhuma despesa adicionada.” | sem pesquisa | página | sim |
| Ordem de serviço · equipamentos da atividade | `components/os/atividade-equipamentos.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Ordem de serviço · etapas | `components/os/os-prazos.tsx` | sim: “Nenhuma etapa com prazo nesta OS.” | sem pesquisa | página | sim |
| Ordem de serviço · formulários | `components/os/ficha/formularios-aba.tsx` | sim: “Nenhum formulário nesta OS.” | sim | página | sim |
| Ordem de serviço · histórico OS | `components/os/ficha/historico-os.tsx` | sim: “Nenhum registro.” | sim | página | página |
| Ordem de serviço · marcadores | `components/os/ficha/marcadores-os.tsx` | sim: “Nenhum marcador cadastrado.” | sim | página | sim |
| Ordem de serviço · materiais usados em campo | `components/os/materiais-campo.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Ordem de serviço · movimentações | `components/os/ficha/movimentacoes-aba.tsx` | sim: “Nenhuma movimentação registrada.” | sim | página | sim |
| Ordem de serviço · OS atividades | `components/os/os-atividades.tsx` | não se aplica: não é lista | sim | página | não se aplica: as atividades vêm com a página; a leitura é dos tipos de OS |
| Ordem de serviço · OS fotos anexos | `components/os/os-fotos-anexos.tsx` | sim: “Nenhum documento nesta OS.” | sim | página | página |
| Ordem de serviço · OS visitas | `components/os/os-visitas.tsx` | não se aplica: a OS de uma visita só não mostra o bloco | sem pesquisa | página | sim |
| Ordem de serviço · painel conferir | `components/os/conferir/painel-conferir.tsx` | sim: “Nada lançado nem cobrado nesta OS.” | sem pesquisa | página | sim |
| Ordem de serviço · prazos OS | `components/os/ficha/prazos-os.tsx` | sim: “Nenhuma atividade com prazo próprio.” | sem pesquisa | página | página |
| Ordem de serviço · presentes atividade | `components/os/presentes-atividade.tsx` | não se aplica: o bloco só aparece com presença marcada | sem pesquisa | página | não se aplica: dado a mais na atividade: sem ele, a atividade continua |
| Ordem de serviço · previsto executado | `components/os/central/previsto-executado.tsx` | sim: “Nenhum equipamento vinculado à OS.” | sem pesquisa | página | página |
| Ordem de serviço · reabertura | `components/os/reabrir-os.tsx` | não se aplica: a janela só lista o que impede reabrir | sem pesquisa | sim | sim |
| Ordem de serviço · relatório | `components/os/conferir-enviar-relatorio.tsx` | não se aplica: sem contato, oferece Marcar contato do cliente | sem pesquisa | sim | sim |
| Ordem de serviço · relatório desta atividade | `components/os/conteudo-relatorio-atividade.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Ordem de serviço · vínculos | `components/os/ficha/vinculos-aba.tsx` | sim: “Nenhum vínculo nesta OS.” | sim | página | sim |
| Ordens de serviço · ordens lista | `components/ordens/ordens-lista-client.tsx` | sim: “Nenhum marcador cadastrado.” | sim | página | página |
| Pendências | `app/(dashboard)/pendencias/page.tsx` | sim: “Nenhuma pendência hoje.” | sem pesquisa | página | página |
| Pendências técnicas · pendências | `components/ocorrencias/painel-ocorrencias.tsx` | sim: “abertas” | sim | sim | sim |
| PMOC e Novo PMOC · ocorrências | `components/pmoc/pmoc-ocorrencias.tsx` | sim: “Nenhuma ocorrência registrada neste plano.” | sim | sim | sim |
| Retornos previstos | `app/(dashboard)/retornos/page.tsx` | sim: “Nenhum retorno previsto.” | sim | página | página |
| Várias telas · atendimento | `components/clientes/atividades-cliente.tsx` | sim: “Nenhuma atividade para este cliente.” | sem pesquisa | sim | sim |
| Várias telas · atendimento cliente | `components/forms/atendimento-cliente.tsx` | sim: “Nenhuma ordem de serviço para este cliente.” | sim | sim | sim |
| Várias telas · OS separacao | `components/os/os-separacao.tsx` | sim: “Nenhum material nos itens desta OS.” | sem pesquisa | página | página |

## Clientes, locais e equipamentos

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Cadastro pela foto · cadastro por foto | `components/equipamentos/cadastro-por-foto.tsx` | não se aplica: a leitura começa pela foto | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Clientes · resumo | `components/clientes/visualizacao-rapida.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | sim |
| Clientes e fornecedores · mapa | `components/clientes/topo-lista-clientes.tsx` | não se aplica: não é lista | não se aplica: o filtro oferece as opções fixas | página | sim |
| Clientes e fornecedores | `app/(dashboard)/clientes/page.tsx` | sim: “fornecedores” | sim | página | página |
| Conferir cadastro · conferir cadastro | `components/equipamentos/conferir-cadastro-client.tsx` | sim: “Nenhum dado alterado em campo.” | sim | página | página |
| Conversas e App · seletor equipamento | `components/equipamento/seletor-equipamento.tsx` | não se aplica: não é lista | sim | página | página |
| editor tipo equipamento | `components/cadastros/editores/editor-tipo-equipamento.tsx` | sim: “Nenhum formulário vinculado.” | sem pesquisa | página | sim |
| Equipamento · anexos | `components/equipamentos/anexos-equipamento.tsx` | sim: “Nenhum anexo neste equipamento.” | sem pesquisa | página | sim |
| Equipamento · equipamento perfil | `components/equipamentos/equipamento-perfil.tsx` | sim: “Nenhum formulário respondido.” | sem pesquisa | página | página |
| Equipamento · histórico | `components/equipamentos/historico-cadastro-equipamento.tsx` | sim: “Nenhuma alteração registrada.” | sem pesquisa | página | sim |
| Equipamento · unidade externa ligacao | `components/equipamentos/unidade-externa-ligacao.tsx` | sim: “Nenhuma unidade interna deste cliente para ligar.” | sem pesquisa | página | página |
| Equipamentos · equipamentos lista | `app/(dashboard)/equipamentos/equipamentos-lista-client.tsx` | sim: “Nenhum equipamento cadastrado.” | sim | página | página |
| importar fotos equipamentos | `components/implantacao/importar-fotos-equipamentos.tsx` | não se aplica: a lista nasce do arquivo escolhido | sem pesquisa | página | página |
| Imprimir etiquetas | `app/(dashboard)/qrcodes/imprimir/page.tsx` | sim: “Nenhuma etiqueta selecionada para impressão.” | sem pesquisa | página | página |
| PMOC · configurações | `components/pmoc/pmoc-config-botao.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| PMOC · laudos | `components/pmoc/laudos-qualidade-ar.tsx` | sim: “Nenhum laudo registrado para este local.” | sem pesquisa | sim | sim |
| PMOC | `app/(dashboard)/pmoc/page.tsx` | sim: “Nenhum PMOC cadastrado.” | sim | página | página |
| PMOC e Novo PMOC · ambientes | `components/pmoc/pmoc-ambientes.tsx` | sim: “Nenhum ambiente cadastrado neste plano.” | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · cronograma | `components/pmoc/pmoc-cronograma.tsx` | sim: “Nenhum item no cronograma.” | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · histórico | `components/pmoc/pmoc-historico.tsx` | sim: “Nenhum registro.” | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · PMOC editor | `components/pmoc/pmoc-editor.tsx` | sim: “Nenhum equipamento neste PMOC.” | sem pesquisa | página | sim |
| PMOC e Novo PMOC · PMOC futuras | `components/pmoc/pmoc-futuras.tsx` | não se aplica: o aviso só aparece com OS futura | sem pesquisa | página | não se aplica: aviso a mais no plano: sem ele, o plano continua |
| PMOC e Novo PMOC · renovação | `components/pmoc/pmoc-renovar.tsx` | não se aplica: o plano renovado sempre tem item | sem pesquisa | sim | sim |
| QR Codes · qrcodes | `app/(dashboard)/qrcodes/qrcodes-client.tsx` | sim: “Nenhum QR Code gerado.” | sim | página | página |
| Tabela de preço · clientes | `components/cadastros/editores/clientes-da-tabela.tsx` | sim: “Nenhum cliente para adicionar.” | sim | página | sim |
| Várias telas · aviso série duplicada | `components/equipamentos/aviso-serie-duplicada.tsx` | não se aplica: o aviso só aparece com série repetida | sem pesquisa | página | não se aplica: aviso de série repetida: sem ele, o cadastro continua |
| Várias telas · contatos | `components/forms/portal-contatos.tsx` | sim: “Nenhum contato cadastrado para conceder acesso.” | sem pesquisa | página | sim |
| Várias telas · contatos do cliente | `components/cadastro-rapido/contatos-no-contexto.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | sim | sim |
| Várias telas · contatos local | `components/forms/contatos-local.tsx` | sim: “Nenhum contato adicionado.” | sem pesquisa | página | página |
| Várias telas · contatos manager | `components/forms/contatos-manager.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | página |
| Várias telas · ficha cliente | `components/clientes/ficha-cliente.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | página |
| Várias telas · histórico | `components/clientes/historico-cadastro.tsx` | sim: “Nenhuma alteração registrada.” | sem pesquisa | página | sim |
| Várias telas · histórico | `components/clientes/historico-cliente.tsx` | sim: “Nada registrado para este cliente.” | sim | página | sim |
| Várias telas · retornos | `components/clientes/proxima-manutencao.tsx` | sim: “Nenhuma manutenção combinada.” | sem pesquisa | página | sim |
| Várias telas · unidades local | `components/forms/unidades-local.tsx` | sim: “Nenhum outro local.” | sem pesquisa | página | página |
| Várias telas · unidades manager | `components/forms/unidades-manager.tsx` | sim: “Nenhum local cadastrado.” | sem pesquisa | página | não se aplica: os locais vêm com a página; a leitura é do endereço da empresa |

## Obras

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| ARTs · ART | `components/arts/gaveta-art.tsx` | sim: “Nenhum local ou contrato ligado.” | sem pesquisa | sim | sim |
| ARTs · ARTs | `components/arts/arts-tela.tsx` | sim: “Nenhuma ART cadastrada.” | sim | sim | sim |
| multa e os juros | `components/config/cobrancas-config.tsx` | não se aplica: os avisos só aparecem quando existem | sem pesquisa | página | sim |
| Obra · aditivos | `components/projetos/projeto-aditivos.tsx` | sim: “Nenhum aditivo cadastrado.” | sem pesquisa | página | sim |
| Obra · diário | `components/projetos/projeto-diario.tsx` | a mesma do período | sim | sim | sim |
| Obra · diário para o cliente | `components/projetos/diario-cliente.tsx` | sim: “Nenhum registro no período.” | sem pesquisa | página | página |
| Obra · entrega | `components/projetos/projeto-entrega.tsx` | sim: “Nenhum equipamento na obra.” | sem pesquisa | sim | sim |
| Obra · materiais | `components/projetos/projeto-materiais.tsx` | sim: “Nenhum material previsto nesta etapa.” | sim | sim | sim |
| Obra · medições | `components/projetos/projeto-medicoes.tsx` | sim: “Nenhuma medição cadastrada.” | sem pesquisa | página | sim |
| Obra · modelos | `components/projetos/projeto-etapas.tsx` | sim: “Nenhuma etapa cadastrada.” | sem pesquisa | sim | sim |
| Obra · modelos de composição | `components/projetos/planilha-custo.tsx` | sim: “Nenhum modelo de composição.” | sem pesquisa | página | sim |
| Obra · orcado realizado | `components/projetos/orcado-realizado.tsx` | não se aplica: as linhas do orçado aparecem sempre | sem pesquisa | página | página |
| Obra · planilha | `components/projetos/planilha-grade.tsx` | sim: “Nenhuma outra obra tem esta planilha.” | sem pesquisa | sim | sim |
| Obra · projeto | `components/projetos/projeto-tela.tsx` | sim: “Nenhuma OS agendada.” | sem pesquisa | página | página |
| Obra · projeto documentos | `components/projetos/projeto-documentos.tsx` | sim: “Nenhum documento anexado.” | sem pesquisa | página | sim |
| Obra · projeto OS | `components/projetos/projeto-os.tsx` | sim: “Nenhuma OS gerada.” | sim | sim | sim |
| Obras | `app/(dashboard)/projetos/page.tsx` | sim: “Nenhuma obra cadastrada.” | sim | página | página |
| régua de cobrança | `components/config/regua-cobranca-config.tsx` | sim | sem pesquisa | página | sim |

## Equipe e frota

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Admissões · acoes admissão | `components/admissao/acoes-admissao.tsx` | sim: “Nenhum documento enviado.” | sem pesquisa | página | página |
| Admissões | `app/(dashboard)/admissoes/page.tsx` | sim: “Nenhuma admissão em andamento.” | sim | página | página |
| Checklist de veículo · histórico | `components/veiculos/checklist-diario.tsx` | a mesma do período | sim | sim | sim |
| Colaboradores · colaboradores lista | `app/(dashboard)/colaboradores/colaboradores-lista-client.tsx` | sim: “Nenhum colaborador cadastrado.” | sim | página | página |
| Colaboradores · equipes | `components/equipes/gaveta-equipes.tsx` | não se aplica: o vazio está no montador de equipes | sem pesquisa | sim | sim |
| Colaboradores · montador equipes | `components/equipes/montador-equipes.tsx` | sim: “Nenhuma equipe cadastrada.” | sim | página | página |
| configuração | `components/config/admissao-config-client.tsx` | não se aplica: oferece Usar a lista padrão | sem pesquisa | sim | sim |
| Dados financeiros do colaborador · dados financeiros | `components/folha/folha-colaborador.tsx` | não se aplica: o cálculo aparece sempre | sem pesquisa | sim | sim |
| Dados financeiros do colaborador · lançamentos do mês | `components/folha/lancamentos-do-mes.tsx` | sim: “Nenhum lançamento neste mês.” | sem pesquisa | sim | sim |
| Desempenho · atrasos | `components/desempenho/atrasos.tsx` | sim: “Nenhum atraso justificado em ….” | sem pesquisa | página | página |
| Desempenho · configuração | `components/desempenho/configuracao-client.tsx` | sim: “Nenhum grupo do ranking cadastrado.” | sem pesquisa | sim | sim |
| Desempenho · fechamento | `components/desempenho/fechamento-client.tsx` | sim: “Nenhum colaborador nesta folha.” | sem pesquisa | sim | sim |
| Desempenho · ficha | `components/desempenho/ficha-client.tsx` | sim: “Nada registrado em ….” | sem pesquisa | sim | sim |
| Desempenho · painel | `components/desempenho/painel-client.tsx` | sim: “Desempenho não configurado.” | sem pesquisa | sim | sim |
| Desempenho · premiações | `components/desempenho/premiacoes-client.tsx` | sim: “Nenhuma premiação cadastrada para ….” | sem pesquisa | sim | sim |
| Desempenho · revisão | `components/desempenho/revisao-client.tsx` | sim: “Desempenho não configurado nesta empresa.” | sim | sim | sim |
| Documentação da equipe · envio | `components/documentacao/detalhe-envio.tsx` | não se aplica: o envio sempre tem documento e evento | sem pesquisa | sim | sim |
| Documentação da equipe | `app/(dashboard)/documentacao-equipe/page.tsx` | sim: “Nenhum envio feito.” | sim | página | página |
| Editar colaborador · dados de pagamento | `components/colaborador/dados-pagamento.tsx` | não se aplica: a trilha só aparece depois da primeira mudança | sem pesquisa | página | sim |
| Editar colaborador e Novo colaborador · colaborador form | `components/forms/colaborador-form.tsx` | sim: “Nenhum tipo de OS cadastrado.” | sim | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Editar colaborador e Novo colaborador · documentos colaborador | `components/colaborador/documentos-colaborador.tsx` | sim: “Nenhum documento nesta ficha.” | sem pesquisa | página | página |
| Editar colaborador e Novo colaborador · gerar documento | `components/colaborador/gerar-documento.tsx` | sim: “Nenhum modelo de documento cadastrado.” | sem pesquisa | página | página |
| Editar equipe · equipe form | `components/forms/equipe-form.tsx` | sim: “Nenhum veículo cadastrado.” | sim | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Métricas do app · metricas app | `components/equipes/metricas-app.tsx` | sim: “Nenhuma atividade concluída nos últimos … dias.” | sem pesquisa | página | página |
| Novo envio de documentação · colaboradores | `components/documentacao/novo-envio.tsx` | não se aplica: o envio começa pela escolha do cliente | sem pesquisa | sim | sim |
| Novo envio de documentação · prévia pacote | `components/documentacao/previa-pacote.tsx` | sim: “Nenhum documento dos tipos marcados para estes colaboradores.” | sem pesquisa | página | página |
| Ranking do mês · tv | `components/desempenho/tv-client.tsx` | não se aplica: painel de TV, com aviso próprio | sem pesquisa | página | não se aplica: a TV tenta sozinha e mantém o último ranking |
| responsaveis tecnicos | `components/config/responsaveis-tecnicos.tsx` | sim: “Nenhum responsável técnico cadastrado.” | sem pesquisa | página | página |
| setores config | `components/equipes/setores-config.tsx` | sim: “Nenhum setor cadastrado.” | sem pesquisa | página | página |
| Várias telas · checklists | `components/veiculos/checklists-preenchidos.tsx` | sim: “inativos” | sim | sim | sim |
| Veículos · veículos lista | `app/(dashboard)/veiculos/veiculos-lista-client.tsx` | sim: “Nenhum veículo cadastrado.” | sim | página | página |

## Configurações e cadastros

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Assinaturas · histórico | `components/assinatura/painel-assinaturas.tsx` | sim: “Nenhum registro.” | sem pesquisa | sim | sim |
| Assinaturas · usos | `components/assinatura/cupons-dono.tsx` | sim: “Nenhuma empresa usou este cupom.” | sem pesquisa | sim | sim |
| catálogo | `components/cadastros/editores/editor-tabela-preco.tsx` | sim: “Nenhum item com preço próprio.” | sim | página | sim |
| Checklists de veículo · modelos | `components/config/checklist-templates-client.tsx` | sim: “inativos” | sim | sim | sim |
| conexão do WhatsApp | `components/config/whatsapp-config-client.tsx` | não se aplica: a situação diz "Nenhum número conectado" | sem pesquisa | página | sim |
| configuração do portal | `components/config/portal-config-client.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Configurações · numeração | `components/config/numeracao-client.tsx` | não se aplica: os tipos de documento aparecem sempre | sem pesquisa | página | página |
| Configurações · painel configurações | `components/config/painel-configuracoes.tsx` | não se aplica: não é lista | sim | página | página |
| despesas reembolso | `components/config/despesas-reembolso-client.tsx` | não se aplica: as categorias fixas aparecem sempre | sem pesquisa | página | página |
| Documentos da empresa · documentos | `components/documentos-empresa/documentos-tela.tsx` | sim: “Nenhum documento cadastrado.” | sim | sim | sim |
| editor perfil | `components/cadastros/editores/editor-perfil.tsx` | não se aplica: os módulos aparecem sempre | sim | página | página |
| email templates | `components/config/email-templates-client.tsx` | sim: “Nenhum modelo próprio.” | sem pesquisa | sim | sim |
| Empresas · empresas admin | `components/admin/empresas-admin.tsx` | sim: “Nenhuma empresa cadastrada.” | sem pesquisa | sim | sim |
| exportar dados | `components/config/exportar-dados-client.tsx` | sim: “Nenhuma exportação feita.” | sem pesquisa | página | não se aplica: a lista vem com a página e se atualiza sozinha |
| formulários | `components/config/telas/formularios.tsx` | sim: “inativos” | sim | sim | sim |
| gaveta inter | `components/config/bancos/gaveta-inter.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| gaveta itau | `components/config/bancos/gaveta-itau.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| importacoes lotes | `components/implantacao/importacoes-lotes.tsx` | sim: “Nenhuma importação feita.” | sem pesquisa | página | página |
| impressao os | `components/config/impressao-os-client.tsx` | sim: “Nenhum tipo de OS ativo.” | sem pesquisa | página | página |
| integracoes bancarias | `components/config/integracoes-bancarias.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Kits de material · itens | `components/cadastros/editores/editor-kit-material.tsx` | sim: “Nenhum item neste kit.” | sem pesquisa | sim | sim |
| Meu perfil · avisos por e-mail | `components/perfil/notificacoes-email.tsx` | sim: “Nenhum aviso por e-mail para este perfil de acesso.” | sem pesquisa | página | sim |
| modelos de mensagem | `components/config/whatsapp-modelos.tsx` | sim: “Nenhum modelo cadastrado.” | sem pesquisa | página | sim |
| Plano e assinatura · plano e assinatura | `components/assinatura/plano-e-assinatura.tsx` | sim: “Nenhuma fatura emitida.” | sem pesquisa | página | página |
| preferências do WhatsApp | `components/config/whatsapp-preferencias.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Rotinas | `app/(dashboard)/admin/rotinas/page.tsx` | não se aplica: as rotinas aparecem sempre | sem pesquisa | página | página |
| Tipos de equipamento · checklist | `components/cadastros/editores/checklist-tipo.tsx` | sim: “Nenhum tipo de OS cadastrado.” | sem pesquisa | sim | sim |
| Usuários · acesso | `components/cadastros/editores/editor-usuario.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Várias telas · anexos | `components/cadastros/anexos-fornecedor.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Várias telas · cadastro padrão | `components/cadastros/cadastro-padrao.tsx` | sim | sim | sim | sim |
| Verificação em duas etapas e Meu perfil · verificação em duas etapas | `components/perfil/dois-fatores.tsx` | não se aplica: mostra os códigos depois de ligar | sem pesquisa | página | sim |
| vinculos historico | `components/config/formularios/vinculos-historico.tsx` | sim: “Nenhum tipo de equipamento vinculado.” | sem pesquisa | sim | sim |

## Outras partes do sistema

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| busca global | `components/layout/busca-global.tsx` | não se aplica: não é lista | sim | página | sim |
| Editar veículo e Novo veículo · aviso inativação status | `components/ui/aviso-inativacao-status.tsx` | não se aplica: o aviso só aparece com vínculo | sem pesquisa | página | não se aplica: o servidor confere de novo ao salvar |
| Editar veículo e Novo veículo · veículo form | `components/forms/veiculo-form.tsx` | sim: “Nenhum documento adicionado.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Leads do site | `app/(dashboard)/leads-site/page.tsx` | sim: “Nenhum lead recebido pelo site.” | sim | página | página |
| Painel | `app/(dashboard)/dashboard/page.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Topo do sistema · alertas | `components/layout/header.tsx` | sim: “Nada pendente.” | sem pesquisa | página | sim |
| Várias telas · anexos manager | `components/forms/anexos-manager.tsx` | sim: “Nenhum anexo.” | sem pesquisa | página | página |
| Várias telas · gaveta filtros | `components/listagem/gaveta-filtros.tsx` | sim: “Nenhum filtro salvo.” | sim | página | não se aplica: os favoritos ficam no aparelho; os filtros continuam |
| Várias telas · inativar registro | `components/ui/inativar-registro.tsx` | não se aplica: a janela só lista o que está vinculado | sem pesquisa | sim | sim |
| Várias telas · lista url | `components/listagem/lista-url.tsx` | não se aplica: camada das listas: cada tela passa o seu | não se aplica: camada das listas: cada tela passa o seu | página | página |
| Várias telas · preferências de comunicação | `components/forms/comunicacao-preferencias.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | sim |
