# Build sem estourar a memória da Vercel

**Problema (deploy de produção do #288):** o `npm run build` na Vercel morreu com `SIGKILL` e
"Out of Memory (OOM) event", na etapa "Linting and checking validity of types". A produção ficou no #286. O CI
estava verde: o runner do GitHub tem 16 GB, a máquina padrão de build da Vercel tem 8 GB.

**Causa:** o `NODE_OPTIONS=--max-old-space-size=6144` do script de build deixava cada processo do Node crescer até
6 GB de heap. Na etapa de tipos, o processo do webpack (cerca de 1,5 GB) ficava vivo ao lado do processo da checagem
de tipos (4,4 GB). Somando o resto do container da Vercel, os 8 GB acabavam. A prévia passava por margem.

## O que mudou

1. **Na Vercel, o `next build` não checa tipos nem lint** (`next.config.ts`: `typescript.ignoreBuildErrors` e
   `eslint.ignoreDuringBuilds`). Os tipos, só quando `VERCEL` ou `FRIVO_BUILD_COMO_VERCEL` está definido.
   - Quem garante os tipos é o job **Typecheck** do CI (`tsc --noEmit`), que é portão obrigatório do PR.
   - Local, o `next build` continua checando os tipos.
   - Até 24/12 o projeto não tinha configuração de ESLint, então o lint do `next build` não verificava nada. Agora há
     `.eslintrc.json`, e o lint é um passo do job Typecheck do CI (ver "O lint", abaixo).
2. **`experimental.webpackBuildWorker: true`:** compila num processo à parte, que termina antes da coleta e da
   geração das páginas e devolve a memória.
   - O Next liga isso sozinho só quando não há `webpack` próprio, e o next-pwa tem o dele. Por isso estava desligado.
   - **Foi o maior ganho.**
3. **`experimental.webpackMemoryOptimizations: true`:** ganho pequeno, cerca de 0,1 GB a menos e uns 6 s mais rápido.
   Fica ligado por ser de graça.
4. **Heap por lugar** (`scripts/build.mjs`, chamado pelo `npm run build`):
   - na Vercel, **4608 MB** (era 5632 MB até 01/01/2027, ver "01/01/2027: teto de 4608 MB e aviso de crescimento");
   - no job de build do CI, o mesmo da Vercel (`FRIVO_BUILD_COMO_VERCEL=1`, desde 24/12, ver abaixo);
   - local, **12288 MB** (era 8192 MB desde 06/12; antes, 6144 MB). Em 06/12 a checagem de tipos chegou a
     6,6 GB de RSS na master e um build do CI morreu com "heap out of memory" no teto de 6 GB. Em 20/12 aconteceu o
     mesmo no teto de 8 GB (ver abaixo). O runner do GitHub tem 16 GB, e o processo da compilação já terminou quando
     os tipos são checados.
   - O job Typecheck (`npm run typecheck`) confere em partes, com teto de **7168 MB** em cada uma (desde 01/01/2027,
     ver "01/01/2027: a checagem de tipos em partes", no fim).
   - Na Vercel o teto é sempre o do script (desde 16/12, ver abaixo): qualquer `--max-old-space-size` ou
     `--max_old_space_size` herdado do painel sai, e todos os processos (o build worker herda o `NODE_OPTIONS`)
     ficam com um valor só. Fora da Vercel, um teto já presente no `NODE_OPTIONS`, com hífen ou underline, vale.
   - O CI deixou de fixar o heap por fora: a fonte é o script.
5. **Na Vercel e no build do CI, sem o cache do webpack** (`semCacheDoWebpack` em `next.config.ts`): na Vercel desde
   16/12; no job de build do CI desde 24/12 (ver abaixo). Local e no `next dev` o cache continua.

## Medições

- **Como medi:** build limpo (sem `.next`), máquina de 4 CPUs (as mesmas 4 da máquina padrão da Vercel).
- **O que conta:** a soma do RSS do processo do build e de **todos os filhos**, amostrada a cada 0,2 s. A soma
  conta em dobro a memória compartilhada, então é um teto pessimista.
- **Como simulei a Vercel:** com `VERCEL=1`.
- O script da medição não faz parte do PR.

| # | Cenário | Tipos e lint no build | Heap | Build worker | Mem. opt. | **Pico total (RSS)** | Onde fica o pico | Tempo |
|---|---|---|---|---|---|---|---|---|
| A | **master hoje** (o que estourou) | sim | 6144 | não | não | **5,84 GB** | checagem de tipos (4,38 GB num processo) | 245 s |
| B | Vercel sem tipos | não | 6144 | não | não | 5,27 GB | geração das páginas | 135 s |
| C | + heap 4 GB | não | 4096 | não | não | 5,01 GB | geração das páginas | 129 s |
| D | + otimização de memória | não | 4096 | não | sim | 4,92 GB | geração das páginas | 123 s |
| E | heap 3 GB | não | 3072 | não | não | 4,41 GB | geração das páginas | 134 s |
| **F** | **Vercel, escolhido** | **não** | **4096** | **sim** | **sim** | **3,96 GB** | compilação (depois cai para 0,35 GB) | 124 s |
| G | o mesmo com heap 3 GB | não | 3072 | sim | sim | 3,48 GB | compilação | 129 s |
| H | **CI e local, escolhido** | sim | 6144 | sim | sim | **4,70 GB** | checagem de tipos (4,43 GB) | 230 s |

**O que os números dizem:**
- **Pular os tipos sozinho não resolvia (B):** o processo do webpack ficava com cerca de 3,7 GB do começo ao fim,
  e a geração das páginas somava mais 1,4 GB.
- **O build worker resolve (F):** a memória da compilação é devolvida antes das páginas. Nenhuma fase passa de
  4 GB, e o pico fica 1,9 GB abaixo do de hoje.
- **Por que 4096 e não 3072:** com 3072 (G) o pico cai 0,5 GB, mas a compilação chega a 3,2 GB de RSS, encostada
  no teto do heap. Com o projeto crescendo, viraria um "heap out of memory". Com 4096 sobram cerca de 4 GB nos
  8 GB da máquina e ainda há margem no heap.
- **Workers da geração estática:** não foi preciso reduzir (`experimental.cpus`). A geração das páginas fica em
  2,6 GB.
- **CI e local (H):** o pico caiu de 5,84 para 4,70 GB, também pelo build worker. Os tipos continuam checados no
  `next build`.

**PWA igual:** comparei o build sem o worker (E) com os builds com o worker (F, G, H).
- Os mesmos arquivos em `public/`: `sw.js`, `workbox-*`, `worker-*` (o worker próprio), `swe-worker-*`, `fallback-*`.
- As mesmas 814 entradas no precache, com a mesma forma (só os hashes do build mudam).
- `/offline` continua sendo o fallback de documento, e a página `/offline` é gerada.
- Os 5 caches `frivo-*` do runtime são os mesmos.

## 16/12: OOM de novo, na compilação (deploys do #858 ao #861)

**Problema:** a produção ficou no #854. Os deploys de produção do #858, #859, #860 e #861 morreram com
"Next.js build worker exited with code: null and signal: SIGKILL" e "Out of Memory event", na etapa "Creating an
optimized production build" (máquina padrão da Vercel, 4 CPUs e 8 GB). O CI passava: o runner tem 16 GB.

**O que o log mostrava:** `NODE_OPTIONS=--max_old_space_size=8192 --max-old-space-size=4096`. O `8192` com underline
vem do painel da Vercel. O script só reconhecia a grafia com hífen e acrescentava o 4096. O Node fica com o último
(medido: 4096 no processo principal e no build worker), então os dois tetos não eram a causa do estouro, mas
deixavam o valor real dependendo da ordem. Agora o script tira qualquer teto herdado na Vercel e põe um só.

**A causa:** o projeto cresceu e o **cache do webpack** passou a pesar. O cache em disco é guardado e serializado
dentro do processo da compilação (o build worker). Com ele, esse processo foi a 5,5 GB de RSS com heap de 4 GB.
Somando o resto do container da Vercel, os 8 GB acabavam. Sem o cache, a compilação fica em 3,5 GB.

**Como medi:** igual às medições de 06/12, na master de 16/12 (`0d968511`): build limpo, 4 CPUs, `VERCEL=1`,
`NODE_OPTIONS=--max_old_space_size=8192` (o do painel) e o build dentro de um cgroup de 8 GB, como a máquina da
Vercel. Pico = soma do RSS do processo e de todos os filhos, a cada 0,2 s.

| # | Cenário | Heap | Cache do webpack | cpus | Compilação | Geração das páginas | **Pico total (RSS)** | Tempo |
|---|---|---|---|---|---|---|---|---|
| A | **master de 16/12 na Vercel** (o que estourou) | 8192 + 4096 (vale 4096) | sim | padrão | 5,54 GB | 4,29 GB | **5,77 GB** | 316 s |
| B | só o build.mjs (um teto só) | 4096 | sim | padrão | 5,61 GB | 4,55 GB | 5,84 GB | 307 s |
| C | + cache do webpack desligado | 4096 | não | padrão | 3,54 GB | 4,27 GB | 4,27 GB | 309 s |
| D | C com heap 3 GB | 3072 | não | padrão | 3,08 GB | 4,29 GB | 4,29 GB | 268 s |
| E | C com `experimental.cpus: 2` | 4096 | não | 2 | 3,47 GB | 4,26 GB | 4,26 GB | 294 s |
| **F** | **escolhido: build.mjs + sem cache** | **4096** | **não** | padrão | 3,44 GB | 3,98 GB | **3,98 GB** | 317 s |

**O que os números dizem:**
- **O teto duplicado não era a causa (B):** com um valor só o pico fica igual. A correção fica porque o valor real
  não pode depender da ordem das opções.
- **O cache do webpack era (C e F):** a compilação cai de 5,5 para 3,5 GB, e o pico do build passa a ser a geração
  das páginas, em 4,0 a 4,3 GB. No escolhido (F) o pico é 3,98 GB: sobram cerca de 4 GB nos 8 GB da máquina.
- **Heap menor (D) e menos `cpus` (E) não ajudam:** a compilação cai um pouco, mas o pico está na geração das
  páginas, que não muda. Não entraram.
- **O que o cache desligado custa:** na Vercel o build não reaproveita a compilação do deploy anterior. O tempo
  medido aqui é de build limpo nos dois casos.
- **O app não muda:** só o `next build` da Vercel. O CI e a máquina local seguem com o cache e com o teto do script (8192 na época; 12288 desde 20/12).

## 20/12: OOM na checagem de tipos do CI (#1170)

**Problema:** o job "Build de produção" do #1170 morreu com "JavaScript heap out of memory" em "Linting and checking
validity of types", depois de "Compiled successfully". O processo da checagem chegou ao teto de 8 GB.

**A causa:** a checagem de tipos do `next build` cresceu com o projeto e a master já estava no limite. O #1170 só a
empurrou para cima (3 modelos novos no Prisma, cerca de 0,4 GB de tipos a mais).
- `tsc --noEmit --extendedDiagnostics`, sem `.next`, heap de 14 GB: master `5e1c8c6b` com 8,16 GB de memória usada; o
  #1170 com 8,53 GB.
- No `next build` entram também os tipos gerados em `.next/types` (cerca de mil arquivos a mais).

**O que mudou:** o teto do CI e local foi de 8192 para **12288 MB**. A Vercel não muda (4096, sem checar tipos).

**Medição** (build limpo do #1170, 4 CPUs, amostra a cada 3 s): com 8192, "heap out of memory" na checagem de tipos,
como no CI; com 12288, build completo, com pico de 8,8 GB num processo e 9,0 GB somando todos. Sobram cerca de
7 GB nos 16 GB do runner.

## 23/12: OOM no job Typecheck (#1592)

**Problema:** o job Typecheck do #1592 morreu com "JavaScript heap out of memory" no teto de 10240 MB. Testes e build
passaram no mesmo commit.

**A causa:** o tamanho do projeto. A master já estava no limite e passava por margem.
- `tsc --noEmit --extendedDiagnostics`, heap de 12 GB: master `b7730117e` com 10.296 MB; o #1592 com 10.388 MB (1% a mais).
- Em 20/12 a master usava 8,16 GB: cresceu cerca de 2 GB em três dias.

**O que mudou:** o teto do `npm run typecheck` foi de 10240 para **12288 MB**, o mesmo do build no CI. A checagem é a mesma.

**Atenção:** no ritmo atual, 12 GB duram poucos dias, e o runner tem 16 GB. O próximo passo é reduzir os tipos
(5 milhões) ou dividir a checagem, e não subir o teto de novo.

## 24/12: build do CI interrompido no meio da compilação

**Problema:** em 24/12, quatro builds do CI pararam cerca de 5 minutos depois de começar a compilar. Três terminaram
com "The runner has received a shutdown signal" e um ficou mudo até o limite de 20 minutos. Outros builds do mesmo
período passaram: era intermitente. O log não fala em memória, por isso a medição.

**A causa mais provável:** a mesma de 16/12 na Vercel. O cache do webpack em disco é montado dentro do processo da
compilação, e já tem 4,9 GB. Com o heap de 12 GB, esse processo chega sozinho a 11,3 GB numa máquina de 16 GB.
O build com cache terminou na máquina da medição: a prova final é a sequência de builds do CI depois da mudança.

**Medição** (master `e250a844f`, 4 CPUs, 16 GB, as variáveis do job de build do CI; soma do RSS do processo e de todos
os filhos, a cada 0,3 s; uma rodada de cada):

| Cenário | **Pico total (RSS)** | Maior processo | Menor memória livre na máquina | Tempo |
|---|---|---|---|---|
| Com cache, do zero | **11,53 GB** | 11,27 GB | 4,5 GB | 467 s |
| Com cache, já cheio | **9,44 GB** | 9,18 GB | 6,6 GB | 257 s |
| **Sem cache (escolhido)** | **7,34 GB** | 7,08 GB | 8,7 GB | 371 s |

**O que os números dizem:**
- Sem o cache o pico cai 4,2 GB em relação ao build do zero, e 2,1 GB em relação ao cache cheio.
- O pico é sempre na compilação, a etapa em que os builds do CI pararam.
- **O que custa:** com o cache cheio e válido, o build é cerca de 2 minutos mais rápido. Do zero, sem cache é mais rápido.

**O que mudou:** só a variável no job de build. O passo que guarda `.next/cache` continua no fluxo.

## 24/12: a compilação passou do teto na Vercel

**Problema:** o deploy de produção da master `e5517659d` morreu com "JavaScript heap out of memory" na compilação, com o
heap em 3,6 GB e o teto de 4096 MB. Desta vez a máquina não acabou: foi o teto do próprio Node.

**A causa:** o projeto cresceu. Em 16/12 a compilação sem cache ficava em 3,5 GB de RSS, já perto do teto. O CI passou
porque lá o teto é 12288 MB.

**O que mudou:** o teto na Vercel foi de 4096 para **5632 MB**. A máquina continua a de 8 GB. A regra é sobrar pelo menos
1 GB com todos os processos somados.

**Medição** (Pacote AW, `VERCEL=1`, 4 CPUs, build num grupo de 8 GB, soma do RSS a cada 0,2 s; uma rodada de cada):

| Teto | Processos das páginas | Pico na compilação | **Pico total (RSS)** | Sobra dos 8 GB | Tempo |
|---|---|---|---|---|---|
| 5120 | 3 (padrão) | 6,09 GB | **7,36 GB** | 0,64 GB | 699 s |
| 5632 | 3 (padrão) | 6,60 GB | **7,59 GB** | 0,41 GB | 805 s |
| 5632 | 2 | 6,56 GB | **7,27 GB** | 0,73 GB | 763 s |
| 6144 | 3 (padrão) | 6,75 GB | **8,01 GB** | nenhuma | 790 s |
| **5632** | **1 (escolhido)** | 6,31 GB | **6,95 GB** | **1,05 GB** | 801 s |

**O que os números dizem:**
- Nenhum teto resolve sozinho: 5120, 5632 e 6144 ficam fora da regra com três processos, e 6144 passa dos 8 GB. O heap usado
  chega a 4,0 GB, então 5120 e 5632 têm folga para a compilação.
- O pico do build é a geração das páginas, e não a compilação. A etapa "Collecting build traces" ocupa até 4,6 GB no
  processo principal e roda ao mesmo tempo que os processos das páginas.
- Por isso, na Vercel, um processo só coleta e gera as páginas (`experimental.cpus: 1` no `next.config.ts`). O tempo ficou
  igual: quem demora é a coleta. O build do CI segue a mesma regra (ver abaixo); local fica no padrão.
- A sobra passa da regra por 0,05 GB. O projeto cresce todo dia: a saída de verdade é reduzir o que a compilação segura.

## 24/12: o CI igual à Vercel

O job "Build de produção" roda com `FRIVO_BUILD_COMO_VERCEL=1`:
- Mesmo teto de heap, sem tipos (job Typecheck), sem lint e sem o cache do webpack. O runner tem 16 GB, então o teto de
  12 GB escondia o que estourava na Vercel.
- **O lint** é o passo `npm run lint -- --quiet` do job Typecheck, exigido pelo portão. A configuração é a
  `next/core-web-vitals`, sem três regras: aspas no texto, nome de exibição e `<a>` interno (usado em download de API). Só
  erro reprova; os avisos aparecem no `npm run lint` local.
- O `scripts/build.mjs` soma a memória de todos os processos durante o build e escreve o pico no log. Com menos de 1 GB
  livre dos 8 (acima de 7168 MB), avisa. Com menos de 0,5 GB (acima de **7680 MB**), o CI reprova. O limite não é o do aviso
  porque o build de hoje mede 7119 MB: a variação de uma rodada para outra travaria a fila sem defeito novo.

## 24/12: o arquivo comum no servidor (testado, fora até 01/01)

**A causa do crescimento:** 157 dos 192 MB do servidor são cópias. O padrão do Next só junta em arquivo comum o pedaço de
20 KB ou mais; o módulo menor é copiado em cada uma das 993 telas e rotas.

**O teste:** juntar num arquivo o que 120 telas ou mais usam, e em outro o que 600 rotas ou mais usam. O pico caiu de 7,59
para 5,40 GB e o tempo, de 805 para 519 s, com três processos de páginas. As respostas de 1.450 telas e rotas ficaram iguais.

**Por que ficou fora:** a tela leve passa a carregar o arquivo inteiro das telas (7 MB em vez de 1). Primeira chamada num
servidor recém-aberto, mediana de 5 rodadas:

| | Antes | Com o arquivo comum | Diferença |
|---|---|---|---|
| App do técnico: Meu dia (rota) | 972 ms | 891 ms | -81 ms |
| App do técnico: agenda (rota) | 881 ms | 850 ms | -31 ms |
| App do técnico: atividade (rota) | 1440 ms | 1438 ms | -2 ms |
| **App do técnico (tela)** | 827 ms | 959 ms | **+132 ms** |
| Ordens de serviço (tela) | 1647 ms | 1623 ms | -24 ms |
| Contas a receber (tela) | 1606 ms | 1644 ms | +38 ms |

O limite combinado era 100 ms. As telas do portal, de entrada e dos links públicos têm o mesmo perfil do app do técnico (de 1
para 7 MB). Para voltar, o arquivo comum das telas tem de valer só para as telas do escritório.

## 01/01/2027: o arquivo comum só no escritório

**Problema:** a publicação de hoje chegou a 7.260 MB, com a trava em 7.680.

**O que mudou** (`juntarRepetidosNoServidor`, `next.config.ts`): dois arquivos comuns no servidor.
- **Telas do escritório:** o módulo que 120 telas ou mais usam.
- **Rotas de API do escritório:** o módulo que 300 rotas ou mais usam. O arquivo tem menos de 1 MB.
- **Fora:** app do técnico, portal, entrada, links públicos, crons e webhooks (`API_FORA_DO_ESCRITORIO`).

**Por que as rotas de API entram:** 124 dos 195 MB do servidor são as rotas de API do escritório, quase tudo cópia. As telas do
escritório somam 13 MB fora dos pedaços comuns. Só com as telas a compilação continua em 6,6 GB.

**Medição** (master `e10b772d3`, `VERCEL=1`, 4 CPUs, build limpo num grupo de 8 GB, teto de 5632, soma do RSS a cada 0,2 s):

| Cenário | Compilação | Páginas | **Pico total (RSS)** | Pico no log do build | Tempo |
|---|---|---|---|---|---|
| Antes | 6.654 MB | 7.127 MB | **7.127 MB** | 7.006 MB | 640 s |
| Só as telas do escritório | 6.565 MB | 6.710 MB | **6.710 MB** | 6.597 MB | 608 s |
| Telas e rotas do escritório, 1ª rodada | 5.850 MB | 5.159 MB | **5.850 MB** | 5.625 MB | 495 s |
| **Telas e rotas do escritório, versão final** | 5.807 MB | 5.140 MB | **5.807 MB** | 5.681 MB | 516 s |
| **Versão final com o Pacote BK** (`3397ceab5`) | 5.862 MB | 5.217 MB | **5.862 MB** | 5.698 MB | 528 s |

**Primeira chamada** num servidor recém-aberto, sem carregar as telas ao ligar (`preloadEntriesOnStart: false`, como na
Vercel). Mediana de 6 a 7 rodadas, na versão final:

| | Antes | Depois | Diferença |
|---|---|---|---|
| App do técnico (tela) | 809 ms | 811 ms | +2 ms |
| App do técnico: Meu dia (rota) | 763 ms | 755 ms | -8 ms |
| App do técnico: agenda (rota) | 753 ms | 759 ms | +6 ms |
| App do técnico: atividade (rota) | 1222 ms | 1201 ms | -21 ms |
| Entrada do escritório | 446 ms | 449 ms | +3 ms |
| Entrada do portal | 438 ms | 442 ms | +4 ms |
| Portal: início | 781 ms | 829 ms | +48 ms |
| Portal: financeiro | 751 ms | 750 ms | -1 ms |
| Orçamento pelo link público | 638 ms | 637 ms | -1 ms |
| Fatura pelo link público | 556 ms | 554 ms | -2 ms |
| Relatório da OS pelo link público | 1193 ms | 1195 ms | +2 ms |
| Ordens de serviço (tela) | 1417 ms | 1343 ms | -74 ms |
| Contas a receber (tela) | 1393 ms | 1364 ms | -29 ms |
| Clientes (tela) | 1385 ms | 1328 ms | -57 ms |
| Uma OS (rota do escritório) | 885 ms | 876 ms | -10 ms |
| Notificações (rota do escritório) | 484 ms | 548 ms | +64 ms |

Na primeira rodada das medições o início do portal deu +9 ms, e Notificações, +81 ms. Nenhuma passou de 100 ms.

**Respostas:** 1.479 telas e rotas abertas nos dois builds, com o mesmo status e o mesmo tipo, sem erro de servidor.

## 01/01/2027: teto de 4608 MB e aviso de crescimento

**Problema:** o pico na Vercel foi de 5.608 MB, depois do #2568, para 6.086 MB no Pacote BM.

**Não foi o código.** Entre os dois, o código compilado cresceu 1,6% e o pico com o mesmo teto subiu de 91 a 186 MB:

| | #2568 | Pacote BM |
|---|---|---|
| Módulos no servidor | 13.730 | 13.805 |
| Código dos módulos, sem cópias | 105,5 MB | 106,1 MB |
| Código dos módulos, com cópias | 248,4 MB | 254,8 MB |
| JavaScript do servidor | 282,9 MB | 287,3 MB |
| Pico com teto de 4608 | 5.177 MB | 5.268 e 5.363 MB |

- O que mais cresceu, com cópias: `lib/importacao/motor.ts` (1,1 MB), `lib/compras/item-medida-server.ts` (0,3 MB) e
  `app/api/ia/acoes/route.ts` (0,3 MB).
- Em 38 builds da CI entre os dois, o pico ficou entre 5.497 e 5.770 MB, sem subir com o tempo.

**A causa:** o heap vivo da compilação fica perto de 3,5 GB. O resto é memória que o Node só recolhe quando o teto aperta.
Com teto de 5632 a sobra é grande e varia de uma rodada para outra.

**O que mudou:** o teto do heap na Vercel e no build do CI passou de 5632 para **4608 MB** (`HEAP_VERCEL_MB`). O código
gerado é o mesmo.

**Medição** (Pacote BM, regras da Vercel, 4 CPUs, build limpo, pico no log do build):

| Teto do heap | Pico | Terminou |
|---|---|---|
| 5632 | 5.671 MB | sim |
| 5120 | 5.490 MB | sim |
| **4608** | **5.268 MB** | sim |
| 4608, com `VERCEL=1` | 5.285 MB | sim |
| 4096 | 5.055 MB | sim |
| 3584 | 4.898 MB | sim |
| **4608, na master com o BN** (`7500e536f`) | **5.346 MB** | sim |

- **Folga:** o build termina com 3584. O teto de 4608 deixa 1 GB para crescer antes de "heap out of memory".
- **Tempo:** igual. Dois builds seguidos do mesmo código: 706 s com 5632 e 699 s com 4608.
- **Juntar mais módulos no arquivo comum não ajuda:** com o mínimo em 40 telas e 40 rotas, o pico deu 5.843 MB.

**O aviso de crescimento** (`scripts/memoria-do-build.mjs`), no log e no resumo do job do CI. Não reprova:
- **Pico acima de 5888 MB** (era 7168). A reprovação continua em 7680 MB.
- **Código compilado acima de 313 MB:** 5% a mais que os 298 MB de hoje. É igual em toda rodada, e o pico não é: perto do
  teto, o Node segura o pico e a compilação cresce sem aparecer nele.

**Quando o aviso aparecer:** procurar o que cresceu. Se for crescimento normal do produto, medir de novo e atualizar
`CODIGO_MEDIDO_MB`.

## Plano B

Se o build do CI reprovar pelo pico de memória, há duas saídas:
- **Enhanced Builds da Vercel:** máquina de build maior (mais memória e CPU). É **pago**, e a decisão é do Zé.
- **Baixar o mínimo de rotas** do arquivo comum (`ROTAS_PARA_O_COMUM`), medindo de novo a primeira chamada.

Para acompanhar, veja a linha "[build] Pico de memória" no log do build, na Vercel e no CI. Para repetir a medição local,
rode `VERCEL=1 npm run build`.

## 01/01/2027: a checagem de tipos em partes

**Problema:** o job Typecheck do Pacote BN (#2676) morreu com "JavaScript heap out of memory" no teto de 12288 MB.
Testes, build e robô passaram no mesmo commit. A master passava por margem: 12,1 GB de heap.

**A causa:** 5,87 milhões de tipos na master. Três testes criavam 2 milhões deles: guardavam numa variável
`PrismaClient` um cliente com eventos de log, e o `tsc` comparava as 396 tabelas (#2682, `as unknown as PrismaClient`).

**O que mudou:**
- O #2682 entrou no pacote.
- `npm run typecheck` chama `scripts/typecheck.mjs`, que confere o projeto em 3 partes, **um processo por parte**, um
  depois do outro. Os arquivos e as regras são os do `tsconfig.json`. O teto não subiu.
- Num processo só, a divisão não resolve: a memória da parte anterior não volta, e a terceira estourou os 12 GB.

**O que garante que nada fica sem conferir** (`tests/unit/typecheck-em-partes.test.ts`):
- o comando reprova se um arquivo ficar fora de todas as partes, ou em mais de uma;
- todo `.ts` e `.tsx` do repositório está em exatamente uma parte;
- os erros são os mesmos da checagem inteira;
- erro em qualquer parte, ou parte que não termina, reprova.

**Medição** (4 CPUs, 16 GB, pico do processo de cada parte):

| | Parte 1 | Parte 2 | Parte 3 | Total |
|---|---|---|---|---|
| Sem o #2682 | 7,3 GB, 202 s | 10,3 GB, 203 s | 10,1 GB, 207 s | 612 s |
| **Com o #2682** | 7,3 GB, 199 s | 8,6 GB, 153 s | **8,7 GB**, 151 s | 503 s |

### Cada parte carrega só o que usa

Nas 3 partes acima, cada processo carregava o projeto inteiro para conferir um terço dele. Agora carrega os seus arquivos, o
que eles importam e os que valem para o projeto todo (`.d.ts`, `declare global`, `declare module` e o que não é módulo). São
6 partes de tamanho parecido, em bytes. O teto de cada uma desceu de 12288 para **7168 MB**.

| | Pico do processo | Tempo |
|---|---|---|
| `tsc --noEmit` inteiro, com o #2682 | 10,9 GB de heap | 467 s |
| 3 partes, projeto inteiro em cada uma | 8,7 GB | 503 s |
| **6 partes, duas por vez (CI)** | **5,3 GB** | **381 s** |

- **Numa máquina de 8 GB:** `npm run typecheck` roda uma parte por vez. No CI, `FRIVO_TIPOS_PROCESSOS=2`.
- **Mesmos erros:** com cinco erros plantados (assinatura de `anoBR` trocada, tipo da sessão, tela, teste e semente), as
  partes e o `tsc` inteiro deram as mesmas 828 linhas.
- **Mesmos arquivos:** os 11.171 do programa inteiro estão na união das partes.

**O que pesa:** só carregar o cliente do Prisma (80 MB de tipos, 1,5 milhão de linhas, 396 tabelas) usa 1,9 GB em cada parte.
O primeiro arquivo que usa o cliente em cada parte aparece com cerca de 100 mil tipos: é o custo de entrada, não do arquivo.

**O aviso de crescimento** (`AVISO`, em `scripts/typecheck.mjs`), no log e no resumo do job. Não reprova:
- parte acima de 6144 MB (hoje, 5,3 GB);
- mais de 7,2 milhões de tipos na soma das partes (hoje, 6,57 milhões);
- um arquivo sozinho com mais de 300 mil tipos. O teste do #2682, com 1,9 milhão, apareceria aqui.

**Quando o aviso aparecer:** olhar os arquivos mais caros na linha "Peso". Se for crescimento normal do produto, subir
`PARTES` e medir de novo.
