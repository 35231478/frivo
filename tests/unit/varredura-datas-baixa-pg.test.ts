/**
 * VF-28 (varredura do financeiro): a data da baixa que não existe no calendário passava calada. "2026-02-30" no
 * recebimento, no pagamento, na recuperação da perda e nas ações em lote virava 02/03/2026; "abc" no pagamento
 * do pagar dava erro 500. Agora as rotas recusam com 400 e nada é gravado; a data que existe segue gravando.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/varredura-datas-baixa-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_datas_baixa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));

async function chamar(rota: string, params: Record<string, string>, corpo: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("VF-28: data da baixa que não existe (PostgreSQL real)", () => {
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

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Inter PJ" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    const vence = new Date("2099-12-10T00:00:00Z");
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Manutenção", valor: 1000, status: "A_RECEBER", dataVencimento: vence, contaBancariaId: "cb1" },
      { id: "cr2", empresaId: "e1", clienteId: "c1", numero: "CR-2", descricao: "Visita", valor: 300, status: "PERDA", valorPerda: 300, perdaEm: new Date(), dataVencimento: vence, contaBancariaId: "cb1" },
    ] });
    await prisma.contaPagar.create({ data: {
      id: "cp1", empresaId: "e1", numero: "CP-1", fornecedor: "Clima Peças", descricao: "Filtros", valorTotal: 1000, valorPago: 0, saldoRestante: 1000,
      status: "PENDENTE", dataVencimento: vence, contaBancariaId: "cb1",
    } });
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("pagar: 30/02, texto e data no formato brasileiro dão 400 e nada é pago; a data que existe paga", async () => {
    const pagar = (dataPagamento: string) => chamar("contas-pagar/[id]/pagamentos", { id: "cp1" }, { valor: 10, dataPagamento, contaBancariaId: "cb1" });
    for (const d of ["2026-02-30", "abc", "21/12/2026", "2027-02-29"]) {
      expect(await pagar(d), d).toMatchObject({ status: 400 });
    }
    expect(await prisma.pagamentoContaPagar.count()).toBe(0);
    expect((await pagar("2024-02-29")).status).toBe(201);
    const [p] = await prisma.pagamentoContaPagar.findMany();
    expect(p.dataPagamento.toISOString().slice(0, 10)).toBe("2024-02-29");
  });

  it("receber: 30/02 dá 400 com a mensagem; a data que existe recebe", async () => {
    const receber = (data: string) => chamar("contas-receber/[id]/recebimentos", { id: "cr1" }, { valor: 10, data, contaBancariaId: "cb1" });
    expect(await receber("2026-02-30")).toMatchObject({ status: 400, json: { erro: "Data do recebimento inválida. Confira o dia, o mês e o ano." } });
    expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: "cr1" } })).toBe(0);
    expect((await receber("2026-02-28")).status).toBe(201);
  });

  it("perda: recuperar com 31/04 dá 400 e a conta continua perdida", async () => {
    const r = await chamar("contas-receber/[id]/perda/reverter", { id: "cr2" }, { modo: "RECUPERAR", valor: 100, data: "2026-04-31", contaBancariaId: "cb1" });
    expect(r.status).toBe(400);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr2" } })).status).toBe("PERDA");
  });

  it("lote: baixar no pagar e novo vencimento no receber recusam o dia que não existe", async () => {
    expect(await chamar("contas-pagar/lote", {}, { acao: "baixar", ids: ["cp1"], data: "2026-02-30", contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: "Data inválida. Confira o dia, o mês e o ano." } });
    expect(await chamar("contas-receber/lote", {}, { acao: "vencimento", ids: ["cr1"], vencimento: { modo: "data", data: "2027-02-29" } }))
      .toMatchObject({ status: 400, json: { erro: "Data inválida. Confira o dia, o mês e o ano." } });
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).dataVencimento.toISOString().slice(0, 10)).toBe("2099-12-10");
    expect(await chamar("financeiro/extrato/lote", {}, { acao: "quitar", linhas: ["ap-cp1"], data: "2026-06-31", contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: "Data inválida. Confira o dia, o mês e o ano." } });
  });

  it("D-14: data futura dá 400 com a mensagem da importação no receber, no pagar, na perda, no Editar e nos lotes; hoje grava", async () => {
    const amanha = chaveHojeBR(1);
    const msgR = "Data do recebimento: não pode ser uma data futura (o que ainda não foi pago fica sem esta data).";
    const msgP = "Data do pagamento: não pode ser uma data futura (o que ainda não foi pago fica sem esta data).";
    const antesR = await prisma.contaReceberRecebimento.count();
    const antesP = await prisma.pagamentoContaPagar.count();
    expect(await chamar("contas-receber/[id]/recebimentos", { id: "cr1" }, { valor: 10, data: amanha, contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: msgR } });
    expect(await chamar("contas-pagar/[id]/pagamentos", { id: "cp1" }, { valor: 10, dataPagamento: amanha, contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: msgP, campos: { dataPagamento: msgP } } });
    expect(await chamar("contas-receber/[id]/perda/reverter", { id: "cr2" }, { modo: "RECUPERAR", valor: 100, data: amanha, contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: msgR } });
    const mod = await import("@/app/api/contas-receber/[id]/route");
    const res: Response = await mod.PUT(new NextRequest("http://localhost/api/x", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "RECEBIDO", dataRecebimento: amanha }) }), { params: Promise.resolve({ id: "cr1" }) });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ erro: msgR, campos: { dataRecebimento: msgR } });
    expect(await chamar("contas-pagar/lote", {}, { acao: "baixar", ids: ["cp1"], data: amanha, contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: msgP } });
    expect(await chamar("contas-receber/lote", {}, { acao: "baixar", ids: ["cr1"], data: amanha, contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: msgR } });
    expect(await chamar("financeiro/extrato/lote", {}, { acao: "quitar", linhas: ["ap-cp1"], data: amanha, contaBancariaId: "cb1" }))
      .toMatchObject({ status: 400, json: { erro: "Data da baixa: não pode ser uma data futura (o que ainda não foi pago fica sem esta data)." } });
    expect(await prisma.contaReceberRecebimento.count()).toBe(antesR);
    expect(await prisma.pagamentoContaPagar.count()).toBe(antesP);
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr2" } })).status).toBe("PERDA");
    // Hoje grava
    expect((await chamar("contas-pagar/[id]/pagamentos", { id: "cp1" }, { valor: 10, dataPagamento: chaveHojeBR(), contaBancariaId: "cb1" })).status).toBe(201);
  });
});
