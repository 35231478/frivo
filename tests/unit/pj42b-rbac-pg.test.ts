/**
 * PJ4.2 (PR B) — os dois ajustes de RBAC que só RESTRINGEM, com a rota/página e o Prisma de verdade (PostgreSQL REAL):
 *  - "Trocar vendedor" do CONTRATO exige também Contratos › Visualizar (antes bastava Orçamentos › Trocar vendedor);
 *  - o RELATÓRIO INTERNO da OS (página de impressão) respeita "Ver só os próprios": a OS de outra pessoa é 404, como a OS.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pj42b-rbac-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pj42b_rbac_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const relatorio = vi.hoisted(() => ({ chamado: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// O relatório em si não é o assunto: só se a página CHEGA a montá-lo (devolve null = notFound depois da checagem)
vi.mock("@/lib/relatorio-os/dados", async (o) => ({ ...(await o<object>()), relatorioInterno: vi.fn(async (id: string) => { relatorio.chamado.push(id); return null; }) }));
vi.setConfig({ testTimeout: 120_000 });

const logar = (id: string, permissoes: Permissoes, role = "OPERADOR") => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId: "e1", role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
/** Abre a página do relatório interno: "404" (notFound), "redirect:<destino>" ou "ok" */
async function abrirRelatorio(id: string): Promise<string> {
  const { default: Pagina } = await import("@/app/(impressao)/ordens/[id]/relatorio/page");
  try {
    await Pagina({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
    return "ok";
  } catch (e: any) {
    const d = String(e?.digest ?? e?.message ?? e);
    if (d.includes("404")) return "404";
    if (d.startsWith("NEXT_REDIRECT")) return `redirect:${d.split(";")[2]}`;
    throw e;
  }
}

describe.skipIf(!URL_PG)("PJ4.2 B — RBAC que só restringe (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: ["uA", "uV", "uP"].map((id) => ({ id, empresaId: "e1", nome: id, email: `${id}@ficticio.test`, senha: "x" })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "11222333000181" } });
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date(), status: "ATIVO", vendedorId: "uV" } });
    // OS da Ana (criada por ela) e OS do Vitor (vendedor)
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", clienteId: "c1", numero: "OS-1", descricao: "Da Ana", criadoPorId: "uA" },
      { id: "osV", empresaId: "e1", clienteId: "c1", numero: "OS-2", descricao: "Do Vitor", criadoPorId: "uA", vendedorId: "uV" },
    ] });
  }, 300_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("trocar o vendedor do contrato: sem Contratos › Visualizar é 403 mesmo com Orçamentos › Trocar vendedor; com as duas passa da porta", async () => {
    logar("uP", montarPermissoes({ orcamentos: ["visualizar", "trocarVendedor"] }));
    const sem = await chamar("contratos/[id]/vendedor", "PATCH", { id: "ct1" }, { vendedorId: "uP", motivo: "Carteira nova" });
    expect(sem).toEqual({ status: 403, json: { erro: "Sem permissão para ver contratos. Fale com o administrador." } });
    expect((await prisma.contrato.findUnique({ where: { id: "ct1" } })).vendedorId).toBe("uV"); // nada mudou
    // sem "Trocar vendedor" continua 403 (a regra antiga não afrouxou)
    logar("uP", montarPermissoes({ contratos: ["visualizar"] }));
    expect((await chamar("contratos/[id]/vendedor", "PATCH", { id: "ct1" }, { vendedorId: "uP", motivo: "Carteira nova" })).status).toBe(403);
    // com as duas, a checagem de permissão passa (a troca segue as regras do servidor)
    logar("uP", montarPermissoes({ orcamentos: ["visualizar", "trocarVendedor"], contratos: ["visualizar"] }));
    const com = await chamar("contratos/[id]/vendedor", "PATCH", { id: "ct1" }, { vendedorId: "uP", motivo: "Carteira nova" });
    expect(com.status).not.toBe(403);
    // o administrador sempre pode
    logar("uA", permissoesTotais(), "ADMIN");
    expect((await chamar("contratos/[id]/vendedor", "PATCH", { id: "ct1" }, { vendedorId: "uV", motivo: "Volta" })).status).not.toBe(403);
  });

  it("relatório interno da OS: com 'Ver só os próprios' a OS de outra pessoa é 404 (nem monta o relatório); a própria abre", async () => {
    relatorio.chamado = [];
    logar("uV", montarPermissoes({ ordens: ["visualizar", "verSoProprios"] }));
    expect(await abrirRelatorio("osA")).toBe("404"); // da Ana: fora do escopo do Vitor
    expect(relatorio.chamado).toEqual([]);
    await abrirRelatorio("osV"); // do Vitor (vendedor): passa da checagem e monta o relatório
    expect(relatorio.chamado).toEqual(["osV"]);
    // sem a marca, vê todas (como antes)
    relatorio.chamado = [];
    logar("uP", montarPermissoes({ ordens: ["visualizar"] }));
    await abrirRelatorio("osA");
    expect(relatorio.chamado).toEqual(["osA"]);
    // sem Ordens › Visualizar continua indo para "sem permissão"
    logar("uP", montarPermissoes({ orcamentos: ["visualizar"] }));
    expect(await abrirRelatorio("osA")).toBe("redirect:/sem-permissao");
  });
});
