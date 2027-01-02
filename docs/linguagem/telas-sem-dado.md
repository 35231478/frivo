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

## Prints

Com dados de demonstração. O app do colaborador só existe no celular.

| Tela | Caso | 1440 | 390 |
|---|---|---|---|
| Sistema · Clientes e fornecedores | Primeira vez | [abrir](prints/telas-sem-dado/primeira-vez-clientes-1440.jpg) | [abrir](prints/telas-sem-dado/primeira-vez-clientes-390.jpg) |
| Sistema · Contratos | Primeira vez | [abrir](prints/telas-sem-dado/primeira-vez-contratos-1440.jpg) | [abrir](prints/telas-sem-dado/primeira-vez-contratos-390.jpg) |
| Sistema · Contas a receber, período vazio | Primeira vez | [abrir](prints/telas-sem-dado/primeira-vez-contas-receber-1440.jpg) | [abrir](prints/telas-sem-dado/primeira-vez-contas-receber-390.jpg) |
| Sistema · Ordens de serviço | Sem resultado | [abrir](prints/telas-sem-dado/sem-resultado-os-1440.jpg) | [abrir](prints/telas-sem-dado/sem-resultado-os-390.jpg) |
| Sistema · Contas a receber | Sem resultado | [abrir](prints/telas-sem-dado/sem-resultado-contas-receber-1440.jpg) | [abrir](prints/telas-sem-dado/sem-resultado-contas-receber-390.jpg) |
| Portal · Equipamentos | Sem resultado | [abrir](prints/telas-sem-dado/portal-sem-resultado-1440.jpg) | [abrir](prints/telas-sem-dado/portal-sem-resultado-390.jpg) |
| Portal · Equipamentos | Primeira vez | [abrir](prints/telas-sem-dado/portal-primeira-vez-1440.jpg) | [abrir](prints/telas-sem-dado/portal-primeira-vez-390.jpg) |
| Sistema · Desempenho | Sem permissão | [abrir](prints/telas-sem-dado/sem-permissao-desempenho-1440.jpg) | [abrir](prints/telas-sem-dado/sem-permissao-desempenho-390.jpg) |
| Sistema · Desempenho | Erro do servidor | [abrir](prints/telas-sem-dado/erro-desempenho-1440.jpg) | [abrir](prints/telas-sem-dado/erro-desempenho-390.jpg) |
| Sistema · Desempenho | Sem internet | [abrir](prints/telas-sem-dado/sem-internet-desempenho-1440.jpg) | [abrir](prints/telas-sem-dado/sem-internet-desempenho-390.jpg) |
| App · Minhas despesas | Primeira vez | só no celular | [abrir](prints/telas-sem-dado/app-despesas-390.jpg) |
| App · Desempenho | Sem sinal | só no celular | [abrir](prints/telas-sem-dado/app-desempenho-sem-sinal-390.jpg) |
| App · Minha assinatura | Sem sinal | só no celular | [abrir](prints/telas-sem-dado/app-assinatura-sem-sinal-390.jpg) |

<!-- tabela: npm run sem-dado:tabela -->

