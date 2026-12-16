/**
 * Boleto do Inter — a baixa pelo que o banco recebeu de verdade, PostgreSQL real e rotas reais (o Inter é simulado):
 *  - pago com atraso: a conta quita pelo valor dela, e juros e multa ficam no recebimento (entram no recebido do período);
 *  - pago com desconto: a conta quita, e o desconto fica no recebimento (sai do recebido do período);
 *  - sem o valor na consulta: pelo saldo, como antes;
 *  - na data que o banco informou e na conta bancária do Inter (pelo número da conta corrente ou a única do banco).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-baixa-real-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_baixa_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, consulta: {} as Record<string, any> }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async () => ({ codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779", linhaDigitavel: "07790 LINHA" })),
  cancelarBoletoInter: vi.fn(async () => {}),
  consultarBoletoInter: vi.fn(async (_e: string, cs: string) => inter.consulta[cs] ?? { cobranca: { situacao: "A_RECEBER" } }),
}));

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const AGORA = new Date("2026-11-15T15:00:00.000Z");
const NOVEMBRO = { gte: new Date("2026-11-01T00:00:00.000Z"), lt: new Date("2026-12-01T00:00:00.000Z") };
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — baixa pelo valor recebido (PostgreSQL real)", () => {
  let prisma: any;
  const novaContaComBoleto = async (valor: number, empresaId = "e1") => {
    logar(empresaId);
    const r = await chamar("contas-receber", "POST", {}, { clienteId: empresaId === "e1" ? "c1" : "c2", descricao: "Manutenção", valor, dataVencimento: "2026-11-10" });
    expect(r.status).toBe(201);
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id: r.json.id }, { vencimento: "2026-11-10" })).status).toBe(201);
    return prisma.contaReceber.findUnique({ where: { id: r.json.id } });
  };
  const pagar = async (c: any, cobranca: Record<string, unknown>) => {
    inter.consulta[c.boletoId] = { cobranca: { situacao: "RECEBIDO", ...cobranca } };
    const r = await chamar("contas-receber/[id]/boleto/situacao", "POST", { id: c.id });
    expect(r.json).toMatchObject({ conferencia: "PAGO", mudou: true });
    const conta = await prisma.contaReceber.findUnique({ where: { id: c.id } });
    const [rec] = await prisma.contaReceberRecebimento.findMany({ where: { contaReceberId: c.id } });
    return { conta, rec };
  };
  const recebidoEm = async (empresaId: string) => {
    const { recebidoNoPeriodo } = await import("@/lib/financeiro/parcelas-server");
    return (await recebidoNoPeriodo(empresaId, NOVEMBRO)).valor;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql", "2027-05-09_recebimento_juros_desconto.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/situacao"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    const end = { cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" };
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", ...end },
      { id: "c2", empresaId: "e2", nome: "Padaria", cpfCnpj: "11222333000181", ...end },
    ] });
    // e1: a conta do Inter é achada pelo número; e2: duas contas do Inter sem número na integração (nenhuma é escolhida)
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbItau", empresaId: "e1", nome: "Itaú movimento", banco: "Itaú", conta: "99887-1" },
      { id: "cbInter", empresaId: "e1", nome: "Conta PJ", banco: "Banco Inter", conta: "1234567-8" },
      { id: "cbI1", empresaId: "e2", nome: "Inter 1", banco: "Inter" },
      { id: "cbI2", empresaId: "e2", nome: "Inter 2", banco: "Inter" },
    ] });
    await prisma.integracaoInter.createMany({ data: [
      { empresaId: "e1", ativo: true, contaCorrente: "12345678" },
      { empresaId: "e2", ativo: true },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => { inter.consulta = {}; logar(); });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("pago com atraso: quita pelo valor da conta; juros e multa no recebimento, na data e na conta do Inter", async () => {
    const antes = await recebidoEm("e1");
    const c = await novaContaComBoleto(1000);
    const { conta, rec } = await pagar(c, { valorTotalRecebido: "1021.50", dataSituacao: "2026-11-12" });
    expect(conta.status).toBe("RECEBIDO");
    expect(Number(conta.valorRecebido)).toBe(1000);
    expect(conta.dataRecebimento.toISOString().slice(0, 10)).toBe("2026-11-12");
    expect([Number(rec.valor), Number(rec.jurosMulta), Number(rec.desconto)]).toEqual([1000, 21.5, 0]);
    expect(rec.data.toISOString().slice(0, 10)).toBe("2026-11-12");
    expect(rec.contaBancariaId).toBe("cbInter");
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: c.id, tipo: "RECEBIDA" } });
    expect(ev.detalhe).toMatch(/mais R\$\s21,50 de juros e multa/);
    expect(ev.detalhe).toContain("Conta PJ");
    expect(await recebidoEm("e1")).toBe(antes + 1021.5);
  });

  it("pago com desconto: a conta quita e o desconto sai do recebido", async () => {
    const antes = await recebidoEm("e1");
    const c = await novaContaComBoleto(500);
    const { conta, rec } = await pagar(c, { valorTotalRecebido: 480, dataSituacao: "2026-11-09" });
    expect(conta.status).toBe("RECEBIDO");
    expect([Number(rec.valor), Number(rec.jurosMulta), Number(rec.desconto)]).toEqual([500, 0, 20]);
    expect(await recebidoEm("e1")).toBe(antes + 480);
  });

  it("sem o valor na consulta: pelo saldo, como antes", async () => {
    const c = await novaContaComBoleto(300);
    const { rec } = await pagar(c, { dataSituacao: "2026-11-11" });
    expect([Number(rec.valor), Number(rec.jurosMulta), Number(rec.desconto)]).toEqual([300, 0, 0]);
  });

  it("conta do Inter que não dá para saber qual: não escolhe nenhuma", async () => {
    const c = await novaContaComBoleto(200, "e2");
    logar("e2");
    const { rec } = await pagar(c, { valorTotalRecebido: 200, dataSituacao: "2026-11-11" });
    expect(rec.contaBancariaId).toBeNull();
  });
});
