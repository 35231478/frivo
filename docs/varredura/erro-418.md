# Erro 418 do React: causa e correção (23/12)

## Resposta curta

A tela montada no servidor era **igual** à montada no navegador. O defeito é do próprio React: ele se perdia na leitura do
HTML quando um pedaço da tela chegava bem na hora de montar. O React corrigiu na versão 19.3. O Next 15.5.31, o mais novo
da linha 15, ainda traz a cópia anterior. O Frivo passa a aplicar a mesma correção ao compilar.

## O que foi procurado antes

| Suspeito | Resultado |
|---|---|
| Hora, data relativa e "há N min" | As telas que mostram isso não são as que falham. O elemento apontado não tem data. |
| Largura da tela | Lida só depois de montar, ou em janelas que não vêm do servidor. |
| Dado guardado no navegador | Lido só depois de montar; o menu lateral usa cookie, igual nos dois lados. |
| Número aleatório | Só em linha nova de formulário e em envio. |
| `suppressHydrationWarning` (esconder o aviso) | Nenhum uso no sistema, e continua assim. |

## A causa

1. O servidor manda a tela em pedaços. O `div` que envolve o painel inteiro tem filhos que chegam em outro pedaço.
2. O navegador começa a montar o `div`, vê que falta um filho e para. O pedaço chega em seguida e ele refaz o `div`.
3. Ao refazer, o React não voltava o ponteiro da leitura. O `div` do painel passava a valer pelo primeiro filho dele, a
   caixa de avisos (`data-toasts`), e tudo dali em diante ficava "diferente".
4. O React então jogava a tela pronta fora e montava outra. Às vezes vinha junto "Cannot read properties of null
   (reading 'parentNode')".

O registro feito no React do build mostrou isso em todas as falhas: a caixa de avisos comparada com ela mesma.

## A correção

- `scripts/react-hidratacao.cjs`: o trecho do React 19.3 aplicado à cópia do React do Next, na compilação.
- `next.config.ts`: a regra que passa o React do navegador por ele.
- Diferença de verdade entre servidor e navegador continua acusada.
- Quando o Next instalado já trouxer a correção, o arquivo passa sem mudança. Se o React mudar de um jeito desconhecido,
  a compilação para e diz o motivo.

## Teste

`tests/unit/react-hidratacao-418.test.ts` usa o React que vai para o navegador e faz o filho chegar no instante exato.
Sem a correção, falha com "Hydration failed". Também falha se a regra sair do `next.config.ts`.

## Medição (QA, build de produção)

| Situação | Antes | Depois |
|---|---|---|
| Internet lenta simulada (a tela chega aos pedaços) | 14 em 45 aberturas (31%) | 0 em 73 |
| Conexão normal | 1 em 39 | 0 em 10 |
| Uma abertura de cada rota, com internet lenta (190) | não medido | 0 diferenças, 0 outros erros |

As rotas incluem a ficha da OS, do contrato, do cliente e do plano, e os links com `?conta=` do extrato e da competência.

## O que sobra

"há N dias" só poderia sair diferente se a virada do dia caísse entre o servidor e o navegador. Não foi observado.
A versão 16 do Next já traz o React corrigido; quando o Frivo mudar para ela, a regra pode sair.

## O identificador diferente (31/12, o "1 Issue" da ficha do contrato)

No modo de desenvolvimento, a ficha do contrato mostrava às vezes "1 Issue": o identificador do título saía diferente no
servidor e no navegador.

- **Causa:** o mesmo instante do erro 418, em outro ponto do React. Ao refazer o elemento, ele apagava a marca de posição
  entre os irmãos, e todo identificador (`useId`) dali para dentro perdia um nível.
- **Onde podia aparecer:** em qualquer tela com `useId`, e não só na ficha do contrato. São 24 componentes, entre eles a
  tela cheia, a gaveta, o campo de formulário e a ajuda ⓘ.
- **Em produção:** não há aviso, e o HTML do servidor fica como veio. O identificador calculado no navegador também saía
  diferente.
- **Correção:** a mesma do React 19.3, que passou a manter a marca. Fica em `scripts/react-hidratacao.cjs`, com a do 418.
- **Teste:** `tests/unit/react-hidratacao-418.test.ts`. Sem a correção, quatro casos falham, em desenvolvimento e em
  produção.
