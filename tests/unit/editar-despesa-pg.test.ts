/**
 * P9 do contas a pagar (docs/contas-pagar/p9-editar.md): PostgreSQL real, rotas de verdade.
 *  - Nova despesa com colaborador: grava tecnicoId e o nome dele como favorecido; os dois juntos = 400; colaborador de
 *    outra empresa ou inativo = 400 e nada gravado;
 *  - Valor a confirmar: só na repetição, gravado na regra e em cada conta;
 *  - Editar: troca fornecedor por colaborador e de volta; sem tecnicoId no corpo, a contraparte não muda; a conta da
 *    nota de compra e a de reembolso recusam a troca (409) e aceitam o resto.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/editar-despesa-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_editar_despesa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Editar despesa e colaborador no seletor (PostgreSQL real)", () => {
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
    for (const r of ["contas-pagar", "contas-pagar/[id]"]) await import(/* @vite-ignore */ `@/app/api/${r}/route`);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Imobiliária Centro", documento: "11.222.333/0001-44" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Rafael Lima", cpf: "000.000.001-91", telefone: "(62) 90000-0001" },
      { id: "tInativo", empresaId: "e1", nome: "Bruno Sá", cpf: "000.000.002-72", telefone: "(62) 90000-0002", ativo: false },
      { id: "tOutra", empresaId: "e2", nome: "Da outra", cpf: "000.000.003-53", telefone: "(62) 90000-0003" },
    ] });
    await prisma.contaBancaria.createMany({ data: [{ id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true }] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => como());

  const nova = (corpo: Record<string, unknown> = {}) =>
    chamar("contas-pagar", "POST", { descricao: "Pró-labore", valorTotal: 900, dataVencimento: "2099-12-10", ...corpo });
  const editar = (id: string, corpo: Record<string, unknown>) => chamar("contas-pagar/[id]", "PUT", corpo, { id });
  const ler = (id: string) => prisma.contaPagar.findUnique({ where: { id }, select: { fornecedorId: true, fornecedor: true, tecnicoId: true, descricao: true } });
  const contas = () => prisma.contaPagar.count({ where: { empresaId: "e1" } });

  it("nova com colaborador: grava tecnicoId e o nome dele; os dois juntos, de outra empresa ou inativo = 400 e nada gravado", async () => {
    const a = await nova({ tecnicoId: "t1", fornecedorId: null });
    expect(a.status).toBe(201);
    expect(await ler(a.json.id)).toMatchObject({ fornecedorId: null, fornecedor: "Rafael Lima", tecnicoId: "t1" });
    const antes = await contas();
    const juntos = await nova({ tecnicoId: "t1", fornecedorId: "f1" });
    expect([juntos.status, juntos.json.campos?.fornecedorId]).toEqual([400, "Escolha o fornecedor ou o colaborador, não os dois."]);
    expect((await nova({ tecnicoId: "tOutra" })).status).toBe(400);
    expect((await nova({ tecnicoId: "tInativo" })).status).toBe(400);
    expect(await contas()).toBe(antes);
  });

  it("Valor a confirmar: só na repetição, na regra e em cada conta; sem repetir, a conta não fica a confirmar", async () => {
    const r = await nova({ tecnicoId: "t1", valorEstimado: true, repeticao: { unidade: "MES", passo: 1, ocorrencias: 3, primeiroVencimento: "2027-01-10" } });
    expect(r.status).toBe(201);
    const regra = await prisma.contaPagarRecorrencia.findUnique({ where: { id: r.json.recorrenciaId } });
    expect(regra).toMatchObject({ valorEstimado: true, tecnicoId: "t1", favorecidoNome: "Rafael Lima" });
    const cs = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id } });
    expect(cs.map((c: any) => [c.valorEstimado, c.tecnicoId])).toEqual([[true, "t1"], [true, "t1"], [true, "t1"]]);
    const solta = await nova({ valorEstimado: true });
    expect((await prisma.contaPagar.findUnique({ where: { id: solta.json.id } })).valorEstimado).toBe(false);
  });

  it("editar: troca o fornecedor pelo colaborador e de volta; sem tecnicoId no corpo, a contraparte não muda", async () => {
    const a = await nova({ fornecedorId: "f1" });
    expect((await editar(a.json.id, { fornecedorId: null, tecnicoId: "t1" })).status).toBe(200);
    expect(await ler(a.json.id)).toMatchObject({ fornecedorId: null, fornecedor: "Rafael Lima", tecnicoId: "t1" });
    expect((await editar(a.json.id, { descricao: "Pró-labore de dezembro" })).status).toBe(200);
    expect(await ler(a.json.id)).toMatchObject({ tecnicoId: "t1", descricao: "Pró-labore de dezembro" });
    expect((await editar(a.json.id, { fornecedorId: "f1", tecnicoId: null })).status).toBe(200);
    expect(await ler(a.json.id)).toMatchObject({ fornecedorId: "f1", fornecedor: "Imobiliária Centro", tecnicoId: null });
    expect((await editar(a.json.id, { fornecedorId: "f1", tecnicoId: "t1" })).status).toBe(400);
  });

  it("a conta de reembolso e a da nota de compra não trocam a contraparte (409), mas o resto muda", async () => {
    const reembolso = await nova({ tecnicoId: "t1" });
    await prisma.contaPagar.update({ where: { id: reembolso.json.id }, data: { reembolsoTipo: "AGRUPADO" } });
    const r = await editar(reembolso.json.id, { fornecedorId: "f1", tecnicoId: null });
    expect([r.status, r.json.campos?.fornecedorId]).toEqual([409, "A conta de reembolso fica com o colaborador do reembolso."]);
    expect(await ler(reembolso.json.id)).toMatchObject({ tecnicoId: "t1", fornecedorId: null });
    // Mandar a mesma contraparte não é troca; sem ela no corpo, o resto grava
    expect((await editar(reembolso.json.id, { fornecedorId: null, tecnicoId: "t1", descricao: "Reembolso de novembro" })).status).toBe(200);
    expect((await editar(reembolso.json.id, { descricao: "Reembolso de dezembro" })).status).toBe(200);
    expect((await ler(reembolso.json.id)).descricao).toBe("Reembolso de dezembro");
  });

  it("o motivo da trava: nota de compra, reembolso, despesa de campo e comissão; a conta à mão não trava", async () => {
    const { motivoContraparteTravada } = await import("@/lib/financeiro/lancamento");
    expect(motivoContraparteTravada({ notaCompraId: "n1", reembolsoTipo: null, deDespesaCampo: false, deComissao: false }))
      .toBe("A conta da nota de compra fica com o fornecedor da nota.");
    expect(motivoContraparteTravada({ notaCompraId: null, reembolsoTipo: null, deDespesaCampo: true, deComissao: false }))
      .toBe("A conta de reembolso fica com o colaborador do reembolso.");
    expect(motivoContraparteTravada({ notaCompraId: null, reembolsoTipo: null, deDespesaCampo: false, deComissao: true }))
      .toBe("A conta da comissão fica com o colaborador da comissão.");
    expect(motivoContraparteTravada({ notaCompraId: null, reembolsoTipo: null, deDespesaCampo: false, deComissao: false })).toBeNull();
  });

  it("aviso do caçador: a despesa de campo PAGA PELA EMPRESA não é reembolso: o fornecedor se escolhe; a do bolso segue travada", async () => {
    const { dadosDoEditarPagar } = await import("@/lib/financeiro/conta-pagar-editar-server");
    const ligada = async (pagamento: "EMPRESA" | "PROPRIO", n: number) => {
      const c = await nova({ descricao: `Combustível ${n}`, valorTotal: 120 });
      await prisma.contaPagar.update({ where: { id: c.json.id }, data: { fornecedorId: null, tecnicoId: null, fornecedor: "Despesa de campo — Rafael Lima" } });
      await prisma.despesaCampo.create({ data: {
        empresaId: "e1", tecnicoId: "t1", usuarioId: "uA", categoria: "COMBUSTIVEL", valor: 120, data: new Date("2026-12-10T00:00:00Z"),
        pagamento, clientId: `campo-${n}`, criadoEm: new Date(), status: "APROVADA", contaPagarId: c.json.id,
      } });
      return c.json.id as string;
    };
    const daEmpresa = await ligada("EMPRESA", 1);
    const r = await dadosDoEditarPagar("e1", daEmpresa, { role: "ADMIN" });
    // Antes: "A conta de reembolso fica com o colaborador do reembolso." e o aviso "Sem cadastro: escolha o fornecedor"
    expect(r).toMatchObject({ conta: { contraparteTravada: null, fornecedorTexto: null } });
    expect((await editar(daEmpresa, { fornecedorId: "f1", tecnicoId: null })).status).toBe(200);
    expect(await ler(daEmpresa)).toMatchObject({ fornecedorId: "f1", tecnicoId: null });

    const doBolso = await ligada("PROPRIO", 2);
    expect(await dadosDoEditarPagar("e1", doBolso, { role: "ADMIN" })).toMatchObject({ conta: { contraparteTravada: "A conta de reembolso fica com o colaborador do reembolso." } });
    expect((await editar(doBolso, { fornecedorId: "f1", tecnicoId: null })).status).toBe(409);
  });

  it("despesa paga: categoria, competência, centro e rateio mudam com registro no histórico; o resto pede estorno e o mês fechado segura", async () => {
    await prisma.categoriaFinanceira.createMany({ data: ["Aluguel", "Energia"].map((nome, i) => ({ id: `cx${i}`, empresaId: "e1", nome, tipo: "DESPESA" })) });
    await prisma.centroCusto.createMany({ data: [{ id: "ccx", empresaId: "e1", nome: "Oficina" }] });
    const { json: { id } } = await nova({ descricao: "Conta de luz", categoriaId: "cx0", dataCompetencia: "2026-01-10", dataVencimento: "2026-02-10", contaBancariaId: "inter" });
    // Quitada na migração: situação e data do pagamento gravadas, sem a linha do pagamento
    await prisma.contaPagar.update({ where: { id }, data: { status: "PAGO_TOTAL", valorPago: 900, saldoRestante: 0, dataPagamento: new Date("2026-02-08") } });

    for (const corpo of [{ valorTotal: 800 }, { dataVencimento: "2026-03-10" }, { contaBancariaId: null }, { formaPagamento: "PIX" }, { categoriaId: "cx1", descricao: "Outra" }]) {
      expect(await editar(id, corpo)).toEqual({ status: 409, json: { erro: "Conta paga: só categoria, competência e centro de custo mudam. Para o resto, estorne o pagamento." } });
    }
    expect((await prisma.contaPagar.findUnique({ where: { id } })).categoriaId).toBe("cx0");

    expect((await editar(id, { categoriaId: "cx1", dataCompetencia: "2026-02-01", centroCustoId: "ccx" })).status).toBe(200);
    const c = await prisma.contaPagar.findUnique({ where: { id } });
    expect([c.categoriaId, c.centroCustoId, c.dataCompetencia.toISOString().slice(0, 10), c.status, Number(c.valorPago), c.dataPagamento.toISOString().slice(0, 10)])
      .toEqual(["cx1", "ccx", "2026-02-01", "PAGO_TOTAL", 900, "2026-02-08"]);
    const eventos = () => prisma.contaPagarEvento.findMany({ where: { contaPagarId: id, tipo: "EDITADA" }, orderBy: { criadoEm: "asc" } });
    expect((await eventos())[0].detalhe).toBe("Competência: 10/01/2026 → 01/02/2026; Categoria: Aluguel → Energia; Centro de custo: — → Oficina");

    const linha = (categoriaId: string, valor: number) => ({ categoriaId, valor, percentual: valor / 9, centros: [] });
    expect((await editar(id, { rateio: [linha("cx0", 450), linha("cx1", 450)] })).status).toBe(200);
    expect((await eventos())[1].detalhe).toContain("Rateio: sem rateio → 2");

    await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-02", acao: "FECHAR", usuarioId: "uA", usuarioNome: "Ana Souza" } });
    // Sair do mês fechado e entrar nele: os dois são recusados
    expect((await editar(id, { dataCompetencia: "2026-03-01" })).json.erro).toContain("Fevereiro de 2026 está fechado");
    const outra = (await nova({ categoriaId: "cx0", dataCompetencia: "2026-03-10" })).json.id;
    await prisma.contaPagar.update({ where: { id: outra }, data: { status: "PAGO_TOTAL", valorPago: 900, saldoRestante: 0 } });
    expect((await editar(outra, { dataCompetencia: "2026-02-10" })).status).toBe(409);
    await prisma.financeiroFechamento.deleteMany({ where: { empresaId: "e1" } });
  });

  it("isolamento: na outra empresa o colaborador daqui não serve", async () => {
    como("e2");
    expect((await nova({ tecnicoId: "t1" })).status).toBe(400);
    expect((await nova({ tecnicoId: "tOutra" })).status).toBe(201);
  });
});
