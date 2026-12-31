# Relatórios (`/financeiro/relatorios`), como a página do Conta Azul

Item 15 da `docs/financeiro/paridade-passagem.md` (e os itens 4 e 10: o "Relatórios financeiros" nos Relatórios ▾).

## Como o Conta Azul faz (prints de 11/12, só de referência, fora do repositório)

- Uma página única, "Relatórios", aberta pelo menu lateral e por Relatórios ▾ › Relatórios financeiros (Extrato,
  Contas a receber).
- No topo, "Novo relatório personalizado" e "Agendador de relatórios". Abas: Favoritos, Padrão, Personalizados e
  Antigos.
- Na aba Padrão, grupos que abrem e fecham (todos fechados ao abrir): DRE, Fluxo de caixa, Visão de caixa, Análise
  financeira, Vendas, Compras e Estoque. Cada relatório tem o nome, uma linha do que mostra e a estrela de favorito.
  Cada grupo termina com "Sentiu falta de algum relatório? Comece a personalizar seu relatório de <grupo>".
- O Relatórios ▾ do Contas a receber tem, nesta ordem: Análise de inadimplentes, Relação de contas a receber/pagar e
  Relatórios financeiros. O do Extrato tem Fluxo de caixa mensal e Relatórios financeiros.

## Como ficou no Frivo

- **A página:** `app/(dashboard)/financeiro/relatorios/page.tsx`, com a tela em
  `components/financeiro/relatorios-view.tsx` e o catálogo em `lib/financeiro/relatorios.ts`.
- **Abas:** Favoritos, Padrão e Personalizados, nesta ordem, e a página abre em Padrão, como no CA (a Antigos do CA
  não existe aqui: o Frivo não tem relatórios antigos).
- **Grupos:** os do CA, na ordem dele: DRE, Fluxo de caixa, Visão de caixa, Análise financeira, Vendas, Compras e
  Estoque. Depois, o Pessoal e o Serviços, que o CA não tem. Abrem fechados e sem contador. DRE e Visão de caixa têm o
  selo Configurável e a engrenagem, que abre o Configurar DRE (só para quem pode configurar).
- **Quem vê o quê:** cada relatório só aparece para quem pode abrir a tela dele (a mesma permissão da tela) e com o
  módulo dele ligado na empresa. Grupo sem relatório some. Quem não vê nenhum vai para "sem permissão".
- **A estrela:** guarda o favorito para a pessoa (no navegador e no servidor, pela rota das preferências, chave
  `filtros:relatorios`). Nenhuma tabela nova, nenhum SQL. Vale também no personalizado, e a aba Favoritos mostra os
  marcados dentro dos grupos.
