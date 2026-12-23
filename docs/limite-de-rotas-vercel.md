# Limite de rotas da Vercel

A Vercel aceita no máximo **2.048 rotas por deploy**. Acima disso o deploy termina em `too_many_routes` e o site
segue na versão anterior. Cada página ou API com `[id]` no caminho vira 3 entradas; o Pacote I chegou a 2.068.

## O que o build faz

`scripts/build.mjs` chama `scripts/agrupar-rotas.mjs` antes do `next build`, só com `VERCEL=1`, `CI=true` ou
`FRIVO_AGRUPAR_ROTAS=1`. No `next dev` e no build local comum nada muda, e o código-fonte continua com um `route.ts`
por rota.

1. Para cada prefixo fixo de `app/api` com 2 ou mais rotas dinâmicas (`ordens`, `projetos`, `orcamentos`…), cada
   `route.ts` dinâmico vira `rota.ts`, nome que o Next ignora. Quem importa uma dessas rotas acompanha o nome.
2. Nasce um só `app/api/PREFIXO/[...rota]/route.ts`, com a tabela `[padrão, () => import(...)]`.
3. `lib/http/despachante-rotas.ts` escolhe a rota na ordem do Next (fixo, `[x]`, `[...x]`) e entrega a mesma
   requisição e os mesmos `params`.
4. Fora da Vercel, tudo volta ao lugar no fim. O diário `.agrupar-rotas.json` desfaz também um build interrompido.

Rotas fixas ficam como estão. Não agrupam: Auth.js, `[[...x]]`, `runtime = "edge"`, `revalidate`, `dynamicParams`,
`fetchCache`, `preferredRegion` e `generateStaticParams`. Um prefixo com uma delas fica inteiro sem agrupar.

## Ao criar uma rota

- Nada muda: `route.ts` na pasta de sempre.
- `maxDuration` vai como número escrito. Se todas as rotas do grupo declaram, vale o maior. Se alguma não declara,
  vale o maior entre o declarado e 300 s, o padrão do projeto na Vercel (`functionDefaultTimeout`).
- O nome `rota.ts` em `app/api` é reservado para o build.

## Conta e guarda

| | Rotas dinâmicas | Entradas na Vercel (x 3 + 40) |
|---|---|---|
| Sem agrupar (master, 23/12) | 683 | 2.089 |
| Agrupado | 241 | 763 |

`tests/unit/agrupar-rotas.test.ts` reprova a CI a partir de 1.500 entradas, antes da Vercel. O mesmo teste passa por
todas as rotas dinâmicas do disco e confere arquivo e `params` com o roteador do próprio Next. Se a guarda reprovar,
o crescimento veio das páginas ou de prefixos com uma rota só: juntar esses prefixos é o próximo passo.

No erro, o Next registra `/api/PREFIXO/[...rota]`; a linha `[rota] GET /api/ordens/[id]/…` logo antes diz a rota de
verdade. Ela traz o padrão, sem os valores, porque nos links públicos o valor é o token do cliente.
