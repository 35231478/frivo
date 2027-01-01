/**
 * Build na Vercel sem estourar a memória (hotfix do deploy do #288): na Vercel o next build não checa tipos nem
 * lint e usa um heap menor; no CI e local continua checando, com o heap que a checagem pede. Ver docs/build-memoria.md.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HEAP_COM_TIPOS_MB, HEAP_VERCEL_MB, comoNaVercel, nodeOptionsDoBuild } from "../../scripts/build.mjs";
import { CODIGO_AVISO_MB, CODIGO_MEDIDO_MB, MAQUINA_VERCEL_MB, PICO_AVISO_MB, PICO_MAXIMO_MB, acompanhar, avaliarPico, codigoCompilado, formatarAviso, memoriaDaArvore } from "../../scripts/memoria-do-build.mjs";

const raiz = new URL("../../", import.meta.url);
const ler = (f: string) => readFileSync(new URL(f, raiz), "utf8");

describe("heap do next build (scripts/build.mjs)", () => {
  it("na Vercel: o heap menor; no CI e local: o de quem checa os tipos", () => {
    expect(nodeOptionsDoBuild({ VERCEL: "1" })).toBe(`--max-old-space-size=${HEAP_VERCEL_MB}`);
    expect(nodeOptionsDoBuild({})).toBe(`--max-old-space-size=${HEAP_COM_TIPOS_MB}`);
    expect(nodeOptionsDoBuild({ VERCEL: "" })).toBe(`--max-old-space-size=${HEAP_COM_TIPOS_MB}`); // vazio = fora da Vercel
  });

  it("cabe na máquina de 8 GB da Vercel com folga; a checagem de tipos do next build (CI e local) com 12 GB", () => {
    // 24/12: a compilação morreu no teto de 4096 (deploy da e5517659d), antes do arquivo comum do servidor (01/01/2027).
    // Com ele, o build termina até com 3584; o teto de 4608 deixa 1 GB de folga e o pico perto de 5,4 GB
    expect(HEAP_VERCEL_MB).toBe(4608);
    expect(HEAP_VERCEL_MB - 3584).toBeGreaterThanOrEqual(1024);
    // 06/12: a checagem de tipos chegou a 6,6 GB de RSS na master e estourou o teto de 6 GB no CI (runner de 16 GB)
    // 20/12: chegou a 8,8 GB e estourou o teto de 8 GB (#1170); o runner tem 16 GB e a compilação já terminou
    expect(HEAP_COM_TIPOS_MB).toBe(12288);
  });

  it("o build do CI usa o MESMO teto da Vercel: o que estoura lá estoura antes aqui (e5517659d passou no CI com 12 GB)", () => {
    expect(comoNaVercel({ VERCEL: "1" })).toBe(true);
    expect(comoNaVercel({ FRIVO_BUILD_COMO_VERCEL: "1" })).toBe(true);
    expect([{}, { VERCEL: "" }, { FRIVO_BUILD_COMO_VERCEL: "0" }].map(comoNaVercel)).toEqual([false, false, false]);
    for (const NODE_OPTIONS of [undefined, "--max_old_space_size=8192", "--max-old-space-size=12288 --trace-warnings"]) {
      expect(nodeOptionsDoBuild({ FRIVO_BUILD_COMO_VERCEL: "1", NODE_OPTIONS })).toBe(nodeOptionsDoBuild({ VERCEL: "1", NODE_OPTIONS }));
    }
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
    expect(semCacheDoWebpack({ FRIVO_BUILD_COMO_VERCEL: "1" }, false)).toBe(true); // job de build do CI
    expect(semCacheDoWebpack({ FRIVO_BUILD_COMO_VERCEL: "1" }, true)).toBe(false);
    expect(semCacheDoWebpack({ FRIVO_BUILD_SEM_CACHE: "1" }, false)).toBe(true);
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

  it("local o next build continua checando os tipos; o lint é só o npm run lint", async () => {
    vi.stubEnv("VERCEL", "");
    const c = await carregar();
    expect(c.typescript?.ignoreBuildErrors).toBe(false);
    expect(c.eslint?.ignoreDuringBuilds).toBe(true);
  });

  it("no build do CI (FRIVO_BUILD_COMO_VERCEL=1) valem as regras da Vercel: sem tipos (job Typecheck do mesmo portão) e sem lint", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("FRIVO_BUILD_COMO_VERCEL", "1");
    const c = await carregar();
    expect(c.typescript?.ignoreBuildErrors).toBe(true);
    expect(c.eslint?.ignoreDuringBuilds).toBe(true);
    const ci = ler(".github/workflows/ci.yml");
    const build = ci.slice(ci.indexOf("\n  build:"), ci.indexOf("\n  robo:"));
    expect(build).toMatch(/FRIVO_BUILD_COMO_VERCEL: 1/);
    expect(ci.split("FRIVO_BUILD_COMO_VERCEL: 1")).toHaveLength(2); // só no job de build
    expect(ci).not.toMatch(/FRIVO_BUILD_SEM_(TIPOS|CACHE)/); // uma regra só, a da Vercel
    expect(ci).toMatch(/needs: \[typecheck, testes, build\]/);
  });

  it("FRIVO_BUILD_SEM_TIPOS=1 pula os tipos", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("FRIVO_BUILD_COMO_VERCEL", "");
    vi.stubEnv("FRIVO_BUILD_SEM_TIPOS", "1");
    const c = await carregar();
    expect(c.typescript?.ignoreBuildErrors).toBe(true);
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

  it("o lint roda no job Typecheck, exigido pelo portão, com configuração de verdade (sem ela o next lint não confere nada)", () => {
    const ci = ler(".github/workflows/ci.yml");
    const typecheck = ci.slice(ci.indexOf("\n  typecheck:"), ci.indexOf("\n  testes:"));
    expect(typecheck).toContain("- run: npm run lint -- --quiet");
    expect(typecheck).not.toMatch(/npm run lint.*\|\| true/);
    expect(ci).toMatch(/needs: \[typecheck, testes, build\]/);
    const regras = JSON.parse(ler(".eslintrc.json")) as { extends: string[]; rules: Record<string, string> };
    expect(regras.extends).toContain("next/core-web-vitals");
    expect(Object.keys(regras.rules).filter((r) => r.startsWith("react-hooks/"))).toEqual([]);
  });

  it("o CI mantém o job Typecheck (os tipos do projeto inteiro) no portão único", () => {
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toMatch(/- run: npm run typecheck/);
    expect(ci).toMatch(/needs: \[typecheck, testes, build\]/);
    // Os tipos do projeto inteiro, em partes desde 01/01/2027: de uma vez, passaram dos 12 GB (o runner tem 16 GB). Que as
    // partes acham os mesmos erros do tsc --noEmit é o typecheck-em-partes.test.ts
    const tc = JSON.parse(ler("package.json")).scripts.typecheck as string;
    expect(tc).toMatch(/ scripts\/typecheck\.mjs$/);
    // Cada parte cabe em 8 GB. Duas por vez, só no CI, que tem 16
    expect(tc).toMatch(/--max-old-space-size=7168/);
    expect(ci).toMatch(/- run: npm run typecheck\n\s+env:\n\s+FRIVO_TIPOS_PROCESSOS: 2\n/);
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

describe("pico de memória do build (scripts/memoria-do-build.mjs)", () => {
  it("soma o processo do build e todos os descendentes, e deixa de fora o resto da máquina", () => {
    const processos = [
      { pid: 30, pai: 20, mb: 4000 }, // neto antes do filho na lista
      { pid: 10, pai: 1, mb: 200 },
      { pid: 20, pai: 10, mb: 300 },
      { pid: 21, pai: 10, mb: 50 },
      { pid: 99, pai: 1, mb: 9000 },
    ];
    expect(memoriaDaArvore(10, processos)).toEqual({ soma: 4550, maior: 4000 });
  });

  it("guarda o maior pico da rodada e ignora a leitura feita depois que o build terminou", () => {
    const leituras = [[{ pid: 5, pai: 1, mb: 100 }], [{ pid: 5, pai: 1, mb: 900.4 }, { pid: 6, pai: 5, mb: 100 }], [{ pid: 5, pai: 1, mb: 10 }], [{ pid: 7, pai: 1, mb: 9999 }]];
    const m = acompanhar(5, { ler: () => leituras.shift()!, intervalo: 1_000_000 });
    for (let i = 0; i < 4; i++) m.medir();
    expect(m.parar()).toEqual({ soma: 1000, maior: 900 });
    expect(acompanhar(5, { ler: () => [], intervalo: 1_000_000 }).parar()).toBeNull();
  });

  it("acima da faixa medida avisa que cresceu; com menos de 0,5 GB livre dos 8 da Vercel reprova", () => {
    expect([PICO_AVISO_MB, PICO_MAXIMO_MB]).toEqual([5888, 7680]);
    expect(MAQUINA_VERCEL_MB - PICO_MAXIMO_MB).toBe(512);
    expect(HEAP_VERCEL_MB).toBeLessThan(PICO_AVISO_MB);
    const ver = (soma: number) => { const r = avaliarPico({ soma, maior: 5000 }); return [r.cabe, r.avisos.length]; };
    expect(ver(5888)).toEqual([true, 0]);
    expect(ver(5889)).toEqual([true, 1]);
    expect(ver(7680)).toEqual([true, 1]);
    expect(ver(7681)).toEqual([false, 1]);
    expect(avaliarPico({ soma: 7681, maior: 5000 }).linhas[0]).toContain("7681 MB");
    expect(avaliarPico(null)).toMatchObject({ cabe: true, avisos: [] });
  });

  it("o código compilado que cresce mais de 5% avisa, e nunca reprova", () => {
    expect(CODIGO_AVISO_MB).toBe(Math.round(CODIGO_MEDIDO_MB * 1.05));
    const ver = (mb: number) => avaliarPico({ soma: 5000, maior: 4800 }, mb);
    expect(ver(CODIGO_AVISO_MB).avisos).toEqual([]);
    expect(ver(CODIGO_AVISO_MB + 1)).toMatchObject({ cabe: true, avisos: [expect.stringContaining(`${CODIGO_AVISO_MB + 1} MB`)] });
    expect(avaliarPico({ soma: 6000, maior: 4800 }, CODIGO_AVISO_MB + 1).avisos).toHaveLength(2);
  });

  it("soma só o JavaScript do servidor e do navegador; sem build, nada", () => {
    const pasta = mkdtempSync(path.join(tmpdir(), "codigo-"));
    try {
      expect(codigoCompilado(pasta)).toBeNull();
      for (const d of [".next/server/app/x", ".next/static", ".next/cache"]) mkdirSync(path.join(pasta, d), { recursive: true });
      const mb = (n: number) => Buffer.alloc(n << 20, 32);
      writeFileSync(path.join(pasta, ".next/server/app/x/a.js"), mb(3));
      writeFileSync(path.join(pasta, ".next/static/b.js"), mb(2));
      writeFileSync(path.join(pasta, ".next/server/a.js.map"), mb(4));
      writeFileSync(path.join(pasta, ".next/cache/c.js"), mb(4));
      expect(codigoCompilado(pasta)).toBe(5);
    } finally { rmSync(pasta, { recursive: true, force: true }); }
  });

  it("no GitHub Actions o aviso sai como anotação do job; fora dele, como linha do log", () => {
    expect(formatarAviso("cresceu", { GITHUB_ACTIONS: "true" })).toBe("::warning title=Peso do projeto::cresceu");
    expect(formatarAviso("cresceu", {})).toBe("[build] cresceu");
  });

  it("mede um processo de verdade com filho (Linux)", async () => {
    if (process.platform !== "linux") return;
    const { spawn } = await import("node:child_process");
    const neto = "const b=Buffer.alloc(150<<20,1);setTimeout(()=>b.length,20000)";
    const pai = spawn(process.execPath, ["-e", `require("child_process").spawn(process.execPath,["-e",${JSON.stringify(neto)}]);setTimeout(()=>{},20000)`], { detached: true });
    try {
      const m = acompanhar(pai.pid!, { intervalo: 100 });
      await new Promise((f) => setTimeout(f, 2500));
      const pico = m.parar()!;
      expect(pico.maior).toBeGreaterThan(150);
      expect(pico.soma).toBeGreaterThan(pico.maior + 20);
    } finally { process.kill(-pai.pid!, "SIGKILL"); }
  });
});

describe("arquivo comum no servidor: só o escritório", () => {
  const carregar = () => import("../../next.config");
  const grupo = (name: string | null, ...pais: any[]) => ({ name, parentsIterable: pais });
  const pedaco = (name: string | null, ...grupos: any[]) => ({ name, groupsIterable: grupos });

  it("separa as telas e as rotas do escritório do app do técnico, do portal, da entrada e dos links públicos", async () => {
    const { telaDoEscritorio, rotaDoEscritorio } = await carregar();
    expect(["app/(dashboard)/ordens/page", "app/(dashboard)/@camada/(.)ordens/[id]/page"].every(telaDoEscritorio)).toBe(true);
    for (const fora of ["app/tecnico/page", "app/(portal)/portal/login/page", "app/(publico)/orcamento/[token]/page", "app/(auth)/login/page", "app/offline/page", "app/(dashboard)/layout", "middleware"]) {
      expect(telaDoEscritorio(fora), fora).toBe(false);
    }
    expect(["app/api/ordens/route", "app/api/ordens/[...rota]/route", "app/api/tecnicos/route"].every(rotaDoEscritorio)).toBe(true);
    for (const fora of ["app/api/tecnico/meu-dia/route", "app/api/portal/boletos/route", "app/api/publico/orcamento/[token]/route", "app/api/qr/[token]/route", "app/api/auth/[...nextauth]/route", "app/api/portal-auth/[...nextauth]/route", "app/api/cron/arts/route", "app/(publico)/relatorio/[token]/pdf/route"]) {
      expect(rotaDoEscritorio(fora), fora).toBe(false);
    }
  });

  it("as pastas de fora existem: renomear uma delas sem mudar a lista a poria no arquivo do escritório", async () => {
    const { API_FORA_DO_ESCRITORIO } = await carregar();
    expect(API_FORA_DO_ESCRITORIO.filter((p) => !existsSync(new URL(`app/api/${p}`, raiz)))).toEqual([]);
  });

  it("a rota agrupada (pedaço sem nome) segue o grupo que a pede; se alguém de fora também pede, fica fora", async () => {
    const { PEDACOS_DO_SERVIDOR: g } = await carregar();
    const escritorio = grupo("app/api/ordens/[...rota]/route"), tecnico = grupo("app/api/tecnico/[...rota]/route");
    const qual = (p: any) => (["comumTelas", "comumRotas", "restoTelas", "restoRotas", "foraDoEscritorio"] as const).filter((n) => g[n].chunks(p));
    expect(qual(pedaco(null, grupo(null, escritorio)))).toEqual(["comumRotas", "restoRotas"]);
    expect(qual(pedaco(null, grupo(null, grupo(null, escritorio))))).toEqual(["comumRotas", "restoRotas"]);
    expect(qual(pedaco(null, grupo(null, tecnico)))).toEqual(["foraDoEscritorio"]);
    expect(qual(pedaco(null, grupo(null, escritorio, tecnico)))).toEqual(["foraDoEscritorio"]);
    expect(qual(pedaco("app/(dashboard)/ordens/page", grupo("app/(dashboard)/ordens/page")))).toEqual(["comumTelas", "restoTelas"]);
    expect(qual(pedaco("app/tecnico/page", grupo("app/tecnico/page")))).toEqual(["foraDoEscritorio"]);
  });

  it("pedaços que se pedem em círculo não travam a busca", async () => {
    const { PEDACOS_DO_SERVIDOR: g } = await carregar();
    const a = grupo(null), b = grupo(null, a, grupo("app/api/ordens/route")); a.parentsIterable.push(b);
    expect(g.comumRotas.chunks(pedaco(null, a))).toBe(true);
  });

  it("só no servidor de produção: navegador, middleware e next dev ficam como estão", async () => {
    const { juntarRepetidosNoServidor, PEDACOS_DO_SERVIDOR } = await carregar();
    const rodar = (dev: boolean, nextRuntime?: string) => { const c = { optimization: { splitChunks: { cacheGroups: { framework: 1 } } as any } }; juntarRepetidosNoServidor(c, { dev, nextRuntime }); return c.optimization.splitChunks.cacheGroups; };
    expect(rodar(false, "nodejs")).toEqual({ framework: 1, ...PEDACOS_DO_SERVIDOR });
    for (const r of [rodar(true, "nodejs"), rodar(false, "edge"), rodar(false)]) expect(r).toEqual({ framework: 1 });
    expect(() => juntarRepetidosNoServidor({ optimization: { splitChunks: false } }, { dev: false, nextRuntime: "nodejs" })).not.toThrow();
  });
});
