/**
 * Caçada das faturas, 2ª volta (docs/varredura/cacada-faturas2.md). Rotas e serviços reais, PostgreSQL real.
 *  - FA-1: a fatura só de OS do Faturar o mês vence no próximo dia do cliente, também depois da aprovação;
 *  - FA-2: o contrato desmarcado continua no A faturar da competência;
 *  - FA-3: retenção não muda o valor de conta com recebimento parcial;
 *  - FA-4: ordenar por número segue a criação (MED-9 antes de MED-10);
 *  - FA-5 e FA-6: valor fora da coluna é 400 (não 500); quantidade em centavos antes do total;
 *  - FA-8: o gerar-mes recusa mês 13.
 *   PG_TESTE_URL=… npx vitest run tests/unit/cacada-faturas2-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { ORDEM_FATURAS } from "@/lib/listas/ordenacao";
import { medicaoSchema } from "@/lib/validations";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_faturas2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarBoleto: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 90_000 });
const NOV = { ano: 2026, mes: 11 };

describe("Caçada faturas 2: regras sem banco", () => {
  it("FA-4: ordenar por número usa a ordem de criação", () => {
    expect(ORDEM_FATURAS.numero("asc")).toEqual({ criadoEm: "asc" });
  });
  it("FA-5 e FA-6: quantidade e valor em centavos; fora da coluna, recusado", () => {
    const base = { clienteId: "c1", itens: [{ descricao: "Visita", quantidade: "1.125", valorUnitario: 80 }] };
    const ok = medicaoSchema.parse(base);
    expect([ok.itens[0].quantidade, Math.round(ok.itens[0].quantidade * ok.itens[0].valorUnitario * 100) / 100]).toEqual([1.13, 90.4]);
    expect(medicaoSchema.safeParse({ ...base, itens: [{ descricao: "X", quantidade: 1, valorUnitario: 12_000_000_000 }] }).success).toBe(false);
    expect(medicaoSchema.safeParse({ ...base, itens: [{ descricao: "X", quantidade: 1, valorUnitario: "1e400" }] }).success).toBe(false);
    const dois = medicaoSchema.safeParse({ ...base, itens: [{ descricao: "A", quantidade: 1, valorUnitario: 6_000_000_000 }, { descricao: "B", quantidade: 1, valorUnitario: 6_000_000_000 }] });
    expect(dois.success ? null : dois.error.issues[0].message).toBe("O total da fatura passa do limite: confira os valores.");
  });
});

describe.skipIf(!URL_PG)("Caçada faturas 2 (PostgreSQL real)", () => {
  let prisma: any;
  let fm: typeof import("@/lib/faturamento/faturar-mes-server");
  let osId = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    fm = await import("@/lib/faturamento/faturar-mes-server");
    await Promise.all(["medicoes/[id]/retencoes", "medicoes/gerar-mes"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11222333000181", diaFaturamento: 20 },
      { id: "c2", empresaId: "e1", nome: "Padaria Sol", cpfCnpj: "11222333000262", diaFaturamento: 20 },
    ] });
    for (const [id, numero, valor] of [["ct10", "CT-10", 1000], ["ct11", "CT-11", 2000], ["ct12", "CT-12", 500]] as const) {
      await prisma.contrato.create({ data: { id, empresaId: "e1", clienteId: "c1", numero, tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-01-01T12:00:00Z"), valorMensal: valor } });
    }
    const os = await prisma.ordemServico.create({ data: {
      empresaId: "e1", numero: "OS-2026-0123", clienteId: "c2", criadoPorId: "uA", status: "CONCLUIDA", origem: "MANUAL",
      descricao: "Troca de compressor", dataConclusao: new Date("2026-11-20T15:00:00Z"),
    } });
    osId = os.id;
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Troca de compressor", quantidade: 1, valorUnitario: 800, valorTotal: 800, executado: true } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T15:00:00.000Z"));
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const gerar = (clienteId: string, chaves: string[]) =>
    fm.gerarFaturasDoMes({ empresaId: "e1", usuarioId: "uA", podeEmitirNota: false, competencia: NOV as any, selecao: [{ clienteId, chaves }] });

  it("FA-2: CT-12 desmarcado continua no A faturar de 11/2026 depois de gerar CT-10 e CT-11", async () => {
    const antes = await fm.aFaturarDoMes("e1", NOV as any);
    const c1 = antes.clientes.find((c) => c.id === "c1")!;
    expect(c1.linhas.map((l) => l.chave).sort()).toEqual(["contrato:ct10", "contrato:ct11", "contrato:ct12"]);
    const r = await gerar("c1", ["contrato:ct10", "contrato:ct11"]);
    expect(r.faturas.map((f) => f.valor)).toEqual([3000]);
    const depois = await fm.aFaturarDoMes("e1", NOV as any);
    expect(depois.clientes.find((c) => c.id === "c1")?.linhas.map((l) => l.chave)).toEqual(["contrato:ct12"]);
  });

  it("FA-1: a fatura só da OS vence no próximo dia do cliente (20/12), não no dia da aprovação", async () => {
    const r = await gerar("c2", [`os:${osId}`]);
    expect(r.faturas.length).toBe(1);
    const conta = await prisma.contaReceber.findFirst({ where: { medicaoId: r.faturas[0].id } });
    expect(conta.dataVencimento.toISOString().slice(0, 10)).toBe("2026-12-20");
  });

  it("FA-3: com recebimento parcial, as retenções não mudam o valor da conta", async () => {
    const m = await prisma.medicao.findFirst({ where: { clienteId: "c2" } });
    const conta = await prisma.contaReceber.findFirst({ where: { medicaoId: m.id } });
    await prisma.contaReceber.update({ where: { id: conta.id }, data: { valorRecebido: 700 } });
    const r = await chamar("medicoes/[id]/retencoes", "PUT", { ir: 15 }, { id: m.id });
    expect([r.status, r.json?.erro]).toEqual([409, "A conta já tem recebimento: as retenções não mudam mais. Estorne o recebimento antes."]);
    expect(Number((await prisma.contaReceber.findUnique({ where: { id: conta.id } })).valor)).toBe(800);
  });

  it("FA-8: gerar-mes recusa mês 13", async () => {
    const r = await chamar("medicoes/gerar-mes", "POST", { mes: 13, ano: 2026 });
    expect([r.status, r.json?.erro]).toEqual([400, "Mês ou ano inválido. Confira a data."]);
    expect(await prisma.medicao.count({ where: { mes: 13 } })).toBe(0);
  });
});