## App do colaborador

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| App · Assinatura | `components/tecnico/minha-assinatura.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| App · Cadastro de equipamento | `components/tecnico/cadastro-equipamento.tsx` | não se aplica: o cadastro começa em branco | sem pesquisa | página | não se aplica: aviso de série repetida: sem ele, o cadastro continua |
| App · Conferência rápida | `components/tecnico/conferencia-rapida.tsx` | sim: “Nenhuma foto da câmera rápida nesta OS.” | sem pesquisa | página | página |
| App · Dados | `components/tecnico/primeiro-acesso-telas.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| App · Dados de pagamento | `components/tecnico/dados-pagamento-app.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| App · Desempenho | `components/tecnico/desempenho.tsx` | sim: “Sem desempenho em ….” | sem pesquisa | sim | sim |
| App · Despesas | `components/tecnico/despesas.tsx` | sim: “Nenhuma despesa lançada.” | sem pesquisa | página | página |
| App · documentos | `components/tecnico/documentos-app.tsx` | sim | sem pesquisa | sim | sim |
| App · Execução | `components/tecnico/execucao.tsx` | sim: “Nenhum equipamento nesta OS.” | sim | página | página |
| App · Ficha | `components/tecnico/qr-equipamento.tsx` | sim: “Nenhum atendimento anterior.” | sem pesquisa | sim | sim |
| App · Ficha do equipamento | `components/tecnico/ficha-equipamento.tsx` | sim: “Nenhum atendimento anterior.” | sem pesquisa | página | página |
| App · Início do dia | `components/tecnico/inicio-dia.tsx` | sim: “Serviços de hoje não baixados.” | sem pesquisa | página | página |
| App · Leitor de etiqueta | `components/tecnico/leitor-etiqueta.tsx` | não se aplica: a câmera lê a etiqueta | sem pesquisa | página | não se aplica: aviso de série repetida: sem ele, a leitura continua |
| App · Materiais | `components/tecnico/materiais.tsx` | sim: “Catálogo indisponível no celular.” | sim | página | página |
| App · Materiais ao concluir | `components/tecnico/materiais-concluir.tsx` | sim: “Catálogo indisponível no celular.” | sim | página | página |
| App · Meu dia | `components/tecnico/meu-dia.tsx` | sim: “Nenhuma OS agendada.” | sem pesquisa | página | sim |
| App · Nova OS | `components/tecnico/nova-os.tsx` | não se aplica: a busca começa pelo cliente | sim | página | não se aplica: sem sinal, o tipo é opcional e a tela avisa na busca |
| App · O que levar | `components/tecnico/o-que-levar.tsx` | sim: “Nada previsto para levar neste dia.” | sem pesquisa | página | página |
| App · Unidade externa | `components/tecnico/unidade-externa.tsx` | sim: “Nenhuma condensadora neste local.” | sim | página | página |

## Portal do cliente

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Portal · Agenda | `app/(portal)/portal/(protegido)/agenda/page.tsx` | sim: “Nenhuma visita agendada.” | sem pesquisa | página | página |
| Portal · Chamados (detalhe) | `app/(portal)/portal/(protegido)/chamados/[id]/page.tsx` | sim: “Nenhum comentário.” | sem pesquisa | página | página |
| Portal · Chamados | `components/portal/chamados-portal.tsx` | sim: “Nenhum chamado registrado.” | sim | página | página |
| Portal · Equipamentos (detalhe) | `app/(portal)/portal/(protegido)/equipamentos/[id]/page.tsx` | sim: “Nenhum atendimento registrado.” | sem pesquisa | página | página |
| Portal · Equipamentos | `components/portal/equipamentos-portal.tsx` | sim: “Nenhum equipamento cadastrado.” | sim | página | página |
| Portal · Financeiro | `app/(portal)/portal/(protegido)/financeiro/page.tsx` | sim: “Nenhuma fatura em aberto.” | sem pesquisa | página | página |
| Portal · Início | `app/(portal)/portal/(protegido)/dashboard/page.tsx` | sim: “Nenhuma pendência.” | sem pesquisa | página | página |
| Portal · Locais | `components/portal/locais-portal.tsx` | sim: “Nenhum local.” | sim | página | página |
| Portal · Notas fiscais | `components/portal/notas-fiscais-portal.tsx` | sim | sem pesquisa | página | página |
| Portal · Obras | `app/(portal)/portal/(protegido)/obras/page.tsx` | sim: “Nenhuma obra.” | sem pesquisa | página | página |
| Portal · Orçamentos | `app/(portal)/portal/(protegido)/orcamentos/page.tsx` | sim: “Nenhum orçamento.” | sim | página | página |
| Portal · Pedido compra | `components/portal/pedido-compra-portal.tsx` | sim: “Nenhum serviço aguardando pedido de compra.” | sem pesquisa | página | página |
| Portal · Pedidos de compra | `app/(portal)/portal/(protegido)/pedidos-compra/page.tsx` | sim: “Nenhum serviço aguardando pedido de compra.” | sem pesquisa | página | página |
| Portal · Pessoas | `components/portal/pessoas-portal.tsx` | sim: “Nenhum usuário de local.” | sim | página | não se aplica: a lista vem com a página; a leitura é só depois de gravar |
| Portal · PMOC | `components/portal/pmoc-portal.tsx` | sim: “Nenhum plano de manutenção (PMOC) publicado para os locais deste acesso.” | sem pesquisa | página | página |
| Portal · Relatórios e documentos | `app/(portal)/portal/(protegido)/documentos/page.tsx` | sim: “Nenhum relatório de ….” | sem pesquisa | página | página |
| Portal · Sem acesso | `components/portal/sem-acesso.tsx` | não se aplica: não é lista | sem pesquisa | sim | página |

## Início e relatórios

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Agendador de relatórios | `components/financeiro/agendador-relatorios.tsx` | sim: “Nenhum envio feito.” | sim | página | página |
| Atividades do dia · Horários da equipe | `components/dashboard/horarios-equipe.tsx` | sim: “Nenhum colaborador de campo ativo.” | sem pesquisa | página | página |
| Desempenho · Comissões do mês | `components/comissoes/relatorio-comissoes.tsx` | a mesma do período | sim | página | sim |
| financeiro/relatorios/consulta · montado | `components/relatorios/montado-view.tsx` | a mesma do período | sim | página | página |
| Frivo IA · Formulários no Fechar a OS | `components/ia/formularios-fechar-os.tsx` | não se aplica: sem formulário, o trecho não aparece | sem pesquisa | página | não se aplica: o cartão avisa e leva à aba Formulários |
| Frivo IA | `components/config/telas/frivo-ia.tsx` | sim: “Nenhuma pergunta neste mês.” | sem pesquisa | página | página |
| Medição · Relatório mensal do contrato | `components/medicao/relatorio-mensal-contrato.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Memória da empresa · memoria lista | `components/ia/memoria-lista.tsx` | sim: “Nenhuma regra aprendida.” | sim | página | página |
| Meu perfil · Tela inicial | `components/inicio/preferencia-tela-inicial.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Ordem de serviço · Relatório da OS | `components/os/os-relatorios.tsx` | sim: “Nenhuma atividade nesta OS.” | sem pesquisa | página | sim |
| Painel · Operação do dia | `components/dashboard/operacao-dia.tsx` | sim: “Nenhuma atividade neste dia.” | sem pesquisa | página | página |
| Painel e Frivo IA · Abrir OS | `components/ia/formulario-abrir-os.tsx` | não se aplica: é o formulário da OS | sem pesquisa | página | não se aplica: sem as opções, o campo fica com o que já veio na conversa |
| Painel e Frivo IA · Cartões da semana | `components/ia/sua-semana.tsx` | não se aplica: sem cartão, o bloco some | sem pesquisa | sim | sim |
| Painel e Painel financeiro · Este bloco | `components/dashboard/ui.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Painel e Painel financeiro · Seções | `components/dashboard/secoes.tsx` | sim: “Nenhuma conta cadastrada.” | sem pesquisa | página | página |
| Painel financeiro · Maiores inadimplentes | `components/dashboard/secao-inadimplentes.tsx` | sim: “Nenhuma conta vencida.” | sem pesquisa | página | página |
| Relatório de manutenções · Contratos | `components/contratos/relatorio-contratos-client.tsx` | a mesma do período | sim | página | página |
| Relatórios · aba climatizacao | `components/relatorios-operacional/aba-climatizacao.tsx` | a mesma do período | sim | página | página |
| Relatórios · aba pontuacao | `components/relatorios-operacional/aba-pontuacao.tsx` | sim: “Nenhum formulário vale pontos.” | sim | página | página |
| Relatórios · aba prazos | `components/relatorios-operacional/aba-prazos.tsx` | a mesma do período | sim | página | página |
| Relatórios · aba veiculos | `components/relatorios-operacional/aba-veiculos.tsx` | a mesma do período | sim | página | página |
| Relatórios · Colaboradores | `components/relatorios-operacional/aba-colaboradores.tsx` | a mesma do período | sim | página | página |
| Relatórios · Lista do número | `components/relatorios-operacional/lista-numero.tsx` | a mesma do período | sim | página | página |
| Relatórios · tabela formularios | `components/relatorios-operacional/tabela-formularios.tsx` | não se aplica: a tela que abre a tabela mostra o caso | sem pesquisa | página | página |
| Relatórios · tabelas lista | `components/relatorios-operacional/tabelas-lista.tsx` | não se aplica: a tela que abre a tabela mostra o caso | sem pesquisa | página | página |
| Relatórios · tabelas lista frota | `components/relatorios-operacional/tabelas-lista-frota.tsx` | não se aplica: a tela que abre a tabela mostra o caso | sem pesquisa | página | página |
| Relatórios | `components/financeiro/relatorios-view.tsx` | sim: “Nenhum relatório favorito.” | sem pesquisa | página | página |
| Várias telas · Cabeçalho do relatório | `components/relatorio/cabecalho-relatorio.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Várias telas · Gráfico mensal | `components/relatorios/grafico-mensal.tsx` | a mesma do período | sim | página | página |
| Várias telas · lancamentos valor | `components/relatorios/lancamentos-valor.tsx` | sim: “Nenhum lançamento neste valor.” | sem pesquisa | sim | sim |

## Financeiro

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Acessos do contador | `components/contador/acessos-contador.tsx` | sim: “Nenhum contador com acesso.” | sem pesquisa | página | página |
| Análise de inadimplentes · Histórico | `components/financeiro/inadimplentes-view.tsx` | sim: “Nenhuma conta a receber vencida.” | sim | página | sim |
| Análise por categorias | `components/financeiro/analise-categorias-view.tsx` | a mesma do período | sim | página | página |
| Categorias financeiras · Categorias | `components/financeiro/plano-categorias.tsx` | sim: “Nenhuma categoria ….” | sim | sim | sim |
| Categorias financeiras · Categorias padrão | `components/financeiro/categorias-padrao.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Competência · Impressão | `app/(dashboard)/financeiro/competencia/imprimir/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Competência | `components/financeiro/competencia-view.tsx` | a mesma do período | sim | página | página |
| Compras por categoria · Detalhe | `components/financeiro/compras-detalhe-view.tsx` | a mesma do período | sim | página | página |
| Conta financeira · Faturas do cartão | `components/financeiro/faturas-cartao.tsx` | sim | sem pesquisa | página | página |
| Conta financeira · Lançamentos | `components/financeiro/conciliacao/buscar-lancamento.tsx` | a mesma do período | sim | sim | sim |
| Conta financeira · Lançamentos arquivados | `components/financeiro/conciliacao/janelas.tsx` | a mesma do período | sim | sim | sim |
| Conta financeira · Pendentes | `components/financeiro/conciliacao/aba-pendentes.tsx` | sim: “Nenhum lançamento do banco pendente neste mês.” | sim | página | página |
| Conta financeira e Extrato · Extrato | `components/financeiro/extrato-view.tsx` | a mesma do período | sim | página | página |
| Conta financeira e Extrato · lançamento | `components/financeiro/editar-lancamento-conciliado.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Conta financeira e Extrato · movimentacoes por dia | `components/financeiro/conciliacao/movimentacoes-por-dia.tsx` | a mesma do período | sim | página | página |
| Contas a pagar · Pagamentos | `components/financeiro/conta-pagar-acoes.tsx` | sim: “Nenhum pagamento registrado.” | sem pesquisa | sim | sim |
| Contas a pagar · Recorrência | `components/financeiro/campos-recorrencia.tsx` | sim: “Nenhuma ocorrência com esta regra.” | sem pesquisa | página | página |
| Contas a pagar | `components/financeiro/contas-pagar-view.tsx` | sim: “Nenhuma conta a pagar lançada.” | sim | página | página |
| Contas a pagar e Contas a receber · Excluir lançamento | `components/financeiro/excluir-parcelado.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Contas a receber · Recibo | `app/(impressao)/financeiro/contas-receber/[id]/recibo/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Contas a receber | `components/financeiro/contas-receber-view.tsx` | sim: “Nenhuma conta a receber lançada.” | sim | página | página |
| Contas a receber e Análise de inadimplentes · Ações da conta | `components/financeiro/conta-receber-acoes.tsx` | sim: “Nenhum recebimento para estornar.” | sem pesquisa | página | sim |
| Contas a receber e Análise de inadimplentes · Contas | `components/financeiro/renegociar-modal.tsx` | sim: “Nenhuma conta em aberto deste cliente.” | sem pesquisa | página | sim |
| Contas financeiras | `components/financeiro/contas-financeiras-view.tsx` | sim: “ativas” | sim | página | página |
| Custo de pessoal | `app/(dashboard)/financeiro/custo-pessoal/page.tsx` | sim: “Nenhum colaborador com salário ou dados de folha.” | sim | página | página |
| Dados fiscais · Cidades | `components/fiscal/iss-municipios.tsx` | sim: “Nenhuma cidade cadastrada.” | sem pesquisa | página | sim |
| Dados fiscais · Classificação | `components/fiscal/ibscbs-padrao.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Dados fiscais · Códigos NBS por item | `components/fiscal/nbs-itens.tsx` | sim: “Nenhum serviço com código da LC 116.” | sem pesquisa | página | sim |
| Dados fiscais · Numeração da NFS-e | `components/fiscal/numeracao-nfse.tsx` | sim: “Nenhuma série no emissor.” | sem pesquisa | sim | sim |
| Dados fiscais · Passo a passo | `components/fiscal/passo-a-passo-cidade.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Dados fiscais · Regra de retenção | `components/fiscal/regra-retencao.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Despesas de campo · Despesas | `components/financeiro/despesas-campo-view.tsx` | sim: “Nenhuma despesa excluída nos últimos 90 dias.” | sim | sim | sim |
| DRE e Visão de caixa · DRE | `components/financeiro/dre-view.tsx` | não se aplica: a DRE sempre mostra as linhas; o aviso fica no topo | sem pesquisa | página | página |
| Extrato · Impressão | `app/(dashboard)/financeiro/extrato/imprimir/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Fatura · Notas | `components/fiscal/nfse-notas.tsx` | sim: “Emissão de NFS-e não configurada.” | sem pesquisa | sim | sim |
| Faturamento de contratos | `components/financeiro/faturamento-contratos-view.tsx` | sim: “Nenhum contrato com faturamento automático.” | sim | página | página |
| Faturar o mês | `components/financeiro/faturar-mes-view.tsx` | sim: “Nenhuma fatura gerada.” | sim | página | página |
| Faturas | `app/(dashboard)/financeiro/faturas/page.tsx` | sim: “Nenhuma fatura emitida.” | sim | página | página |
| Fechamento do mês · Conferência do mês | `components/contador/fechamento-mes.tsx` | não se aplica: sem pendência, diz "Nada pendente" | sem pesquisa | página | sim |
| Fluxo de caixa · Fluxo diário | `components/financeiro/fluxo-diario-view.tsx` | não se aplica: sem movimento, a tabela segue com o saldo de cada dia | sem pesquisa | página | página |
| Fluxo de caixa · Fluxo mensal | `components/financeiro/fluxo-mensal-view.tsx` | não se aplica: os meses aparecem sempre, com zero | sem pesquisa | página | página |
| Fluxo de caixa · Impressão | `app/(dashboard)/financeiro/fluxo-caixa/imprimir/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Importações · fila importacoes | `components/financeiro/importacoes/fila-importacoes.tsx` | sim: “pendentes” | sim | página | página |
| Importações · Pesquisar lançamento | `components/financeiro/importacoes/buscar-lancamento.tsx` | sim: “RECEITA” | sim | sim | sim |
| Importar receitas e despesas · Importar com IA | `components/financeiro/lancamento/importar-com-ia.tsx` | não se aplica: oferece Enviar arquivos | sem pesquisa | página | página |
| Itens vendidos | `components/financeiro/itens-vendidos-view.tsx` | a mesma do período | sim | página | página |
| Nota fiscal de serviço e Notas fiscais · Cancelar NFS-e | `components/fiscal/cancelar-nfse.tsx` | não se aplica: a janela é de uma nota | sem pesquisa | sim | sim |
| Notas fiscais · Devolver NF-e | `components/fiscal/devolver-nfe.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | sim | sim |
| Notas fiscais · Nota | `components/fiscal/notas-central.tsx` | a mesma do período | sim | página | página |
| Notas fiscais · Produtos (NF-e) | `components/fiscal/nfe-central.tsx` | sim: “Nenhum orçamento aprovado com produtos sem NF-e.” | sim | página | página |
| Notas fiscais e Orçamento · Eventos da NF-e | `components/fiscal/eventos-nfe.tsx` | não se aplica: a janela é de uma nota | sem pesquisa | página | não se aplica: avisa que o cancelamento sai só da nota |
| Notas recebidas · Contas | `components/fiscal/recebidas-acoes.tsx` | sim: “Nenhuma conta deste fornecedor.” | sim | sim | sim |
| Notas recebidas | `app/(dashboard)/financeiro/notas-recebidas/page.tsx` | sim: “Nenhuma nota recebida.” | sim | página | página |
| Notas recebidas | `components/fiscal/notas-recebidas.tsx` | não se aplica: está na página de Notas recebidas | não se aplica: está na página de Notas recebidas | página | página |
| Nova receita · Formulário | `components/financeiro/lancamento/form-lancamento.tsx` | não se aplica: o formulário começa em branco | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Nova receita · Parcelas | `components/financeiro/editor-parcelas.tsx` | não se aplica: a conta sempre tem parcela | sem pesquisa | página | página |
| Nova receita · Repetição | `components/financeiro/lancamento/bloco-repeticao.tsx` | não se aplica: a prévia espera a repetição e o vencimento | sem pesquisa | página | página |
| Obra · Plano de recebimento | `components/projetos/projeto-financeiro.tsx` | sim: “Nenhuma linha.” | sem pesquisa | página | sim |
| Orçamento · NF-e | `components/fiscal/emitir-nfe.tsx` | sim: “ORCAMENTO” | sem pesquisa | página | sim |
| Ordem de serviço · Cobrança | `components/os/os-financeiro.tsx` | sim: “Nenhum serviço nem produto nesta OS.” | sem pesquisa | página | não se aplica: os itens vêm com a OS, que já carregou |
| Pacote do contador | `components/contador/pacote-contador.tsx` | sim: “Nenhum pacote enviado.” | sem pesquisa | página | página |
| Painel financeiro | `app/(dashboard)/financeiro/page.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Relação de vendas | `components/financeiro/relacao-vendas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Análise por centro de custo | `components/financeiro/centros-analise-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Baixas | `components/financeiro/baixas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Categorias por mês | `components/financeiro/categorias-mensal-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Compras por categoria | `components/financeiro/compras-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · DRE por centro de custo | `components/financeiro/dre-centros-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Impostos das notas | `components/financeiro/impostos-notas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Lançamentos por centro de custo | `components/financeiro/centros-lancamentos-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Margem | `components/financeiro/margem-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Posição de contas | `components/financeiro/posicao-contas-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Relação de contas | `components/financeiro/relacao-contas-view.tsx` | sim: “Nenhum valor no período.” | sim | página | página |
| Relatórios · Retenções | `components/financeiro/retencoes-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Situação dos contratos | `components/financeiro/situacao-contratos-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Situação dos orçamentos | `components/financeiro/situacao-orcamentos-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Vendas por cliente | `components/financeiro/vendas-clientes-view.tsx` | a mesma do período | sim | página | página |
| Relatórios · Vendas por vendedor | `components/financeiro/vendas-vendedores-view.tsx` | a mesma do período | sim | página | página |
| Várias telas · Automações | `components/financeiro/conciliacao/configurar-conciliacao.tsx` | sim: “Nenhuma automação cadastrada.” | sem pesquisa | sim | sim |
| Várias telas · Categorias do lançamento | `components/financeiro/detalhe/tabela-categorias.tsx` | não se aplica: a conta sempre tem categoria | sem pesquisa | página | página |
| Várias telas · Conta | `components/financeiro/detalhe/detalhe-conta-pagar.tsx` | sim: “Nenhuma observação.” | sem pesquisa | sim | sim |
| Várias telas · Conta | `components/financeiro/detalhe/detalhe-conta-receber.tsx` | sim: “Nenhuma observação.” | sem pesquisa | sim | sim |

