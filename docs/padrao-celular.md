# Padrão do celular (telas do gestor)

Vale para toda tela do escritório em 390 px. O app do colaborador (`/tecnico`) segue `docs/padrao-visual-app-tecnico.md`.
Menu e tela cheia mudam abaixo de 1024 px (`max-lg:`). Lista vira cartão abaixo de 768 px (`max-md:`). O computador não muda.

| # | Assunto | Regra | Componente | Print certo |
|---|---|---|---|---|
| 1 | **Topo** | Título, dica e total numa linha. A pesquisa desce para a linha de baixo, na largura toda. Tela com volta tem a seta à esquerda | `components/listagem/cabecalho-lista.tsx`, `components/ui/page-header.tsx` | [ver](prints/padrao-celular/1-topo.png) |
| 2 | **Botão principal** | Um só, cheio, à direita: Novo ou Nova. O resto fica nos três pontos. Exportar e Importar nunca ficam soltos | `BotaoNovo` e `MaisAcoes`, em `components/listagem/cabecalho-lista.tsx` | [ver](prints/padrao-celular/2-botao-principal.png) |
| 3 | **Filtros** | Período e pesquisa à vista. Os outros em Filtros ou Mais filtros, com a contagem dos ligados. O filtro ligado aparece com um × | `components/listagem/barra-filtros.tsx`, `components/listagem/gaveta-filtros.tsx` | [ver](prints/padrao-celular/3-filtros.png) |
| 4 | **Quadros** | Até quatro: dois por linha. Os que filtram a lista: uma faixa que rola para o lado; só com a contagem, todos à vista, até quatro numa linha ou três por linha. O valor nunca quebra nem corta, a letra diminui | `components/listagem/periodo-cards.tsx`, `components/listagem/faixa-resumo.tsx`, `components/ui/valor-que-cabe.tsx` | [ver](prints/padrao-celular/4-quadros.png) |
| 5 | **Lista em cartão** | Nome e valor em cima, data e situação embaixo, em texto. Selecionar a página à esquerda e Ordenar à direita. O toque abre o registro. Relatório com muitas colunas fica em tabela, com a primeira coluna presa e Tela cheia | `components/listagem/tabela-pro.tsx`, `components/listagem/barra-cartoes.tsx`, `components/relatorios/quadro-relatorio.tsx` | [ver](prints/padrao-celular/5-lista.png) |
| 6 | **Ações da linha** | Três pontos à direita do cartão, 44 × 44 px, na ordem do computador. A ação do dia fica também à vista, embaixo do cartão, só onde se usa: Receber e Cobrar na conta vencida. Item sem permissão não aparece. Item que a situação impede fica cinza, com o motivo no ⓘ | `components/ui/menu-acoes.tsx`, `components/ui/acoes-linha.tsx` | [ver](prints/padrao-celular/6-acoes.png) |
| 7 | **Janela de baixo** | Ações com o nome do registro e perguntas curtas sobem do pé da tela, com título e ×. Fecha no fundo, no × e no voltar do aparelho. O menu dos três pontos e o Ordenar abrem ao lado do botão. Criar e editar usam a tela toda | `components/ui/acoes-linha.tsx`, `components/ui/modal.tsx` (`folha`), `components/ui/tela-cheia.tsx` | [ver](prints/padrao-celular/7-janela.png) |
| 8 | **Rodapé com total** | Lista: total do período no fim, e só do que está marcado quando há seleção. Formulário: rodapé preso, com Voltar à esquerda e Salvar à direita, acima da barra do iPhone | `components/listagem/painel-totais.tsx`, `components/financeiro/lancamento/form-lancamento.tsx` | [ver](prints/padrao-celular/8-rodape.png) |
| 9 | **Teclado aberto** | O campo tocado e o Salvar continuam à vista. A janela e a tela ocupam só o espaço acima do teclado (`data-teclado`). A pesquisa com a lista aberta sobe para o topo. `inputMode="decimal"` em valor, `numeric` em documento, `tel` e `email` nos seus campos. Abrir uma janela ou uma lista de até seis itens não abre o teclado | `components/ui/altura-do-teclado.ts`, `components/ui/campo-a-vista.ts`, `components/ui/input-dinheiro.tsx`, `components/ui/phone-input.tsx` | [ver](prints/padrao-celular/9-teclado.png) |
| 10 | **Foto** | Câmera e galeria no mesmo lugar. A foto vai reduzida (1600 px para ler documento, 1280 px para guardar), porque a hospedagem recusa envio acima de 4,5 MB. Nunca `fetch` de data URL: a segurança do site recusa e a original sobe calada | `lib/imagem-cliente.ts` (`reduzirImagem`, `dataUrlParaArquivo`), `components/ui/slot-foto.tsx` | [ver](prints/padrao-celular/10-foto.png) |

**Em todas**

- A página nunca rola para o lado. Só rolam, dentro delas, a tabela, a faixa de quadros e as abas.
- Todo toque tem 44 × 44 px. Botão, campo, aba, item de menu e chip do escritório já saem assim abaixo de 1024 px
  (`app/globals.css`, casca `data-escritorio`). Ícone solto dentro de texto: classe `alvo-44` (`ALVO_INVISIVEL`), que aumenta
  a área sem mudar o desenho. Não usar em elemento `absolute` nem dentro de caixa que corta. O resto está em
  `lib/listas/alvo-toque.ts`. Nada depende de passar o mouse.
- Relatório: no topo, a volta, o título e os três pontos. Os três pontos mostram Salvar filtros, Exportar e os outros. Tabela
  de meses abre no mês de hoje (`components/relatorios/cabecalho-relatorio.tsx`, `components/financeiro/dre-view.tsx`).
- Conversa ocupa o espaço entre o topo e a barra de baixo: marcar o cartão com `data-cartao-conversa`, sem altura fixa.
- Nada embaixo do relógio nem da barra de início: somar `--area-segura-topo` e `--area-segura-baixo`, e não `env()` direto em peça nova.
- O voltar do aparelho fecha só a camada de cima. Com algo digitado, pergunta antes (`components/ui/camadas.ts`).
- Arquivo baixa por link com `download` (`lib/baixar-cliente.ts`). `window.location` é cancelado quando o menu fecha.
- Primeira coluna presa: até 160 px, texto à esquerda, duas linhas no máximo, recuo de 16 px por nível.
- Cartões fora da `TabelaPro`: pôr `<LugarBarraCartoes tela="…" />` acima deles, com o mesmo nome de `tela`.

**Antes do PR:** prints em 390 e 1440 (e 360, se houver tabela ou rodapé preso), só com a base de demonstração. Conferir
largura, texto cortado, último campo acima do rodapé e voltar do aparelho.
