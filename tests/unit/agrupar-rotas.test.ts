/**
 * Rotas de app/api agrupadas no build (limite de 2.048 rotas por deploy da Vercel, docs/limite-de-rotas-vercel.md):
 * TODAS as rotas dinâmicas do disco, conferidas contra o roteador do próprio Next, com e sem o agrupamento.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { getSortedRoutes } from "next/dist/shared/lib/router/utils";
import { getRouteMatcher } from "next/dist/shared/lib/router/utils/route-matcher";
import { getRouteRegex } from "next/dist/shared/lib/router/utils/route-regex";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DIARIO, TETO_FRIVO, agrupar, contar, desfazer, deveAgrupar, entradasNaVercel, fonteDoGrupo, lerRotas, planejar } from "../../scripts/agrupar-rotas.mjs";
import { despachante } from "@/lib/http/despachante-rotas";

const RAIZ = path.resolve(__dirname, "../..");
type Rota = { arquivo: string; padrao: string; prefixo: string; fora: string | null; maxDuration: number | null };
const rotas = lerRotas(RAIZ) as Rota[];
const grupos = planejar(rotas) as { prefixo: string; arquivo: string; proprias: Rota[]; rotas: Rota[]; maxDuration: number | null }[];
const listar = (dir: string): string[] => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)));
const fixas = new Set(listar(path.join(RAIZ, "app/api")).filter((a) => /(^|\/)route\.tsx?$/.test(a) && !a.includes("[")).map((a) => path.posix.dirname(a)));

/** O roteador do Next com uma lista de padrões: o primeiro, na ordem dele, cujo regex casa */
function roteadorDoNext(padroes: string[]) {
  const porInicio = new Map<string, { padrao: string; casa: ReturnType<typeof getRouteMatcher> }[]>();
  for (const p of getSortedRoutes(padroes.map((x) => `/api/${x}`))) {
    const padrao = p.slice("/api/".length), inicio = padrao.split("/")[0];
    porInicio.set(inicio, [...(porInicio.get(inicio) ?? []), { padrao, casa: getRouteMatcher(getRouteRegex(p)) }]);
  }
  return (caminho: string) => {
    for (const r of porInicio.get(caminho.split("/")[0]) ?? []) {
      const params = r.casa(`/api/${caminho}`);
      if (params) return { padrao: r.padrao, params: { ...params } as Record<string, unknown> };
    }
    return null;
  };
}
const semGrupo = roteadorDoNext(rotas.map((r) => r.padrao));
const agrupadas = new Set(grupos.flatMap((g) => g.proprias.map((r) => r.padrao)));
const comGrupo = roteadorDoNext([...rotas.map((r) => r.padrao).filter((p) => !agrupadas.has(p)), ...grupos.map((g) => `${g.prefixo}/[...rota]`)]);

/** O despachante de verdade de cada grupo, com módulos que só dizem quem atendeu e com o quê */
const atende = new Map(grupos.map((g) => [`${g.prefixo}/[...rota]`, despachante(g.prefixo, g.rotas.map((r) => [r.padrao, async () => ({
  GET: async (req: Request, { params }: { params: Promise<Record<string, unknown>> }) => { achado = { padrao: r.padrao, params: await params, req }; return new Response("ok"); },
})] as const))]));
let achado: { padrao: string; params: Record<string, unknown>; req: Request } | null = null;

