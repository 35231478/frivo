/**
 * Contrato público, bloco 1a, com as rotas e o PostgreSQL reais: grava os dados do órgão, confere o fiscal, guarda o antes
 * e o depois no Histórico, liga e desliga; o contrato particular salva sem tocar em nada disso. Massa fictícia.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/contrato-publico-dados-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ctpub_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("contrato público: os dados do órgão (PostgreSQL real)", () => {
  let prisma: any, server: typeof import("@/lib/contratos/publico-server");
  let seq = 0;
  const VAZIO = { contratoPublico: null, numeroOrgao: null, processoOrgao: null, valorGlobal: null, limiteAcrescimo: null, fiscalContatoId: null, gestorContatoId: null, reajusteDataBase: null, vencimentoDoAteste: false };
  const corpo = (clienteId: string, x = {}) => ({ clienteId, numero: `CT-P${++seq}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, dataInicio: "2027-01-11", dataFim: "2028-01-10", diaFaturamento: 10, ...x });
  const criar = async (clienteId: string, x = {}) => {
    const body = corpo(clienteId, x), r = await chamar("contratos", "POST", {}, body);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return { id: r.json.id as string, body };
  };
  const ler = (id: string) => prisma.contrato.findUnique({ where: { id }, select: { contratoPublico: true, numeroOrgao: true, processoOrgao: true, valorGlobal: true, limiteAcrescimo: true, fiscalContatoId: true, gestorContatoId: true, reajusteDataBase: true, vencimentoDoAteste: true } });
  const historico = async (id: string) => (await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: id }, orderBy: { createdAt: "asc" } })).map((h: any) => (h.motivo ?? "").replace(/\u00a0/g, " "));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    server = await import("@/lib/contratos/publico-server");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "pub", empresaId: "e1", nome: "Prefeitura Fictícia", cpfCnpj: "11.111.111/0001-11", orgaoPublico: true },
      { id: "part", empresaId: "e1", nome: "Padaria Fictícia", cpfCnpj: "22.222.222/0001-22" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "rita", empresaId: "e1", clienteId: "pub", nome: "Rita Fictícia", matricula: "998" },
      { id: "davi", empresaId: "e1", clienteId: "pub", nome: "Davi Fictício" },
      { id: "outro", empresaId: "e1", clienteId: "part", nome: "Contato de outro cliente" },
    ] });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("nasce com os dados do órgão; mudar guarda o antes e o depois, com o nome do fiscal", async () => {
    const ct = await criar("pub", { publico: { ...VAZIO, numeroOrgao: "12/2027", valorGlobal: 12000, fiscalContatoId: "rita" } });
    expect(await ler(ct.id)).toMatchObject({ contratoPublico: null, numeroOrgao: "12/2027", fiscalContatoId: "rita" });
    const r = await chamar("contratos/[id]", "PUT", { id: ct.id }, { ...ct.body, publico: { ...VAZIO, numeroOrgao: "12/2027", processoOrgao: "23080.001", valorGlobal: 13500, limiteAcrescimo: 50, fiscalContatoId: "davi", gestorContatoId: "rita" } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const linha = (await historico(ct.id)).find((x: string) => x.includes("Valor global"))!;
    for (const t of ["Processo: — → 23080.001", "Valor global: R$ 12.000,00 → R$ 13.500,00", "Limite de acréscimo: — → 50%", "Fiscal: Rita Fictícia → Davi Fictício", "Gestor: — → Rita Fictícia"]) expect(linha).toContain(t);
    expect(linha).not.toContain("Nº do contrato no órgão");
  });

  it("contrato particular, tela antiga e integração (sem `publico`): salva e o que estava gravado fica", async () => {
    const ct = await criar("part");
    expect(await ler(ct.id)).toEqual(VAZIO);
    expect(await server.contratoPublico("e1", ct.id, { orgaoPublico: false })).toBe(false);
    expect(await server.orgaoDaFatura("e1", ct.id)).toBeNull();
    const p = await criar("pub", { publico: { ...VAZIO, numeroOrgao: "9/2027" } });
    expect((await chamar("contratos/[id]", "PUT", { id: p.id }, { ...p.body, observacoes: "outra coisa" })).status).toBe(200);
    expect((await ler(p.id)).numeroOrgao).toBe("9/2027");
  });

  it("a pessoa liga no particular e desliga no público; desligado, nada sai na fatura", async () => {
    const ct = await criar("part"), pub = await criar("pub", { publico: { ...VAZIO, numeroOrgao: "7/2027", fiscalContatoId: "rita" } });
    expect(await server.orgaoDaFatura("e1", pub.id)).toEqual({ numero: "7/2027", processo: null, fiscal: "Rita Fictícia, matrícula 998", fiscalNome: "Rita Fictícia" });
    await chamar("contratos/[id]", "PUT", { id: ct.id }, { ...ct.body, publico: { ...VAZIO, contratoPublico: true } });
    await chamar("contratos/[id]", "PUT", { id: pub.id }, { ...pub.body, publico: { ...VAZIO, contratoPublico: false, numeroOrgao: "7/2027", fiscalContatoId: "rita" } });
    expect(await server.contratoPublico("e1", ct.id, { orgaoPublico: false })).toBe(true);
    expect(await server.contratoPublico("e1", pub.id, { orgaoPublico: true })).toBe(false);
    expect(await server.orgaoDaFatura("e1", pub.id)).toBeNull();
    expect(await server.orgaoDaFatura("outra", pub.id)).toBeNull();
  });

  it("a data-base e o prazo do ateste marcam o contrato; desligar o público desliga os dois", async () => {
    const ct = await criar("pub", { publico: { ...VAZIO, reajusteDataBase: "2026-10-05", vencimentoDoAteste: true } });
    expect(await ler(ct.id)).toMatchObject({ contratoPublico: true, reajusteDataBase: new Date("2026-10-05T00:00:00Z"), vencimentoDoAteste: true });
    await chamar("contratos/[id]", "PUT", { id: ct.id }, { ...ct.body, publico: { ...VAZIO, contratoPublico: false, reajusteDataBase: "2026-10-05", vencimentoDoAteste: true } });
    expect(await ler(ct.id)).toMatchObject({ contratoPublico: false, reajusteDataBase: null, vencimentoDoAteste: false });
  });

  it("aprovar a fatura: o vencimento conta da aprovação só no contrato com o ateste; no outro, a regra de sempre", async () => {
    const { aprovarMedicao } = await import("@/lib/faturamento/aprovar-medicao-server");
    const { addDays, hoje } = await (async () => { const f = await import("@/lib/fuso"); const d = await import("date-fns"); return { addDays: d.addDays, hoje: f.hojeDiaCivil() }; })();
    const vence = async (vencimentoDoAteste: boolean) => {
      const ct = await criar("pub", { diaFaturamento: 1, diasAposVencimento: 45, ajusteFinsDeSemana: "MANTER", publico: { ...VAZIO, vencimentoDoAteste } });
      const m = await prisma.medicao.create({ data: { empresaId: "e1", clienteId: "pub", contratoId: ct.id, numero: `MED-${ct.body.numero}`, tipo: "MENSAL_FIXO", status: "AGUARDANDO_APROVACAO", mes: 12, ano: 2027, valorTotal: 1000, valorLiquido: 1000, tokenPublico: `t-${ct.id}` } });
      await aprovarMedicao(m.id);
      const [med, conta] = await Promise.all([prisma.medicao.findUnique({ where: { id: m.id } }), prisma.contaReceber.findFirst({ where: { medicaoId: m.id } })]);
      expect(conta.vencimento ?? conta.dataVencimento).toEqual(med.dataVencimento);
      return med.dataVencimento.toISOString().slice(0, 10);
    };
    expect(await vence(true)).toBe(addDays(hoje, 45).toISOString().slice(0, 10));
    expect(await vence(false)).toBe("2028-01-15");
  });

  it("fiscal de outro cliente e percentual impossível: recusa no campo, sem gravar", async () => {
    const ct = await criar("pub");
    const r = await chamar("contratos/[id]", "PUT", { id: ct.id }, { ...ct.body, publico: { ...VAZIO, fiscalContatoId: "outro" } });
    expect(r.status).toBe(400); expect(Object.keys(r.json.campos ?? {})).toEqual(["fiscalContatoId"]);
    const p = await chamar("contratos", "POST", {}, corpo("pub", { publico: { ...VAZIO, limiteAcrescimo: 300 } }));
    expect(p.status).toBe(400); expect(Object.keys(p.json.campos ?? {})).toEqual(["limiteAcrescimo"]);
    expect(await ler(ct.id)).toEqual(VAZIO);
  });

  it("apagar o contato não apaga o contrato: o fiscal fica vazio", async () => {
    await prisma.contatoCliente.create({ data: { id: "sai", empresaId: "e1", clienteId: "pub", nome: "Contato que sai" } });
    const ct = await criar("pub", { publico: { ...VAZIO, fiscalContatoId: "sai" } });
    await prisma.contatoCliente.delete({ where: { id: "sai" } });
    expect((await ler(ct.id)).fiscalContatoId).toBeNull();
  });
});