## Vendas e contratos

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Agenda · Solicitações | `components/calendario/solicitacoes-gaveta.tsx` | sim: “Nenhuma solicitação pendente.” | sem pesquisa | sim | sim |
| Configurações · Comissões | `components/config/comissoes-client.tsx` | sim: “Nenhuma regra cadastrada.” | sem pesquisa | página | página |
| Contrato · Acompanhamento | `components/contratos/acompanhamento-contrato.tsx` | sim: “Nenhum plano de manutenção ligado a este contrato.” | sem pesquisa | página | página |
| Contrato · Agendamentos e Ocorrências | `components/contratos/os-do-contrato.tsx` | sim: “Nenhuma visita agendada.” | sim | página | página |
| Contrato · Empenhos | `components/contratos/empenhos-contrato.tsx` | sim: “Nenhum empenho cadastrado.” | sem pesquisa | página | página |
| Contrato · Termos aditivos e apostilas | `components/contratos/aditivos-contrato.tsx` | sim: “Nenhum termo registrado.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Contrato · Visualização | `components/contratos/contrato-visualizacao.tsx` | sim: “Nenhum local neste contrato.” | sem pesquisa | página | página |
| Contratos · Atualizar contratos | `components/contratos/atualizar-contratos.tsx` | não se aplica: a janela abre com contratos escolhidos | sem pesquisa | sim | sim |
| Contratos · Configurar cobrança | `components/contratos/configurar-cobranca.tsx` | não se aplica: a janela abre com contratos escolhidos | sem pesquisa | página | sim |
| Contratos · Desconto por alguns meses | `components/contratos/desconto-meses.tsx` | não se aplica: a janela diz que não há cobrança prevista para dar desconto | sem pesquisa | página | não se aplica: o erro aparece no lugar da janela, e abrir de novo lê outra vez |
| Contratos | `components/contratos/contratos-lista-client.tsx` | sim: “Nenhum contrato cadastrado.” | sim | página | página |
| Desempenho · Estornos a revisar | `components/comissoes/revisoes-comissao.tsx` | não se aplica: o bloco só aparece com estorno a revisar | sem pesquisa | sim | sim |
| Editar contrato e Contrato · PMOC do contrato | `components/pmoc/pmoc-do-contrato.tsx` | sim: “Nenhum plano de manutenção ligado a este contrato.” | sem pesquisa | página | página |
| Editar contrato e Novo contrato · Formulário | `components/forms/contrato-form.tsx` | sim: “Nenhum local coberto.” | sim | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Editar contrato e Novo contrato · Prévia da cobrança | `components/contratos/previa-cobranca.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Editar orçamento e Novo orçamento · Materiais da linha | `components/orcamento/materiais-linha.tsx` | sim: “Nenhum material.” | sem pesquisa | página | página |
| Editar orçamento e Novo orçamento · OS | `components/orcamento/os-vinculadas.tsx` | sim: “Nenhuma OS deste cliente.” | sem pesquisa | página | sim |
| Equipes · passar contratos | `components/equipes/passar-contratos.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Licitação · Disputa | `components/licitacoes/ficha/aba-disputa.tsx` | sim: “Nenhum lance registrado.” | sem pesquisa | página | página |
| Licitação · Execução | `components/licitacoes/ficha/aba-execucao.tsx` | sim: “Nenhum pedido contra a ata.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Licitação · Habilitação | `components/licitacoes/ficha/aba-habilitacao.tsx` | sim: “Nenhuma exigência cadastrada.” | sem pesquisa | página | página |
| Licitação · Planilha | `components/licitacoes/ficha/aba-planilha.tsx` | sim: “Nenhum item cadastrado.” | sem pesquisa | página | página |
| Licitação | `components/licitacoes/ficha/ficha-licitacao.tsx` | não se aplica: os riscos só aparecem quando lidos do edital | sem pesquisa | sim | sim |
| Licitação e Licitações · Datas | `components/licitacoes/datas-licitacao.tsx` | sim: “Nenhuma data cadastrada.” | sem pesquisa | sim | sim |
| Licitações | `components/licitacoes/licitacoes-tela.tsx` | sim: “Nenhuma data pela frente.” | sim | sim | sim |
| Meu perfil · Comissões | `components/perfil/minhas-comissoes.tsx` | sim | sem pesquisa | página | sim |
| Obra · Trazer do orçamento | `components/projetos/planilha-orcamento.tsx` | sim: “CUSTO” | sem pesquisa | sim | sim |
| Orçamento · Ajustes | `components/orcamento/ajustes-do-orcamento.tsx` | sim: “Nenhuma versão guardada.” | sem pesquisa | sim | sim |
| Orçamento · Anexos | `components/orcamento/anexos-proposta.tsx` | sim: “Nenhum anexo na proposta.” | sem pesquisa | página | sim |
| Orçamento · Cancelar | `components/orcamento/cancelar-orcamento.tsx` | não se aplica: a lista do que impede só aparece quando algo impede | sem pesquisa | sim | sim |
| Orçamento · Compra do que falta | `components/orcamento/compra-faltantes.tsx` | não se aplica: o bloco só aparece quando falta material | sem pesquisa | página | não se aplica: aviso a mais no orçamento: sem ele, o orçamento continua |
| Orçamento · Conversa | `components/orcamento/elaborar-com-ia.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Orçamento · Documento | `components/orcamento/orcamento-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Orçamento · Lista | `components/orcamento/lista-dos-documentos.tsx` | não se aplica: o bloco tem a explicação e o botão Montar a lista | sem pesquisa | sim | sim |
| Orçamento · Marcadores do contratante | `components/orcamento/marcadores-contratante.tsx` | sim: “Nenhum marcador cadastrado.” | sim | página | página |
| Orçamento · versões | `components/orcamento/versoes-do-orcamento.tsx` | sim: “Nenhuma versão guardada.” | sem pesquisa | sim | sim |
| Orçamento | `app/(dashboard)/orcamentos/[id]/page.tsx` | sim | sem pesquisa | página | página |
| Orçamento e Orçamentos · Ciclo | `components/orcamento/ciclo-orcamento.tsx` | sim: “Nenhum envio registrado.” | sem pesquisa | página | página |
| Orçamentos · Modelos de orçamento | `components/orcamento/modelos-de-orcamento.tsx` | sim: “Nenhum modelo cadastrado.” | sim | sim | sim |
| Orçamentos · Topo da lista | `components/orcamento/topo-lista-orcamentos.tsx` | sim: “Nada para escolher.” | sim | página | página |
| Orçamentos · vistorias sem orcamento | `components/orcamento/vistorias-sem-orcamento.tsx` | sim: “Nenhuma vistoria sem orçamento.” | sim | página | página |
| Orçamentos | `app/(dashboard)/orcamentos/page.tsx` | sim: “Nenhum orçamento cadastrado.” | sim | página | página |
| Ordem de serviço · Dados do orçamento | `components/os/os-novo-orcamento.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Ordem de serviço · Notas da OS | `components/os/os-notas-para-orcamento.tsx` | não se aplica: cada parte só aparece quando existe | sem pesquisa | sim | sim |
| Ordem de serviço · Orçamentos | `components/os/os-orcamentos-vinculados.tsx` | sim: “Nenhum orçamento adicionado.” | sem pesquisa | página | sim |
| Ordem de serviço · OS orçamento | `components/os/os-orcamento.tsx` | sim: “Nenhum item na OS.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o item continua editável |
| Ordem de serviço · OS pendencia orçamento | `components/os/os-pendencia-orcamento.tsx` | não se aplica: o cartão só aparece quando há pendência | sem pesquisa | página | não se aplica: aviso a mais na OS: a pendência continua em Pendências |
| Proposta | `app/(impressao)/licitacoes/[id]/proposta/page.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Reajustes a aplicar · Reajustes | `components/contratos/reajustes-view.tsx` | sim: “Nenhum reajuste para decidir.” | sem pesquisa | página | página |
| Reajustes a aplicar · Reajustes aplicados | `components/contratos/reajustes-aplicados.tsx` | não se aplica: o bloco só aparece com reajuste aplicado | sem pesquisa | página | página |
| Solicitações · solicitacoes | `components/solicitacoes/solicitacoes-client.tsx` | sim: “Nenhuma solicitação selecionada” | sim | página | página |
| Tabela de preço · Contratos | `components/cadastros/editores/contratos-da-tabela.tsx` | sim: “Nenhum contrato ativo para adicionar.” | sim | página | sim |
| Várias telas · Documento da medição | `components/medicao/medicao-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Várias telas · Documento da proposta | `components/orcamento/proposta-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Várias telas · Documentos do contrato | `components/forms/contrato-documentos.tsx` | sim: “Nenhum documento anexado.” | sem pesquisa | página | página |
| Várias telas · Folha do orçamento | `components/orcamento/folha-orcamento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Várias telas · Histórico do contrato | `components/contratos/historico-contrato.tsx` | sim: “Nenhuma mudança de situação registrada.” | sem pesquisa | página | página |
| Várias telas · Itens | `components/orcamento/itens-tabela.tsx` | sim: “Nenhum item adicionado.” | sem pesquisa | página | página |
| Várias telas · Pedido | `components/pedido-cliente/gaveta-conferir.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Várias telas · Pedido | `components/pedido-cliente/gaveta-pedido.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |

## Compras, estoque e produtos

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| A devolver | `app/(dashboard)/estoque/devolucao/page.tsx` | sim: “Nada a devolver.” | sem pesquisa | página | página |
| A separar | `app/(dashboard)/estoque/separacao/page.tsx` | sim: “Nada a separar.” | sem pesquisa | página | página |
| Compras · lista compras | `components/compras/lista-compras.tsx` | sim: “Nenhuma compra cadastrada.” | sim | página | página |
| Conferência da contagem · Conferência | `components/estoque/contagem/conferencia.tsx` | sim: “diferencas” | sem pesquisa | página | página |
| Contar estoque · Contagem | `components/estoque/contagem/contar.tsx` | sim: “Todos contados.” | sim | sim | sim |
| Editar compra e Nova compra · form compra | `components/compras/form-compra.tsx` | sim: “Nenhuma nota vinculada.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Estoque · Giro e curva ABC | `components/estoque/giro-abc-view.tsx` | a mesma do período | sim | página | página |
| Estoque · Movimentações | `components/estoque/movimentacoes-view.tsx` | a mesma do período | sim | página | página |
| Estoque dos veículos | `app/(dashboard)/estoque/veiculos/page.tsx` | sim: “Nenhum veículo cadastrado.” | sem pesquisa | página | página |
| Etiquetas de produto · etiquetas | `app/(dashboard)/configuracoes/produtos/etiquetas/etiquetas-client.tsx` | sim: “Nenhum produto selecionado para a etiqueta.” | sem pesquisa | página | página |
| Extrato do estoque | `app/(dashboard)/estoque/[produtoId]/page.tsx` | sim: “Nenhuma movimentação registrada.” | sim | página | página |
| Inventários · lista inventarios | `components/estoque/contagem/lista-inventarios.tsx` | sim: “Nenhum inventário feito.” | sim | página | página |
| Materiais do serviço | `components/servicos/secao-materiais-servico.tsx` | sim: “Nenhum material padrão.” | sem pesquisa | página | sim |
| Material por equipamento | `components/servicos/secao-material-equipamento.tsx` | sim: “Nenhum material do campo.” | sem pesquisa | página | sim |
| Movimentações manuais · movimentacoes manuais | `components/estoque/movimentacoes-manuais.tsx` | a mesma do período | sim | página | página |
| Nota de compra · Conciliação da nota | `components/compras/conciliacao-nota.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | página | não se aplica: a pesquisa do produto repete a cada letra |
| Nota de compra | `app/(dashboard)/estoque/notas/[id]/page.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | página | página |
| Notas de compra · Nota | `components/compras/gaveta-nota.tsx` | não se aplica: a nota sempre tem item | sem pesquisa | sim | sim |
| Notas de compra | `app/(dashboard)/estoque/notas/page.tsx` | sim: “Nenhuma … importada.” | sim | página | página |
| Notas de compra | `components/compras/notas-lista.tsx` | não se aplica: está na página de Notas de compra | sem pesquisa | página | página |
| Novo inventário · escolher produtos | `components/estoque/contagem/escolher-produtos.tsx` | sim: “Nenhum produto controla estoque.” | sim | sim | sim |
| Orçamento · Pedidos de compra | `components/compras/compras-secao.tsx` | sim: “Nenhum pedido de compra.” | sem pesquisa | sim | sim |
| Pedido de compra · Cotações | `components/compras/cotacoes-pedido.tsx` | sim: “Nenhuma cotação neste pedido.” | sim | página | página |
| Pedido de compra · Documento | `components/compras/pedido-compra-documento.tsx` | não se aplica: documento para imprimir | sem pesquisa | página | página |
| Pedido de compra e Pedidos de compra · Painel do pedido | `components/compras/pedido-painel.tsx` | sim: “Nenhum registro.” | sem pesquisa | página | página |
| Pedido de compra e Pedidos de compra · Receber | `components/compras/receber-compra.tsx` | não se aplica: o pedido sempre tem item | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Produtos · fotos produto | `components/produtos/fotos-produto.tsx` | sim: “Nenhuma foto.” | sem pesquisa | página | sim |
| Produtos · Reajustes | `components/produtos/acoes-produtos.tsx` | sim: “Nenhum reajuste feito.” | sem pesquisa | sim | sim |
| Produtos · regras fiscais produto | `components/produtos/regras-fiscais-produto.tsx` | sim: “Nenhuma regra fiscal alcança este produto.” | sem pesquisa | página | sim |
| Produtos · situacao kit | `components/produtos/situacao-kit.tsx` | não se aplica: o kit sempre tem item | sem pesquisa | sim | sim |
| Quantidades do inventário · tabela contar | `components/estoque/contagem/tabela-contar.tsx` | sim: “Todos os produtos foram contados.” | sim | página | página |
| Separar material · Separação da OS | `components/estoque/separacao-os.tsx` | sim: “Nenhum material nos itens desta OS.” | sem pesquisa | página | página |
| Serviços · Formação de preço | `components/servicos/formacao-preco.tsx` | não se aplica: é a conta do serviço | sem pesquisa | página | sim |
| Serviços · replicar impostos | `components/servicos/replicar-impostos.tsx` | sim: “Nenhum outro serviço cadastrado.” | sim | página | sim |
| Situação de estoque · lista estoque | `components/estoque/lista-estoque.tsx` | sim: “Nenhum produto no estoque.” | sim | página | página |
| Variações | `components/produtos/variacoes-produto.tsx` | não se aplica: as variações nascem dos atributos escolhidos | sem pesquisa | sim | sim |
| Várias telas · Cidades | `components/servicos/servico-municipios.tsx` | sim: “Nenhuma cidade com regra própria.” | sem pesquisa | página | sim |

## OS e atividades

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Agenda · Calendário | `components/calendario/calendario-grid.tsx` | sim: “Nenhuma OS neste dia.” | sem pesquisa | página | página |
| Agenda · OS | `components/calendario/gaveta-os.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Agenda · Solicitação | `components/calendario/aceitar-na-gaveta.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Agenda e Ordem de serviço · Editar OS | `components/os/central/editar-os.tsx` | sim: “Nenhum equipamento vinculado.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Atendimento · Cliente | `components/atendimento/painel-cliente.tsx` | não se aplica: o painel mostra a contagem, com "Nenhuma em aberto" | sem pesquisa | página | sim |
| Atendimento · Conversas | `components/atendimento/atendimento-tela.tsx` | sim: “Nenhuma conversa aberta.” | sim | sim | sim |
| Atendimento · Modelos | `components/atendimento/enviar-modelo.tsx` | sim: “Nenhum modelo cadastrado.” | sem pesquisa | página | sim |
| Atendimento · OS e OS orçamentos | `components/atendimento/painel-os.tsx` | sim: “Nada ligado a esta conversa.” | sem pesquisa | página | sim |
| Atividades · remarcar e trocar técnico em lote | `components/atividades/lote-atividades.tsx` | não se aplica: a janela abre com as visitas marcadas | sem pesquisa | página | não se aplica: a falha do envio aparece na própria janela |
| Atividades · Rotas | `components/atividades/otimizador-rotas.tsx` | sim: “Nenhuma visita por fazer neste dia.” | sem pesquisa | sim | sim |
| Atividades | `components/atividades/atividades-lista-client.tsx` | sim: “Nenhuma atividade agendada.” | sim | página | página |
| Atividades do dia · atividades do dia | `components/atividades/atividades-do-dia-client.tsx` | sim: “Nenhuma atividade neste dia.” | sim | página | página |
| Confirmar manutenção | `components/retornos/confirmar-manutencao.tsx` | sim: “Nenhuma manutenção para confirmar.” | sem pesquisa | página | página |
| Conversas | `components/chat/conversas-escritorio.tsx` | sim: “Nenhum colaborador com acesso ao app.” | sim | sim | sim |
| Conversas e App · Conversa | `components/chat/conversa.tsx` | sim: “Nenhuma mensagem.” | sem pesquisa | sim | sim |
| Etapas com prazo | `app/(dashboard)/ordens/etapas/page.tsx` | sim: “Nenhuma etapa com prazo.” | sim | página | página |
| Executar atividade · Equipamentos | `components/os/seletor-equipamentos.tsx` | sim: “Todos os equipamentos deste local já estão na atividade.” | sim | página | sim |
| Executar atividade · Execução | `components/os/atividade-execucao.tsx` | sim: “Nenhum equipamento nesta atividade.” | sem pesquisa | página | sim |
| Linha do tempo · Empurrar as visitas | `components/linha-do-tempo/empurrar-seguintes.tsx` | não se aplica: a janela abre com as visitas que atrasam | sem pesquisa | página | não se aplica: o aviso do erro aparece na janela |
| Linha do tempo | `components/linha-do-tempo/linha-do-tempo.tsx` | sim: “Nenhum colaborador com atividade.” | sim | página | página |
| Mapa | `components/mapa/mapa-client.tsx` | sim: “Nenhuma posição recebida.” | sim | página | não se aplica: fica o último mapa, com "Sem conexão" e o horário |
| Minhas anotações | `components/anotacoes/anotacoes-lista.tsx` | sim: “Nenhuma anotação registrada.” | sim | página | página |
| Nova OS · Equipamentos | `components/os/gaveta-equipamentos.tsx` | sim: “Nenhum equipamento em ….” | sim | página | sim |
| Nova OS | `app/(dashboard)/ordens/nova/page.tsx` | não se aplica: o formulário começa em branco | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Ordem de serviço · Atendimento desta visita | `components/os/ficha/atendimento-visita.tsx` | não se aplica: a visita sem equipamento não mostra a lista | sim | página | sim |
| Ordem de serviço · Comentários | `components/os/ficha/comunicacao-externa.tsx` | sim: “Nenhum comentário.” | sem pesquisa | página | sim |
| Ordem de serviço · Conferir | `components/os/conferir/painel-conferir.tsx` | sim: “Nada lançado nem cobrado nesta OS.” | sem pesquisa | página | sim |
| Ordem de serviço · Despesas | `components/os/despesas-campo-os.tsx` | sim: “Nenhuma despesa adicionada.” | sem pesquisa | página | sim |
| Ordem de serviço · Equipamentos da atividade | `components/os/atividade-equipamentos.tsx` | não se aplica: não é lista | sim | página | sim |
| Ordem de serviço · Etapas | `components/os/os-prazos.tsx` | sim: “Nenhuma etapa com prazo nesta OS.” | sem pesquisa | página | sim |
| Ordem de serviço · excluir atividade | `components/os/ficha/excluir-atividade.tsx` | não se aplica: a janela só lista o que a atividade já tem | sem pesquisa | página | não se aplica: sem a conferência, o servidor confere ao excluir e diz o motivo |
| Ordem de serviço · Formulários | `components/os/ficha/formularios-aba.tsx` | sim: “Nenhum formulário nesta OS.” | sim | página | sim |
| Ordem de serviço · Histórico | `components/os/ficha/historico-os.tsx` | sim: “Nenhum registro.” | sim | página | página |
| Ordem de serviço · Marcadores | `components/os/ficha/marcadores-os.tsx` | sim: “Nenhum marcador cadastrado.” | sim | página | sim |
| Ordem de serviço · Materiais usados em campo | `components/os/materiais-campo.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Ordem de serviço · material usado em campo | `components/os/usado-em-campo.tsx` | não se aplica: sem material, o quadro não aparece | sem pesquisa | página | sim |
| Ordem de serviço · Movimentações | `components/os/ficha/movimentacoes-aba.tsx` | sim: “Nenhuma movimentação registrada.” | sim | página | sim |
| Ordem de serviço · OS atividades | `components/os/os-atividades.tsx` | não se aplica: sem atividade, avisa que a OS não tem executor | sim | página | não se aplica: as atividades vêm com a página; a leitura é dos tipos de OS |
| Ordem de serviço · OS fotos anexos | `components/os/os-fotos-anexos.tsx` | sim: “Nenhum documento nesta OS.” | sim | página | página |
| Ordem de serviço · OS visitas | `components/os/os-visitas.tsx` | não se aplica: a OS de uma visita só não mostra o bloco | sem pesquisa | página | sim |
| Ordem de serviço · Prazos | `components/os/ficha/prazos-os.tsx` | sim: “Nenhuma atividade com prazo próprio.” | sem pesquisa | página | página |
| Ordem de serviço · Presentes na atividade | `components/os/presentes-atividade.tsx` | não se aplica: o bloco só aparece com presença marcada | sem pesquisa | página | não se aplica: dado a mais na atividade: sem ele, a atividade continua |
| Ordem de serviço · Previsto e executado | `components/os/central/previsto-executado.tsx` | sim: “Nenhum equipamento vinculado à OS.” | sem pesquisa | página | página |
| Ordem de serviço · Reabertura | `components/os/reabrir-os.tsx` | não se aplica: a janela só lista o que impede reabrir | sem pesquisa | sim | sim |
| Ordem de serviço · Relatório | `components/os/conferir-enviar-relatorio.tsx` | não se aplica: sem contato, oferece Marcar contato do cliente | sem pesquisa | sim | sim |
| Ordem de serviço · Relatório desta atividade | `components/os/conteudo-relatorio-atividade.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Ordem de serviço · Vínculos | `components/os/ficha/vinculos-aba.tsx` | sim: “Nenhum vínculo nesta OS.” | sim | página | sim |
| Ordens de serviço | `components/ordens/ordens-lista-client.tsx` | sim: “Nenhuma OS cadastrada.” | sim | página | página |
| Pendências | `app/(dashboard)/pendencias/page.tsx` | sim: “Nenhuma pendência hoje.” | sem pesquisa | página | página |
| Pendências técnicas · Pendências | `components/ocorrencias/painel-ocorrencias.tsx` | sim: “abertas” | sim | sim | sim |
| PMOC e Novo PMOC · Ocorrências | `components/pmoc/pmoc-ocorrencias.tsx` | sim: “Nenhuma ocorrência registrada neste plano.” | sim | sim | sim |
| Relatórios · tabela cumprimento | `components/prazos/tabela-cumprimento.tsx` | não se aplica: a tela que abre a tabela mostra o caso | sem pesquisa | página | página |
| Retornos previstos | `app/(dashboard)/retornos/page.tsx` | sim: “Nenhum retorno previsto.” | sim | página | página |
| Serviço já feito · Cartão da OS | `components/os/ja-feita/cartao.tsx` | não se aplica: é um formulário | sem pesquisa | página | não se aplica: sem conexão, a tela avisa e guarda no aparelho |
| Serviço já feito · Cliente no app | `components/os/ja-feita/cliente-no-app.tsx` | não se aplica: a busca começa pelo cliente | sim | página | não se aplica: a busca avisa embaixo do campo |
| Várias telas · Atendimento | `components/clientes/atividades-cliente.tsx` | sim: “Nenhuma atividade para este ${unidadeId ?” | sem pesquisa | sim | sim |
| Várias telas · Atendimento do cliente | `components/forms/atendimento-cliente.tsx` | sim: “Nenhuma ordem de serviço para este cliente.” | sim | sim | sim |
| Várias telas · OS separacao | `components/os/os-separacao.tsx` | sim: “Nenhum material nos itens desta OS.” | sem pesquisa | página | página |

## Clientes, locais e equipamentos

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Aprovações do RT · meses | `components/pmoc/mesa-rt.tsx` | sim: “Nenhum mês encerrado nos planos publicados.” | sim | sim | sim |
| Cadastro pela foto | `components/equipamentos/cadastro-por-foto.tsx` | não se aplica: a leitura começa pela foto | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Clientes · Ficha impressa | `components/clientes/ficha-impressa.tsx` | não se aplica: a seção só sai com dado preenchido | sem pesquisa | página | página |
| Clientes · Resumo | `components/clientes/visualizacao-rapida.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | sim |
| Clientes e fornecedores · Cadastros repetidos | `components/clientes/cadastros-repetidos.tsx` | sim: “repetidos” | sem pesquisa | página | sim |
| Clientes e fornecedores · Mapa | `components/clientes/topo-lista-clientes.tsx` | não se aplica: não é lista | não se aplica: o filtro oferece as opções fixas | página | sim |
| Clientes e fornecedores | `app/(dashboard)/clientes/page.tsx` | sim: “fornecedores” | sim | página | página |
| Conferir cadastro | `components/equipamentos/conferir-cadastro-client.tsx` | sim: “Nenhum dado alterado em campo.” | sim | página | página |
| Conversas e App · Seletor de equipamento | `components/equipamento/seletor-equipamento.tsx` | não se aplica: não é lista | sim | página | página |
| Equipamento · Anexos | `components/equipamentos/anexos-equipamento.tsx` | sim: “Nenhum anexo neste equipamento.” | sem pesquisa | página | sim |
| Equipamento · Histórico | `components/equipamentos/historico-cadastro-equipamento.tsx` | sim: “Nenhuma alteração registrada.” | sem pesquisa | página | sim |
| Equipamento · Ligação da unidade externa | `components/equipamentos/unidade-externa-ligacao.tsx` | sim: “Nenhuma unidade interna deste cliente para ligar.” | sem pesquisa | página | página |
| Equipamento · Perfil | `components/equipamentos/equipamento-perfil.tsx` | sim: “Nenhum formulário respondido.” | sem pesquisa | página | página |
| Equipamentos | `app/(dashboard)/equipamentos/equipamentos-lista-client.tsx` | sim: “equipamento” | sim | página | página |
| Importar fotos de equipamentos | `components/implantacao/importar-fotos-equipamentos.tsx` | não se aplica: a lista nasce do arquivo escolhido | sem pesquisa | página | página |
| Imprimir etiquetas | `app/(dashboard)/qrcodes/imprimir/page.tsx` | sim: “Nenhum equipamento com etiqueta nesta obra.” | sem pesquisa | página | página |
| PMOC · Configurações | `components/pmoc/pmoc-config-botao.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| PMOC · Laudos | `components/pmoc/laudos-qualidade-ar.tsx` | sim: “Nenhum laudo registrado para este local.” | sem pesquisa | sim | sim |
| PMOC · planos | `components/pmoc/pmoc-lote.tsx` | não se aplica: a janela abre com os planos marcados na lista | sem pesquisa | sim | sim |
| PMOC | `app/(dashboard)/pmoc/page.tsx` | sim: “Nenhum PMOC cadastrado.” | sim | página | página |
| PMOC e Novo PMOC · Acompanhamento | `components/pmoc/pmoc-acompanhamento.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · Ambientes | `components/pmoc/pmoc-ambientes.tsx` | sim: “Nenhum ambiente cadastrado neste plano.” | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · Cronograma | `components/pmoc/pmoc-cronograma.tsx` | sim: “Nenhum item no cronograma.” | sim | sim | sim |
| PMOC e Novo PMOC · Envio | `components/pmoc/pmoc-envio.tsx` | não se aplica: o envio sempre tem o documento | sem pesquisa | página | não se aplica: aviso a mais no plano: sem ele, o plano continua |
| PMOC e Novo PMOC · Histórico | `components/pmoc/pmoc-historico.tsx` | sim: “Nenhum registro.” | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · locais | `components/pmoc/documento-por-local.tsx` | não se aplica: só aparece no plano de mais de um local | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · planos | `components/pmoc/trocar-rt.tsx` | não se aplica: a janela abre com os planos do responsável que sai | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · PMOC editor | `components/pmoc/pmoc-editor.tsx` | sim: “Nenhum equipamento neste PMOC.” | sim | página | sim |
| PMOC e Novo PMOC · PMOC futuras | `components/pmoc/pmoc-futuras.tsx` | não se aplica: o aviso só aparece com OS futura | sem pesquisa | página | não se aplica: aviso a mais no plano: sem ele, o plano continua |
| PMOC e Novo PMOC · pmoc prorrogar | `components/pmoc/pmoc-prorrogar.tsx` | não se aplica: sem visita nova, a janela diz que nenhuma entra na agenda | sem pesquisa | página | não se aplica: a prévia que falha mostra o motivo na própria janela |
| PMOC e Novo PMOC · Renovação | `components/pmoc/pmoc-renovar.tsx` | não se aplica: o plano renovado sempre tem item | sem pesquisa | sim | sim |
| PMOC e Novo PMOC · visitas não feitas | `components/pmoc/pmoc-mes.tsx` | não se aplica: sem visita por fazer, o quadro não aparece | sem pesquisa | sim | sim |
| QR Codes | `app/(dashboard)/qrcodes/qrcodes-client.tsx` | sim: “Nenhum QR Code gerado.” | sim | página | página |
| Tabela de preço · Clientes | `components/cadastros/editores/clientes-da-tabela.tsx` | sim: “Nenhum cliente para adicionar.” | sim | página | sim |
| Tipo de equipamento | `components/cadastros/editores/editor-tipo-equipamento.tsx` | sim: “Nenhum formulário vinculado.” | sem pesquisa | página | sim |
| Várias telas · Aviso de série repetida | `components/equipamentos/aviso-serie-duplicada.tsx` | não se aplica: o aviso só aparece com série repetida | sem pesquisa | página | não se aplica: aviso de série repetida: sem ele, o cadastro continua |
| Várias telas · Contatos | `components/forms/contatos-manager.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | não se aplica: a lista vem com a página; o quadro de quem parou de receber só aparece quando a leitura responde |
| Várias telas · Contatos | `components/forms/portal-contatos.tsx` | sim: “Nenhum contato cadastrado para conceder acesso.” | sim | página | sim |
| Várias telas · Contatos do cliente | `components/cadastro-rapido/contatos-no-contexto.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | sim | sim |
| Várias telas · Contatos do local | `components/forms/contatos-local.tsx` | sim: “Nenhum contato adicionado.” | sem pesquisa | página | página |
| Várias telas · Ficha do cliente | `components/clientes/ficha-cliente.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | página |
| Várias telas · Histórico | `components/clientes/historico-cadastro.tsx` | sim: “Nenhuma alteração registrada.” | sem pesquisa | página | sim |
| Várias telas · Histórico | `components/clientes/historico-cliente.tsx` | sim: “Nada registrado para este cliente.” | sim | página | sim |
| Várias telas · Locais | `components/forms/unidades-manager.tsx` | sim: “Nenhum local cadastrado.” | sim | página | não se aplica: os locais vêm com a página; a leitura é do endereço da empresa |
| Várias telas · Locais do cliente | `components/forms/unidades-local.tsx` | sim: “Nenhum outro local.” | sem pesquisa | página | página |
| Várias telas · publicar e assinar | `components/pmoc/publicar-e-assinar.tsx` | não se aplica: só mostra os planos que não foram publicados | sem pesquisa | página | não se aplica: opções de um campo, com o cadastro rápido ao lado |
| Várias telas · Retornos | `components/clientes/proxima-manutencao.tsx` | sim: “Nenhuma manutenção combinada.” | sem pesquisa | página | sim |

## Obras

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| ARTs · ART | `components/arts/gaveta-art.tsx` | sim: “Nenhum local ou contrato ligado.” | sem pesquisa | sim | sim |
| ARTs | `components/arts/arts-tela.tsx` | sim: “Nenhuma ART cadastrada.” | sim | sim | sim |
| Multa e os juros | `components/config/cobrancas-config.tsx` | não se aplica: os avisos só aparecem quando existem | sem pesquisa | página | sim |
| Obra · Aditivos | `components/projetos/projeto-aditivos.tsx` | sim: “Nenhum aditivo cadastrado.” | sem pesquisa | página | sim |
| Obra · Dados da obra | `components/projetos/projeto-tela.tsx` | sim: “Nenhuma OS agendada.” | sem pesquisa | página | página |
| Obra · Diário | `components/projetos/projeto-diario.tsx` | a mesma do período | sim | sim | sim |
| Obra · Diário para o cliente | `components/projetos/diario-cliente.tsx` | sim: “Nenhum registro no período.” | sem pesquisa | página | página |
| Obra · Documentos | `components/projetos/projeto-documentos.tsx` | sim: “Nenhum documento anexado.” | sem pesquisa | página | sim |
| Obra · Entrega | `components/projetos/projeto-entrega.tsx` | sim: “Nenhum equipamento na obra.” | sem pesquisa | sim | sim |
| Obra · hoje na obra | `components/projetos/hoje-na-obra.tsx` | sim: “Nenhuma etapa.” | sem pesquisa | página | página |
| Obra · Materiais | `components/projetos/projeto-materiais.tsx` | sim: “Nenhum material previsto nesta etapa.” | sim | sim | sim |
| Obra · Medições | `components/projetos/projeto-medicoes.tsx` | sim: “Nenhuma medição cadastrada.” | sem pesquisa | página | sim |
| Obra · Modelos | `components/projetos/projeto-etapas.tsx` | sim: “Nenhuma etapa cadastrada.” | sem pesquisa | sim | sim |
| Obra · Modelos de composição | `components/projetos/planilha-custo.tsx` | sim: “Nenhum modelo de composição.” | sem pesquisa | página | sim |
| Obra · Orçado e realizado | `components/projetos/orcado-realizado.tsx` | não se aplica: as linhas do orçado aparecem sempre | sem pesquisa | página | página |
| Obra · OS | `components/projetos/projeto-os.tsx` | sim: “Nenhuma OS gerada.” | sim | sim | sim |
| Obra · Planilha | `components/projetos/planilha-grade.tsx` | sim: “Nenhuma outra obra tem esta planilha.” | sem pesquisa | sim | sim |
| Obra · Repetir etapa por andar | `components/projetos/repetir-etapa.tsx` | não se aplica: a prévia nasce do andar informado | sem pesquisa | página | não se aplica: sem os feriados da empresa valem os nacionais, e a data se corrige na linha |
| Obra · Separar material da etapa | `components/projetos/separar-etapa.tsx` | sim: “Nenhum material previsto nesta etapa.” | sem pesquisa | sim | sim |
| Obra · Teste de pressão e vácuo | `components/projetos/teste-pressao.tsx` | sim: “Nenhum equipamento na obra.” | sem pesquisa | sim | sim |
| Obras | `app/(dashboard)/projetos/page.tsx` | sim: “Nenhuma obra cadastrada.” | sim | página | página |
| Régua de cobrança | `components/config/regua-cobranca-config.tsx` | sim | sem pesquisa | página | sim |

## Equipe e frota

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Admissões · Ações | `components/admissao/acoes-admissao.tsx` | sim: “Nenhum documento enviado.” | sem pesquisa | página | página |
| Admissões | `app/(dashboard)/admissoes/page.tsx` | sim: “Nenhuma admissão em andamento.” | sim | página | página |
| Checklist de veículo · Histórico | `components/veiculos/checklist-diario.tsx` | a mesma do período | sim | sim | sim |
| Colaboradores · Equipes | `components/equipes/gaveta-equipes.tsx` | não se aplica: o vazio está no montador de equipes | sem pesquisa | sim | sim |
| Colaboradores · Montar equipes | `components/equipes/montador-equipes.tsx` | sim: “Nenhum colaborador cadastrado.” | sim | página | página |
| Colaboradores | `app/(dashboard)/colaboradores/colaboradores-lista-client.tsx` | sim: “colaborador” | sim | página | página |
| Configuração | `components/config/admissao-config-client.tsx` | não se aplica: oferece Usar a lista padrão | sem pesquisa | sim | sim |
| Dados financeiros do colaborador · Dados financeiros | `components/folha/folha-colaborador.tsx` | não se aplica: o cálculo aparece sempre | sem pesquisa | sim | sim |
| Dados financeiros do colaborador · Lançamentos do mês | `components/folha/lancamentos-do-mes.tsx` | sim: “Nenhum lançamento neste mês.” | sem pesquisa | sim | sim |
| Desempenho · Atrasos | `components/desempenho/atrasos.tsx` | sim: “Nenhum atraso justificado em ….” | sem pesquisa | página | página |
| Desempenho · Configuração | `components/desempenho/configuracao-client.tsx` | sim: “Nenhum grupo do ranking cadastrado.” | sem pesquisa | sim | sim |
| Desempenho · Fechamento | `components/desempenho/fechamento-client.tsx` | sim: “Nenhum colaborador nesta folha.” | sem pesquisa | sim | sim |
| Desempenho · Ficha | `components/desempenho/ficha-client.tsx` | sim: “Nada registrado em ….” | sem pesquisa | sim | sim |
| Desempenho · Painel | `components/desempenho/painel-client.tsx` | sim: “Desempenho não configurado.” | sem pesquisa | sim | sim |
| Desempenho · Premiações | `components/desempenho/premiacoes-client.tsx` | sim: “Nenhuma premiação cadastrada para ….” | sem pesquisa | sim | sim |
| Desempenho · Revisão | `components/desempenho/revisao-client.tsx` | sim: “Desempenho não configurado nesta empresa.” | sim | sim | sim |
| Documentação da equipe · Envio | `components/documentacao/detalhe-envio.tsx` | não se aplica: o envio sempre tem documento e evento | sem pesquisa | sim | sim |
| Documentação da equipe | `app/(dashboard)/documentacao-equipe/page.tsx` | sim: “Nenhum envio feito.” | sim | página | página |
| Editar colaborador · Dados de pagamento | `components/colaborador/dados-pagamento.tsx` | não se aplica: a trilha só aparece depois da primeira mudança | sem pesquisa | página | sim |
| Editar colaborador · Demitir | `components/colaborador/cabecalho-colaborador.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Editar colaborador e Novo colaborador · Documentos | `components/colaborador/documentos-colaborador.tsx` | sim: “Nenhum documento nesta ficha.” | sem pesquisa | página | página |
| Editar colaborador e Novo colaborador · Formulário | `components/forms/colaborador-form.tsx` | sim: “Nenhum tipo de OS cadastrado.” | sim | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Editar colaborador e Novo colaborador · Gerar documento | `components/colaborador/gerar-documento.tsx` | sim: “Nenhum modelo de documento cadastrado.” | sem pesquisa | sim | sim |
| Editar equipe · Formulário | `components/forms/equipe-form.tsx` | sim: “Nenhum veículo cadastrado.” | sim | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Editar veículo e Novo veículo · histórico | `components/veiculos/historico-veiculo.tsx` | sim: “Nenhum uso registrado em … dias.” | sem pesquisa | página | sim |
| Equipes · carga da equipe | `components/equipes/carga-equipe.tsx` | não se aplica: três meses fixos, com “Sem visitas” | sem pesquisa | página | página |
| Equipes · contratos | `components/equipes/gaveta-equipe.tsx` | sim: “Nenhum contrato nesta equipe.” | sim | sim | sim |
| Equipes · equipes lista | `app/(dashboard)/equipes/equipes-lista-client.tsx` | sim: “equipe” | sim | página | página |
| Folha do mês · Colaborador | `components/folha/pessoa-do-mes.tsx` | não se aplica: abre com a folha da pessoa, e sem adiantamento diz "Nenhum adiantamento" | sem pesquisa | página | sim |
| Folha do mês · Gerar contas a pagar | `components/folha/previa-folha.tsx` | não se aplica: abre só com colaborador na folha | sem pesquisa | página | página |
| Folha do mês | `components/folha/folha-do-mes-view.tsx` | sim: “Nenhuma guia nem benefício neste mês.” | sim | página | página |
| Histórico de viagens · viagens lista | `components/veiculos/viagens-lista.tsx` | a mesma do período | sim | página | página |
| Lançar a folha no financeiro e Custo de pessoal · Reabrir folha | `components/folha/reabrir-folha.tsx` | não se aplica: diz "Nenhuma conta lançada no financeiro" | sem pesquisa | página | sim |
| Link da admissão · Documentos para assinar | `components/admissao/documentos-da-admissao.tsx` | não se aplica: só aparece com documento na fila | sem pesquisa | sim | sim |
| Métricas do app | `components/equipes/metricas-app.tsx` | sim: “Nenhuma atividade concluída nos últimos … dias.” | sem pesquisa | página | página |
| Novo envio de documentação · Colaboradores | `components/documentacao/novo-envio.tsx` | não se aplica: o envio começa pela escolha do cliente | sem pesquisa | sim | sim |
| Novo envio de documentação · Prévia do pacote | `components/documentacao/previa-pacote.tsx` | sim: “Nenhum documento dos tipos marcados para estes colaboradores.” | sem pesquisa | página | página |
| Ranking do mês · Tv | `components/desempenho/tv-client.tsx` | não se aplica: painel de TV, com aviso próprio | sem pesquisa | página | não se aplica: a TV tenta sozinha e mantém o último ranking |
| Responsáveis técnicos | `components/config/responsaveis-tecnicos.tsx` | sim: “Nenhum responsável técnico cadastrado.” | sem pesquisa | página | página |
| Setores | `components/equipes/setores-config.tsx` | sim: “Nenhum setor cadastrado.” | sem pesquisa | página | página |
| Várias telas · Checklists | `components/veiculos/checklists-preenchidos.tsx` | sim: “inativos” | sim | sim | sim |
| Veículo · Passar visitas para outro veículo | `components/veiculos/visitas-do-veiculo.tsx` | não se aplica: sem visita marcada, a faixa não aparece | sem pesquisa | página | não se aplica: sem a leitura, a faixa não aparece, e o veículo se troca em cada OS |
| Veículos | `app/(dashboard)/veiculos/veiculos-lista-client.tsx` | sim: “veículo” | sim | página | página |