/** A mesma prova com uma lista inventada: [o Next sem grupo, o Next com grupo + despachante] */
async function comLista(padroes: string[], caminho: string) {
  const lista = padroes.map((padrao) => ({ padrao, prefixo: padrao.split("/[")[0], arquivo: `app/api/${padrao}/route.ts`, fora: null, maxDuration: null }));
  const gs = planejar(lista) as typeof grupos;
  const dentro = new Set(gs.flatMap((g) => g.proprias.map((r) => r.padrao)));
  const next = roteadorDoNext([...padroes.filter((x) => !dentro.has(x)), ...gs.map((g) => `${g.prefixo}/[...rota]`)])(caminho);
  const g = gs.find((x) => `${x.prefixo}/[...rota]` === next?.padrao);
  let depois: unknown = next;
  if (g) await despachante(g.prefixo, g.rotas.map((r) => [r.padrao, async () => ({ GET: async (_: Request, c: { params: Promise<unknown> }) => { depois = { padrao: r.padrao, params: await c.params }; return new Response(null); } })] as const))
    .GET(new Request(`http://x/api/${caminho}`), { params: Promise.resolve(next!.params) });
  return [roteadorDoNext(padroes)(caminho), depois];
}

async function atendeComGrupo(caminho: string) {
  const next = comGrupo(caminho);
  const grupo = next && atende.get(next.padrao);
  if (!grupo) return next;
  achado = null;
  const req = new NextRequest(`http://frivo.local/api/${caminho}?q=1`);
  try { await grupo.GET(req, { params: Promise.resolve(next.params) }); } catch (e) {
    if ((e as { digest?: string }).digest !== "NEXT_HTTP_ERROR_FALLBACK;404") throw e;
    return null;
  }
  expect(achado!.req).toBe(req); // a mesma requisição, não uma cópia
  return { padrao: achado!.padrao, params: achado!.params };
}

/** Os nomes fixos que disputam com um [x]: os irmãos dele em qualquer rota (dinâmica ou fixa) do mesmo começo */
const irmaos = new Map<string, Set<string>>();
for (const p of [...rotas.map((r) => r.padrao), ...fixas]) p.split("/").forEach((s, i, t) => {
  if (i === 0 || s.startsWith("[")) return;
  const k = `${t[0]}|${i}`;
  irmaos.set(k, (irmaos.get(k) ?? new Set()).add(s));
});
const VALORES = ["cmxyl34iz00007dsm", encodeURIComponent("São João & Cia 50%"), encodeURIComponent("peça/dutos #2"), "a+b=c@d,e;f", "a%20b"];

function caminhosDe(padrao: string): string[] {
  const partes = padrao.split("/");
  const montar = (v: (i: number) => string) => partes.map((s, i) => (s.startsWith("[...") ? `${v(i)}/${v(i)}` : s.startsWith("[") ? v(i) : s)).join("/");
  const bases = VALORES.map((v) => montar(() => v));
  const disputas = partes.flatMap((s, i) => (s.startsWith("[") ? [...(irmaos.get(`${partes[0]}|${i}`) ?? [])].map((f) => montar((j) => (j === i ? f : "x1"))) : []));
  const inteiro = bases[1];
  return [...bases, ...disputas, `${inteiro}/x`, `${inteiro}/x/y`, inteiro.split("/").slice(0, -1).join("/")];
}

