# Tempo de abertura das telas pesadas

Data: 22/12/2026 · Base: `master` (fd970ebc5). Este documento continua o `docs/performance-diagnostico.md` (26/10).

## Resumo

Havia três coisas que somavam tempo a cada abertura de tela. Nenhuma estava no banco, que é rápido:

1. **Pré-carregamento demais.** O menu lateral fica à vista em toda página, e cada link dele pré-carregava a sua tela.
   O mesmo valia para o link de cada linha das listas. A cada abertura o servidor montava de 15 a 57 telas que
   ninguém tinha pedido, e elas disputavam a vez com a tela que a pessoa abriu.
2. **A página montada duas vezes.** O `cacheOnFrontEndNav` do PWA buscava de novo o HTML inteiro a cada troca de
   endereço, para guardar num cache que nenhuma regra do service worker lê.
3. **Leituras em fila.** A OS aberta fazia cerca de 25 leituras ao banco, uma depois da outra. Clientes fazia até 7, e
   a lista de OS fazia 6 no fim. Com o banco a 2 ms de ida e volta, só a OS já passava de 1,7 s no servidor.

## Como foi medido

- Build de produção (`next start`) do `master` e desta branch, lado a lado, na base de QA local. A base tem a
  empresa de demonstração com 248 clientes, 306 OS e 250 contas a receber; as listas foram abertas com 100 por página.
- **O banco a 2 ms**: um proxy TCP entre o Next e o Postgres atrasa cada pacote 1 ms em cada sentido. É o caso de
  produção (Vercel `gru1` + Neon `sa-east-1`), o mesmo cenário "perto" do diagnóstico de outubro.
- **Os estáticos fora do servidor**: no navegador, os arquivos `/_next/static` vêm do disco, como de uma CDN.
  Servidos pelo `next start`, a compressão de cerca de 3 MB de JS por abertura disputava o processo com a montagem da
  página. Isso embaralhava a medida, e na Vercel não acontece.
- **Navegador**: Chromium, já logado, abre a tela numa aba nova. Cada tela teve uma abertura de aquecimento e 7
  medidas; a tabela mostra a mediana. Cada medida da OS abre uma OS diferente, entre 12.
  - **conteúdo na tela**: o conteúdo de verdade está na página (as linhas da lista, a central da OS, o título do
    painel);
  - **tudo pronto**: terminou a última requisição que a abertura disparou (fora a espera longa das conversas).
- **Servidor sozinho** (OS e painel): 16 requisições diretas com o cookie de sessão, alternando as duas versões.
- Scripts usados: `medir.cjs`, `proxy-latencia.cjs`, `os-tempo-cdn.cjs` e `js-tela.cjs`. Ficaram fora do
  repositório, porque usam a senha de demonstração.

## Antes e depois

| Tela | Conteúdo na tela | Tudo pronto | Requisições ao abrir | Telas montadas no servidor |
|---|---:|---:|---:|---:|
| Lista de OS (100 de 306) | 0,78 s → **0,49 s** | 0,94 s → **0,75 s** | 19 → 8 | 15 → 4 |
| Clientes (100 de 248) | 1,07 s → **0,92 s** | 1,99 s → **1,25 s** | 61 → 8 | 57 → 4 |
| Contas a receber (100 de 250) | 0,68 s → 0,71 s (igual) | 0,99 s → **0,84 s** | 34 → 9 | 30 → 5 |
| Painel | 0,54 s → 0,68 s (ruído; ver abaixo) | 1,03 s → 1,08 s (igual) | 21 → 12 | 18 → 9 |
| OS aberta | 3,18 s → **2,18 s** | 4,02 s → **3,69 s** | 32 → 20 | 17 → 5 |

Os dados de cada coluna:

- **OS aberta no servidor** (requisição direta, mediana de 16): **1,73 s → 1,09 s**. Numa segunda rodada, com 20
  aberturas: 1,79 s → 0,85 s.
- **JS da OS aberta**: 922 KB → **808 KB** comprimidos (3,09 MB → 2,68 MB descomprimidos).
- **Painel**: o código dele não mudou. Pelo servidor sozinho, deu 0,12 s antes e 0,14 s depois, o que é igual. A
  diferença no navegador oscilou entre rodadas (0,50 a 0,66 s nas duas versões).
- **"Telas montadas no servidor"** conta, na Vercel, cada uma como uma execução da função com as consultas dela. Cair de
  57 para 4 na lista de clientes é menos carga no banco e menos custo de função, além do tempo.

## O que mudou

1. **Menu sem pré-carregamento automático** (`components/layout/link-menu.tsx`). O menu lateral, a barra de baixo do
   celular e as abas da tela pré-carregam só quando há intenção: o mouse passa por cima, o teclado foca o link ou o
   dedo encosta. O clique chega logo depois, com a tela já a caminho.
2. **Link de cada registro sem pré-carregamento.** São 97 links em 35 listas, mais o botão Editar da linha de
   clientes: `prefetch={false}`. A ficha só é montada quando alguém clica nela.
3. **PWA**: `cacheOnFrontEndNav` e `aggressiveFrontEndNavCaching` desligados (`next.config.ts`). Os caches que eles
   enchiam (`pages`, `static-js-assets`, `static-style-assets`) não eram lidos por nenhuma regra. O modo offline
   continua pelas regras de `cacheDoServiceWorker`: o app do técnico fica em `frivo-tecnico` e as páginas em
   `frivo-paginas`.
4. **OS aberta** (`app/(dashboard)/ordens/[id]/page.tsx`): tudo o que depende só da OS sai num `Promise.all`. As
   especialidades saem junto com a OS. Cada leitura ficou igual: o mesmo filtro, a mesma permissão e a mesma
   tolerância com `.catch`. A cobrança continua em ordem entre si, porque a nota depende da fatura.
5. **OS aberta, código da tela** (`components/os/os-detalhe.tsx`): as abas fora da Geral vêm em arquivo à parte
   (`next/dynamic`), baixado quando a aba abre. São elas Formulários, Vínculos, Produtos e Serviços, Orçamentos,
   Despesas, Movimentações, Anexos, Relatórios, Financeiro e Histórico, mais o "Previsto e executado". Quando a OS é
   aberta direto numa aba (`?aba=`), o servidor já manda a aba montada.
6. **Clientes** (`app/(dashboard)/clientes/page.tsx`): duas ondas em vez de até 7 leituras em fila. A primeira traz
   a contagem, as etiquetas e os nomes para ordenar. A segunda traz as linhas, as visitas, o status financeiro e a
   satisfação da página.
7. **Lista de OS** (`lib/os/lista-server.ts`): as opções de Estado, Marcador e Obra entram na primeira onda. O vendedor
   da origem, os marcadores e as obras das OS da página entram na segunda.

## O que fica para depois (não entrou aqui)

- **`relationJoins` do Prisma**: cada `include` da OS deixaria de ser uma consulta à parte. Pede a suíte inteira com
  o banco real, e merece um PR só dele.
- **A OS aberta ainda leva cerca de 1 s no navegador depois do HTML**: são 808 KB de JS na aba Geral. O próximo passo
  seria olhar o que a Geral carrega e não mostra de cara (o editor de atividade e o painel Conferir).
- **Painel e contas a receber**: o servidor já responde em cerca de 0,1 s. O que falta neles é do navegador.
- **Gravações de "vencido" ao abrir telas** (financeiro, prazos, `/api/alertas`): continuam como estavam.