## Configurações e cadastros

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Assinaturas · Conexão com o Asaas | `components/assinatura/conexao-asaas.tsx` | não se aplica: sem problema, aparece o ambiente e o último aviso | sem pesquisa | página | não se aplica: sem a leitura, a linha some e a lista continua |
| Assinaturas · Custos | `components/assinatura/custos-dono.tsx` | não se aplica: os serviços aparecem sempre | sem pesquisa | sim | sim |
| Assinaturas · Histórico | `components/assinatura/painel-assinaturas.tsx` | sim: “Nenhum registro.” | sem pesquisa | sim | sim |
| Assinaturas · nota fiscal | `components/assinatura/nota-dono.tsx` | sim: “Nenhuma nota recusada.” | sem pesquisa | sim | sim |
| Assinaturas · Usos | `components/assinatura/cupons-dono.tsx` | sim: “Nenhuma empresa usou este cupom.” | sem pesquisa | sim | sim |
| Banco Inter | `components/config/bancos/gaveta-inter.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Checklists de veículo · Modelos | `components/config/checklist-templates-client.tsx` | sim: “inativos” | sim | sim | sim |
| Conexão do WhatsApp | `components/config/whatsapp-config-client.tsx` | não se aplica: a situação diz "Nenhum número conectado" | sem pesquisa | página | sim |
| Configuração do portal | `components/config/portal-config-client.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Configurações · Numeração | `components/config/numeracao-client.tsx` | não se aplica: os tipos de documento aparecem sempre | sem pesquisa | página | página |
| Configurações · Painel configurações | `components/config/painel-configuracoes.tsx` | não se aplica: não é lista | sim | página | página |
| Despesas de reembolso | `components/config/despesas-reembolso-client.tsx` | não se aplica: as categorias fixas aparecem sempre | sem pesquisa | página | página |
| Documentos da empresa · Documentos | `components/documentos-empresa/documentos-tela.tsx` | sim: “Nenhum documento cadastrado.” | sim | sim | sim |
| Empresas | `components/admin/empresas-admin.tsx` | sim: “Nenhuma empresa cadastrada.” | sem pesquisa | sim | sim |
| Encerrar conta | `components/config/encerrar-conta-client.tsx` | não se aplica: sem pendência, diz "Nada em aberto" | sem pesquisa | página | não se aplica: a pendência vem com a página; a leitura é dos Backups |
| Exportar dados | `components/config/exportar-dados-client.tsx` | sim: “Nenhuma exportação feita.” | sem pesquisa | página | não se aplica: a lista vem com a página e se atualiza sozinha |
| Formulários · Biblioteca | `components/config/formularios/biblioteca.tsx` | não se aplica: os modelos vêm com o sistema | sim | página | sim |
| Formulários · Vínculos por tipo de OS | `components/config/formularios/vinculos-tipo-os.tsx` | sim: “Nenhum tipo de OS vinculado.” | sem pesquisa | página | página |
| Formulários | `components/config/telas/formularios.tsx` | sim: “inativos” | sim | sim | sim |
| Histórico dos vínculos | `components/config/formularios/vinculos-historico.tsx` | sim: “Nenhum tipo de equipamento vinculado.” | sem pesquisa | sim | sim |
| Importações · Lotes | `components/implantacao/importacoes-lotes.tsx` | sim: “Nenhuma importação feita.” | sem pesquisa | página | página |
| Impressão da OS | `components/config/impressao-os-client.tsx` | sim: “Nenhum tipo de OS ativo.” | sem pesquisa | página | página |
| Integrações bancárias | `components/config/integracoes-bancarias.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Itaú | `components/config/bancos/gaveta-itau.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Mensagens · Variáveis | `components/config/variaveis-mensagem.tsx` | não se aplica: todo modelo tem variável | sem pesquisa | página | página |
| Meu perfil · Avisos por e-mail | `components/perfil/notificacoes-email.tsx` | sim | sem pesquisa | página | sim |
| Modelos de e-mail | `components/config/email-templates-client.tsx` | sim: “Nenhum modelo próprio.” | sem pesquisa | sim | sim |
| Modelos de mensagem | `components/config/whatsapp-modelos.tsx` | sim: “Nenhum modelo cadastrado.” | sem pesquisa | página | sim |
| modelos relatorio | `components/config/modelos-relatorio.tsx` | sim: “Nenhum modelo cadastrado. Vale o padrão da empresa.” | sem pesquisa | página | página |
| Pedidos da equipe | `components/config/whatsapp-comando.tsx` | não se aplica: a seção diz "Nenhum celular conectado" | sem pesquisa | página | sim |
| Perfil de acesso | `components/cadastros/editores/editor-perfil.tsx` | não se aplica: os módulos aparecem sempre | sim | página | página |
| Perfis de acesso · Adicionar perfil pronto | `components/cadastros/perfis-prontos.tsx` | não se aplica: sem perfil a adicionar, a janela diz isso | sem pesquisa | página | não se aplica: o erro aparece na janela, e abrir de novo lê outra vez |
| Plano e faturamento · Histórico de pagamento | `components/assinatura/historico-pagamento.tsx` | sim: “Nenhum pagamento registrado.” | sem pesquisa | página | não se aplica: a cobrança vem com a página; a leitura é do link da nota, e a linha avisa |
| Plano e faturamento · Resumo do plano | `components/assinatura/plano-e-assinatura.tsx` | não se aplica: a lista é dos recursos de cada plano | sem pesquisa | página | não se aplica: a situação vem com a página; a leitura é só da volta do pagamento |
| Preferências do WhatsApp | `components/config/whatsapp-preferencias.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Rotinas | `app/(dashboard)/admin/rotinas/page.tsx` | não se aplica: as rotinas aparecem sempre | sem pesquisa | página | página |
| Tabelas de preços · itens tabela preco | `components/cadastros/editores/itens-tabela-preco.tsx` | sim: “Nenhum item com preço próprio.” | sim | página | sim |
| Tipos de equipamento · Aplicar listas prontas | `components/cadastros/editores/listas-prontas-em-todos.tsx` | não se aplica: sem tipo cadastrado, a prévia diz que não há modelo a criar | sem pesquisa | página | não se aplica: o erro aparece no alto da janela, e abrir de novo lê outra vez |
| Tipos de equipamento · Checklist | `components/cadastros/editores/checklist-tipo.tsx` | sim: “Nenhum tipo de OS cadastrado.” | sem pesquisa | sim | sim |
| Usuários · Acesso | `components/cadastros/editores/editor-usuario.tsx` | não se aplica: não é lista | sem pesquisa | sim | sim |
| Várias telas · Anexos | `components/cadastros/anexos-fornecedor.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Várias telas · Cadastro padrão | `components/cadastros/cadastro-padrao.tsx` | sim | sim | sim | sim |
| Verificação em duas etapas e Meu perfil · Verificação em duas etapas | `components/perfil/dois-fatores.tsx` | não se aplica: mostra os códigos depois de ligar | sem pesquisa | página | sim |

