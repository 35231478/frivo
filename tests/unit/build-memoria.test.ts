/**
 * Build na Vercel sem estourar a memória (hotfix do deploy do #288): na Vercel o next build não checa tipos nem
 * lint e usa um heap menor; no CI e local continua checando, com o heap que a checagem pede. Ver docs/build-memoria.md.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEAP_COM_TIPOS_MB, HEAP_VERCEL_MB, nodeOptionsDoBuild } from "../../scripts/build.mjs";

const raiz = new URL("../../", import.meta.url);
const ler = (f: string) => readFileSync(new URL(f, raiz), "utf8");

describe("heap do next build (scripts/build.mjs)", () => {
  it("na Vercel: o heap menor; no CI e local: o de quem checa os tipos", () => {
    expect(nodeOptionsDoBuild({ VERCEL: "1" })).toBe(`--max-old-space-size=${HEAP_VERCEL_MB}`);
    expect(nodeOptionsDoBuild({})).toBe(`--max-old-space-size=${HEAP_COM_TIPOS_MB}`);
    expect(nodeOptionsDoBuild({ VERCEL: "" })).toBe(`--max-old-space-size=${HEAP_COM_TIPOS_MB}`); // vazio = fora da Vercel
  });

  it("cabe na máquina de 8 GB da Vercel com folga; a checagem de tipos do next build (CI e local) com 12 GB", () => {
    // 24/12: a compilação morreu no teto de 4096 (deploy da e5517659d); acima de 6144 não sobra 1 GB dos 8 da máquina
    expect(HEAP_VERCEL_MB).toBe(5632);
    expect(8192 - HEAP_VERCEL_MB).toBeGreaterThanOrEqual(2048);
    // 06/12: a checagem de tipos chegou a 6,6 GB de RSS na master e estourou o teto de 6 GB no CI (runner de 16 GB)
    // 20/12: chegou a 8,8 GB e estourou o teto de 8 GB (#1170); o runner tem 16 GB e a compilação já terminou
    expect(HEAP_COM_TIPOS_MB).toBe(12288);
  });

  it("na Vercel o teto é sempre o do script: o herdado sai, com hífen OU underline (o painel tinha --max_old_space_size=8192)", () => {
    // 16/12: o painel da Vercel tinha --max_old_space_size=8192; o regex antigo só via o hífen e o NODE_OPTIONS ia com dois tetos
    expect(nodeOptionsDoBuild({ VERCEL: "1", NODE_OPTIONS: "--max_old_space_size=8192" })).toBe(`--max-old-space-size=${HEAP_VERCEL_MB}`);
    expect(nodeOptionsDoBuild({ VERCEL: "1", NODE_OPTIONS: "--max-old-space-size=3000" })).toBe(`--max-old-space-size=${HEAP_VERCEL_MB}`);
    expect(nodeOptionsDoBuild({ VERCEL: "1", NODE_OPTIONS: "--max_old_space_size 8192 --trace-warnings --max-old-space-size=6144" }))
      .toBe(`--trace-warnings --max-old-space-size=${HEAP_VERCEL_MB}`);
    expect(nodeOptionsDoBuild({ VERCEL: "1", NODE_OPTIONS: " --trace-warnings " })).toBe(`--trace-warnings --max-old-space-size=${HEAP_VERCEL_MB}`);
    // um valor só: o build worker herda o NODE_OPTIONS e fica com o mesmo teto
    expect(nodeOptionsDoBuild({ VERCEL: "1", NODE_OPTIONS: "--max_old_space_size=8192" }).match(/max[-_]old[-_]space[-_]size/g)).toHaveLength(1);
  });

  it("fora da Vercel (CI e máquina local) um teto já no NODE_OPTIONS vale, com hífen ou underline; as outras opções ficam", () => {
    expect(nodeOptionsDoBuild({ NODE_OPTIONS: "--max-old-space-size 5000 --trace-warnings" })).toBe("--max-old-space-size 5000 --trace-warnings");
    expect(nodeOptionsDoBuild({ NODE_OPTIONS: "--max_old_space_size=5000" })).toBe("--max_old_space_size=5000");
    expect(nodeOptionsDoBuild({ NODE_OPTIONS: "--trace-warnings" })).toBe(`--trace-warnings --max-old-space-size=${HEAP_COM_TIPOS_MB}`);
  });

  it("cache do webpack desligado no build de produção da Vercel e no job de build do CI; local e next dev continuam com ele", async () => {
    const { semCacheDoWebpack } = await import("../../next.config");
    expect(semCacheDoWebpack({ VERCEL: "1" }, false)).toBe(true);
    expect(semCacheDoWebpack({ VERCEL: "1" }, true)).toBe(false); // next dev
    expect(semCacheDoWebpack({ FRIVO_BUILD_SEM_CACHE: "1" }, false)).toBe(true); // job de build do CI
    expect(semCacheDoWebpack({ FRIVO_BUILD_SEM_CACHE: "1" }, true)).toBe(false);
    expect(semCacheDoWebpack({}, false)).toBe(false); // local
    expect(semCacheDoWebpack({ VERCEL: "" }, false)).toBe(false);
    expect(ler("next.config.ts")).toMatch(/if \(semCacheDoWebpack\(process\.env, dev\)\) config\.cache = false;/);
    vi.resetModules(); // o next.config é lido de novo nos testes abaixo, com o VERCEL de cada um
  });

  it("o npm run build passa pelo script (a Vercel roda o npm run build) e o CI não fixa outro heap por fora", () => {
    const pkg = JSON.parse(ler("package.json"));
    expect(pkg.scripts.build).toBe("prisma generate && node scripts/build.mjs");
    expect(ler(".github/workflows/ci.yml")).not.toMatch(/max-old-space-size/);
  });
});

describe("next.config: tipos e lint no next build", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const carregar = async () => (await import("../../next.config")).default as { typescript?: { ignoreBuildErrors?: boolean }; eslint?: { ignoreDuringBuilds?: boolean } };

  it("na Vercel não repete tipos e lint (o job Typecheck do CI é o portão)", async () => {
    vi.stubEnv("VERCEL", "1");
    const c = await carregar();
    expect(c.typescript?.ignoreBuildErrors).toBe(true);
    expect(c.eslint?.ignoreDuringBuilds).toBe(true);
  });

  it("fora da Vercel (CI e local) o next build continua checando", async () => {
    vi.stubEnv("VERCEL", "");
    const c = await carregar();
    expect(c.typescript?.ignoreBuildErrors).toBe(false);
    expect(c.eslint?.ignoreDuringBuilds).toBe(false);
  });

  it("no CI (FRIVO_BUILD_SEM_TIPOS=1) o build pula só os tipos, que o job Typecheck do mesmo portão checa; o lint fica", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("FRIVO_BUILD_SEM_TIPOS", "1");
    const c = await carregar();
    expect(c.typescript?.ignoreBuildErrors).toBe(true);
    expect(c.eslint?.ignoreDuringBuilds).toBe(false);
    const ci = ler(".github/workflows/ci.yml");
    const build = ci.slice(ci.indexOf("\n  build:"), ci.indexOf("\n  robo:"));
    expect(build).toMatch(/FRIVO_BUILD_SEM_TIPOS: 1/);
    expect(ci.split("FRIVO_BUILD_SEM_TIPOS: 1")).toHaveLength(2); // só no job de build
    expect(build).toMatch(/FRIVO_BUILD_SEM_CACHE: 1/);
    expect(ci.split("FRIVO_BUILD_SEM_CACHE: 1")).toHaveLength(2);
    expect(ci).toMatch(/needs: \[typecheck, testes, build\]/);
  });

  it("na Vercel um processo só gera as páginas (sobra memória para a coleta dos arquivos); CI e local ficam no padrão", async () => {
    type Cpus = { experimental?: { cpus?: number } };
    vi.stubEnv("VERCEL", "1");
    expect((await carregar() as Cpus).experimental?.cpus).toBe(1);
    vi.resetModules();
    vi.stubEnv("VERCEL", "");
    expect((await carregar() as Cpus).experimental).not.toHaveProperty("cpus");
  });

  it("compila num processo à parte (devolve a memória antes das páginas) e com a otimização de memória do webpack", async () => {
    const c = (await import("../../next.config")).default as { experimental?: { webpackBuildWorker?: boolean; webpackMemoryOptimizations?: boolean } };
    expect(c.experimental?.webpackBuildWorker).toBe(true);
    expect(c.experimental?.webpackMemoryOptimizations).toBe(true);
  });

  it("o CI mantém o job Typecheck (tsc --noEmit) no portão único", () => {
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toMatch(/- run: npm run typecheck/);
    expect(ci).toMatch(/needs: \[typecheck, testes, build\]/);
    // O typecheck é o tsc inteiro, sem emitir nada; com o mesmo heap do build no CI, 12 GB: a master passou de 10 GB no tsc em 23/12 (o runner tem 16 GB)
    const tc = JSON.parse(ler("package.json")).scripts.typecheck as string;
    expect(tc).toMatch(/(^|\/)tsc --noEmit$/);
    expect(tc).toMatch(/--max-old-space-size=12288/);
  });

  it("o Postgres dos testes não depende de um registro só (Docker Hub deu 429; o espelho da AWS, Data limit exceeded)", () => {
    const ci = ler(".github/workflows/ci.yml");
    // nada de "services:" com imagem fixa: o job usa a ação que tenta os espelhos
    expect([...ci.matchAll(/^\s*image:\s*(\S+)/gm)]).toHaveLength(0);
    expect(ci).toMatch(/uses: \.\/\.github\/actions\/postgres/);
    const acao = ler(".github/actions/postgres/action.yml");
    for (const img of ["public.ecr.aws/docker/library/postgres:16", "mirror.gcr.io/library/postgres:16", "docker.io/library/postgres:16"]) expect(acao).toContain(img);
    expect(acao).toMatch(/max_locks_per_transaction/);
  });

  it("todo checkout do CI tem nova tentativa (503 do GitHub derrubava o job)", () => {
    const ci = ler(".github/workflows/ci.yml");
    const jobs = ["typecheck", "testes", "build"];
    expect(ci.match(/id: checkout1\n\s+continue-on-error: true/g)).toHaveLength(jobs.length);
    expect(ci.match(/if: steps\.checkout1\.outcome == 'failure' && steps\.checkout2\.outcome == 'failure'\n/g)?.length).toBeGreaterThanOrEqual(jobs.length);
  });
});
