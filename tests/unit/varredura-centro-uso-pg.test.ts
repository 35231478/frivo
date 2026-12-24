/**
 * VF-10 (varredura do financeiro): o aviso antes de inativar um centro de custo contava só as contas a pagar. Um centro
 * usado só numa linha de rateio de uma conta a receber dizia "Não está em uso em nenhum registro". Com o Prisma real
 * num PostgreSQL real (schema descartável), pelas rotas de verdade:
 *  - o centro só no rateio de uma conta a receber aparece como "1 conta a receber (1 em aberto)";
 *  - o centro só no rateio de uma conta a pagar conta no pagar;
 *  - o centro sem uso continua com o aviso de que não está em uso.
 * Auditoria padrão CA: o centro de custo se exclui, como no CA, mas só sem nenhum uso (em uso, 409 e o caminho é inativar).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/varredura-centro-uso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { AVISO_SEM_USO } from "@/lib/cadastros/impacto-textos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_centro_uso_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.setConfig({ testTimeout: 60_000 });

async function post(rota: string, corpo: unknown) {
  const mod = rota === "receber" ? await import("@/app/api/contas-receber/route") : await import("@/app/api/contas-pagar/route");
  const res = await (mod as any).POST(new NextRequest(`http://localhost/api/contas-${rota}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
  }));
  return { status: res.status as number, json: await res.json() };
}
async function impacto(id: string) {
  const { GET } = await import("@/app/api/cadastros/[entidade]/[id]/impacto/route");
  const res = await GET(new NextRequest(`http://localhost/api/cadastros/centros-custo/${id}/impacto`), { params: Promise.resolve({ entidade: "centros-custo", id }) } as any);
  return { status: res.status as number, json: await res.json() };
}
const L = (categoriaId: string, valor: number, centros: [string, number][] = []) => ({
  categoriaId, valor, centros: centros.map(([centroCustoId, v]) => ({ centroCustoId, valor: v })),
});

describe.skipIf(!URL_PG)("VF-10: o uso do centro de custo conta o receber e o rateio (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "serv", empresaId: "e1", nome: "Serviços avulsos", tipo: "RECEITA" },
      { id: "pecas", empresaId: "e1", nome: "Venda de peças", tipo: "RECEITA" },
      { id: "aluguel", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
      { id: "energia", empresaId: "e1", nome: "Energia", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "obras", empresaId: "e1", nome: "Obras" },
      { id: "manut", empresaId: "e1", nome: "Manutenção" },
      { id: "frota", empresaId: "e1", nome: "Frota" },
      { id: "vazio", empresaId: "e1", nome: "Sem uso" },
    ] });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("centro só numa linha do rateio de uma conta a receber: o aviso conta o receber", async () => {
    const r = await post("receber", {
      clienteId: "c1", descricao: "Manutenção e peças", dataVencimento: "2027-06-10", valor: 1850, categoriaId: "serv",
      rateio: [L("pecas", 650, [["obras", 650]]), L("serv", 1200, [["obras", 900], ["manut", 300]])],
    });
    expect(r.status).toBe(201);
    expect((await prisma.contaReceber.findUnique({ where: { id: r.json.id } })).centroCustoId).not.toBe("manut");
    const i = await impacto("manut");
    expect(i.status).toBe(200);
    expect(i.json.usos).toContainEqual({ rotulo: "1 conta a receber", total: 1 });
    expect(i.json.avisos).toContain("Usado em 1 conta a receber (1 em aberto): seguem com este centro (como “inativo”); só sai das contas novas.");
  });

  it("centro só numa linha do rateio de uma conta a pagar: o aviso conta o pagar", async () => {
    const r = await post("pagar", {
      descricao: "Aluguel e energia do galpão", valorTotal: 1000, dataVencimento: "2027-06-10", categoriaId: "aluguel",
      rateio: [L("aluguel", 700, [["obras", 700]]), L("energia", 300, [["frota", 300]])],
    });
    expect(r.status).toBe(201);
    const i = await impacto("frota");
    expect(i.json.usos).toContainEqual({ rotulo: "1 conta a pagar", total: 1 });
    expect(i.json.avisos[0]).toBe("Usado em 1 conta a pagar (1 em aberto): seguem com este centro (como “inativo”); só sai das contas novas.");
  });

  it("centro sem uso: só o aviso de que não está em uso", async () => {
    const i = await impacto("vazio");
    expect(i.status).toBe(200);
    expect(i.json.avisos).toEqual([AVISO_SEM_USO]);
  });

  it("34ª volta: centro só num orçamento ou num pedido de compra também está em uso", async () => {
    await prisma.centroCusto.create({ data: { id: "obra", empresaId: "e1", nome: "Obra Norte" } });
    await prisma.orcamento.create({ data: { empresaId: "e1", clienteId: "c1", codigo: "ORC-1", nome: "Troca de split", tokenPublico: "tk-orc-1", criadoPorId: "u1", centroCustoId: "obra" } });
    await prisma.pedidoCompraInterno.create({ data: { empresaId: "e1", numero: "PC-1", solicitanteId: "u1", centroCustoId: "obra" } });
    const i = await impacto("obra");
    expect(i.json.usos).toContainEqual({ rotulo: "1 orçamento", total: 1 });
    expect(i.json.usos).toContainEqual({ rotulo: "1 pedido de compra em andamento", total: 1 });
    expect(i.json.avisos).toEqual([
      "É o centro de 1 orçamento: a fatura segue com ele.",
      "É o centro de 1 pedido de compra em andamento: a conta a pagar segue com ele.",
    ]);
  });

  it("Excluir (auditoria padrão CA): o centro em uso no rateio recusa, o sem uso sai de vez", async () => {
    const { POST } = await import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
    const excluir = async (id: string) => {
      const res = await POST(new NextRequest(`http://localhost/api/cadastros/centros-custo/${id}/excluir`, { method: "POST" }), { params: Promise.resolve({ entidade: "centros-custo", id }) } as any);
      return { status: res.status as number, json: await res.json() };
    };
    const emUso = await excluir("frota");
    expect(emUso.status).toBe(409);
    expect(emUso.json.erro).toContain("1 rateio de conta a pagar");
    expect(await prisma.centroCusto.count({ where: { id: "frota" } })).toBe(1);

    const livre = await excluir("vazio");
    expect(livre.status).toBe(200);
    expect(await prisma.centroCusto.count({ where: { id: "vazio" } })).toBe(0);
  });
});
