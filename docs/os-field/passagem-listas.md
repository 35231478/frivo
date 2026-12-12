# Listas do Operacional no padrão do Field: passagem

Pedido do Edione em 12/12/2026: padronizar o alto de todas as listas do Operacional no estilo do Field Control (tela
limpa), começando por Equipamentos. Os prints do Field que ele mandou são só referência: não entram no repositório nem
em PR. Exceções: o Calendário (Agenda) fica como está; o Financeiro não entra (segue o Conta Azul).

## O padrão (vale para todas as listas)

1. **Uma linha de cabeçalho**: título e total à esquerda, a busca compacta na mesma linha; à direita o botão
   Filtros, o Mais ações (menu: Importar planilha, Exportar para o Excel, QR Codes e afins) e o primário Novo X
   (botão dividido quando há outro jeito de criar). Sem botão Atualizar: a lista se relê sozinha.
2. **Filtros atrás do botão Filtros** (a gaveta da casa). Os aplicados viram etiquetas removíveis com X, numa linha
   que só existe quando há filtro, com "Limpar filtros". Sem duplicidade (o status padrão não é filtro; um campo só
   de cliente). A unidade só aparece depois do cliente.
3. **Contadores de situação compactos** na barra da tabela: só os maiores que zero; o principal (Ativos) sempre.
4. **Colunas e a troca lista/cartões** na barra da própria tabela (não no alto da tela: sem `slotColunas`).
5. A lista começa logo abaixo do cabeçalho.

Nada some, só muda de lugar; os filtros continuam com os mesmos parâmetros na URL. Sem emoji, sem texto explicativo na
tela. Gestão é só desktop: prints em 1366; no celular basta não quebrar (sem rolagem lateral).

## Os componentes (PR 1)

| Arquivo | O que tem |
|---|---|
| `components/listagem/cabecalho-lista.tsx` | `CabecalhoLista` (`ajuda`: o ⓘ ao lado do título, PR 4), `BotaoNovo` (dividido, `opcoes`), `MaisAcoes` (`AcaoLista[]`), `useAtualizarSozinha` (60 s com a aba à vista e ao voltar para a aba) |
| `components/listagem/filtros-lista.tsx` | `BotaoFiltros` (GavetaFiltros com o rótulo "Filtros"), `FiltrosAplicados` (etiquetas pelas `FiltroDef`; `etiqueta()` dá o texto), `ContadoresLista`, `BarraDaLista` (a faixa de cima nos cartões e no celular) |
| `components/listagem/tabela-pro.tsx` | `barraDireita` (a troca lista/cartões antes do Colunas) |
| `components/importacao/importar-planilha.tsx` | `GavetaImportacao` (a gaveta sem o botão, para abrir pelo Mais ações) |
| `components/ui/menu-acoes.tsx` | `ItemMenu` com `download` e `dados` |

Exemplo completo: `app/(dashboard)/equipamentos/equipamentos-lista-client.tsx` (`filtrosEquipamentos` monta as
`FiltroDef` com `etiqueta`). Teste dos componentes: `tests/unit/cabecalho-lista-ui.test.ts`.

**Lista montada no servidor** (Clientes, Orçamentos, Contratos, PMOC, Obras…): `MaisAcoes` e `BotaoNovo` com
`onClick` ou ícones não passam do servidor para o cliente. Faça um componente cliente pequeno do alto da tela (como o
`TopoListaClientes` de hoje) que monta o `CabecalhoLista` com `BuscaUrl` e as ações.

## PRs

Um por vez, sempre da master para a master, sem empilhar. Commits com o prefixo "Frivo - ".
Desde o PR 4 (pedido do Edione): a próxima lista pode ser preparada em outra branch saindo da master sem esperar o
merge, e o PR dela sai direto da master quando não toca os mesmos arquivos do PR aberto. Para isso, mexer nos
componentes compartilhados (`components/listagem/*`) num PR só por vez, e atualizar esta passagem só no fim.