- **Personalizados:** dois jeitos de criar. "Novo relatório personalizado" escolhe os campos (ver "O relatório
  personalizado com campos próprios" abaixo). "Salvar filtros", ao lado do título do relatório aberto,
  guarda a tela com os filtros de agora (o endereço, sem a página da lista nem o formato do Exportar) com um nome e
  a escolha "Abrir sempre no período atual" (marcada, o período sai do endereço). A aba Personalizados lista os da
  empresa, com o relatório de base, o período e quem criou; abrir leva ao relatório com os filtros; Editar troca o
  nome; Excluir tira da lista (o relatório de base continua no catálogo). Editar e Excluir: quem criou ou um
  administrador. Salvar com um nome que já existe pergunta e troca os filtros dele (só para quem pode mudá-lo).
  Fica na tabela `relatorios_personalizados` (SQL `prisma/sql/2027-06-30_relatorios_personalizados.sql`, do #1326).
  A permissão é a do relatório de base: o servidor acha o relatório pelo endereço no catálogo de quem salva, a aba só
  mostra os de relatório que a pessoa abre, e a tela confere de novo.
- **Menu lateral:** "Relatórios" depois de Histórico, para quem entra no financeiro.
- **Relatórios ▾ › Relatórios financeiros:** no Extrato, na Competência, no Contas a receber e no Contas a pagar
  (também no menu "Mais opções" do celular, nas duas listas).

### Os relatórios

| Grupo | Relatório | O que mostra | Destino | Permissão |
|---|---|---|---|---|
| DRE | DRE | O resultado do mês ou do ano pela competência, na estrutura da DRE, com análise vertical e horizontal | `/financeiro/relatorios/dre` | Financeiro › Fluxo de caixa |
| Fluxo de caixa | Fluxo de caixa diário | Recebimentos, pagamentos, transferências e o saldo de cada dia do mês | `/financeiro/fluxo-caixa` | Financeiro › Fluxo de caixa |
| Fluxo de caixa | Fluxo de caixa mensal | Recebimentos e pagamentos por categoria, mês a mês, previsto e realizado | `/financeiro/fluxo-caixa?visao=mensal&ano=<ano de hoje>` | Financeiro › Fluxo de caixa |
| Visão de caixa | Visão de caixa | O resultado do ano mês a mês pelo realizado, na estrutura da DRE, com análise vertical e horizontal | `/financeiro/relatorios/visao-de-caixa?ano=<ano de hoje>` | Financeiro › Fluxo de caixa |
| Análise financeira | Análise de inadimplentes | As contas a receber vencidas em aberto por cliente, com os dias e as faixas de atraso | `/financeiro/relatorios/inadimplentes` | Financeiro › Contas a receber |
| Análise financeira | Análise por categorias | Quanto entrou e saiu em cada categoria no período | `/financeiro/fluxo-caixa/categorias` | Financeiro › Fluxo de caixa |
| Análise financeira | Relação de contas a receber/pagar | As duas listas do mês em tabela dinâmica: data › descrição › cliente ou fornecedor, com em aberto, a vencer, vencendo hoje, vencido, baixado e perda | `/financeiro/relatorios/relacao-contas` | Financeiro › Contas a receber ou Visualizar (cada lado só para quem vê a lista dele) |
| Análise financeira | Relação de lançamentos no caixa | Os lançamentos do mês em todas as contas, com o saldo | `/financeiro/relatorios/consulta?modelo=relacao-lancamentos` | Financeiro › Fluxo de caixa |
| Vendas | Faturamento de contratos | Cada contrato com faturamento no mês: medição, nota, boleto e falhas | `/financeiro/faturamento-contratos` | Financeiro › Medições |
| Estoque | Posição de estoque | O saldo de cada produto, com o custo médio e o mínimo | `/estoque` | Estoque › Visualizar (módulo Estoque ligado) |
| Serviços | Manutenções de contratos | Cada contrato com manutenção no mês: a OS, o técnico, o progresso, o pendente e o atrasado | `/contratos/relatorio?voltar=relatorios` | Contratos › Visualizar (módulo Contratos ligado) |
| Serviços | Cumprimento de prazos | O prometido e o cumprido: o atendimento e a conclusão de cada OS no prazo | `/ordens/cumprimento?voltar=relatorios` | Relatórios › Visualizar e entrar em OS (módulo Relatórios ligado) |

## Relação de contas a receber/pagar (como a do CA, prints r01 a r06 de 13/12)

Um relatório só para as duas listas (antes eram dois PDFs), em `lib/financeiro/relacao-contas.ts` (regras),
`relacao-contas-server.ts` (busca) e `components/financeiro/relacao-contas-view.tsx` (tela):
- **Filtrar período por:** Vencimento (caixa), Competência (sem ela, o vencimento) ou Baixa (pago/recebido: as baixas
  do mês, as mesmas do fluxo de caixa, uma linha por conta e dia; o em aberto e a perda vão na linha da última baixa
  da conta no mês). O mês com as setas e o Atualizar.
- **Níveis que abrem:** Data (de vencimento, de competência ou da baixa) › Descrição da parcela › Nome do cliente ou
  fornecedor. Abrir um nível mostra a coluna do seguinte; o rótulo de cima só na primeira linha (como o CA). O nome
  de uma parcela só abre a conta.
- **Colunas:** Valor em aberto, Valor a vencer, Valor vencendo hoje, Valor vencido (vermelho), Valor baixado (líquido:
  com juros e multa, menos desconto e tarifa) e Valor da perda; o pagar negativo, o receber positivo; Total geral.
- **Chip "A pagar ou a receber":** Selecionar tudo, Contas a pagar, Contas a receber; Cancelar e Aplicar.
- **Chips "Origem do lançamento", "Categoria" e "Centro de custo"** (depois do dos lados, na ordem do CA): a mesma lista,
  com "Selecionar tudo", a contagem ("3 de 4 selecionados"), o Pesquisar (sem acento nem maiúsculas) e uma caixa por
  valor; Cancelar, Esc e um clique fora fecham sem mudar; Aplicar recarrega. A lista de cada chip são os valores das
  contas do mês (como o filtro de uma tabela dinâmica), com os nomes do cadastro da empresa:
  - Origem: as do filtro das listas e do Extrato (Lançamento manual, Contrato, Medição, Nota de compra, Despesa de
    campo…), pelas mesmas regras;
  - Categoria e Centro de custo: o principal da conta e os do rateio; "(Sem categoria)" e "(Sem centro de custo)" no
    fim. A conta com rateio entra inteira quando uma das categorias (ou um dos centros) dela está marcada, como no
    filtro das listas.

  Na URL: `origens=`, `categorias=` e `centros=` (ids, `sem` para o vazio); tudo marcado tira o parâmetro (Todos). O
  chip mostra "Todos", até dois nomes ou "3 de 8". Os chips somam com o período e os lados, e o Exportar leva todos
  (no PDF, cada chip com seleção entra no "Filtro" com os nomes). Só a empresa de quem abre: um id de outra empresa na
  URL não traz nada.
- **Botões:** Expandir/Recolher tudo e tela cheia.
- Ficam fora: a conta cancelada, a excluída e o lançamento parcelado do receber.
- **Exportar ▾** (print r03; `lib/financeiro/relacao-contas-exportar.ts`, rota `/api/financeiro/relatorios/relacao-contas`),
  sempre com os filtros da tela:
  - Imprimir: o PDF numa aba nova, A4 deitado, com o cabeçalho do CA (logo, razão social, título, filtros; data, hora
    e página no rodapé) e os três níveis abertos e recuados, cada um com a soma dele, e o Total geral;
  - CSV (`;`, números como "-1500,00") e XLS (.xlsx, números de verdade): uma linha por Data › Descrição › Nome e o
    Total geral.
- **A engrenagem de cada nível** (no título de cada nível aberto, como nos prints r01 a r03 do CA): a ordem ("De A a
  Z" ou "De Z a A"; na data, do mais antigo ao mais novo ou o contrário) e a mesma lista dos chips com os valores do
  nível (as datas, as descrições ou os nomes das contas do mês, depois dos chips). Desmarcar tira o valor: as contas
  dele saem e as somas de cima e o Total geral descontam. Cancelar, Esc, um clique fora e rolar a tela fecham sem
  mudar; a engrenagem de um nível ordenado ou filtrado fica azul. Ordenar ou filtrar não recolhe o que estava aberto.
  Na URL: `ordem1=za` e um `ocultar1=<valor>` por valor tirado (0 é a data, 1 a descrição, 2 o nome); o Exportar leva
  os dois (no PDF, no "Filtro": "Descrição da parcela: de Z a A; sem Aluguel").
- **Relatórios ▾ › Relação de contas a receber/pagar** do Contas a receber, do Contas a pagar e da Competência abrem
  esta tela (`hrefRelacaoDaTela`), no mês em que começa o período da tela de origem (em todo o período, o mês de hoje):
  o receber com `lados=receber`, o pagar com `lados=pagar` e a Competência com `filtro=competencia` e os dois lados. Os
  outros filtros da lista não passam (a tela não os tem). Saíram os PDFs antigos de cada lista
  (`/api/contas-receber/relatorios/relacao` e `/api/contas-pagar/relatorios/relacao`, com o modelo e o desenho deles) e
  o "Qual relação?" da Competência: nenhum botão os abria mais. O filtro em texto da impressão da lista (Imprimir) fica.

## O que cada clique faz

| Clique | O que acontece | Conferido |
|---|---|---|
| Menu lateral › Relatórios | Abre `/financeiro/relatorios` na aba Padrão, com os grupos fechados | ✅ |
| Aba Favoritos | Mostra os relatórios com estrela, na ordem em que foram marcados; sem nenhum, explica como marcar | ✅ |
| Aba Padrão | Mostra os grupos | ✅ |
| Nome do grupo (ou a seta) | Abre e fecha o grupo | ✅ |
| DRE | Abre a DRE do mês de hoje (24/12, como no Conta Azul); o menu do período troca para o ano, e o endereço com `ano=` segue abrindo o ano | ✅ |
| DRE › Ano / Centro de custo | Ficam escolhidos; só valem no "Filtrar relatório" | ✅ |
| DRE › Filtrar relatório | Recarrega no ano e no centro escolhidos | ✅ |
| DRE › Análise vertical / Análise horizontal | Mostra a coluna AV% (sobre a receita bruta do mês) / AH% (sobre o mês anterior; na DRE de um mês também) | ✅ |
| DRE › seção, grupo, Expandir/Recolher | A seção abre os grupos do plano; o grupo, as categorias. O grupo sem valor no período aparece zerado, com a linha Sem lançamentos | ✅ |
| DRE › Exportar | Baixa `dre-<ano>` ou `dre-<ano>-<mês>` (PDF, Excel ou CSV) com as seções, os grupos e as categorias | ✅ |
| DRE › ← Relatórios | Volta para a página | ✅ |
| Fluxo de caixa diário | Abre o Fluxo de caixa diário do mês de hoje | ✅ |
| Fluxo de caixa mensal | Abre o Fluxo de caixa mensal do ano de hoje | ✅ |
| Visão de caixa | Abre a Visão de caixa do ano de hoje; os filtros, as análises, as seções e o Exportar (`visao-de-caixa-<ano>.csv`) são os da DRE | ✅ |
| Análise por categorias | Abre a análise do mês de hoje | ✅ |
| Análise de inadimplentes | Abre a análise das vencidas de hoje | ✅ |
| Financeiro › Inadimplentes (menu) | Abre a tela, como no Conta Azul (23/12) | ✅ |
| Inadimplentes › Dias de atraso (filtro) | Mostra só as contas da faixa (o total vira "Total do filtro"); "Qualquer atraso" tira o filtro | ✅ |
| Inadimplentes › Pesquisar | Filtra pelo cliente, número ou descrição da conta (sem acento) | ✅ |
| Inadimplentes › Limpar filtro | Tira a faixa e a busca | ✅ |
| Inadimplentes › seta do cliente / Recolher tudo | Os clientes já vêm abertos (a conta mais antiga primeiro); a seta fecha um, Recolher tudo fecha todos e Expandir tudo reabre | ✅ |
| Inadimplentes › caixas e Renegociar | Conta as marcadas do cliente e abre a renegociação só com elas | ✅ |
| Inadimplentes › ícone Histórico da conta | Mostra só as cobranças daquela conta | ✅ |
| Inadimplentes › Ações da conta | Enviar lembrete, Renegociar, Informar recebimento e Marcar como perda | ✅ |
| Inadimplentes › Extrato, Relatórios ▾ | Abrem o extrato (com Fluxo de caixa), a relação de contas e os relatórios | ✅ |
| Inadimplentes › Configurar cobranças | Abre a gaveta da multa e dos juros, com Cancelar e Salvar | ✅ |
| Inadimplentes › nome do cliente | Abre o Contas a receber nas vencidas dele, em todo o período | ✅ |
| Inadimplentes › conta | Abre o detalhe da conta no Contas a receber | ✅ |
| Inadimplentes › Exportar | Baixa `inadimplentes-<hoje>.csv`, uma linha por conta do que está na tela | ✅ |
| Inadimplentes › ← | Volta à página Relatórios | ✅ |
| Contas a receber › Relatórios ▾ › Análise de inadimplentes | Abre a análise (o primeiro item, como no CA; também no "Mais opções" do celular) | ✅ |
| Relação de contas a receber/pagar | Abre a tabela dinâmica do mês de hoje, pelo vencimento, das duas listas | ✅ |
| Relação de lançamentos no caixa | Abre a relação na tela, com período, filtros e Exportar | ✅ |
| Novo relatório personalizado | Abre os tipos de relatório em tela cheia; Continuar abre a edição dos campos | ✅ |
| Montar com a IA | Com o Frivo IA ligado, monta os campos a partir da descrição e abre a edição | ✅ |
| Editar (no relatório aberto) | Abre a escolha de linhas, colunas, gráfico e total | ✅ |
| Salvar, Excluir e Fechar edição | Gravam o personalizado, tiram da lista ou voltam ao relatório | ✅ |
| Engrenagem do grupo DRE e do Visão de caixa | Abre o Configurar DRE | ✅ |
| Faturamento de contratos | Abre o faturamento do mês de hoje | ✅ |
| Posição de estoque | Abre Estoque (saldos) | ✅ |
| Manutenções de contratos | Abre o relatório de manutenções do mês de hoje; a seta ‹ volta para a página Relatórios, e trocar o mês guarda isso (aberto pelo Contratos, a seta volta para os contratos, como antes) | ✅ |
| Cumprimento de prazos | Abre o cumprimento do mês de hoje; a seta volta para a página Relatórios, e os filtros e o "Limpar filtros" guardam isso (aberto pelas OS, a seta volta para as OS, como antes) | ✅ |
| Estrela ☆ | Marca o favorito; aparece na aba Favoritos e continua marcado depois de recarregar a página | ✅ |
| Estrela ★ (em Padrão ou em Favoritos) | Tira dos favoritos | ✅ |
| Salvar filtros (no relatório) | Pede o nome (vem o do relatório) e o período, e guarda; o aviso diz "Salvo em Relatórios › Personalizados" | ✅ |
| Salvar filtros com um nome que já existe | Pergunta e troca os filtros dele; quem não criou recebe "Já existe um relatório personalizado com esse nome." | ✅ |
| Aba Personalizados | Lista os da empresa, com o relatório, o período e quem criou; sem nenhum, explica como criar | ✅ |
| Nome do personalizado | Abre o relatório com os filtros salvos | ✅ |
| Editar (lápis) | Troca o nome | ✅ |
| Excluir (lixeira) | Pergunta e tira da lista | ✅ |
| Extrato › Relatórios ▾ › Relatórios financeiros | Abre a página | ✅ |
| Competência › Relatórios ▾ › Relatórios financeiros | Abre a página | ✅ |
| Contas a receber › Relatórios ▾ › Relatórios financeiros | Abre a página | ✅ |
| Contas a pagar › Relatórios ▾ › Relatórios financeiros | Abre a página | ✅ |
| Contas a pagar › Relatórios ▾ › Gráfico de despesas por categoria | Abre a Análise por categorias no período da lista, pelo previsto, nas despesas (só com o fluxo de caixa) | ✅ |
| Contas a pagar › Relatórios ▾ › Relação de contas a receber/pagar | Abre a Relação só com as contas a pagar, pelo vencimento, no mês da lista | ✅ |
| Contas a receber › Relatórios ▾ › Relação de contas a receber/pagar | Abre a Relação só com as contas a receber, pelo vencimento, no mês da lista | ✅ |
| Competência › Relatórios ▾ › Relação de contas a receber/pagar | Abre a Relação pela competência, no mês da tela, com os dois lados | ✅ |

Conferido com um script do Playwright contra o servidor local (a demonstração): cada link da página foi clicado, os
dois PDFs baixaram (começam com `%PDF`), a aba nova abriu a impressão e a estrela continuou marcada depois de
recarregar. Os quatro Relatórios ▾ levaram à página.

## Configurar DRE e Configurar visão de caixa

`/financeiro/relatorios/dre/configurar` e `/financeiro/relatorios/visao-de-caixa/configurar`, em tela cheia. À esquerda,
as linhas (criar, renomear, mover, excluir as próprias); à direita, as categorias e a linha de cada uma. Cada relatório
tem a sua configuração (`dre_configuracoes`, `prisma/sql/2027-07-06_dre_configuracoes.sql`, só aditivo). Enquanto a
empresa não salva a tela nova, vale o que já estava gravado antes.

## Agendador de relatórios

Como o do Conta Azul (prints da sessão, só de referência): o botão "Agendador de relatórios" no topo da página abre
`/financeiro/agendador`. Vazio, a tela convida ("Programe o envio automático de relatórios") com "Novo
agendamento". Cada agendamento tem os relatórios, a frequência e quem recebe.

- **Lista:** tabela com Nome, Relatórios, Recorrência, Próximo envio em, Último envio e Criado em, com ordem pelo
  título, pesquisa e Excluir em lote. O menu da linha tem Editar, Clonar, Pausar, Enviar agora, Histórico e Excluir.
- **Formulário:** tela cheia em `/financeiro/agendador/novo` (`?copiar=<id>` no Clonar) e `/financeiro/agendador/<id>`,
  com três blocos: Relatórios, Recorrência e Envio recorrente. Uma faixa mostra a recorrência por extenso e a data do
  próximo envio antes de ativar.
- **Relatórios que dá para agendar:** todos os que têm Exportar em PDF e planilha (`RELATORIOS_AGENDAVEIS`, em
  lib/relatorios/agendador) e os personalizados que a pessoa abre. Cada um sai com o mesmo montador do Exportar da tela
  dele (lib/relatorios/geradores). As telas de trabalho (Faturamento de contratos, Posição de estoque, Custo de pessoal,
  Manutenções de contratos e Cumprimento de prazos) saem pela tabela do Exportar delas e pedem a mesma permissão de
  exportar. No Custo de pessoal, o mês já fechado sai da foto do fechamento.
- **Período:** cada relatório tem tipo e período próprios, 17 opções (lib/relatorios/agendador-periodos), contados a
  partir do dia do envio. O relatório que só trabalha por mês ou por ano usa o mês ou o ano do fim do período, e a tela
  diz isso na linha. O de posição (Inadimplentes, por exemplo) sai sempre com o dia do envio.
- **Recorrência** (lib/relatorios/agendador-recorrencia): a cada N dias, semanas, meses ou anos; na semana, vários dias;
  no mês e no ano, dia 1 a 31 (no mês mais curto, o último) ou da primeira à última semana. O intervalo conta do
  primeiro envio.
- **Mensagem:** texto opcional no corpo do e-mail, antes da lista dos arquivos.
- **Agendamento de antes:** sem período gravado, segue levando o dia, a semana ou o mês anterior, pela frequência.
- **Formato:** PDF ou planilha (Excel). **Destinatários:** até 10 e-mails; cada um recebe o próprio e-mail, sem ver os
  outros. Anexos até 10 MB por e-mail; acima disso o envio não sai e o histórico diz quanto deu.
- **Quando sai:** a rotina diária `/api/cron/relatorios-agendados` às 6h51 de Brasília (vercel.json `51 9 * * *`, com
  o CRON_SECRET). A chave `<agendamento>:<dia>` não deixa o mesmo agendamento sair duas vezes no dia. "Enviar agora"
  manda na hora, com o período que a frequência leva, e não conta como o automático do dia.
- **Permissão:** só agenda o relatório que abre (a mesma regra da página, `podeAbrirRelatorio`). Só mexe no agendamento
  (editar, pausar, enviar, excluir) quem vê todos os relatórios dele. O automático gera com a permissão do responsável
  (quem salvou por último) como ela está no dia: o relatório que ele não vê mais fica de fora e o histórico diz qual;
  responsável inativo ou removido não manda nada ("salve de novo para ficar como responsável"). O perfil somente
  leitura (Contador) vê a lista e não grava.
- **Histórico:** os 10 últimos envios de cada agendamento, com o período, a situação (enviado, em parte, não enviado),
  quem pediu ou "automático", os arquivos, o tamanho, o que ficou de fora e o erro.
- **E-mail:** o modelo "Relatórios agendados" (`RELATORIO_AGENDADO`), editável em Configurações › E-mail como os outros.
  Sem o e-mail da empresa configurado, a tela avisa, "Enviar agora" recusa e o automático fica no histórico como não
  enviado.
- **Banco:** `prisma/sql/2027-06-30_agendador_relatorios.sql` (duas tabelas novas) e
  `prisma/sql/2027-07-07_agendador_periodo_recorrencia.sql` (colunas novas em `agendamentos_relatorio`), só aditivos.

### Igual e diferente do Conta Azul

| | Conta Azul | Frivo |
|---|---|---|
| Onde fica | Botão "Agendador de relatórios" no topo dos Relatórios | Igual |
| Tela vazia | Ilustração, "Programe o envio automático de relatórios" e "Novo agendamento" | Igual, com o ícone da casa no lugar da ilustração |
| O que se escolhe | Relatórios, recorrência, nome, destinatários e mensagem | Igual, mais o formato (PDF ou planilha) |
| Vários relatórios num agendamento | Sim, cada um com tipo de período e período | Igual |
| Período | 17 opções por relatório | Igual |
| Enviar agora | Não vimos nos prints | Tem, com pergunta antes |
| Pausar sem excluir | Não vimos nos prints | Tem |
| Histórico de envios | Não vimos nos prints | Tem, com o motivo do que ficou de fora |
| Permissão | Não aparece | A da tela de cada relatório, conferida de novo em cada envio |

### Prints do agendador (1440 e 390, demonstração do QA local)

| Tela | Antes | Depois |
|---|---|---|
| Relatórios, o botão no topo | `antes-relatorios-agendador-1440.png`, `-390.png` (sem o botão) | `depois-relatorios-agendador-1440.png`, `-390.png` |
| Agendador vazio | (não existia) | `depois-agendador-vazio-1440.png`, `-390.png` |
| Novo agendamento (o editor) | (não existia) | `depois-agendador-editor-1440.png`, `-390.png` |
| A lista com o histórico aberto | (não existia) | `depois-agendador-lista-1440.png`, `-390.png` |
| O contador (somente leitura): sem botões | (não existia) | `depois-agendador-contador-1440.png` |

Conferido no app de verdade (servidor local, base de QA): o botão leva à tela vazia; o editor salva (o banco guarda
mensal, dia 5, os três relatórios e os dois e-mails); "Enviar agora" gera os três PDFs do mês anterior e, como o
provedor de e-mail não é alcançável do ambiente local, o histórico registra "não enviado" com o motivo de cada
destinatário; Pausar, Ativar e Excluir gravam; o contador abre a tela sem nenhum botão e o POST dele volta 403. O
histórico do print da lista é de demonstração.

## Os relatórios prontos do montador (lote 3 das diferenças com o Conta Azul, 23/12)

- **O que é:** uma tela só, `/financeiro/relatorios/consulta?modelo=<id>`, com o Exportar em
  `/api/financeiro/relatorios/consulta`. Cada relatório é uma linha de `lib/relatorios/modelos.ts`: a fonte e a receita
  (linhas, colunas, totais, gráfico e ordem). Relatório novo desse tipo não precisa de tela.
- **As fontes** (`lib/relatorios/fontes.ts` e `fontes-server.ts`): vendas, itens vendidos, compras, itens comprados,
  lançamentos e caixa. Leem pelas mesmas funções dos relatórios que já existiam, e o total bate com o deles.
- **O motor** (`lib/relatorios/montador.ts`, puro): até três níveis, uma coluna por valor de um campo, filtros por
  pílula, ordem, total e gráfico. Tudo vai no endereço; a receita que não vale cai na do modelo.
- **Prontos:** receitas e despesas por vencimento, situação financeira por categoria, por centro de custo e por
  vendedor, relação de lançamentos no caixa, relação detalhada de serviços e de produtos, CMV, total de vendas por mês,
  situação por cliente e serviço, produtos por vendedor e compras por fornecedor.
- **Nos que já existiam:**
  - Análise de recebimentos e Análise de pagamentos são dois relatórios na lista, com categoria, centro de custo,
    pílulas e o período pela baixa, pelo vencimento ou pela competência.
  - Posição de contas: as mesmas pílulas e o valor bruto ou líquido (o líquido já sem a tarifa).
  - DRE por centro de custo com as pílulas da DRE; a Visão de caixa por centro de custo é a mesma tela com `regime=caixa`. Cada valor
    abre os lançamentos que o formam (`/api/financeiro/relatorios/dre-centro-custo/lancamentos`), como na DRE; a soma da
    lista é o valor.
  - Relação de vendas com a nota, a negociação e os valores; compras com valor unitário, bruto, desconto e frete.
  - Giro de estoque e Curva ABC são dois relatórios.
- **O que cada pessoa vê:** só os lados que ela pode abrir, sem a folha para quem não tem a permissão, e o custo de
  compra só para quem já o vê no Estoque ou no orçamento.
- **O agendamento gravado como `baixas`** segue enviando recebimentos e pagamentos no mesmo arquivo.

## O relatório personalizado com campos próprios (lote 4 das diferenças com o Conta Azul, 23/12)

- **Tipos** (`lib/relatorios/tipos-personalizado.ts`): vendas, itens vendidos, contas a pagar e a receber, movimentação
  do caixa, compras e itens comprados (modelos `livre-*`, que não aparecem na lista da página). A DRE e a Visão de caixa
  abrem o relatório delas, com Configurar DRE e Salvar filtros.
- **Edição** (`components/relatorios/editor-relatorio.tsx`): linhas em até três níveis, colunas arrastáveis, uma coluna
  por mês (ou outro campo), gráfico, linha de total e abrir cada registro. Cada mudança vai para o endereço, e a tabela
  muda na hora. Salvar grava o endereço em `relatorios_personalizados`: nenhum SQL.
- **Editar um relatório pronto** (`lib/relatorios/editar.ts`): os do montador e os que têm uma fonte igual (vendas, itens,
  compras, posição, relação e baixas) abrem com os campos parecidos e o mesmo período. O relatório pronto não muda.
- **A IA** (`lib/ia/sugestao-relatorio.ts`): recebe a descrição e a lista de campos, nunca os números. A resposta só
  entra com campo que existe e que a pessoa pode ver. Pede o módulo Frivo IA e conta no limite por hora.
- **Agendador e Exportar:** o personalizado sai com os mesmos campos, em PDF, Excel e CSV.
- **Exportar em menu nas telas de trabalho** (`lib/relatorios/operacionais-server.ts`): Faturamento de contratos,
  Posição de estoque, Custo de pessoal, Manutenções de contratos e Cumprimento de prazos.

## O que o Conta Azul tem e o Frivo não (para o Edione decidir)

Nada disto aparece na página. Para cada um, o que seria preciso:

| No Conta Azul | Por que não está | O que seria preciso |
|---|---|---|
| "Sentiu falta de algum relatório?" no fim de cada grupo | O botão Novo relatório personalizado já fica no topo da página | Nada (escolha de tela) |
| ~~Agendador de relatórios~~ | Feito: ver "Agendador de relatórios" abaixo | (já entrou) |
| Aba Antigos | Não há relatórios antigos no Frivo | Nada (não se aplica) |
| DRE Gerencial (a DRE com outro desenho de linhas) | A DRE do Frivo é uma só, com a estrutura do plano padrão | Decidir se faz falta |
| Fluxo de caixa: os gráficos e os "(beta)" | O Frivo tem o diário e o mensal, cada um com o seu gráfico | Nada a mais |
| ~~Análise de pagamentos, de recebimentos, por centros de custo; Gráficos de despesas, receitas e saldo por centro de custo~~ | Feito: ver "Os relatórios prontos do montador" acima | (já entrou) |
| ~~Posição de contas por cliente/fornecedor, Relação de lançamentos por categorias e centros de custo, Relação detalhada de recebimentos e pagamentos, Situação financeira por vendedores~~ | Feito: ver "Os relatórios prontos do montador" acima | (já entrou) |
| ~~Vendas: CMV, lucro bruto e margem, maiores clientes, impostos, relação de vendas, produtos vendidos, serviços prestados, por vendedor, Situação dos orçamentos~~ | Feito: ver "Os relatórios prontos do montador" acima | (já entrou) |
| ~~Compras (por categoria e produto, por mês, relação, produtos comprados)~~ | Feito: ver "Os relatórios prontos do montador" acima | (já entrou) |
| ~~Estoque: giro, curva ABC, histórico de movimentações~~ | Feito: ver "Os relatórios prontos do montador" acima | (já entrou) |

**O que o Frivo tem e o CA não** (decisão 2, 12/12): entram num grupo "Serviços", depois dos grupos do CA, com a
permissão de cada tela. Os dois já entraram: Contratos › Relatório de manutenções (`/contratos/relatorio`), como
"Manutenções de contratos", e OS › Cumprimento de prazos (`/ordens/cumprimento`, módulo Relatórios). Como o
Cumprimento fica em /ordens, ele só aparece para quem também entra nas OS (`entrar` no catálogo, a porta do
middleware). O `voltar=relatorios` é navegação, não filtro: nenhuma lista o guarda nos filtros lembrados, e o
"Limpar filtros" o mantém.

## Análise de inadimplentes (decisão 2)

- **O que entra:** as contas a receber vencidas em aberto, com a régua do card "Vencidos" do Contas a receber
  (`condStatusVisualReceber("VENCIDO")`): conta liberada (A receber ou Atrasada) com vencimento antes de hoje, no dia
  de Brasília. A excluída fica fora. O total bate com o card "Vencidos" em todo o período.
- **O valor:** é o saldo, o que falta receber. A recebida em parte entra só com o que falta. Previsão de contrato,
  perda, renegociada, cancelada e recebida não entram.
- **A tela:** o resumo (total vencido, clientes, contas e o atraso médio pesado pelo valor) e as quatro faixas de
  atraso (1 a 30, 31 a 60, 61 a 90 e mais de 90 dias), que filtram. Depois, a busca e a tabela por cliente: quem mais
  deve primeiro, com as contas, o maior atraso, a parte do total e o valor. O cliente abre as contas dele.
- **O endereço:** a faixa e a busca ficam nele (`?faixa=ate30&busca=…`), para quem volta de uma conta.
- **Onde:** a regra em `lib/financeiro/inadimplentes.ts`, a leitura em `inadimplentes-server.ts` e a tela em
  `components/financeiro/inadimplentes-view.tsx`.
- **Sem o print do relatório do CA:** a tela segue o padrão das outras análises do Frivo. Sem SQL.

## DRE (decisão 2)

- **Base:** a competência, com as mesmas linhas da Visão de competência (`competenciaDaEmpresa`), o ano inteiro.
- **Estrutura:** `lib/financeiro/dre.ts`. A seção vem do código do grupo da categoria:
  - 3.01 Receita bruta, 4.01 Deduções, 4.02 Custos e 4.03 a 4.09 Despesas operacionais;
  - 3.02 Receitas financeiras e 4.10 Despesas financeiras;
  - outros 3.x Outras receitas, 4.11 e outros 4.x Outras despesas;
  - 5.x Investimentos e financiamentos: aparecem no fim, mas fora do resultado. Vão junto, de 3.03, o empréstimo recebido
    (bancos, instituições e sócios), o AFAC e a integralização de capital: é dívida ou capital, não receita. A linha
    escolhida em Configurar DRE continua valendo.

  Categoria sem grupo (ou lançamento sem categoria) entra em Outras receitas ou Outras despesas, pelo lado. Os
  resultados ficam entre as seções: Receita líquida, Lucro bruto, Resultado operacional e Resultado líquido.
- **Colunas:** os doze meses e o total do ano. A Análise vertical põe AV% (sobre a receita bruta da coluna), e a
  horizontal põe AH% (sobre o mês anterior).
- **Filtros:** o ano e o centro de custo ("por centros de custo" do CA), com "Filtrar relatório", como no Mensal.
- **O que fica diferente:** o rateio entra pela categoria principal da conta, como na Visão de competência.

## Visão de caixa (decisão 2)

- **Base:** o realizado, as linhas do extrato do ano que mexem no saldo, sem transferência e sem saldo inicial (as
  mesmas do Fluxo de caixa realizado). A data é a do pagamento ou recebimento.
- **Tela:** a da DRE (`components/financeiro/dre-view.tsx` com `base="caixa"`): as mesmas seções, resultados,
  colunas, análises, filtros e o Exportar (`visao-de-caixa-<ano>.csv`).
- **Onde fica:** o grupo Visão de caixa do catálogo, depois do Fluxo de caixa, como no CA. Permissão: Financeiro ›
  Fluxo de caixa.
- **Conferência:** o total do ano de cada seção bate com o Fluxo de caixa mensal realizado das mesmas categorias.

## Diferenças aceitas

- Na Relação, a conta com rateio entra inteira no chip Categoria ou Centro de custo (com o valor todo), como no filtro
  das listas; o CA não mostrou se divide o valor pelo rateio.

- Os relatórios do Frivo abrem a tela (ou o PDF) já no mês de hoje; os filtros ficam na própria tela. O CA abre uma
  página de filtro antes de gerar.
- Os Relatórios ▾ do Contas a pagar e da Competência seguem os prints do CA de 11/12 (passagem, itens 10 e 13): no
  pagar, "Gráfico de despesas por categoria", "Relação de contas a receber/pagar" e "Relatórios financeiros"; na
  Competência, os dois últimos. A relação leva o nome do CA nos três menus (no receber também) e abre a tela da
  Relação (13/12). A Relação é mensal, como a do CA: a lista aberta num intervalo leva o mês em que ele começa.
- O "Gráfico de despesas por categoria" abre a Análise por categorias (que tem as barras por categoria), não uma
  tela só de gráfico.

## Prints (1366 e 390, demonstração)

| Tela | Antes | Depois |
|---|---|---|
| Extrato › Relatórios ▾ | `antes-extrato-relatorios-1366.png`, `-390.png` (só o Fluxo mensal) | `depois-extrato-relatorios-1366.png`, `-390.png` (os dois do CA) |
| Contas a receber › Relatórios ▾ (no celular, "Mais opções") | `antes-receber-relatorios-1366.png`, `-390.png` | `depois-receber-relatorios-1366.png`, `-390.png` |
| A página, grupos fechados | (não existia) | `depois-relatorios-1366.png`, `-390.png` |
| Fluxo de caixa e Análise financeira abertos, uma estrela | (não existia) | `depois-relatorios-abertos-1366.png`, `-390.png` |
| Aba Favoritos | (não existia) | `depois-relatorios-favoritos-1366.png`, `-390.png` |
| Contas a pagar › Relatórios ▾ (12/12, só 1366) | `antes-pagar-relatorios-1366.png` (a relação e a página) | `depois-pagar-relatorios-1366.png` (os três do CA) |
| Competência › Relatórios ▾ (12/12, só 1366) | `antes-competencia-relatorios-1366.png` (Fluxo mensal e a página) | `depois-competencia-relatorios-1366.png` (os dois do CA) |
| Competência › "Qual relação?" (12/12, só 1366) | `antes-competencia-relacao-1366.png` (não existia: o menu aberto) | `depois-competencia-relacao-1366.png` |
| A página com o grupo Visão de caixa aberto (só 1366) | `antes-relatorios-visao-caixa-1366.png` (o grupo não existia) | `depois-relatorios-visao-caixa-1366.png` |
| Visão de caixa, tudo aberto e com a análise horizontal (só 1366) | `antes-relatorio-visao-caixa-1366.png` (a tela não existia) | `depois-relatorio-visao-caixa-1366.png` |

Gerados com `node docs/financeiro/paridade-prints.mjs antes extrato-relatorios,receber-relatorios` (no master) e
`node docs/financeiro/paridade-prints.mjs depois extrato-relatorios,receber-relatorios,relatorios,relatorios-abertos,relatorios-favoritos`.
