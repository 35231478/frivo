/**
 * D-09 (aprovada pelo Edione, como no Conta Azul): fornecedor, centro de custo e modelo de encargos se excluem sem uso
 * e se inativam com uso. "Uso" é qualquer registro que aponta para ele, aberto ou fechado: as relações "SetNull" não
 * podem apagar calado o fornecedor de uma conta paga antiga.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/excluir-sem-uso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_excluir_sem_uso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(metodo: "GET" | "POST", entidade: string, id: string) {
  const mod = await import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
  const res: Response = await (mod as any)[metodo](new NextRequest(`http://localhost/api/cadastros/${entidade}/${id}/excluir`, { method: metodo }), { params: Promise.resolve({ entidade, id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("D-09: excluir sem uso, inativar com uso (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Material", tipo: "DESPESA" } });
    await prisma.fornecedor.createMany({ data: [
      { id: "fLivre", empresaId: "e1", nome: "Sem uso" },
      { id: "fPago", empresaId: "e1", nome: "Com conta paga" },
      { id: "fOutra", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "ccLivre", empresaId: "e1", nome: "Sem uso" },
      { id: "ccRateio", empresaId: "e1", nome: "Só no rateio" },
    ] });
    // Conta já PAGA (fechada): o aviso do Inativar não a conta como "em aberto", mas ela é uso
    await prisma.contaPagar.create({ data: {
      id: "cp1", empresaId: "e1", numero: "CP-1", fornecedor: "Com conta paga", fornecedorId: "fPago", descricao: "Peças", valorTotal: 100, saldoRestante: 0, status: "PAGO_TOTAL",
      rateios: { create: { empresaId: "e1", categoriaId: "cat", valor: 100, percentual: 100, centros: { create: { empresaId: "e1", centroCustoId: "ccRateio", valor: 100, percentual: 100 } } } },
    } });
    await prisma.modeloEncargos.createMany({ data: [
      { id: "mPadrao", empresaId: "e1", nome: "CLT", regime: "CLT", padrao: true },
      { id: "mLivre", empresaId: "e1", nome: "CLT reduzido", regime: "CLT" },
      { id: "mUsado", empresaId: "e1", nome: "CLT obra", regime: "CLT" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rui Lima", cpf: "529.982.247-25", telefone: "11999990000", tipo: "TECNICO_CAMPO", salario: 2000, jornadaDias: ["SEG"], ativo: false } });
    await prisma.colaboradorFolha.create({ data: { empresaId: "e1", colaboradorId: "t1", regime: "CLT", modeloEncargosId: "mUsado" } });
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("sem uso: a prévia libera e o POST apaga de vez (fornecedor, centro de custo e modelo)", async () => {
    for (const [ent, id, modelo] of [["fornecedores", "fLivre", "fornecedor"], ["centros-custo", "ccLivre", "centroCusto"], ["modelos-encargos", "mLivre", "modeloEncargos"]] as const) {
      expect((await chamar("GET", ent, id)).json).toEqual({ podeExcluir: true, usos: [], motivo: null });
      expect((await chamar("POST", ent, id)).status).toBe(200);
      expect(await prisma[modelo].findUnique({ where: { id } })).toBeNull();
    }
  });

  it("fornecedor de conta já paga: em uso, 409 com onde, e a conta segue com ele", async () => {
    const p = await chamar("GET", "fornecedores", "fPago");
    expect(p.json).toMatchObject({ podeExcluir: false, usos: [{ rotulo: "1 conta a pagar", total: 1 }] });
    const r = await chamar("POST", "fornecedores", "fPago");
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe("Em uso: 1 conta a pagar. Para tirar o fornecedor das novas escolhas, inative.");
    expect((await prisma.contaPagar.findUnique({ where: { id: "cp1" } })).fornecedorId).toBe("fPago");
  });

  it("centro usado só no rateio: em uso", async () => {
    const r = await chamar("POST", "centros-custo", "ccRateio");
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe("Em uso: 1 rateio de conta a pagar. Para tirar o centro de custo das novas escolhas, inative.");
  });

  it("modelo padrão não se exclui; modelo de colaborador inativo é uso", async () => {
    const pad = await chamar("POST", "modelos-encargos", "mPadrao");
    expect(pad.status).toBe(409);
    expect(pad.json.erro).toBe("Modelo padrão de CLT: defina outro padrão antes de excluir.");
    const usado = await chamar("POST", "modelos-encargos", "mUsado");
    expect(usado.status).toBe(409);
    expect(usado.json.erro).toContain("1 colaborador");
    expect(await prisma.modeloEncargos.count({ where: { id: { in: ["mPadrao", "mUsado"] } } })).toBe(2);
  });

  it("de outra empresa: 404; cadastro fora da D-09 não tem prévia", async () => {
    expect((await chamar("GET", "fornecedores", "fOutra")).status).toBe(404);
    expect((await chamar("POST", "fornecedores", "fOutra")).status).toBe(404);
    expect(await prisma.fornecedor.findUnique({ where: { id: "fOutra" } })).not.toBeNull();
    expect((await chamar("GET", "cargos", "x")).status).toBe(404);
  });
});