describe("o despachante escolhe o que o Next escolheria", () => {
  it("todas as rotas dinâmicas do disco: o mesmo arquivo e os mesmos params, com acento, espaço, barra e nomes que disputam", async () => {
    expect(rotas.length).toBeGreaterThan(500);
    const caminhos = new Set(rotas.flatMap((r) => caminhosDe(r.padrao)).filter((c) => c.includes("/") && !fixas.has(c)));
    const diferentes: unknown[] = [];
    const vistas = new Set<string>();
    for (const c of caminhos) {
      const antes = semGrupo(c), depois = await atendeComGrupo(c);
      if (antes) vistas.add(antes.padrao);
      if (JSON.stringify(antes) !== JSON.stringify(depois)) diferentes.push({ c, antes, depois });
    }
    expect(diferentes.slice(0, 5)).toEqual([]);
    expect(rotas.filter((r) => !vistas.has(r.padrao)).map((r) => r.padrao)).toEqual([]); // nenhuma rota ficou sem prova
    expect(caminhos.size).toBeGreaterThan(5000);
  }, 60_000);

  it("prefixos que competem: contratos/itens/[itemId] e contratos/[id]/itens", async () => {
    const lista = ["contratos/[id]", "contratos/[id]/itens", "contratos/[id]/itens/[itemId]", "contratos/itens/[itemId]"];
    for (const l of [lista, [...lista, "contratos/itens/[itemId]/copia"]]) { // contratos/itens sozinha (solta) e em grupo
      const casos: [string, string, object][] = [
        ["contratos/itens/i%C3%A7%209", "contratos/itens/[itemId]", { itemId: "iç 9" }],
        ["contratos/itens/itens", "contratos/itens/[itemId]", { itemId: "itens" }],
        ["contratos/c1/itens", "contratos/[id]/itens", { id: "c1" }],
        ["contratos/itens/itens/i9", "contratos/[id]/itens/[itemId]", { id: "itens", itemId: "i9" }],
      ];
      for (const [caminho, padrao, params] of casos) expect(await comLista(l, caminho), caminho).toEqual([{ padrao, params }, { padrao, params }]);
    }
    // o grupo de dentro (pmocs/laudos) cai na rota de fora (pmocs/[id]/…) quando nenhuma dele serve, como no Next
    expect(await atendeComGrupo("pmocs/laudos/historico")).toEqual(semGrupo("pmocs/laudos/historico"));
    expect(await atendeComGrupo("pmocs/laudos/ocorrencias/o1/os")).toEqual({ padrao: "pmocs/[id]/ocorrencias/[ocorrenciaId]/os", params: { id: "laudos", ocorrenciaId: "o1" } });
  });

  it("[...x] fica por último e leva o resto do caminho", async () => {
    const chamou: unknown[] = [];
    const linha = (p: string) => [p, async () => ({ GET: async (_: Request, c: { params: Promise<unknown> }) => { chamou.push([p, await c.params]); return new Response(null); } })] as const;
    const d = despachante("a", ["a/[...resto]", "a/[id]/fixo", "a/[id]/[outro]"].map(linha));
    for (const c of ["1/fixo", "1/2", "1/2/%C3%A9"]) await d.GET(new Request(`http://x/api/a/${c}`), { params: Promise.resolve({}) });
    expect(chamou).toEqual([["a/[id]/fixo", { id: "1" }], ["a/[id]/[outro]", { id: "1", outro: "2" }], ["a/[...resto]", { resto: ["1", "2", "é"] }]]);
  });
});

