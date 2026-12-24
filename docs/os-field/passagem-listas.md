# Listas do Operacional no padrão do Field: passagem

Pedido do Edione em 12/12/2026: padronizar o alto de todas as listas do Operacional no estilo do Field Control (tela
limpa), começando por Equipamentos. Os prints do Field que ele mandou são só referência: não entram no repositório nem
em PR. Exceções: o Calendário (Agenda) fica como está; o Financeiro não entra (segue o Conta Azul).

## O padrão (vale para todas as listas)

1. **Uma linha de cabeçalho**: título e total à esquerda, a busca compacta na mesma linha; à direita o botão
   Filtrar, o Mais ações (menu: Importar planilha, Exportar para o Excel, QR Codes e afins) e o primário Novo X
   (botão dividido quando há outro jeito de criar). Sem botão Atualizar: a lista se relê sozinha.
2. **Filtros atrás do botão Filtrar** (a gaveta do Field: busca, estrela e Salvos). Vale para o operacional; Financeiro,
   Vendas, Compras e os cadastros do Conta Azul usam Mais filtros e o painel em linha. Os aplicados viram etiquetas removíveis com X, numa linha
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
| 5 | Atividades | Na master (#819) |
| 6 | Orçamentos | Na master (#820) |
| 7 | Contratos (e Reajustes) | Na master (#821) |
| 8a | Estoque: Saldos | Na master (#822) |
| 8b | Estoque: Notas de compra | Na master (#823) |
| 8c | Estoque: A separar e A devolver | Na master (#824) |
| 8d | Estoque: Contagens | Na master (#825) |
| 8e | Pedidos de compra | Na master (#826). O extrato do produto (`/estoque/[produtoId]`) fica: é página do produto, não lista com esse alto |
| 9 | Veículos | Na master (#817) |
| 10 | Equipamentos › Conferir cadastro, QR Codes, PMOC, ARTs | Na master: Conferir cadastro (#827), QR Codes (#828), PMOC (#829), ARTs (#830) |
| 11 | Obras, Ocorrências, Cumprimento de prazos, Conferir materiais | Na master: Obras (#818), Ocorrências (#831), Etapas com prazo (#832, `/ordens/etapas`, para onde `/prazos` redireciona), Cumprimento de prazos (#833, `/ordens/cumprimento`, o do menu), Conferir materiais (#834) |
| 12 | Comercial: Leads do site, Documentos da empresa, Licitações | Na master: Leads do site (#835), Documentos da empresa (#836), Licitações (#837) |
| 13 | Equipes: Admissões, Documentação da equipe, Perfis de acesso | Na master: Documentação da equipe (#838), Perfis de acesso (#839), Admissões (#840). Com eles a tabela fechou |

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
| Contratos | `components/contratos/contratos-lista-client.tsx` e `components/contratos/reajustes-view.tsx` | Feito no #821: Relatório de manutenções e Reajustes a aplicar (só quem edita contrato) no Mais ações; Status, Frequência, Cliente, Início da vigência, Valor da cobrança e Cancelados no painel (`filtrosContratos`); os 5 cartões viram contadores na faixa: Ativos sempre (R$/mês no rótulo, R$/ano no title; liga o status novo `ATIVOS` = Ativo e Em renovação, em `whereContratos`), Vencendo e Vencidos; as somas filtradas seguem na faixa (`data-somas-filtradas`). Reajustes: os 3 cartões viram contadores que filtram no navegador (etiqueta "Situação: …"), Ver contratos no Mais ações |
| Estoque › Saldos | `components/estoque/estoque-barra.tsx` (`TopoListaEstoque`, `ContadoresEstoque`) e `app/(dashboard)/estoque/page.tsx` | Feito no #822: Situação, Uso e Inativos no painel; Importar planilha no Mais ações (Notas de compra também, para quem não lança); o primário Importar NF de compra só para quem lança; o aviso amarelo vira contadores (Saldo negativo, Sem estoque, Abaixo do mínimo) que ligam `situacao`. `avisosEstoque` (lib/estoque/regras) ficou só com o teste dela |
| Estoque › Notas de compra | `components/compras/topo-lista-notas.tsx` (`TopoListaNotas`), `app/(dashboard)/estoque/notas/page.tsx` e `NotasLista` | Feito: cabeçalho padrão com busca; Situação e Data do período (emissão ou entrada) no painel, com etiquetas; o atalho `?semObra=1` vira etiqueta (`extras`, tira só ele); o primário Importar XML (`data-importar-xml`, só quem gerencia o estoque) abre a gaveta com o mesmo `ImportarNota` (`data-gaveta-importar-xml`; vindo de Contas a pagar, a frase de que vira conta a pagar fica na gaveta). O período vai para a faixa da tabela (e numa faixa própria no celular). Voltar ficou |
| Estoque › A separar / A devolver | `app/(dashboard)/estoque/separacao/page.tsx`, `.../devolucao/page.tsx` | Levantado: Voltar, título, total (`data-total-fila`) e Dica soltos; filas sem busca nem filtro (lista inteira, TabelaPro com cartões). Plano: só `CabecalhoLista` (título, ajuda, total), sem Filtros nem Mais ações; testes em `padronizacao-leva7a` (as filas) |
| Estoque › Contagens | `app/(dashboard)/estoque/contagens/page.tsx` | Levantado: Voltar (`voltar`), título e `NovaContagem` (gestor). Plano: `CabecalhoLista` com `NovaContagem` no lugar do Novo (ela já é botão + gaveta) |
| Pedidos de compra | `app/(dashboard)/compras/pedidos/page.tsx` | Levantado: título com ⓘ, Novo pedido avulso (`data-novo-avulso`), busca e três `FiltroSelectUrl` (status, origem, comprador) na linha. Plano: o mesmo do Estoque (componente cliente do alto em `components/compras/`, filtros no painel com etiquetas) |
| Veículos | `app/(dashboard)/veiculos/veiculos-lista-client.tsx` | O mesmo desenho antigo de Equipamentos (chips, busca em linha própria, Importar, troca de visão) |
| QR Codes | `app/(dashboard)/qrcodes/qrcodes-client.tsx` | Busca filtrada no navegador |
| PMOC, Obras, Pedidos de compra, Leads | as `page.tsx` de cada uma | `BuscaUrl` montada no servidor |

Os testes que olham o alto de cada lista estão em `tests/unit` (procure o nome do arquivo do alto, `data-atualizar-lista`,
`data-novo-*`, `ChipResumo`). Atualize junto com a lista.

## Prints

`prints/listas-clientes-*` (PR 2), `prints/listas-colaboradores-*` (PR 3), `prints/listas-ordens-*` (PR 4), `prints/listas-veiculos-*` (#817), `prints/listas-obras-*` (#818), `prints/listas-atividades-*` (#819), `prints/listas-orcamentos-*` (#820), `prints/listas-contratos-*` e `prints/listas-reajustes-*` (#821), `prints/listas-estoque-*` (#822), `prints/listas-notas-*` (Notas de compra; o demo não tem notas: para os prints entram 9 notas e 3 fornecedores direto no `frivo_qa`). `prints/listas-equipamentos-antes-*` (a master antes do PR 1) e `prints/listas-equipamentos-depois-*`: o alto, o Mais
ações, o Novo aberto, o painel Filtros e a lista com três filtros em etiquetas. Tudo em 1366, dados fictícios.

## Para rodar e tirar os prints

Postgres local `frivo_qa`, `npx prisma db push`, seed `npx vite-node --config vitest.config.ts scripts/vendas/seed-demo.ts`
(login marina@polarclima.exemplo / demo-prints-polar), `next dev -p 3100` com `AUTH_SECRET`, `AUTH_TRUST_HOST=true` e
`NEXTAUTH_URL=http://localhost:3100`. No Playwright, espere uns segundos depois do "load".

Notas da sessão do #821/#822:
- A suíte inteira leva horas em 4 núcleos (o CI a divide em 6 shards). Rode os arquivos que tocam a tela
  (`grep -rlE "<arquivo do alto>|cabecalho-lista|filtros-lista" tests/unit`) com `PG_TESTE_URL` e deixe o resto para o CI.
- Postgres local: `service postgresql start`; se os testes `-pg` derem "out of shared memory", suba
  `max_locks_per_transaction` (`ALTER SYSTEM SET max_locks_per_transaction = 1024` e reinicie).
- Duas listas em paralelo: `git worktree add` saindo da master, com `node_modules` em link simbólico. Para o print
  "depois", copie os arquivos da outra branch para o checkout onde roda o `next dev` (`git checkout <branch> -- <arquivos>`)
  e devolva com `git checkout HEAD -- <arquivos>`.
- No Playwright: os contadores existem duas vezes (faixa do celular e faixa da tabela), use `:visible`; o checkbox de
  filtro é controlado pela URL (clique em vez de `check`); digite na busca (`keyboard.type`), o `fill` às vezes não dispara.
- O seed não tem reajuste nem alerta de estoque: para os prints, no `frivo_qa` liguei `reajuste_ativo` com
  `PERCENTUAL_FIXO` 5% em CT-38 a CT-42 e mexi no `estoque_minimo`/`saldo` de três produtos.

### Notas da rodada de 12-13/12 (#823 a #837)

- Cada PR saiu da master e só o #823 mexe nesta passagem (para não dar conflito); quando ele entrar, o próximo PR marca na tabela o que já estiver na master.
- O demo (`frivo_qa`) não tem notas de compra, pedidos de compra, alterações em campo nem ARTs: para os prints entraram dados no banco local (notas e fornecedores por SQL; pedidos e ARTs pela API logada, a ART é `multipart/form-data`; alterações em campo por SQL). Nada disso vai para o repositório.
- `/equipamentos/conferir` e as outras páginas fixas de /equipamentos, quando se navega dentro delas, renderizam na camada (`@camada/(.)[id]` → `PaginaFixaNoLugarDaLista`) e a cópia antiga fica escondida (`display: none`): nos testes de clique use `:visible`.
- O ratchet de despoluição (`tests/unit/despoluicao-ratchet.test.ts`) recusa "você" em texto novo, inclusive no ⓘ: rode-o antes de abrir o PR.
- No `next dev` os cliques encadeados podem se perder se a rota ainda está compilando (primeiro acesso a uma API, por exemplo): espere 4 a 5 s entre os passos antes de concluir que algo quebrou.
- O `next dev` em segundo plano tem limite de tempo; suba com `timeout` longo. Ao trocar de branch com ele no ar, um arquivo que só existe na outra branch derruba a rota (500 "Module not found"): reinicie o servidor.
- Elemento criado na página (servidor) e passado como prop para o `CabecalhoLista` de um componente cliente pode gerar o aviso de `key` do React no dev (Cumprimento de prazos): passe o texto do ⓘ como string e monte o `Dica` no cliente.
- `/ordens` também tem a camada (`@camada`): a página antiga fica escondida depois de navegar; use `:visible` nos cliques. O "Voltar" para `/ordens` demora a compilar no dev.
- Leads do site, Documentos da empresa e Licitações nascem desligados (módulos `leadsSite`, `documentosEmpresa` e `licitacoes`): para os prints liguei em `empresa_modulos` no `frivo_qa` e criei leads (cópias de orçamentos com nome "Lead do site — …"), documentos e licitações por SQL.
- Filtro com Select que já existe na página (servidor) pode entrar no painel passando o campo pronto como `ReactNode` (`campoStatus`), como em Etapas com prazo; assim os testes de fonte da página continuam achando o `FiltroSelectUrl`.

### Notas de Equipes (#838 a #840)

- Perfis de acesso usa o `CadastroPadrao`: a prop `titulo` (opcional) troca a barra pelo cabeçalho padrão (Tipo no
  painel, Atualizar no Mais ações, abas logo abaixo). Sem `titulo` (gaveta de Configurações e os demais cadastros)
  nada muda; o próximo cadastro em página inteira só precisa passar o título.
- `NovaAdmissao` ganhou `naLista` (vira o `BotaoNovo`), como a `NovaContagem`.
- `despoluicao-onda7`: o piso deixou de contar só o chip de ícone neutro (que some a cada lista padronizada) e conta as
  telas com chip neutro ou `CabecalhoLista` (50 na rodada, piso 45; ao menos 20 no padrão novo). A regra de nenhum
  chip colorido segue igual.
- O `tsc` precisa de `NODE_OPTIONS=--max-old-space-size=9000` com um `next dev` no ar; não rode `tsc` e a suíte
  inteira juntos (a máquina mata um deles).
