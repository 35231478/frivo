# Padrão do celular (telas do gestor)

Vale para toda tela do escritório no celular. O app do colaborador (`/tecnico`) tem o próprio padrão
(`docs/padrao-visual-app-tecnico.md`). Textos seguem `docs/vocabulario.md`.

**Quando vale.** Menu, barra de baixo e tela cheia mudam abaixo de `lg` (1024 px). Lista vira cartão abaixo de `md`
(768 px). O computador não muda: toda classe nova leva `max-lg:`, `max-md:` ou `max-sm:`.

| Assunto | Regra | Peça pronta |
|---|---|---|
| Lista ou tabela | Cadastro, conta, nota e OS: **cartão**. Relatório com vários meses ou várias colunas de valor: **uma tabela só**, que rola dentro do quadro, com cabeçalho e primeira coluna presos | `TabelaPro` (`cartoes`); `useQuadroRelatorio` |
| Cartão | Nome e valor na primeira linha; data e situação na segunda. A situação aparece em texto, nunca só na cor. O toque no cartão abre o registro | `cartoes` da `TabelaPro` |
| Primeira coluna presa | Até 160 px. Texto à esquerda, no máximo duas linhas, recuo de 16 px por nível | `max-sm:line-clamp-2` |
| Texto e valor | Nome quebra a linha e não é cortado. Valor nunca quebra nem corta: a letra diminui | `ValorQueCabe` |
| Largura | A página nunca rola para o lado. Só rolam a tabela, a faixa de totais e as abas, dentro delas | |
| Ordenar | Botão **Ordenar** acima dos cartões, à direita, com as mesmas colunas do computador. Tocar na escolhida inverte a ordem | `TabelaPro` (`ordenacao`) |
| Selecionar a página | Caixa **Selecionar a página** acima dos cartões, à esquerda. Com itens marcados, a barra da seleção fica acima da barra de baixo | `TabelaPro` (coluna `sel`) |
| Topo da tela | À vista, só o botão principal (Nova, Novo). O resto vai no menu de três pontos **Mais opções** | `MenuAcoes`, `ItemMenu` |
| Menu do cartão | Três pontos à direita do cartão, na mesma ordem do computador. Excluir por último, em vermelho. Item sem permissão não aparece | `MenuAcoes` |
| Baixar arquivo | Dentro do menu, sempre por link com `download`. `window.location` não funciona: fechar o menu cancela o arquivo | `baixarPeloLink` |
| Filtros | Pesquisa à vista. O resto em **Mais filtros**, com a contagem dos aplicados | `BarraFiltros` |
| Rodapé fixo | Formulário e janela têm o rodapé sempre à vista: Voltar ou Cancelar à esquerda, Salvar à direita. Ele fica acima da barra de início do iPhone e nunca cobre o último campo | `TelaCheia`, `RodapeJanela`, `Drawer` |
| Área segura | Nada fica embaixo do relógio nem da barra de início. O que é fixo soma a variável, nunca `env()` direto | `--area-segura-topo`, `--area-segura-baixo` |
| Toque | Mínimo de 44 × 44 px, mesmo com o ícone menor. Nada depende de passar o mouse: a dica abre no toque | `ALVO_TOQUE`, `AREA_CAIXA_MARCAR`, `Dica` |
| Tela cheia | Criar e editar abrem na tela toda. Relatório tem o botão **Tela cheia**, que é uma camada da página. `requestFullscreen` não existe no iPhone | `TelaCheia`, `useQuadroRelatorio` |
| Voltar do aparelho | Fecha só a camada de cima (menu, filtro, janela, tela cheia). Com algo digitado, pergunta antes | `registrarVoltar`, `proteger-saida` |
| Teclado aberto | O zoom do iPhone ao tocar no campo já está travado em `app/layout.tsx`. Teclado certo: `inputMode="decimal"` em valor, `numeric` em documento, `type="tel"` e `type="email"`. O campo tocado e o botão Salvar continuam alcançáveis. Abrir uma janela não abre o teclado | `InputDinheiro`, `PhoneInput`, `Modal` |
| Salvando | O botão mostra "Salvando…" e desliga até a resposta | `Button` (`loading`; o texto chega com o #1400) |

**Botões do quadro de relatório.** Na ordem: Recolher (ou Expandir), só quando há níveis, e Tela cheia. Em tela cheia,
o segundo vira Sair. Filtros não aparecem em tela cheia.

**Antes de abrir o PR.** Prints em 390 e 1440 (e 360, se a tela tiver tabela ou rodapé fixo), só com a base de
demonstração. Conferir quatro pontos: a página não rola para o lado, nenhum texto cortado, o último campo aparece com o
rodapé, e o voltar do aparelho fecha a camada de cima. O que ficar diferente do computador entra em
`docs/financeiro/diferencas-celular.md`.

**Ordenar** e **Selecionar a página** vêm da `TabelaPro`, sem mudar a tela. Se os cartões ficam fora dela, pôr
`<LugarBarraCartoes tela="…" />` acima dos cartões, com o mesmo nome de `tela` da tabela.