describe("métodos e erros", () => {
  const pedir = (modulo: object, metodo: "GET" | "HEAD" | "OPTIONS" | "POST" | "DELETE", url = "http://x/api/os/1/itens") =>
    despachante("os", [["os/[id]/itens", async () => modulo]])[metodo](new Request(url, { method: metodo }), { params: Promise.resolve({ rota: ["1", "itens"] }) });

  it("método que a rota não tem: 405; HEAD usa o GET; OPTIONS responde o Allow que o Next responderia", async () => {
    const GET = async () => new Response("corpo", { headers: { "x-rota": "get" } });
    expect((await pedir({ GET }, "POST")).status).toBe(405);
    expect((await pedir({ POST: GET }, "HEAD")).status).toBe(405);
    expect((await pedir({ GET }, "HEAD")).headers.get("x-rota")).toBe("get");
    const { autoImplementMethods } = await import("next/dist/server/route-modules/app-route/helpers/auto-implement-methods");
    for (const modulo of [{ GET }, { GET, POST: GET, DELETE: GET }, { PUT: GET }]) {
      const nosso = await pedir(modulo, "OPTIONS");
      const doNext = await (autoImplementMethods(modulo as never).OPTIONS as unknown as () => Response)();
      expect([nosso.status, nosso.headers.get("allow")]).toEqual([doNext.status, doNext.headers.get("allow")]);
    }
    expect((await pedir({ OPTIONS: GET }, "OPTIONS")).headers.get("x-rota")).toBe("get");
  });

  it("caminho sem rota: o notFound() do Next (404)", async () => {
    await expect(pedir({}, "GET", "http://x/api/os/1/nada")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  it("params: Promise com os valores também nela, e o endereço reescrito pela hospedagem usa o [...rota]", async () => {
    let ctx: any;
    const GET = async (_: Request, c: unknown) => { ctx = c; return new Response(null); };
    await pedir({ GET }, "GET", "http://x/api/os/a%2Fb/itens");
    expect(ctx.params).toBeInstanceOf(Promise);
    expect([ctx.params.id, await ctx.params]).toEqual(["a/b", { id: "a/b" }]);
    await pedir({ GET }, "GET", "http://x/outro-endereco");
    expect(await ctx.params).toEqual({ id: "1" });
  });

  it("redirect, notFound e exceção sobem como vieram; a exceção registra a rota de verdade, sem o valor (pode ser token)", async () => {
    const { redirect, notFound } = await import("next/navigation");
    const { vi } = await import("vitest");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(pedir({ GET: async () => redirect("/login") }, "GET")).rejects.toMatchObject({ digest: expect.stringMatching(/^NEXT_REDIRECT;/) });
    await expect(pedir({ GET: async () => notFound() }, "GET")).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(log).not.toHaveBeenCalled();
    const erro = new TypeError("quebrou");
    await expect(pedir({ GET: async () => { throw erro; } }, "GET", "http://x/api/os/TOKEN-SECRETO/itens")).rejects.toBe(erro);
    expect(log.mock.calls).toEqual([["[rota] GET /api/os/[id]/itens: TypeError"]]);
    log.mockRestore();
  });
});

describe("limite da Vercel", () => {
  it("GUARDA: rotas dinâmicas depois do agrupamento x 3 + 40 abaixo de 1.500 (a Vercel recusa o deploy acima de 2.048)", () => {
    const { antes, depois } = contar(RAIZ);
    expect(depois).toBeLessThan(antes);
    expect(entradasNaVercel(depois), `${depois} rotas dinâmicas depois de agrupar: ver docs/limite-de-rotas-vercel.md`).toBeLessThan(TETO_FRIVO);
  });

  it("agrupa todo prefixo com 2 ou mais rotas dinâmicas; ficam de fora o Auth.js e quem o Next precisa ver sozinho", () => {
    const porPrefixo = new Map<string, number>();
    for (const r of rotas) porPrefixo.set(r.prefixo, (porPrefixo.get(r.prefixo) ?? 0) + 1);
    expect(grupos.map((g) => g.prefixo).sort()).toEqual([...porPrefixo].filter(([p, n]) => n > 1 && !rotas.some((r) => r.prefixo === p && r.fora)).map(([p]) => p).sort());
    expect(rotas.filter((r) => /nextauth/.test(r.padrao)).every((r) => r.fora)).toBe(true);
  });

  it("o arquivo do grupo: force-dynamic, nodejs e o maior maxDuration do grupo, como número", () => {
    const g = grupos.find((x) => x.prefixo === "orcamentos")!;
    const maior = Math.max(...g.rotas.map((r) => r.maxDuration ?? 0));
    const fonte = fonteDoGrupo(g, new Set(g.proprias.map((r) => r.arquivo)));
    expect(maior).toBe(300);
    expect(fonte).toContain(`export const dynamic = "force-dynamic";\nexport const runtime = "nodejs";\nexport const maxDuration = 300;\n`);
    expect(fonte).toContain(`["orcamentos/[id]", () => import("@/app/api/orcamentos/[id]/rota")],`);
  });

  it("tempo do grupo: rota que não declara maxDuration nunca fica com menos que os 300 s do projeto na Vercel", () => {
    const tempo = (...duracoes: (number | null)[]) =>
      planejar(duracoes.map((maxDuration, i) => ({ padrao: `x/[id]/r${i}`, prefixo: "x", arquivo: `app/api/x/[id]/r${i}/route.ts`, fora: null, maxDuration })))[0].maxDuration;
    expect(tempo(60, null)).toBe(300); // alguma não declara: o maior entre o declarado e 300
    expect(tempo(60, 800, null)).toBe(800);
    expect(tempo(60, 30)).toBe(60); // todas declaram: o maior delas
    expect(tempo(null, null)).toBeNull(); // nenhuma declara: o grupo também não, e vale o padrão do projeto
    for (const g of grupos.filter((x) => x.maxDuration !== null)) {
      const piso = g.rotas.map((r) => r.maxDuration ?? 300);
      expect(g.maxDuration, g.prefixo).toBe(Math.max(...piso));
    }
  });

  it("só com VERCEL, CI ou FRIVO_AGRUPAR_ROTAS=1", () => {
    expect([{ VERCEL: "1" }, { CI: "true" }, { FRIVO_AGRUPAR_ROTAS: "1" }].map(deveAgrupar)).toEqual([true, true, true]);
    expect([{}, { VERCEL: "" }, { CI: "" }, { FRIVO_AGRUPAR_ROTAS: "0" }].map(deveAgrupar)).toEqual([false, false, false, false]);
  });
});

describe("no disco (numa cópia de app/api)", () => {
  let copia: string;
  const foto = () => Object.fromEntries(listar(copia).sort().map((a) => [a, readFileSync(path.join(copia, a), "utf8")]));
  beforeAll(() => { copia = mkdtempSync(path.join(tmpdir(), "frivo-rotas-")); cpSync(path.join(RAIZ, "app/api"), path.join(copia, "app/api"), { recursive: true }); });
  afterAll(() => rmSync(copia, { recursive: true, force: true }));

  it("agrupa (quem importa uma rota renomeada acompanha) e desfaz deixando tudo igual, inclusive depois de um build que morreu", () => {
    const antes = foto();
    const r = agrupar(copia);
    expect(r.grupos).toBe(grupos.length);
    const depois = listar(copia);
    expect(depois.filter((a) => /\/route\.ts$/.test(a) && a.includes("[") && !a.includes("[...rota]")).length).toBe(r.soltas);
    const acoes = ["route.ts", "mudar-visita.ts"].map((a) => readFileSync(path.join(copia, "app/api/ia/acoes", a), "utf8")).join("\n");
    // nenhuma importação aponta para arquivo que não existe mais
    for (const [, alvo] of acoes.matchAll(/from "@\/(app\/api\/[^"]+)"/g)) expect(existsSync(path.join(copia, `${alvo}.ts`)), alvo).toBe(true);
    expect(acoes).toContain(`"@/app/api/ordens/[id]/atividades/[atividadeId]/rota"`);
    expect(existsSync(path.join(copia, DIARIO))).toBe(true); // o build morreu aqui: o próximo começa desfazendo
    agrupar(copia);
    expect(desfazer(copia)).toBe(true);
    expect(foto()).toEqual(antes);
    expect(desfazer(copia)).toBe(false);
  });

  it("prefixo com rota edge, revalidate, dynamicParams ou generateStaticParams não agrupa", () => {
    const fontes = [`export const runtime = "edge";`, "export const revalidate = 60;", "export const dynamicParams = false;", "export function generateStaticParams() { return []; }"];
    fontes.forEach((f, i) => { for (const r of ["[id]", "[id]/b"]) { mkdirSync(path.join(copia, `app/api/zz${i}/${r}`), { recursive: true }); writeFileSync(path.join(copia, `app/api/zz${i}/${r}/route.ts`), r === "[id]" ? f : "export {};"); } });
    expect((planejar(lerRotas(copia)) as { prefixo: string }[]).filter((g) => g.prefixo.startsWith("zz"))).toEqual([]);
    fontes.forEach((_, i) => rmSync(path.join(copia, `app/api/zz${i}`), { recursive: true }));
  });
});
