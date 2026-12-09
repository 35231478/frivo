/**
 * Boleto do Inter — alterar o vencimento no banco (sem cancelar e emitir outro), PostgreSQL real e
 * rotas reais (o Inter é simulado):
 *  - muda no banco, a conta acompanha (vencimento, A vencer/Vencida) e os códigos são lidos de novo;
 *  - recusas: data passada, o mesmo dia, boleto que não está em aberto, outra empresa;
 *  - o banco recusa: nada muda aqui;
 *  - o vencimento da conta com boleto emitido não muda pela edição comum (vai pelo banco).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-alterar-vencimento-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_venc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, alteracoes: [] as [string, string][], recusar: null as null | Error, linha: "07790.00116 NOVA" }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async () => ({ codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779 ANTIGO", linhaDigitavel: "07790.00116 ANTIGA" })),
  alterarVencimentoBoletoInter: vi.fn(async (_e: string, cs: string, venc: string) => { if (inter.recusar) throw inter.recusar; inter.alteracoes.push([cs, venc]); }),
  consultarBoletoInter: vi.fn(async () => ({ cobranca: { situacao: "A_RECEBER" }, boleto: { linhaDigitavel: inter.linha, codigoBarras: "0779 NOVO" } })),
  cancelarBoletoInter: vi.fn(async () => {}),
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

/** Hoje: 15/11/2026 em Brasília */
const AGORA = new Date("2026-11-15T15:00:00.000Z");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — alterar vencimento (PostgreSQL real)", () => {
  let prisma: any;
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id } });
  const alterar = (id: string, vencimento: string) => chamar("contas-receber/[id]/boleto", "PATCH", { id }, { vencimento });
  const comBoleto = async (vencimento = "2026-11-10", empresaId = "e1") => {
    logar(empresaId);
    const r = await chamar("contas-receber", "POST", {}, { clienteId: empresaId === "e1" ? "c1" : "c2", descricao: "Manutenção", valor: 700, dataVencimento: "2026-11-20" });
    expect(r.status).toBe(201);
    expect((await chamar("contas-receber/[id]/boleto", "POST", { id: r.json.id }, { vencimento: "2026-11-20" })).status).toBe(201);
    // Vencido no dia escolhido (a conta e o boleto)
    await prisma.contaReceber.update({ where: { id: r.json.id }, data: { dataVencimento: new Date(`${vencimento}T00:00:00Z`), boletoVencimento: new Date(`${vencimento}T00:00:00Z`), status: vencimento < "2026-11-15" ? "ATRASADO" : "A_RECEBER" } });
    logar();
    return conta(r.json.id);
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]", "contas-receber/[id]/boleto"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" },
      { id: "c2", empresaId: "e2", nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" },
    ] });
    await prisma.integracaoInter.createMany({ data: [{ empresaId: "e1", ativo: true }, { empresaId: "e2", ativo: true }] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  }, 240_000);

  beforeEach(() => { inter.alteracoes = []; inter.recusar = null; logar(); });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("muda no banco; a conta vencida volta a A vencer com a data nova e os códigos novos", async () => {
    const c = await comBoleto("2026-11-10");
    expect(c.status).toBe("ATRASADO");
    const r = await alterar(c.id, "2026-11-25");
    expect(r.status).toBe(200);
    expect(inter.alteracoes).toEqual([[c.boletoId, "2026-11-25"]]);
    const depois = await conta(c.id);
    expect(depois.status).toBe("A_RECEBER");
    expect(depois.dataVencimento.toISOString().slice(0, 10)).toBe("2026-11-25");
    expect(depois.boletoVencimento.toISOString().slice(0, 10)).toBe("2026-11-25");
    expect([depois.boletoLinhaDigitavel, depois.boletoCodigoBarras, depois.boletoStatus, depois.boletoId]).toEqual(["07790.00116 NOVA", "0779 NOVO", "EMITIDO", c.boletoId]);
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: c.id, tipo: "BOLETO_VENCIMENTO" } });
    expect(ev.detalhe).toBe("de 10/11/2026 para 25/11/2026");
  });

  it("recusas: data passada, o mesmo dia, boleto que não está em aberto, outra empresa; nada vai ao banco", async () => {
    const c = await comBoleto("2026-11-20");
    expect((await alterar(c.id, "2026-11-14")).json.erro).toBe("O vencimento novo não pode ser antes de hoje.");
    expect((await alterar(c.id, "2026-11-20")).json.erro).toBe("O boleto já vence nesse dia.");
    expect((await alterar(c.id, "20/11/2026")).status).toBe(400);
    // Hoje vale
    expect((await alterar(c.id, "2026-11-15")).status).toBe(200);

    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "CANCELADO" } });
    expect((await alterar(c.id, "2026-12-01")).json.erro).toBe("Só boleto emitido e em aberto muda de vencimento.");

    const deOutra = await comBoleto("2026-11-20", "e2");
    expect((await alterar(deOutra.id, "2026-12-01")).status).toBe(404);
    expect(inter.alteracoes).toEqual([[c.boletoId, "2026-11-15"]]);
  });

  it("o banco recusa: nada muda aqui", async () => {
    const c = await comBoleto("2026-11-20");
    inter.recusar = new Error("Falha ao alterar o vencimento (400): cobrança em processamento");
    const r = await alterar(c.id, "2026-12-05");
    expect(r.status).toBe(502);
    expect(r.json.erro).toMatch(/cobrança em processamento/);
    const depois = await conta(c.id);
    expect(depois.dataVencimento.toISOString().slice(0, 10)).toBe("2026-11-20");
    expect(depois.boletoLinhaDigitavel).toBe("07790.00116 ANTIGA");
  });

  it("a edição comum da conta não muda o vencimento do boleto (aponta para o banco)", async () => {
    const c = await comBoleto("2026-11-20");
    const r = await chamar("contas-receber/[id]", "PUT", { id: c.id }, { dataVencimento: "2026-12-30" });
    expect(r.json.erro).toBe("Boleto emitido: mude o vencimento na janela do boleto.");
  });
});
