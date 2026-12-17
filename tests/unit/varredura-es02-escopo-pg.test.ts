/**
 * Varredura 16/12, ES-02 — "Ver só os próprios" (Ordens de serviço) nas filas A separar e A devolver, num PostgreSQL
 * real: a fila, a contagem da outra aba e o sino mostram só as OS da pessoa (as que ela criou ou vendeu), como a rota
 * de salvar da OS já fazia. Antes a OS de outro aparecia na fila, a pessoa preenchia tudo e o Confirmar dava 404.
 * As páginas de uma OS (/estoque/separacao/[osId] e /estoque/devolucao/[osId]) conferem o mesmo escopo.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/varredura-es02-escopo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_es02_escopo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const SO_PROPRIOS = montarPermissoes({ estoque: ["separar"], ordens: ["visualizar", "verSoProprios"] });
const SEPARADOR = montarPermissoes({ estoque: ["separar"], ordens: ["visualizar"] });
const logar = (permissoes: Permissoes, id = "u1", role = "OPERADOR") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId: "e1", role, permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
/** ES-20 (varredura 16/12): a rota GET da fila saiu (sem chamador); a fila é a da tela, com o escopo da sessão */
async function filaDaSessao(qual: "separacao" | "devolucao") {
  const [{ filtroOrdens }, { filaSeparacao }, { filaDevolucao }] = await Promise.all([
    import("@/lib/escopo/proprios"), import("@/lib/estoque/separacao-server"), import("@/lib/estoque/devolucao-server"),
  ]);
  const u = sessao.atual.user;
  const lista = await (qual === "separacao" ? filaSeparacao : filaDevolucao)(u.empresaId, filtroOrdens(u));
  return { status: 200, json: JSON.parse(JSON.stringify(lista)) };
}
const ids = (r: { json: any }) => (r.json as any[]).map((o) => o.numero).sort();

describe.skipIf(!URL_PG)("ES-02: Ver só os próprios nas filas A separar e A devolver (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["ordens/[id]/separacao", "alertas"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "u2", empresaId: "e1", nome: "Bia", email: "b@x.com", senha: "x" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } }).catch(() => {});
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "22101333000111" } });
    await prisma.produto.create({ data: { id: "tubo", empresaId: "e1", nome: "Tubo de cobre", unidade: "m" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", codigo: "INST01", nome: "Instalação", valorPadrao: 800 } });
    // Duas OS a separar (uma da Ana, uma da Bia) e duas canceladas com material reservado (a devolver)
    const os = async (numero: string, criadoPorId: string, status: string, separada: number) => {
      const o = await prisma.ordemServico.create({ data: { empresaId: "e1", numero, clienteId: "c1", criadoPorId, status, origem: "MANUAL", descricao: "Instalação" } });
      const item = await prisma.osItemOrcamento.create({ data: { ordemServicoId: o.id, tipo: "SERVICO", servicoId: "s1", descricao: "Instalação", quantidade: 1, valorUnitario: 800, valorTotal: 800, valorBase: 800 } });
      await prisma.osMaterial.create({ data: {
        ordemServicoId: o.id, osItemId: item.id, produtoId: "tubo", descricao: "Tubo de cobre", unidade: "m", comportamento: "INCLUSO_NO_SERVICO",
        quantidade: 2, quantidadePadrao: 2, valorVendaUnit: 10, origem: "SOLTO", quantidadeSeparada: separada, estadoSeparacao: separada > 0 ? "SEPARADO" : null,
      } });
      return o.id;
    };
    await os("OS-ANA", "u1", "ABERTA", 0);
    await os("OS-BIA", "u2", "ABERTA", 0);
    await os("CANC-ANA", "u1", "CANCELADA", 2);
    await os("CANC-BIA", "u2", "CANCELADA", 2);
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("com a marca, as duas filas e o sino mostram só as OS da pessoa; a OS do outro segue 404 na rota da OS", async () => {
    logar(SO_PROPRIOS);
    expect(ids(await filaDaSessao("separacao"))).toEqual(["OS-ANA"]);
    expect(ids(await filaDaSessao("devolucao"))).toEqual(["CANC-ANA"]);
    expect((await chamar("alertas", "GET")).json).toMatchObject({ separacoesPendentes: 1, devolucoesPendentes: 1 });
    const daBia = await prisma.ordemServico.findFirst({ where: { numero: "OS-BIA" } });
    expect((await chamar("ordens/[id]/separacao", "GET", undefined, { id: daBia.id })).status).toBe(404);
  });

  it("sem a marca (e o ADMIN mesmo com ela), as filas e o sino mostram todas", async () => {
    logar(SEPARADOR);
    expect(ids(await filaDaSessao("separacao"))).toEqual(["OS-ANA", "OS-BIA"]);
    expect(ids(await filaDaSessao("devolucao"))).toEqual(["CANC-ANA", "CANC-BIA"]);
    expect((await chamar("alertas", "GET")).json).toMatchObject({ separacoesPendentes: 2, devolucoesPendentes: 2 });
    logar(SO_PROPRIOS, "u1", "ADMIN");
    expect(ids(await filaDaSessao("separacao"))).toEqual(["OS-ANA", "OS-BIA"]);
    logar(permissoesTotais());
  });

  it("as páginas (fila e OS) usam o mesmo escopo", () => {
    const ler = (p: string) => readFileSync(path.join(RAIZ, p), "utf8");
    for (const f of ["app/(dashboard)/estoque/separacao/page.tsx", "app/(dashboard)/estoque/devolucao/page.tsx"]) {
      expect(ler(f)).toMatch(/const escopo = filtroOrdens\(u\)/);
    }
    for (const f of ["app/(dashboard)/estoque/separacao/[osId]/page.tsx", "app/(dashboard)/estoque/devolucao/[osId]/page.tsx"]) {
      expect(ler(f)).toMatch(/if \(!\(await noEscopo\(u, "ordem", osId\)\)\) notFound\(\);/);
    }
  });
});
