/**
 * SÉRIE E NUMERAÇÃO DO RPS/DPS — rota real com PostgreSQL real e o emissor (PlugNotas) FALSO no fetch: nada sai da máquina.
 *  - GET lê do emissor, com o CNPJ e o ambiente da empresa da sessão; nada fica no Frivo;
 *  - PUT envia só nfse.config.rps.numeracao e devolve o que ficou no emissor; valor inválido não chega ao emissor;
 *  - sem emitente: 409; recusa do emissor: 422 com o motivo; sem Financeiro › Fiscal: 403.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_numeracao_rps_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const TOKEN = "token-sandbox-falso";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const FISCAL = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
const logar = (empresaId = "e1", permissoes: Permissoes = FISCAL) => { sessao.atual = { user: { id: `u-${empresaId}`, name: "x", email: "x@x.com", empresaId, role: "OPERADOR", permissoes } }; };

const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let emissor: Record<string, { nacional: boolean; numeracao: { serie: string; numero: number }[] }>;
let recusar = false;

describe.skipIf(!URL_PG)("série e numeração do RPS/DPS (banco)", () => {
  let prisma: any;
  const rota = () => import("@/app/api/fiscal/numeracao/route");
  const get = async () => { const r = await (await rota()).GET(); return { status: r.status, json: await r.json() }; };
  const put = async (corpo: unknown) => {
    const r = await (await rota()).PUT(new NextRequest("http://localhost/api/fiscal/numeracao", { method: "PUT", body: JSON.stringify(corpo) }));
    return { status: r.status, json: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    vi.resetModules();
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Um", cnpj: "12345678000190", email: "e1@x.test" }, { id: "e2", nome: "Clima Dois", cnpj: "98765432000110", email: "e2@x.test" },
      { id: "e3", nome: "Clima Três", cnpj: "11222333000181", email: "e3@x.test" },
    ] });
    await prisma.empresaFiscal.createMany({ data: [
      { empresaId: "e1", status: "ATIVO", emitenteCnpj: "12345678000190", emitenteAmbiente: "HOMOLOGACAO" },
      { empresaId: "e2", status: "ATIVO", emitenteCnpj: "98765432000110", emitenteAmbiente: "HOMOLOGACAO" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => {
    chamadas.length = 0; recusar = false;
    emissor = {
      "12345678000190": { nacional: true, numeracao: [{ serie: "1", numero: 41 }] },
      "98765432000110": { nacional: false, numeracao: [{ serie: "RPS", numero: 7 }] },
    };
    process.env.PLUGNOTAS_API_TOKEN = TOKEN;
    logar();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      const metodo = String(init.method ?? "GET"), corpo = init.body ? JSON.parse(String(init.body)) : null;
      chamadas.push({ url: String(url), metodo, corpo });
      const e = emissor[/\/empresa\/(\d{14})$/.exec(String(url))?.[1] ?? ""];
      if (!e) return new Response(JSON.stringify({ error: { message: "não encontrada" } }), { status: 404 });
      if (metodo === "PATCH") {
        if (recusar) return new Response(JSON.stringify({ error: { message: "Falha na validação", data: { fields: { serie: "inválida" } } } }), { status: 400 });
        for (const n of corpo.nfse.config.rps.numeracao) {
          const s = e.numeracao.find((x) => x.serie === n.serie);
          if (s) s.numero = n.numero; else e.numeracao.push(n);
        }
        return new Response(JSON.stringify({ message: "Operação realizada com sucesso" }), { status: 200 });
      }
      return new Response(JSON.stringify({ nfse: { config: { nfseNacional: e.nacional, rps: { lote: 1, numeracaoAutomatica: true, numeracao: e.numeracao } } } }), { status: 200 });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("lê a numeração da empresa da sessão no emissor", async () => {
    expect((await get()).json).toEqual({ series: [{ serie: "1", numero: 41, nacional: false }], automatica: true, ambiente: "HOMOLOGACAO", nacional: true });
    logar("e2");
    expect((await get()).json).toMatchObject({ series: [{ serie: "RPS", numero: 7 }], nacional: false });
    expect(chamadas.map((c) => [c.metodo, c.url.split("/").pop()])).toEqual([["GET", "12345678000190"], ["GET", "98765432000110"]]);
  });

  it("muda o próximo número e cadastra outra série, só com a numeração no corpo", async () => {
    const r = await put({ serie: "1", numero: 500 });
    expect([r.status, r.json.series]).toEqual([200, [{ serie: "1", numero: 500, nacional: false }]]);
    expect(chamadas.find((c) => c.metodo === "PATCH")).toEqual({
      metodo: "PATCH", url: "https://api.sandbox.plugnotas.com.br/empresa/12345678000190",
      corpo: { nfse: { config: { rps: { numeracao: [{ serie: "1", numero: 500 }] } } } },
    });
    expect((await put({ serie: "2", numero: 1 })).json.series).toHaveLength(2);
    expect(emissor["98765432000110"].numeracao).toEqual([{ serie: "RPS", numero: 7 }]);
  });

  it("valor inválido não chega ao emissor; a recusa dele volta com o motivo", async () => {
    expect(await put({ serie: "RPS", numero: 1 })).toMatchObject({ status: 422, json: { campo: "serie" } });
    expect(await put({ serie: "1", numero: 0 })).toMatchObject({ status: 422, json: { campo: "numero" } });
    expect((await put({ serie: "1" })).status).toBe(400);
    expect((await put({ serie: "123456", numero: 1 })).status).toBe(400);
    expect(chamadas.filter((c) => c.metodo === "PATCH")).toEqual([]);
    recusar = true;
    const r = await put({ serie: "1", numero: 50 });
    expect(r.status).toBe(422);
    expect(r.json.erro).toMatch(/\S/);
  });

  it("sem emitente 409, emissor desligado 503, sem permissão 403", async () => {
    logar("e3");
    expect((await get()).status).toBe(409);
    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }));
    expect([(await get()).status, (await put({ serie: "1", numero: 2 })).status]).toEqual([403, 403]);
    expect(chamadas).toEqual([]);
    logar(); delete process.env.PLUGNOTAS_API_TOKEN;
    expect((await get()).status).toBe(503);
  });
});
