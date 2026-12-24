# Tempo do CI: medição e o que mudou (22/12/2026)

## Antes

Medido nas 46 rodadas de CI de PR que passaram entre 01h e 09h30 UTC de 22/12, e nos jobs de 20 delas:

| | Mediana | p90 | Máximo |
|---|---|---|---|
| **CI do PR, do push ao verde** | **46 min** | — | 79 min |
| Fila: jobs esperando runner (shards) | 13,5 min | 31,4 min | 39,7 min |
| Fila: typecheck / build | 10,2 / 11,1 min | 31,9 / 19,0 min | |
| Execução: cada shard de teste | 12,7 min | 15,9 min | 17,2 min |
| Execução: build de produção | 11,8 min | 12,5 min | |
| Execução: typecheck | 5,6 min | 6,2 min | |
| Execução: robô de varredura (rápido) | 21,2 min | 23,8 min | 40,9 min |

**Para onde ia o tempo:**

- **Fila.** É o maior pedaço. A conta tem 20 runners simultâneos, e cada push de PR pedia 10 jobs e cerca de 115 min de runner: 6 shards de 12,7 min, build de 11,8, robô de 21,2 e typecheck de 5,6. Com 11 sessões abrindo PR, os jobs esperam a vez. Cada minuto de runner a menos por PR encurta a fila de todos.
- **`npm ci` em cada job:** 1,7 min × 10 jobs = 17 min de runner por PR.
- **`prisma db push` em cada arquivo de teste com Postgres:** 692 arquivos sobem o motor do Prisma para criar o próprio schema, de 3 a 4 s cada. Isso dá cerca de um terço do tempo dos shards.
- **Shards desiguais:** o `--shard=i/6` reparte por número de arquivos. Na mesma rodada, o shard mais leve teve 427 s de teste e o mais pesado 617 s.
- **Trabalho repetido entre jobs:**
  - O `next build` checava os tipos de novo (3,7 min), o que o job Typecheck já faz.
  - O robô compilava o build de produção de novo (7,1 min), o mesmo que o job de build já tinha feito.

## O que mudou (sem tirar nenhum teste nem checagem)

| Mudança | Onde | Ganho esperado |
|---|---|---|
| `node_modules` em cache pela chave do `package-lock.json`, com o Prisma Client gerado de novo a cada rodada | `.github/actions/dependencias` | ~1,3 min por job |
| O schema de cada teste sai do SQL do schema inteiro, gerado uma vez por rodada (`prisma migrate diff --from-empty`) e aplicado pelo psql numa transação. Só a chamada exata do push é trocada, e só em schema vazio; o resto segue no push de verdade | `tests/unit/helpers/schema-rapido.ts` | 3,6 s → 1,1 s por arquivo |
| Teste que cria um schema pelo push e outro pelo SQL e compara o catálogo inteiro: tabelas, colunas, padrões, restrições, índices, enums e sequências | `tests/unit/schema-rapido-pg.test.ts` | garante que o schema é o mesmo |
| Postgres do CI sem fsync, `synchronous_commit` e `full_page_writes`. O banco morre com o job | `.github/actions/postgres` | cada escrita dos testes |
| Shards divididos pelo tempo medido de cada arquivo (mediana de 4 rodadas). Todo arquivo cai em exatamente um shard, com teste | `scripts/ci/dividir-testes.mjs`, `tests/duracoes-testes.json` | o shard mais lento vira a média |
| O `next build` do CI não checa tipos de novo, porque o job Typecheck do mesmo portão roda `tsc` no projeto inteiro. Desde 24/12 o job segue as regras da Vercel: mesmo teto de memória, sem tipos, sem lint e sem o cache do webpack. O lint é um passo do job Typecheck (`npm run lint`, cerca de 1,5 min) | `ci.yml › build` (`FRIVO_BUILD_COMO_VERCEL`), `docs/build-memoria.md` | 3,7 min |
| O robô do PR roda com o build do job de build (artefato) e é chamado pelo CI. Um push novo cancela tudo junto. A varredura completa continua de madrugada e no manual | `ci.yml › robo`, `robo-varredura.yml` | −7 min de runner por PR |

O cancelamento da rodada antiga do mesmo PR já existia (`concurrency` com `cancel-in-progress`). Agora vale também para o robô, que passou a fazer parte da mesma rodada.

Para atualizar as medidas dos shards de vez em quando, com duas ou três rodadas:

```bash
node scripts/ci/atualizar-duracoes.mjs <id da rodada> <id de outra rodada>
```

## Depois

Medido na rodada 51034462561 do PR 1245 (a segunda, com o cache de `node_modules` já montado), em 22/12 entre 10h30 e 11h22 UTC, com as outras sessões abrindo PR ao mesmo tempo. É uma rodada só: as medianas de verdade saem das próximas.