| # | Lista | Situação |
|---|---|---|
| 1 | Componentes + Equipamentos | Na master (#813) |
| 2 | Clientes | Na master (#814) |
| 3 | Colaboradores | Na master (#815) |
| 4 | Ordens de serviço | Na master (#816) |
| 5 | Atividades | Aberto (#819, branch `claude/listas-atividades`) |
| 6 | Orçamentos | Aberto (#820, branch `claude/listas-orcamentos`, saiu da master) |
| 7 | Contratos (e Reajustes) | Falta |
| 8 | Estoque: Saldos e extrato, Notas de compra, A separar, A devolver, Contagens; Pedidos de compra | Falta |
| 9 | Veículos | Na master (#817) |
| 10 | Equipamentos › Conferir cadastro, QR Codes, PMOC, ARTs | Falta |
| 11 | Obras, Ocorrências, Cumprimento de prazos, Conferir materiais | Obras na master (#818); o resto falta |
| 12 | Comercial: Leads do site, Documentos da empresa, Licitações | Falta |
| 13 | Equipes: Admissões, Documentação da equipe, Perfis de acesso | Falta |

Fora: Agenda (Calendário), Conversas, Mapa, Desempenho e Pendências (não são listas com esse alto), o Financeiro.
Ordem sugerida: as listas de uso diário primeiro (2 a 7), depois o resto.

## Levantamento no código (12/12)

| Lista | Arquivo do alto | O que tem hoje |
|---|---|---|
| Clientes | `components/clientes/topo-lista-clientes.tsx` | Importar, Exportar Excel, Mapa, Colunas no alto (`slotColunas`), Filtrar (gaveta), Atualizar, Novo cliente. Mapa vai para o Mais ações |
| Colaboradores | `app/(dashboard)/colaboradores/colaboradores-lista-client.tsx` | Chips de resumo, busca em linha própria, Importar, Exportar (só quem gerencia a equipe), Atualizar, troca lista/cartões. Feito no PR 3: Importar, Exportar e Equipes (a gaveta) no Mais ações; Status, Função, Cargo, Equipe e Situação (os atalhos dos contadores) no painel; `?inativos=1` antigo vira a etiqueta Status: Todos |
| Ordens de serviço | `components/ordens/ordens-lista-client.tsx` | Busca, `BarraFiltros` e gaveta, Colunas no alto, Atualizar. Feito no PR 4: o período e os filtros rápidos (Aguardando pedido, Sem agendamento, as filas das Pendências) na faixa da tabela, como contadores; ligados, viram etiqueta. Exportar no Mais ações |
| Atividades | `components/atividades/atividades-lista-client.tsx` | Gaveta de filtros, Colunas no alto. Feito no PR 5: a busca do cabeçalho é o número da OS (o antigo filtro Identificador, mesmo `numero`); Ver hoje na faixa da tabela (vira etiqueta); Exportar e Otimizador de rotas no Mais ações (`OtimizadorRotas` agora é só a gaveta, aberta pelo menu) |
| Orçamentos | `components/orcamento/topo-lista-orcamentos.tsx` e `app/(dashboard)/orcamentos/page.tsx` | Período em cartões, painel de totais, chips de filtro (Situações, Moeda, Cliente, Criado por, Marcadores, Contratante), Colunas no alto. Feito no #820: os seis chips viram listas de marcar no painel Filtros; os cartões do funil viram contadores com R$ na faixa da tabela (`FaixaOrcamentos`, com o período); Vistorias e orçamentos desce para baixo da lista; `Contador` ganhou `dica` (title) |
| Contratos | `components/contratos/contratos-lista-client.tsx` (278 linhas) e `app/(dashboard)/contratos/page.tsx` | Levantado (não começado): título com ⓘ (AJUDA), Relatório (link `/contratos/relatorio`) e Novo contrato (`data-novo-contrato`, só com contratos › criar); 5 cartões de resumo (Contratos ativos, Valor mensal total, Valor anual total, Vencendo em N dias, Vencidos); faixa de filtros com busca (sugestões), Status (select, com VENCENDO/VENCIDO), Frequência, "Mais filtros" (vigência início de/até, valor mensal de/até com espera de 600 ms, Cliente) e `FiltroCanceladosUrl`; linha "N contratos" + "Limpar filtros"; a barra da TabelaPro já mostra filtrados, R$/mês e R$/ano. Plano: cabeçalho padrão (Relatório e Reajustes a aplicar no Mais ações), todos os filtros no painel com etiquetas, Ativos/Vencendo/Vencidos como contadores (Ativos principal; Vencendo e Vencidos ligam `status=VENCENDO`/`VENCIDO`), os totais R$/mês e R$/ano continuam na barra da tabela. Testes que leem a tela: padronizacao-leva6a(-ui), decisoes-contratos(-ui/-pg), visualizar-editar-ui, despoluicao-onda2, contrato-renovacao-pg |
| Estoque | `components/estoque/estoque-barra.tsx` e as páginas de `app/(dashboard)/estoque/` | `BarraFiltros` com `BuscaUrl` |
| Veículos | `app/(dashboard)/veiculos/veiculos-lista-client.tsx` | O mesmo desenho antigo de Equipamentos (chips, busca em linha própria, Importar, troca de visão) |
| QR Codes | `app/(dashboard)/qrcodes/qrcodes-client.tsx` | Busca filtrada no navegador |
| PMOC, Obras, Pedidos de compra, Leads | as `page.tsx` de cada uma | `BuscaUrl` montada no servidor |

Os testes que olham o alto de cada lista estão em `tests/unit` (procure o nome do arquivo do alto, `data-atualizar-lista`,
`data-novo-*`, `ChipResumo`). Atualize junto com a lista.

## Prints

`prints/listas-clientes-*` (PR 2), `prints/listas-colaboradores-*` (PR 3), `prints/listas-ordens-*` (PR 4), `prints/listas-veiculos-*` (#817), `prints/listas-obras-*` (#818), `prints/listas-atividades-*` (#819), `prints/listas-orcamentos-*` (#820). `prints/listas-equipamentos-antes-*` (a master antes do PR 1) e `prints/listas-equipamentos-depois-*`: o alto, o Mais
ações, o Novo aberto, o painel Filtros e a lista com três filtros em etiquetas. Tudo em 1366, dados fictícios.

## Para rodar e tirar os prints

Postgres local `frivo_qa`, `npx prisma db push`, seed `npx vite-node --config vitest.config.ts scripts/vendas/seed-demo.ts`
(login marina@polarclima.exemplo / demo-prints-polar), `next dev -p 3100` com `AUTH_SECRET`, `AUTH_TRUST_HOST=true` e
`NEXTAUTH_URL=http://localhost:3100`. No Playwright, espere uns segundos depois do "load".
