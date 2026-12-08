/**
 * Boleto do Inter — situação no banco, PostgreSQL real e rotas reais (o Inter é simulado):
 *  - a conferência é uma só (webhook, "Sincronizar boletos", "Conferir no banco"): pago baixa na data do
 *    banco e uma vez só; cancelado/expirado marca o boleto; os códigos que o Inter ainda não tinha entram;
 *  - o aviso do webhook nunca vale como prova: o que conta é a consulta;
 *  - cancelar: recusa do banco com boleto já pago/cancelado aplica o que o banco diz;
 *  - outra empresa não é mexida (o token e a sessão são da empresa).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-situacao-boleto-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_situacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({
  n: 0,
  /** Resposta da consulta por código de solicitação (sem entrada: em aberto, sem códigos) */
  consulta: {} as Record<string, any>,
  consultados: [] as string[],
  cancelar: null as null | Error,
  cancelados: [] as string[],
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  // Emissão em segundo plano no banco: o código da solicitação volta, a linha digitável ainda não
  emitirBoletoInter: vi.fn(async () => ({ codigoSolicitacao: `cs-${++inter.n}`, nossoNumero: null, codigoBarras: null, linhaDigitavel: null })),
  cancelarBoletoInter: vi.fn(async (_e: string, cs: string) => { if (inter.cancelar) throw inter.cancelar; inter.cancelados.push(cs); }),
  consultarBoletoInter: vi.fn(async (_e: string, cs: string) => {
    inter.consultados.push(cs);
    const r = inter.consulta[cs];
    if (r instanceof Error) throw r;
    return r ?? { cobranca: { situacao: "A_RECEBER" } };
  }),
}));

