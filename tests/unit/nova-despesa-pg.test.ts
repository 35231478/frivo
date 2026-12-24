/**
 * Nova despesa (P1 do contas a pagar): PostgreSQL real, rotas de verdade.
 *  - Fornecedor opcional (pergunta 4): sem ele, a conta nasce sem fornecedor; de outra empresa = 400.
 *  - Competência e código de referência gravados; o Editar muda e limpa; a busca acha pelo código.
 *  - Parcelado: N contas a pagar inteiras, "CP-…/1" a "CP-…/N", todas apontando para a 1ª, com número e total,
 *    vencimentos e valores do plano, fechando em centavos; soma errada, uma parcela só ou boleto colado = 400 e nada
 *    gravado; isolamento por empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/nova-despesa-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { whereContasPagar } from "@/lib/listas/filtros";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nova_despesa_${process.pid}`;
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

describe.skipIf(!URL_PG)("Nova despesa: fornecedor opcional, competência, código e parcelado (PostgreSQL real)", () => {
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
    for (const r of ["contas-pagar", "contas-pagar/[id]", "contas-receber"]) await import(/* @vite-ignore */ `@/app/api/${r}/route`);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Imobiliária Centro" },
      { id: "f2", empresaId: "e2", nome: "Outro" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true },
      { id: "daOutra", empresaId: "e2", nome: "Padrão da outra", padrao: true },
    ] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => como());

  const nova = (corpo: Record<string, unknown> = {}) =>
    chamar("contas-pagar", "POST", { descricao: "Tarifa bancária", valorTotal: 300, dataVencimento: "2099-12-10", ...corpo });
  const contas = (empresaId = "e1") => prisma.contaPagar.count({ where: { empresaId } });

  it("sem fornecedor, a conta nasce sem ele (tarifa, imposto); fornecedor de outra empresa = 400", async () => {
    const a = await nova();
    expect(a.status).toBe(201);
    const c = await prisma.contaPagar.findUnique({ where: { id: a.json.id } });
    expect([c.fornecedorId, c.fornecedor, c.lancamentoId, c.parcelaNumero]).toEqual([null, "", null, null]);
    const b = await nova({ fornecedorId: "f2" });
    expect(b.status).toBe(400);
  });

  it("chave Pix do fornecedor: gravada na conta e em cada parcela, sugerida na próxima, trocada com registro mascarado; de outra empresa não aparece", async () => {
    const ultima = async (f: string) => {
      const mod = await import("@/app/api/contas-pagar/chave-pix/route");
      return (await (await mod.GET(new NextRequest(`http://localhost/api/contas-pagar/chave-pix?fornecedorId=${f}`))).json()).chave;
    };
    const destino = async (id: string) => (await prisma.contaPagar.findUnique({ where: { id }, select: { pagamentoDestino: true } })).pagamentoDestino;
    expect(await ultima("f1")).toBeNull();
    const a = await nova({ fornecedorId: "f1", formaPagamento: "PIX", chavePix: "11.222.333/0001-81" });
    expect(a.status).toBe(201);
    expect(await destino(a.json.id)).toEqual({ forma: "PIX", pix: { tipo: "CNPJ", chave: "11222333000181" }, titular: { nome: "Imobiliária Centro", documento: null } });
    expect(await ultima("f1")).toBe("11222333000181");
    como("e2"); expect(await ultima("f1")).toBeNull(); como();
    expect((await nova({ fornecedorId: "f1", formaPagamento: "PIX", chavePix: "11.222.333/0001-82" })).status).toBe(400);
    // Sem o campo, nada muda; trocada, o Histórico diz, mascarado; vazia, sai
    const put = (corpo: Record<string, unknown>) => chamar("contas-pagar/[id]", "PUT", corpo, { id: a.json.id });
    expect((await put({ descricao: "Aluguel" })).status).toBe(200);
    expect((await destino(a.json.id)).pix.chave).toBe("11222333000181");
    expect((await put({ chavePix: "aluguel@centro.exemplo" })).status).toBe(200);
    const ev = await prisma.contaPagarEvento.findFirst({ where: { contaPagarId: a.json.id, detalhe: { contains: "Chave PIX" } } });
    expect(ev.detalhe).toBe("Chave PIX: **.222.333/****-** → al***@centro.exemplo");
    expect((await put({ chavePix: "" })).status).toBe(200);
    expect(await destino(a.json.id)).toBeNull();
    const p = await nova({ fornecedorId: "f1", formaPagamento: "PIX", chavePix: "aluguel@centro.exemplo", parcelas: [{ vencimento: "2099-12-10", valor: 100 }, { vencimento: "2100-01-10", valor: 200 }] });
    expect(p.status).toBe(201);
    const parcelas = await prisma.contaPagar.findMany({ where: { empresaId: "e1", pagamentoDestino: { path: ["pix", "chave"], equals: "aluguel@centro.exemplo" } } });
    expect(parcelas).toHaveLength(2);
    await prisma.contaPagar.deleteMany({ where: { id: { in: [a.json.id, ...parcelas.map((x: any) => x.id)] } } });
  });

  it("competência e código gravados; o Editar muda e limpa; a busca acha pelo código", async () => {
    const a = await nova({ fornecedorId: "f1", dataCompetencia: "2026-12-01", codigoReferencia: "  NF-8871  " });
    const ler = () => prisma.contaPagar.findUnique({ where: { id: a.json.id }, select: { dataCompetencia: true, codigoReferencia: true } });
    expect(await ler()).toEqual({ dataCompetencia: new Date("2026-12-01T00:00:00Z"), codigoReferencia: "NF-8871" });
    expect(await prisma.contaPagar.count({ where: whereContasPagar("e1", { fornecedor: "nf-887" }) })).toBe(1);
    expect(await prisma.contaPagar.count({ where: whereContasPagar("e2", { fornecedor: "nf-887" }) })).toBe(0);

    expect((await chamar("contas-pagar/[id]", "PUT", { dataCompetencia: "2026-11-30", codigoReferencia: "PED-12" }, { id: a.json.id })).status).toBe(200);
    expect(await ler()).toEqual({ dataCompetencia: new Date("2026-11-30T00:00:00Z"), codigoReferencia: "PED-12" });
    // Sem os campos no corpo, nada muda; vazios, limpam
    await chamar("contas-pagar/[id]", "PUT", { descricao: "Tarifa do mês" }, { id: a.json.id });
    expect(await ler()).toEqual({ dataCompetencia: new Date("2026-11-30T00:00:00Z"), codigoReferencia: "PED-12" });
    await chamar("contas-pagar/[id]", "PUT", { dataCompetencia: null, codigoReferencia: "" }, { id: a.json.id });
    expect(await ler()).toEqual({ dataCompetencia: null, codigoReferencia: null });
    expect((await nova({ codigoReferencia: "x".repeat(61) })).status).toBe(400);
  });

  it("parcelado: três contas a pagar inteiras, '/1' a '/3', todas apontando para a 1ª, fechando em centavos", async () => {
    const r = await nova({
      fornecedorId: "f1", descricao: "Reforma do galpão", valorTotal: 1000, dataCompetencia: "2026-12-09", codigoReferencia: "ORC-5",
      parcelas: [{ vencimento: "2027-01-10", valor: 333.34 }, { vencimento: "2027-02-10", valor: 333.33 }, { vencimento: "2027-03-10", valor: 333.33 }],
    });
    expect(r.status).toBe(201);
    expect(r.json.parcelas).toHaveLength(3);
    const ps = await prisma.contaPagar.findMany({ where: { lancamentoId: r.json.id }, orderBy: { parcelaNumero: "asc" } });
    const base = ps[0].numero.replace(/\/1$/, "");
    expect(ps.map((p: any) => [p.numero, p.parcelaNumero, p.parcelaTotal, Number(p.valorTotal), Number(p.saldoRestante), p.dataVencimento.toISOString().slice(0, 10), p.status])).toEqual([
      [`${base}/1`, 1, 3, 333.34, 333.34, "2027-01-10", "PENDENTE"],
      [`${base}/2`, 2, 3, 333.33, 333.33, "2027-02-10", "PENDENTE"],
      [`${base}/3`, 3, 3, 333.33, 333.33, "2027-03-10", "PENDENTE"],
    ]);
    expect(ps[0].id).toBe(r.json.id);
    // Todas da mesma despesa: descrição, fornecedor, competência, código e a conta padrão
    expect(new Set(ps.map((p: any) => [p.descricao, p.fornecedorId, p.dataCompetencia.toISOString().slice(0, 10), p.codigoReferencia, p.contaBancariaId].join("|")))).toEqual(
      new Set(["Reforma do galpão|f1|2026-12-09|ORC-5|inter"]));
    expect(ps.reduce((s: number, p: any) => s + Math.round(Number(p.valorTotal) * 100), 0)).toBe(100000);
  });

  it("parcelado recusado (soma errada, uma parcela só no plano de duas, boleto colado): 400 e nada gravado", async () => {
    const antes = await contas();
    const soma = await nova({ valorTotal: 1000, parcelas: [{ vencimento: "2027-01-10", valor: 500 }, { vencimento: "2027-02-10", valor: 499.99 }] });
    expect(soma.status).toBe(400);
    expect(soma.json.erro).toMatch(/soma das parcelas/);
    const comBoleto = await nova({ valorTotal: 1000, boleto: "23793381286000782713695000063305975520000370000",
      parcelas: [{ vencimento: "2027-01-10", valor: 500 }, { vencimento: "2027-02-10", valor: 500 }] });
    expect(comBoleto.status).toBe(400);
    expect(comBoleto.json.erro).toMatch(/boleto entra em cada parcela/);
    const semValor = await nova({ valorTotal: 1000, parcelas: [{ vencimento: "2027-01-10", valor: 1000 }, { vencimento: "2027-02-10", valor: 0 }] });
    expect(semValor.status).toBe(400);
    expect(await contas()).toBe(antes);
  });

  it("Pago: a conta à vista nasce paga, com um pagamento do valor inteiro na conta escolhida; com rateio também", async () => {
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "k1", empresaId: "e1", nome: "Tarifas", tipo: "DESPESA" }, { id: "k2", empresaId: "e1", nome: "Impostos", tipo: "DESPESA" },
    ], skipDuplicates: true });
    const r = await nova({ valorTotal: 77.7, dataVencimento: "2026-01-20", formaPagamento: "PIX", contaBancariaId: "inter", baixaEm: "2026-01-20" });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe("PAGO_TOTAL");
    const c = await prisma.contaPagar.findUnique({ where: { id: r.json.id }, include: { pagamentos: true } });
    expect([c.status, Number(c.valorPago), Number(c.saldoRestante)]).toEqual(["PAGO_TOTAL", 77.7, 0]);
    expect(c.pagamentos.map((p: any) => [Number(p.valor), p.dataPagamento.toISOString().slice(0, 10), p.formaPagamento, p.contaBancariaId, p.banco, p.usuarioId]))
      .toEqual([[77.7, "2026-01-20", "PIX", "inter", "Inter PJ", "uA"]]);
    const comRateio = await nova({ valorTotal: 100, dataVencimento: "2026-01-20", baixaEm: "2026-01-21", rateio: [{ categoriaId: "k1", valor: 60, centros: [] }, { categoriaId: "k2", valor: 40, centros: [] }] });
    expect(comRateio.json.status, JSON.stringify(comRateio.json)).toBe("PAGO_TOTAL");
  });

  it("Pago recusado (data futura, sem conta, parcelado, conta de outra empresa): 400 e nada gravado", async () => {
    const antes = await contas(); const pagos = await prisma.pagamentoContaPagar.count();
    const ok = { valorTotal: 100, dataVencimento: "2026-01-20" };
    const futura = await nova({ ...ok, baixaEm: "2099-01-01" });
    expect([futura.status, Object.keys(futura.json.campos)]).toEqual([400, ["baixaEm"]]);
    const semConta = await nova({ ...ok, baixaEm: "2026-01-20", contaBancariaId: null });
    expect([semConta.status, Object.keys(semConta.json.campos)]).toEqual([400, ["contaBancariaId"]]);
    expect((await nova({ ...ok, baixaEm: "2026-01-20", parcelas: [{ vencimento: "2026-01-20", valor: 50 }, { vencimento: "2026-02-20", valor: 50 }] })).status).toBe(400);
    expect((await nova({ ...ok, baixaEm: "2026-01-20", contaBancariaId: "daOutra" })).status).toBe(400);
    expect((await nova({ ...ok, baixaEm: "31/01/2026" })).status).toBe(400);
    expect([await contas(), await prisma.pagamentoContaPagar.count()]).toEqual([antes, pagos]);
  });

  it("Recebido: a receita à vista nasce recebida, com o recebimento do valor inteiro; data futura = 400", async () => {
    await prisma.cliente.createMany({ data: [{ id: "cli1", empresaId: "e1", nome: "Hotel Exemplo", cpfCnpj: "11222333000181" }], skipDuplicates: true });
    const receita = (corpo: Record<string, unknown>) => chamar("contas-receber", "POST", { clienteId: "cli1", descricao: "Visita avulsa", valor: 250, dataVencimento: "2026-01-20", contaBancariaId: "inter", ...corpo });
    const r = await receita({ baixaEm: "2026-01-22", formaPagamento: "DINHEIRO" });
    expect(r.status).toBe(201);
    const c = await prisma.contaReceber.findUnique({ where: { id: r.json.id }, include: { recebimentos: true, eventos: true } });
    expect([c.status, Number(c.valorRecebido), c.dataRecebimento.toISOString().slice(0, 10)]).toEqual(["RECEBIDO", 250, "2026-01-22"]);
    expect(c.recebimentos.map((x: any) => [Number(x.valor), x.contaBancariaId, x.formaPagamento])).toEqual([[250, "inter", "DINHEIRO"]]);
    expect(c.eventos.map((e: any) => e.tipo).sort()).toEqual(["CRIADA", "RECEBIDA"]);
    const antes = await prisma.contaReceber.count();
    expect((await receita({ baixaEm: "2099-01-01" })).status).toBe(400);
    expect((await receita({ baixaEm: "2026-01-22", contaBancariaId: null })).status).toBe(400);
    expect(await prisma.contaReceber.count()).toBe(antes);
  });

  it("isolamento: o parcelado da outra empresa nasce lá, com a conta padrão de lá, e não aparece aqui", async () => {
    como("e2");
    const r = await nova({ fornecedorId: "f2", valorTotal: 200, parcelas: [{ vencimento: "2027-01-10", valor: 100 }, { vencimento: "2027-02-10", valor: 100 }] });
    expect(r.status).toBe(201);
    const ps = await prisma.contaPagar.findMany({ where: { lancamentoId: r.json.id } });
    expect(ps.every((p: any) => p.empresaId === "e2" && p.contaBancariaId === "daOutra")).toBe(true);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1", lancamentoId: r.json.id } })).toBe(0);
  });

  /* ───────── P4: Repetir lançamento, o bloco comum ───────── */

  it("repetir: a regra e as 12 contas de uma vez, numeradas 1..12, com competência, código e conta; a lista mostra '5/12'", async () => {
    const r = await nova({
      fornecedorId: "f1", descricao: "Aluguel do galpão", valorTotal: 2500, dataVencimento: "2027-01-10", dataCompetencia: "2027-01-01",
      codigoReferencia: "CTR-9", repeticao: { unidade: "MES", passo: 1, ocorrencias: 12, diaVencimento: 10, primeiroVencimento: "2027-01-10" },
    });
    expect(r.status).toBe(201);
    expect(r.json.ocorrencias).toBe(12);
    const regra = await prisma.contaPagarRecorrencia.findUnique({ where: { id: r.json.recorrenciaId } });
    expect(regra).toMatchObject({ frequencia: "MES", passo: 1, passoMeses: 1, ocorrencias: 12, inicioAno: 2027, inicioMes: 1, codigoReferencia: "CTR-9", favorecidoNome: "Imobiliária Centro" });
    const cs = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id }, orderBy: { recorrenciaNumero: "asc" } });
    expect(cs.map((c: any) => c.recorrenciaNumero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(cs.map((c: any) => c.dataVencimento.toISOString().slice(0, 10)).slice(0, 3)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(cs.map((c: any) => [c.refAno, c.refMes]).slice(-1)).toEqual([[2027, 12]]);
    expect(new Set(cs.map((c: any) => [c.descricao, c.fornecedorId, c.codigoReferencia, c.contaBancariaId, c.status, Number(c.valorTotal)].join("|"))))
      .toEqual(new Set(["Aluguel do galpão|f1|CTR-9|inter|PENDENTE|2500"]));
    // Nascem todas: o cron não gera mais nada para ela
    const { gerarContasDaRecorrencia, numerosDaRepeticao } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    expect(await gerarContasDaRecorrencia(regra.id, { hoje: { ano: 2027, mes: 6 } })).toBe(0);
    const numeros = await numerosDaRepeticao("e1", cs);
    expect(numeros.get(cs[4].id)).toEqual({ numero: 5, total: 12 });
  });

  it("repetir por semana: as contas sem competência por mês, sete dias entre uma e outra; fora de 2 a 120, 400 e nada gravado", async () => {
    const r = await nova({ valorTotal: 80, dataVencimento: "2027-01-04", repeticao: { unidade: "SEMANA", passo: 2, ocorrencias: 3, primeiroVencimento: "2027-01-04" } });
    expect(r.status).toBe(201);
    const cs = await prisma.contaPagar.findMany({ where: { recorrenciaId: r.json.recorrenciaId }, orderBy: { recorrenciaNumero: "asc" } });
    expect(cs.map((c: any) => [c.dataVencimento.toISOString().slice(0, 10), c.refAno])).toEqual([["2027-01-04", null], ["2027-01-18", null], ["2027-02-01", null]]);
    const antes = await contas();
    for (const ocorrencias of [1, 121]) {
      const x = await nova({ repeticao: { unidade: "MES", passo: 1, ocorrencias, primeiroVencimento: "2027-01-10" } });
      expect([x.status, x.json.erro]).toEqual([400, "Término: de 2 a 120 ocorrências."]);
    }
    const comParcelas = await nova({ valorTotal: 1000, repeticao: { unidade: "MES", passo: 1, ocorrencias: 3, primeiroVencimento: "2027-01-10" },
      parcelas: [{ vencimento: "2027-01-10", valor: 500 }, { vencimento: "2027-02-10", valor: 500 }] });
    expect(comParcelas.status).toBe(400);
    expect(await contas()).toBe(antes);
  });

  it("repetir com rateio: cada conta leva as linhas, e a regra guarda o rateio", async () => {
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "cA", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
      { id: "cB", empresaId: "e1", nome: "Condomínio", tipo: "DESPESA" },
    ], skipDuplicates: true });
    const r = await nova({ valorTotal: 1000, repeticao: { unidade: "MES", passo: 1, ocorrencias: 2, primeiroVencimento: "2027-01-10" },
      rateio: [{ categoriaId: "cA", valor: 700, percentual: 70, centros: [] }, { categoriaId: "cB", valor: 300, percentual: 30, centros: [] }] });
    expect(r.status).toBe(201);
    const cs = await prisma.contaPagar.findMany({ where: { recorrenciaId: r.json.recorrenciaId }, include: { rateios: true } });
    expect(cs.map((c: any) => [c.categoriaId, c.rateios.map((l: any) => Number(l.valor)).sort((a: number, b: number) => b - a)])).toEqual([["cA", [700, 300]], ["cA", [700, 300]]]);
    const regra = await prisma.contaPagarRecorrencia.findUnique({ where: { id: r.json.recorrenciaId } });
    expect((regra.rateio as unknown[]).length).toBe(2);
  });
});
