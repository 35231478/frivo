/**
 * Caçada do financeiro, 6ª volta (docs/varredura/cacada-financeiro6.md): PostgreSQL real, rotas de verdade.
 *  - F6-1: a despesa paga em parte com juros abre no detalhe e no Editar com o rateio fechando no total.
 *  - F6-2: clonar e tornar recorrente usam o valor lançado, sem os juros nem o desconto do pagamento.
 *  - F6-3: o Editar da despesa paga em parte não aceita valor menor que o já pago.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-financeiro6-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_fin6_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Hoje": 20/01/2027, meio-dia em Brasília */
const AGORA = new Date("2027-01-20T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Caçada do financeiro 6 (PostgreSQL real)", () => {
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
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.empresa.create({ data: { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.create({ data: { id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true } });
    for (const [id, nome] of [["catA", "Peças"], ["catB", "Ferramentas"]]) await prisma.categoriaFinanceira.create({ data: { id, empresaId: "e1", nome, tipo: "DESPESA" } });
    for (const [id, nome] of [["obra", "Obra"], ["loja", "Loja"]]) await prisma.centroCusto.create({ data: { id, empresaId: "e1", nome } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => {
    vi.setSystemTime(AGORA);
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  /** Material de R$ 1.000,00 em duas categorias; paga com juros de R$ 20,00 ou desconto de R$ 50,00 */
  const despesa = async (x: Record<string, unknown> = {}) => {
    const r = await chamar("contas-pagar", "POST", {
      descricao: "Material", valorTotal: 1000, dataVencimento: "2027-01-15", dataCompetencia: "2027-01-10", contaBancariaId: "inter",
      rateio: [{ categoriaId: "catA", valor: 600, centros: [{ centroCustoId: "obra", valor: 400 }, { centroCustoId: "loja", valor: 200 }] }, { categoriaId: "catB", valor: 400 }], ...x,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return (r.json.id ?? r.json.conta?.id) as string;
  };
  const pagar = (id: string, corpo: Record<string, unknown>) => chamar("contas-pagar/[id]/pagamentos", "POST", { dataPagamento: "2027-01-18", contaBancariaId: "inter", ...corpo }, { id });
  const valores = (rateio: any[]) => rateio.map((l) => [l.categoriaId, l.valor, l.centros.map((c: any) => c.valor)]);

  describe("F6-1: o rateio fecha com o total depois dos juros ou do desconto", () => {
    it("quitada com juros e com um pagamento estornado: o detalhe e o Editar fecham, e salvar funciona", async () => {
      const id = await despesa();
      expect((await pagar(id, { valor: 500 })).status).toBe(201);
      expect((await pagar(id, { valor: 520, jurosMulta: 20 })).status).toBe(201);
      const detalhe = (await chamar("contas-pagar/[id]/detalhe", "GET", undefined, { id })).json;
      expect(detalhe.valorTotal).toBe(1020);
      expect(valores(detalhe.rateio)).toEqual([["catA", 612, [408, 204]], ["catB", 408, []]]);
      expect(detalhe.rateio[0].categoriaNome).toBe("Peças");

      // Estorna o primeiro: a conta volta a aceitar o Editar, ainda com os juros do segundo no total
      const primeiro = await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: id, valor: 500 } });
      expect((await chamar("contas-pagar/[id]/pagamentos/estornar", "POST", { pagamentoId: primeiro.id, motivo: "lançado em dobro" }, { id })).status).toBe(200);
      const editar = (await chamar("contas-pagar/[id]/editar", "GET", undefined, { id })).json;
      expect(editar.conta.valorTotal).toBe(1020);
      expect(valores(editar.conta.rateio)).toEqual([["catA", 612, [408, 204]], ["catB", 408, []]]);
      const r = await chamar("contas-pagar/[id]", "PUT", { descricao: "Material da obra", valorTotal: 1020, rateio: editar.conta.rateio }, { id });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
    });

    it("a conta sem encargo mostra as linhas como foram lançadas", async () => {
      const detalhe = (await chamar("contas-pagar/[id]/detalhe", "GET", undefined, { id: await despesa() })).json;
      expect(valores(detalhe.rateio)).toEqual([["catA", 600, [400, 200]], ["catB", 400, []]]);
    });
  });

  describe("F6-2: a cópia e as próximas ocorrências não repetem os juros nem o desconto do pagamento", () => {
    it.each([["juros", { valor: 1020, jurosMulta: 20 }, 1020], ["desconto", { valor: 950, desconto: 50 }, 950]])("com %s", async (_, corpo, total) => {
      const id = await despesa();
      expect((await pagar(id, corpo as Record<string, unknown>)).status).toBe(201);
      expect(Number((await prisma.contaPagar.findUnique({ where: { id } })).valorTotal)).toBe(total);

      const { camposParaClonar } = await import("@/lib/financeiro/clonar-lancamento-server");
      const copia = await camposParaClonar("e1", "pagar", id);
      expect(copia!.valor).toBe(1000);
      expect(valores(copia!.rateio as any[])).toEqual([["catA", 600, [400, 200]], ["catB", 400, []]]);

      const { tornarContaRecorrente } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
      const { regra } = await tornarContaRecorrente("e1", id, { passoMeses: 1, diaVencimento: 15, ocorrencias: 3 } as any, "uA");
      const ocorrencias = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id }, orderBy: { dataVencimento: "asc" } });
      expect(ocorrencias.map((c: any) => Number(c.valorTotal))).toEqual([total, 1000, 1000]);
    });
  });

  it("F6-3: o valor não fica abaixo do que já foi pago", async () => {
    const id = await despesa({ rateio: undefined, categoriaId: "catA" });
    expect((await pagar(id, { valor: 700 })).status).toBe(201);
    const editar = (valorTotal: number) => chamar("contas-pagar/[id]", "PUT", { valorTotal }, { id });
    const r = await editar(500);
    expect(r.status).toBe(409);
    expect(r.json.campos.valorTotal.replace(/\u00a0/g, " ")).toBe("Já foram pagos R$ 700,00: o valor não pode ser menor. Para corrigir, estorne o pagamento.");
    const conta = () => prisma.contaPagar.findUnique({ where: { id } }).then((c: any) => [Number(c.valorTotal), Number(c.saldoRestante), c.status]);
    expect(await conta()).toEqual([1000, 300, "PAGO_PARCIAL"]);
    // Igual ao já pago quita; acima, fica o que falta
    expect((await editar(900)).status).toBe(200);
    expect(await conta()).toEqual([900, 200, "PAGO_PARCIAL"]);
    expect((await editar(700)).status).toBe(200);
    expect(await conta()).toEqual([700, 0, "PAGO_TOTAL"]);
  });
});