const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, url = "http://localhost/api/x") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const AGORA = new Date("2026-11-15T15:00:00.000Z");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — situação no banco (PostgreSQL real)", () => {
  let prisma: any;

  const novaContaComBoleto = async (valor = 500, empresaId = "e1") => {
    logar(empresaId);
    const r = await chamar("contas-receber", "POST", {}, { clienteId: empresaId === "e1" ? "c1" : "c2", descricao: "Manutenção", valor, dataVencimento: "2026-11-30" });
    expect(r.status).toBe(201);
    const b = await chamar("contas-receber/[id]/boleto", "POST", { id: r.json.id }, { vencimento: "2026-11-30" });
    expect(b.status).toBe(201);
    logar();
    return prisma.contaReceber.findUnique({ where: { id: r.json.id } });
  };
  const conta = (id: string) => prisma.contaReceber.findUnique({ where: { id } });
  const recebimentos = (id: string) => prisma.contaReceberRecebimento.count({ where: { contaReceberId: id } });
  const conferir = (id: string) => chamar("contas-receber/[id]/boleto/situacao", "POST", { id });
  const webhook = (corpo: unknown, token = "tk-e1") => chamar("webhooks/inter", "POST", {}, corpo, `http://localhost/api/webhooks/inter?token=${token}`);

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
    await Promise.all([
      "contas-receber", "contas-receber/[id]/boleto", "contas-receber/[id]/boleto/situacao", "inter/sincronizar", "webhooks/inter",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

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
    await prisma.integracaoInter.createMany({ data: [
      { empresaId: "e1", ativo: true, webhookSecret: "tk-e1" },
      { empresaId: "e2", ativo: true, webhookSecret: "tk-e2" },
    ] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    logar();
  }, 240_000);

  beforeEach(() => { inter.consulta = {}; inter.consultados = []; inter.cancelar = null; inter.cancelados = []; logar(); });

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Conferir no banco: a linha digitável que faltava na emissão entra; em aberto não muda a conta", async () => {
    const c = await novaContaComBoleto();
    expect(c.boletoStatus).toBe("EMITIDO");
    expect(c.boletoLinhaDigitavel).toBeNull();

    inter.consulta[c.boletoId] = { cobranca: { situacao: "A_RECEBER" }, boleto: { nossoNumero: "123", linhaDigitavel: "07790.00116 1", codigoBarras: "0779000" } };
    const r = await conferir(c.id);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ conferencia: "EM_ABERTO", mudou: true, conta: { status: "A_RECEBER", boletoStatus: "EMITIDO", boletoLinhaDigitavel: "07790.00116 1" } });
    const depois = await conta(c.id);
    expect([depois.boletoNossoNumero, depois.boletoCodigoBarras]).toEqual(["123", "0779000"]);

    // Já preenchida: o banco nunca troca o código de um boleto
    inter.consulta[c.boletoId] = { cobranca: { situacao: "A_RECEBER" }, boleto: { linhaDigitavel: "OUTRA" } };
    expect((await conferir(c.id)).json.mudou).toBe(false);
    expect((await conta(c.id)).boletoLinhaDigitavel).toBe("07790.00116 1");
  });

  it("Pago no banco: baixa uma vez só, na data que o banco informou", async () => {
    const c = await novaContaComBoleto(800);
    inter.consulta[c.boletoId] = { cobranca: { situacao: "RECEBIDO", dataSituacao: "2026-11-12" } };
    const r = await conferir(c.id);
    expect(r.json).toMatchObject({ conferencia: "PAGO", mudou: true, conta: { status: "RECEBIDO", boletoStatus: "PAGO" } });
    const depois = await conta(c.id);
    expect(depois.dataRecebimento.toISOString().slice(0, 10)).toBe("2026-11-12");
    expect(Number(depois.valorRecebido)).toBe(800);

    // De novo pelo botão e pelo webhook: nada muda
    expect((await conferir(c.id)).json.mudou).toBe(false);
    expect((await webhook([{ codigoSolicitacao: c.boletoId, situacao: "RECEBIDO" }])).json.processados).toBe(0);
    expect(await recebimentos(c.id)).toBe(1);
  });

  it("Webhook: o aviso não é prova; vale a consulta (em aberto não baixa, expirado vira Vencido, sem data usa a do aviso)", async () => {
    const c = await novaContaComBoleto();
    const forjado = await webhook([{ codigoSolicitacao: c.boletoId, situacao: "PAGO" }]);
    expect(forjado.json.processados).toBe(0);
    expect((await conta(c.id)).status).toBe("A_RECEBER");

    inter.consulta[c.boletoId] = { cobranca: { situacao: "EXPIRADO" } };
    expect((await webhook({ codigoSolicitacao: c.boletoId, situacao: "EXPIRADO" })).json.processados).toBe(1);
    expect((await conta(c.id)).boletoStatus).toBe("VENCIDO");

    const d = await novaContaComBoleto();
    inter.consulta[d.boletoId] = { cobranca: { situacao: "RECEBIDO" } };
    expect((await webhook([{ codigoSolicitacao: d.boletoId, situacao: "RECEBIDO", dataHoraSituacao: "2026-11-14T13:00:00.000Z" }])).json.processados).toBe(1);
    expect((await conta(d.id)).dataRecebimento.toISOString().slice(0, 10)).toBe("2026-11-14");

    // Banco fora do ar: nada muda, e o próximo aviso ou a sincronização confere de novo
    const e = await novaContaComBoleto();
    inter.consulta[e.boletoId] = new Error("timeout");
    expect((await webhook([{ codigoSolicitacao: e.boletoId }])).json.processados).toBe(0);
    expect((await conta(e.id)).boletoStatus).toBe("EMITIDO");
  });

  it("Outra empresa: o token e a sessão de uma não mexem no boleto da outra", async () => {
    const deOutra = await novaContaComBoleto(300, "e2");
    inter.consulta[deOutra.boletoId] = { cobranca: { situacao: "RECEBIDO" } };
    expect((await webhook([{ codigoSolicitacao: deOutra.boletoId }], "tk-e1")).json.processados).toBe(0);
    expect((await conferir(deOutra.id)).status).toBe(400);
    expect((await conta(deOutra.id)).status).toBe("A_RECEBER");
    expect(inter.consultados).not.toContain(deOutra.boletoId);
  });

  it("Sincronizar boletos: confere os em aberto da empresa, dos mais antigos aos mais novos", async () => {
    await prisma.contaReceber.updateMany({ where: { boletoStatus: "EMITIDO" }, data: { boletoStatus: "CANCELADO" } });
    const a = await novaContaComBoleto(100);
    const b = await novaContaComBoleto(200);
    const c = await novaContaComBoleto(300);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoEmitidoEm: new Date("2026-11-01T12:00:00Z") } });
    inter.consulta[a.boletoId] = { cobranca: { situacao: "RECEBIDO", dataSituacao: "2026-11-13" } };
    inter.consulta[b.boletoId] = { cobranca: { situacao: "CANCELADO" } };

    const r = await chamar("inter/sincronizar", "POST");
    expect(r.json).toMatchObject({ ok: true, total: 3, pagos: 1, cancelados: 1, erros: 0 });
    expect(inter.consultados[0]).toBe(c.boletoId);
    expect((await conta(a.id)).status).toBe("RECEBIDO");
    expect((await conta(b.id)).boletoStatus).toBe("CANCELADO");
    expect((await conta(c.id)).boletoStatus).toBe("EMITIDO");
  });

  it("Cancelar: cancela no banco; se o banco recusa porque já está pago ou cancelado, vale o que o banco diz", async () => {
    const a = await novaContaComBoleto();
    const ok = await chamar("contas-receber/[id]/boleto", "DELETE", { id: a.id });
    expect(ok.json).toMatchObject({ ok: true, boletoStatus: "CANCELADO" });
    expect(inter.cancelados).toEqual([a.boletoId]);
    // Já cancelado aqui: não chama o banco de novo
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id: a.id })).status).toBe(400);
    expect(inter.cancelados).toHaveLength(1);

    inter.cancelar = new Error("Falha ao cancelar boleto (400): cobrança já cancelada");
    const b = await novaContaComBoleto();
    inter.consulta[b.boletoId] = { cobranca: { situacao: "CANCELADO" } };
    expect((await chamar("contas-receber/[id]/boleto", "DELETE", { id: b.id })).json).toMatchObject({ ok: true, boletoStatus: "CANCELADO" });
    expect((await conta(b.id)).boletoStatus).toBe("CANCELADO");

    const c = await novaContaComBoleto(650);
    inter.consulta[c.boletoId] = { cobranca: { situacao: "RECEBIDO", dataSituacao: "2026-11-15" } };
    const pago = await chamar("contas-receber/[id]/boleto", "DELETE", { id: c.id });
    expect(pago.status).toBe(409);
    expect(pago.json.erro).toMatch(/já foi pago/);
    expect(await conta(c.id)).toMatchObject({ status: "RECEBIDO", boletoStatus: "PAGO" });

    const d = await novaContaComBoleto();
    const falha = await chamar("contas-receber/[id]/boleto", "DELETE", { id: d.id });
    expect(falha.status).toBe(502);
    expect((await conta(d.id)).boletoStatus).toBe("EMITIDO");
  });
});
