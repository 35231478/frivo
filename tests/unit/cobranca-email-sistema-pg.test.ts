/**
 * "Enviar cobrança por e-mail" pelo sistema (prova de 22/12, linha 63): a rota real com o Prisma real num PostgreSQL
 * real (schema próprio), com o envio do e-mail simulado:
 *  - sem Financeiro › Contas a receber: 403; conta de outra empresa: 404; conta recebida: 400;
 *  - sem o e-mail da empresa configurado: 409 (a tela usa o "Abrir e-mail");
 *  - enviado: grava a data da notificação e o evento "E-mail para …" no histórico; a falha do envio não grava nada;
 *  - venda avulsa (linha 20): a cobrança da fatura vai para a parcela em aberto que vence primeiro; fatura de outra
 *    empresa: 404; sem conta em aberto: 400.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { motivoNaoCobrarPorEmail } from "@/lib/financeiro/cobranca-email";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cobranca_email_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const email = vi.hoisted(() => ({ ativo: true, resultado: { ok: true, para: "financeiro@cliente.com" } as any, enviadas: [] as string[] }));
vi.mock("@/lib/email", () => ({
  emailConfigAtiva: vi.fn(async () => email.ativo),
  enviarCobrancaManual: vi.fn(async (id: string) => { email.enviadas.push(id); return email.resultado; }),
}));

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe("regra da cobrança por e-mail", () => {
  it("só a conta em aberto", () => {
    for (const s of ["A_RECEBER", "ATRASADO", "PREVISTO"]) expect(motivoNaoCobrarPorEmail(s)).toBeNull();
    for (const s of ["RECEBIDO", "CANCELADO", "PERDA", "RENEGOCIADO", "PARCELADO"]) expect(motivoNaoCobrarPorEmail(s)).toBe("Conta sem saldo a cobrar.");
  });
});

describe.skipIf(!URL_PG)("Enviar cobrança por e-mail pelo sistema (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const conta = (dados: Record<string, unknown> = {}) => {
    n++;
    return prisma.contaReceber.create({ data: { id: `cr${n}`, empresaId: "e1", clienteId: "c1", numero: `CR-${n}`, descricao: "Manutenção", valor: 500, status: "ATRASADO", dataVencimento: new Date("2026-12-01T00:00:00Z"), ...dados } });
  };
  const enviar = async (id: string) => {
    const { POST } = await import("@/app/api/contas-receber/[id]/cobrar-email/route");
    const res = await POST(new Request(`http://localhost/api/contas-receber/${id}/cobrar-email`, { method: "POST" }), { params: Promise.resolve({ id }) });
    return { status: res.status, json: await res.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Da outra", cpfCnpj: "11222333000262" }] });
  }, 120_000);
  beforeEach(() => { logar(); email.ativo = true; email.resultado = { ok: true, para: "financeiro@cliente.com" }; email.enviadas.length = 0; });
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`], { stdio: "pipe" });
  });

  it("envia, grava a notificação e o evento no histórico", async () => {
    const c = await conta();
    const r = await enviar(c.id);
    expect(r).toEqual({ status: 200, json: { ok: true, para: "financeiro@cliente.com", cc: [] } });
    expect(email.enviadas).toEqual([c.id]);
    const depois = await prisma.contaReceber.findUnique({ where: { id: c.id } });
    expect(depois.notificacaoEnviadaEm).not.toBeNull();
    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: c.id } });
    expect(ev.map((e: any) => [e.tipo, e.detalhe])).toEqual([["COBRANCA_ENVIADA", "E-mail para financeiro@cliente.com"]]);
  });

  it("recusa sem permissão, de outra empresa, recebida e sem e-mail configurado; a falha do envio não grava", async () => {
    const c = await conta();
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await enviar(c.id)).status).toBe(403);
    logar();
    const daOutra = await prisma.contaReceber.create({ data: { id: "crX", empresaId: "e2", clienteId: "c2", numero: "CR-X", descricao: "X", valor: 1, status: "ATRASADO" } });
    expect((await enviar(daOutra.id)).status).toBe(404);
    const recebida = await conta({ status: "RECEBIDO" });
    expect(await enviar(recebida.id)).toEqual({ status: 400, json: { erro: "Conta sem saldo a cobrar." } });
    email.ativo = false;
    expect((await enviar(c.id)).status).toBe(409);
    email.ativo = true;
    email.resultado = { ok: false, erro: "O cliente não tem e-mail de cobrança.", semDestinatario: true };
    expect(await enviar(c.id)).toEqual({ status: 400, json: { erro: "O cliente não tem e-mail de cobrança." } });
    expect(email.enviadas).toEqual([c.id]);
    expect((await prisma.contaReceber.findUnique({ where: { id: c.id } })).notificacaoEnviadaEm).toBeNull();
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: c.id } })).toBe(0);
  });

  it("venda avulsa: cobra a parcela em aberto da fatura que vence primeiro", async () => {
    const { POST } = await import("@/app/api/medicoes/[id]/cobrar-email/route");
    const cobrar = async (id: string) => {
      const res = await POST(new Request(`http://localhost/api/medicoes/${id}/cobrar-email`, { method: "POST" }), { params: Promise.resolve({ id }) });
      return { status: res.status, json: await res.json() };
    };
    await prisma.medicao.createMany({ data: [
      { id: "m1", empresaId: "e1", clienteId: "c1", numero: "211", tokenPublico: "tk-m1" },
      { id: "m2", empresaId: "e1", clienteId: "c1", numero: "212", tokenPublico: "tk-m2" },
      { id: "mX", empresaId: "e2", clienteId: "c2", numero: "9", tokenPublico: "tk-mx" },
    ] });
    await conta({ id: "p3", numero: "CR-P3", medicaoId: "m1", status: "PREVISTO", dataVencimento: new Date("2027-03-01T00:00:00Z") });
    await conta({ id: "p1", numero: "CR-P1", medicaoId: "m1", status: "RECEBIDO", dataVencimento: new Date("2027-01-01T00:00:00Z") });
    await conta({ id: "p2", numero: "CR-P2", medicaoId: "m1", status: "PREVISTO", dataVencimento: new Date("2027-02-01T00:00:00Z") });
    expect(await cobrar("m1")).toEqual({ status: 200, json: { ok: true, para: "financeiro@cliente.com", cc: [], numero: "CR-P2" } });
    expect(email.enviadas).toEqual(["p2"]);
    expect((await prisma.contaReceberEvento.findMany({ where: { contaReceberId: "p2" } })).map((e: any) => e.tipo)).toEqual(["COBRANCA_ENVIADA"]);
    expect((await cobrar("mX")).status).toBe(404);
    expect(await cobrar("m2")).toEqual({ status: 400, json: { erro: "A fatura não tem conta em aberto para cobrar." } });
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await cobrar("m1")).status).toBe(403);
    expect(email.enviadas).toEqual(["p2"]);
  });
});
