/**
 * Contratos PR2 (faturamento como no CA) — o caminho inteiro com PostgreSQL real:
 *  - POST com categoria, centro de custo, conta de recebimento, forma, observações e 1º vencimento: tudo gravado, e as
 *    previsões do Contas a Receber nascem com a classificação e o pagamento do contrato; a 1ª vence na data escolhida
 *    e as outras pela regra;
 *  - sem nada disso: a categoria padrão, como sempre (o comportamento de antes);
 *  - multiempresa: categoria, centro de custo ou conta de outra empresa → recusado, nada gravado;
 *  - PUT trocando o centro de custo e a forma: as previsões abertas acompanham; trocando o 1º vencimento, a 1ª acompanha;
 *  - a medição do mês liga a previsão (com os campos) e a NFS-e leva a observação da nota.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/contrato-faturamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ctfat_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-15T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// getEmailsCobranca: a prévia da NFS-e sugere os e-mails do cliente (#1338, lib/nfse/emails-server)
vi.mock("@/lib/email", () => ({ getEmailsCobranca: vi.fn(async () => []), enviarBoleto: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Contratos PR2 — faturamento como no CA (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const itens = [{ servicoId: "s1", descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 1200 }];
  const corpo = (dados: Record<string, unknown> = {}) => ({
    clienteId: "c1", numero: `CT-F${String(++seq).padStart(2, "0")}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
    dataInicio: "2026-11-01", dataFim: "2027-04-30", diaFaturamento: 10, itens, ...dados,
  });
  const FATURAMENTO = {
    categoriaId: "cat1", centroCustoId: "cc1", contaBancariaId: "cb1", formaPagamento: "PIX", primeiroVencimento: "2026-11-20",
    observacoesPagamento: "Pix com o número do contrato", observacaoNota: "Contrato de manutenção mensal",
  };
  const previsoes = (contratoId: string) => prisma.contaReceber.findMany({ where: { contratoId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
  const dia = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : null);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 3 } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11.111.111/0001-11", diaFaturamento: 10 } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Manutenção preventiva", codigo: "MANU01", codigoLc116: "14.01" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catPadrao", empresaId: "e1", nome: "Contrato", tipo: "RECEITA" },
      { id: "cat1", empresaId: "e1", nome: "Contratos de manutenção", tipo: "RECEITA" },
      { id: "catOutra", empresaId: "e2", nome: "Da vizinha", tipo: "RECEITA" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "cc1", empresaId: "e1", nome: "Manutenção" }, { id: "cc2", empresaId: "e1", nome: "Obras" },
      { id: "ccOutra", empresaId: "e2", nome: "Da vizinha" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cb1", empresaId: "e1", nome: "Banco Inter" }, { id: "cbOutra", empresaId: "e2", nome: "Da vizinha" },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    logar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("POST: grava a classificação e o pagamento; as previsões levam tudo; a 1ª vence no 1º vencimento, as outras pela regra", async () => {
    const r = await chamar("contratos", "POST", {}, corpo(FATURAMENTO));
    expect(r.status).toBe(201);
    const c = await prisma.contrato.findUnique({ where: { id: r.json.id } });
    expect([c.categoriaId, c.centroCustoId, c.contaBancariaId, c.formaPagamento, dia(c.primeiroVencimento), c.observacoesPagamento, c.observacaoNota])
      .toEqual(["cat1", "cc1", "cb1", "PIX", "2026-11-20", "Pix com o número do contrato", "Contrato de manutenção mensal"]);
    const ps = await previsoes(r.json.id);
    expect(ps.length).toBe(6); // nov a abr
    for (const p of ps) {
      expect([p.categoriaId, p.centroCustoId, p.contaBancariaId, p.formaPagamento, p.observacao])
        .toEqual(["cat1", "cc1", "cb1", "PIX", "Pix com o número do contrato"]);
    }
    expect(ps.map((p: any) => dia(p.dataVencimento)).slice(0, 3)).toEqual(["2026-11-20", "2026-12-10", "2027-01-10"]);
  });

  it("sem nada disso: a categoria padrão, sem centro, conta, forma nem observação (o comportamento de antes)", async () => {
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "CONTRATO", categoriaId: "catPadrao" } });
    const r = await chamar("contratos", "POST", {}, corpo());
    expect(r.status).toBe(201);
    const [p] = await previsoes(r.json.id);
    expect([p.categoriaId, p.centroCustoId, p.contaBancariaId, p.formaPagamento, p.observacao, dia(p.dataVencimento)])
      .toEqual(["catPadrao", null, null, null, null, "2026-11-10"]);
  });

  it("multiempresa: categoria, centro de custo ou conta de outra empresa → recusado, nada gravado", async () => {
    const antes = await prisma.contrato.count();
    for (const errado of [{ categoriaId: "catOutra" }, { centroCustoId: "ccOutra" }, { contaBancariaId: "cbOutra" }]) {
      const r = await chamar("contratos", "POST", {}, corpo(errado));
      expect(r.status, JSON.stringify(errado)).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
    }
    expect(await prisma.contrato.count()).toBe(antes);
  });

  it("PUT: trocar centro de custo, forma e 1º vencimento → as previsões abertas acompanham", async () => {
    const r = await chamar("contratos", "POST", {}, corpo(FATURAMENTO));
    const id = r.json.id;
    const c = await prisma.contrato.findUnique({ where: { id } });
    const put = await chamar("contratos/[id]", "PUT", { id }, {
      ...corpo({ ...FATURAMENTO, centroCustoId: "cc2", formaPagamento: "BOLETO", primeiroVencimento: "2026-11-25", observacoesPagamento: "" }),
      numero: c.numero,
    });
    expect(put.status).toBe(200);
    const ps = await previsoes(id);
    expect(ps.every((p: any) => p.centroCustoId === "cc2" && p.formaPagamento === "BOLETO" && p.observacao === null && p.categoriaId === "cat1")).toBe(true);
    expect(dia(ps[0].dataVencimento)).toBe("2026-11-25");
    expect(dia(ps[1].dataVencimento)).toBe("2026-12-10");
  });

  it("a medição do mês liga a previsão (com os campos) e a NFS-e leva a observação da nota", async () => {
    // um cliente só com um contrato, para a medição ser dele
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e1", nome: "Escola (fictícia)", cpfCnpj: "22.222.222/0001-22", diaFaturamento: 10 } });
    const r = await chamar("contratos", "POST", {}, corpo({ ...FATURAMENTO, clienteId: "c2" }));
    expect(r.status).toBe(201);
    expect((await chamar("medicoes/gerar-mes", "POST", {}, { mes: 11, ano: 2026 })).status).toBeLessThan(300);
    const m = await prisma.medicao.findFirst({ where: { clienteId: "c2", mes: 11, ano: 2026 } });
    expect(m?.contratoId).toBe(r.json.id);
    const ligada = await prisma.contaReceber.findFirst({ where: { medicaoId: m.id } });
    expect([ligada.centroCustoId, ligada.formaPagamento, ligada.contaBancariaId]).toEqual(["cc1", "PIX", "cb1"]);
    const { previaEmissao } = await import("@/lib/nfse/emissao-server");
    const prep: any = await previaEmissao("e1", m.id);
    expect(prep.grupos[0].discriminacao).toMatch(/Ref\.: .* \| Contrato de manutenção mensal$/);
  });
});