| | Antes (mediana) | Depois |
|---|---|---|
| Execução: typecheck | 5,6 min | **3,8 min** |
| Execução: build de produção | 11,8 min | **8,3 min** |
| Execução: shards de teste (mediana / mais lento) | 12,7 / até 17,2 min | **10,6 / 12,2 min** |
| Execução: robô de varredura (rápido) | 21,2 min | **12,9 min** (sem compilar de novo) |
| Minutos de runner por push de PR | ~115 min | **~87 min (−25%)** |
| Fila até o primeiro job começar | 10 a 13,5 min | 14,1 min |
| **Do push ao verde** | **46 min** | **43,5 min** (fora os 8,6 min em que a rodada anterior, presa, segurou esta) |

**Leitura:**

- **A execução caiu em todos os jobs.** O caminho que decide o verde, sem fila, é o shard mais lento: foi de ~16 min (p90 do antes) para 12,2 min. Com os shards equilibrados (abaixo), a previsão é de ~10,5 min.
- **O tempo total ainda é decidido pela fila.** A conta tem 20 runners para 11 sessões. Os 25% a menos de runner por PR encurtam a fila de todos à medida que os PRs passam a usar o CI novo, mas numa rodada isolada o ganho aparece pouco. Só mais runners simultâneos (abaixo, custa dinheiro) tiram a fila do caminho.
- **Os shards saíram desiguais (7,9 a 12,2 min).** Os pesos de `tests/duracoes-testes.json` ainda eram da época do `db push`. Foram atualizados com as duas rodadas medidas, e a divisão prevista fica entre 1.204 e 1.249 s de teste por shard.
- **Rodada antiga presa.** Num push novo, a rodada anterior do PR não foi cancelada sozinha e segurou a nova por 8,6 min: o job do robô dela esperava runner. Só saiu com o cancelamento forçado (`force-cancel`). Se voltar a acontecer, o robô sai do `workflow_call` e vira um job comum do `ci.yml`.

## Se quiser ir além (custa dinheiro, não contratado)

- **GitHub Team** (US$ 4 por usuário por mês): sobe o limite de 20 para 60 jobs simultâneos. É o que mais ataca a fila com 11 sessões ao mesmo tempo.
- **Runners maiores** (cobrados por minuto, mesmo em repositório público). Por exemplo, um Linux de 8 núcleos sai a cerca de US$ 0,03 por minuto; com ~60 min de runner por PR, são cerca de US$ 2 por PR. Os valores são aproximados: confira na página de preços do GitHub Actions antes de decidir.

## Shards de 11 a 20 minutos (24/12/2026)

Na rodada do PR 2346, o shard 7 passou dos 20 minutos e caiu sem teste vermelho. O 4 levou 20 e o 6 levou 11. Medido em três rodadas (51650766706, 51651293890 e 51655627877):

- **Máquina.** O mesmo shard, com os mesmos arquivos, levou 18,5 min numa rodada e 12,7 na outra. Nenhuma divisão tira essa diferença.
- **Arquivos sem medida.** Cerca de 420 arquivos novos entravam com a mediana (3,5 s). Um deles, `importacao-arquivo-ruim-pg`, leva cerca de 210 s.
- **Desconto vencido.** A conta tirava 2,5 s de cada teste com Postgres, por causa do `db push` antigo. As medidas já eram de depois da troca, e 905 arquivos saíam mais leves do que são.

| | Antes | Depois |
|---|---|---|
| Tempo de teste por shard, sem a diferença das máquinas | 1.320 a 1.938 s | **1.700 a 1.720 s** |
| Limite do job | 20 min | **30 min** |

O que mudou: tempos de todos os 3.056 arquivos medidos de novo, sem o desconto vencido, e `atualizar-duracoes.mjs` desconta a velocidade de cada máquina. Nenhum teste saiu, e nenhum é pulado.

O "Depois" é a previsão pelos tempos medidos. Conferida em seis shards de uma rodada que não entrou na conta (PR 2347), a previsão nova errou até 4%, e a antiga até 27%. Falta a primeira rodada com a divisão nova.

## Playwright no robô: de 1 a 32 minutos (23/12/2026)

O passo leva 1 minuto quase sempre. Em 82 rodadas de 22 e 23/12, seis passaram de 6 minutos; a pior levou 32.

- **Causa.** Os navegadores baixaram em 10 segundos. O tempo foi nos pacotes do Ubuntu que eles pedem: 140 MB a 80 kB/s no espelho da Azure, com uma parada de 6 minutos.
- **Mudança** (`.github/actions/playwright`). Navegadores e pacotes ficam em cache, pela versão do Playwright. Cada tentativa tem limite de 5 minutos, e a segunda usa outro espelho e continua de onde a primeira parou.
- **Quando vale.** O cache é guardado fora dos PRs (no push da master e de madrugada) e serve para todos. Até a primeira rodada da master, só o limite e a nova tentativa atuam.