## Outras partes do sistema

| Tela | Arquivo | Primeira vez | Sem resultado | Sem permissão | Erro ou sem internet |
|---|---|---|---|---|---|
| Busca global | `components/layout/busca-global.tsx` | não se aplica: não é lista | sim | página | sim |
| Cliente · Portal · Histórico do acesso | `components/forms/portal-historico.tsx` | sim: “Nenhum registro.” | sem pesquisa | página | sim |
| Documentos em lote · Envio | `app/(dashboard)/documentos-em-lote/[id]/page.tsx` | não se aplica: o envio sempre tem documento | sim | página | página |
| Documentos em lote · Novo envio | `components/documentos-em-lote/novo-lote.tsx` | sim: “Nenhum modelo de documento cadastrado.” | sim | página | página |
| Documentos em lote | `app/(dashboard)/documentos-em-lote/page.tsx` | sim: “Nenhum envio feito.” | sim | página | página |
| Editar veículo e Novo veículo · Aviso de inativação | `components/ui/aviso-inativacao-status.tsx` | não se aplica: o aviso só aparece com vínculo | sem pesquisa | página | não se aplica: o servidor confere de novo ao salvar |
| Editar veículo e Novo veículo · Formulário | `components/forms/veiculo-form.tsx` | sim: “Nenhum documento adicionado.” | sem pesquisa | página | não se aplica: dado de apoio: sem ele, o formulário continua |
| Histórico | `components/historico/historico-view.tsx` | a mesma do período | sim | página | página |
| Juntar locais em dobro | `components/localizacoes/juntar-locais.tsx` | sim: “Nenhum local em dobro.” | sem pesquisa | sim | sim |
| Leads do site | `app/(dashboard)/leads-site/page.tsx` | sim: “Nenhum lead recebido pelo site.” | sim | página | página |
| Localizações · localizacoes lista | `components/localizacoes/localizacoes-lista.tsx` | sim: “Nenhuma localização cadastrada.” | sim | página | página |
| notificações | `components/notificacoes/painel-notificacoes.tsx` | sim: “favoritas” | sem pesquisa | sim | sim |
| Painel | `app/(dashboard)/dashboard/page.tsx` | não se aplica: não é lista | sem pesquisa | página | sim |
| Produtos e Serviços · biblioteca | `components/climatizacao/biblioteca.tsx` | sim: “cadastro” | sim | página | sim |
| Topo do sistema · Alertas | `components/layout/header.tsx` | sim: “Nada pendente.” | sem pesquisa | página | sim |
| Várias telas · Anexos | `components/forms/anexos-manager.tsx` | sim: “Nenhum anexo.” | sem pesquisa | página | página |
| Várias telas · Gaveta Filtros | `components/listagem/gaveta-filtros.tsx` | sim: “Nenhum filtro salvo.” | sim | página | não se aplica: os favoritos ficam no aparelho; os filtros continuam |
| Várias telas · Inativar registro | `components/ui/inativar-registro.tsx` | não se aplica: a janela só lista o que está vinculado | sem pesquisa | sim | sim |
| Várias telas · Lista | `components/listagem/lista-url.tsx` | não se aplica: camada das listas: cada tela passa o seu | não se aplica: camada das listas: cada tela passa o seu | página | página |
| Várias telas · Preferências de comunicação | `components/forms/comunicacao-preferencias.tsx` | sim: “Nenhum contato cadastrado.” | sem pesquisa | página | sim |
