# Largura máxima do conteúdo (16/12)

Pedido do Edione. Em monitor grande, todas as telas esticavam até a borda: formulários com campos enormes, o Painel,
as listas. Ele mediu os dois sistemas de referência:

- **Conta Azul:** o conteúdo fica num container (`ds-container`) de no máximo 1606px.
- **Field:** as listas usam a largura disponível; painéis e formulários têm largura própria.

## A regra

A largura é decidida num lugar só, pelo módulo da rota, e não tela por tela:

- regra: `lib/layout/largura-conteudo.ts`;
- aplicação: `components/layout/largura-conteudo.tsx`, no `<main>` de `app/(dashboard)/layout.tsx`;
- CSS: `app/globals.css`, seletores `[data-largura-conteudo]`.

| Módulo | O quê | Largura máxima |
|---|---|---|
| Financeiro | tudo (listas, formulários, relatórios, painel) | 1606px, centralizado |
| Operacional | listas e tabelas | a largura toda |
| Operacional | formulários (novo, editar), detalhes de um registro, Painel, perfil, configurações | 1440px, centralizado |

- **Fica de ponta a ponta:** o menu lateral, o cabeçalho e a barra do topo, que ficam fora do container.
- **Ficha da OS:** é a página do detalhe aberta num painel fixo da tela toda (`components/os/ficha/painel-os.tsx`). No
  desktop ela também fica com 1440px, centralizada.
- **Não mudam (largura própria):** as gavetas (o detalhe do lançamento do Financeiro), os painéis laterais (o orçamento
  e o cadastro abertos por cima da lista) e os modais.
- **A lista por baixo de um painel:** segue na largura toda, tanto com o registro aberto pela lista quanto por um link.
  O conteúdo usa os segmentos da página aberta (`useSelectedLayoutSegments`), e não o endereço. O CSS cobre o link
  direto (`:has([data-lista-sob-...])`) e a página que entra no lugar da lista (`[data-pagina-fixa-lista]`).
- **App do técnico, portal, impressão e telas públicas:** ficam como estão, porque não passam por este layout. Na
  impressão, o limite sai.

Sub-rota nova no Operacional: se for lista, ela entra em `SUBROTAS_LISTA`; se for formulário ou configuração sem
`novo`/`editar` no nome, em `SUBROTAS_LIMITADAS`. O teste `tests/unit/largura-conteudo.test.ts` falha enquanto uma
sub-rota fixa do app não estiver em uma das duas listas.

## Conferência (build de produção, base de demonstração)

Largura do conteúdo medida no navegador, em px:

| Tela | 1366 | 1920 | 2560 |
|---|---|---|---|
| Novo orçamento | 1254 (sem mudança) | 1440 | 1440 |
| Painel | 1254 (sem mudança) | 1440 | 1440 |
| Configurações › Usuários | 1254 (sem mudança) | 1440 | 1440 |
| Contas a receber | 1254 (sem mudança) | 1606 | 1606 |
| Nova receita | 1254 (sem mudança) | 1606 | 1606 |
| Lista de OS | 1254 (toda) | 1808 (toda) | 2448 (toda) |
| Ficha da OS (pela lista e por link) | 1318 (sem mudança) | 1440 | 1440 |

Em todas: cabeçalho na largura toda, sem rolagem lateral e sem erro na página. Os prints estão em `prints/`, com o
nome `<tela>-<largura>.png`.
