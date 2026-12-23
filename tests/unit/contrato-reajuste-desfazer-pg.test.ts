/**
 * CO-06 (decisão do Edione): o "Desfazer" do reajuste aplicado, num PostgreSQL real (schema descartável).
 *
 *  - desfazer volta o valor do contrato, marca no histórico de reajustes quem desfez e devolve o aniversário para
 *    "Reajustes a aplicar" (dá para aplicar de novo);
 *  - com cobrança já emitida com o valor novo (conta a receber que não é só previsão, ou medição fora do rascunho),
 *    o botão some (reajusteDesfazivel = null) e a API recusa com 409;
 *  - a mesma permissão de aplicar (Contratos › Editar): sem ela, 403; contrato de outra empresa, 404.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/contrato-reajuste-desfazer-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { partesBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reaj_desfazer_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const EDITA = montarPermissoes({ contratos: ["visualizar", "editar"] });
const como = (permissoes: Permissoes = EDITA, empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: empresaId === "e1" ? "Ana Souza" : "Beto", email: "x@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function reajuste(id: string, corpo: unknown) {
  const mod = await import("@/app/api/contratos/[id]/reajuste/route");
  const req = new NextRequest("http://localhost/api/contratos/x/reajuste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const res: Response = await mod.POST(req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("CO-06 — Desfazer reajuste (PostgreSQL real)", () => {
  let prisma: any;
  let desfazivel: (empresaId: string, contratoId: string) => Promise<{ id: string; ano: number | null } | null>;
  const agora = partesBR(new Date());
  /** O contrato começou em janeiro do ano passado: o aniversário em aberto é sempre o de janeiro deste ano */
  const ANO = agora.ano;
  const competenciaAtual = { refAno: agora.ano, refMes: agora.mes + 1 };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ reajusteDesfazivel: desfazivel } = await import("@/lib/contratos/reajuste-server"));
    await import("@/app/api/contratos/[id]/reajuste/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "1" }] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.contaReceber.deleteMany({});
    await prisma.medicao.deleteMany({});
    await prisma.reajusteContrato.deleteMany({});
    await prisma.contrato.deleteMany({});
    await prisma.contrato.create({ data: {
      id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-18", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
      periodicidade: "MENSAL", valorMensal: 1200, dataInicio: new Date(`${ANO - 1}-01-10`), dataFim: new Date(`${ANO + 1}-01-10`),
      recorrencia: true, frequenciaRecorrencia: "MENSAL", diaRecorrencia: 10,
      reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5,
    } });
    como();
    const r = await reajuste("ct1", { acao: "APLICAR", ano: ANO, valorEsperado: 1200 });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await valorDe("ct1")).toBe(1260);
  });

  const valorDe = async (id: string) => Number((await prisma.contrato.findUnique({ where: { id }, select: { valorMensal: true } })).valorMensal);

  it("desfazer volta o valor, registra quem desfez e reabre o aniversário (aplica de novo)", async () => {
    expect(await desfazivel("e1", "ct1")).toMatchObject({ ano: ANO });
    const r = await reajuste("ct1", { acao: "DESFAZER", ano: ANO });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.texto).toContain(`Reajuste de ${ANO} desfeito`);
    expect(await valorDe("ct1")).toBe(1200);

    const h = await prisma.reajusteContrato.findFirst({ where: { contratoId: "ct1" } });
    expect([h.situacao, h.anoReferencia, h.anoDesfeito, h.desfeitoPorNome, Number(h.valorAnterior), Number(h.valorNovo)])
      .toEqual(["APLICADO", null, ANO, "Ana Souza", 1200, 1260]);
    expect(h.desfeitoEm).toBeInstanceOf(Date);
    expect(await desfazivel("e1", "ct1")).toBeNull();

    // desfazer de novo não faz nada (nada aplicado): 409 e o valor fica
    const de_novo = await reajuste("ct1", { acao: "DESFAZER", ano: ANO });
    expect(de_novo.status).toBe(409);
    expect(await valorDe("ct1")).toBe(1200);

    // o aniversário voltou para "a aplicar": aplica de novo
    const outra = await reajuste("ct1", { acao: "APLICAR", ano: ANO, valorEsperado: 1200 });
    expect(outra.status, JSON.stringify(outra.json)).toBe(200);
    expect(await valorDe("ct1")).toBe(1260);
    expect(await prisma.reajusteContrato.count({ where: { contratoId: "ct1" } })).toBe(2);
  });

  it("previsão pura (ainda não cobrada) não trava o Desfazer", async () => {
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", contratoId: "ct1", ...competenciaAtual, numero: "CR-1", descricao: "Previsão", valor: 1260, status: "PREVISTO",
    } });
    expect(await desfazivel("e1", "ct1")).toMatchObject({ ano: ANO });
    const r = await reajuste("ct1", { acao: "DESFAZER", ano: ANO });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await valorDe("ct1")).toBe(1200);
  });

  it("com fatura emitida no valor novo (conta a receber), o botão some e a API recusa com 409", async () => {
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", contratoId: "ct1", ...competenciaAtual, numero: "CR-2", descricao: "Mensalidade", valor: 1260, status: "A_RECEBER",
    } });
    expect(await desfazivel("e1", "ct1")).toBeNull();
    const r = await reajuste("ct1", { acao: "DESFAZER", ano: ANO });
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("Já saiu cobrança com o valor reajustado");
    expect(await valorDe("ct1")).toBe(1260);
    expect((await prisma.reajusteContrato.findFirst({ where: { contratoId: "ct1" } })).desfeitoEm).toBeNull();
  });

  it("com medição do contrato fora do rascunho na competência do reajuste, também recusa (409)", async () => {
    await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c1", contratoId: "ct1", numero: "MED-1", ano: agora.ano, mes: agora.mes + 1, status: "APROVADA", tokenPublico: "tok-med-1",
    } });
    expect(await desfazivel("e1", "ct1")).toBeNull();
    expect((await reajuste("ct1", { acao: "DESFAZER", ano: ANO })).status).toBe(409);
    expect(await valorDe("ct1")).toBe(1260);
  });

  it("cobrança de competência anterior ao reajuste não trava", async () => {
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", contratoId: "ct1", refAno: ANO - 1, refMes: 3, numero: "CR-3", descricao: "Mensalidade antiga", valor: 1200, status: "RECEBIDO",
      criadoEm: new Date(`${ANO - 1}-03-01`),
    } });
    expect(await desfazivel("e1", "ct1")).toMatchObject({ ano: ANO });
  });

  it("contrato de outra empresa: 404 e nada muda", async () => {
    como(EDITA, "e2");
    const r = await reajuste("ct1", { acao: "DESFAZER", ano: ANO });
    expect(r.status).toBe(404);
    expect(await valorDe("ct1")).toBe(1260);
    expect(await desfazivel("e2", "ct1")).toBeNull();
  });

  it("sem Contratos › Editar (a permissão de aplicar): 403 e nada muda", async () => {
    como(montarPermissoes({ contratos: ["visualizar"] }));
    const r = await reajuste("ct1", { acao: "DESFAZER", ano: ANO });
    expect(r.status).toBe(403);
    expect(await valorDe("ct1")).toBe(1260);
    expect((await prisma.reajusteContrato.findFirst({ where: { contratoId: "ct1" } })).desfeitoEm).toBeNull();
  });

  it("se o valor do contrato mudou depois do reajuste, não desfaz (409)", async () => {
    await prisma.contrato.update({ where: { id: "ct1" }, data: { valorMensal: 1500 } });
    expect(await desfazivel("e1", "ct1")).toBeNull();
    expect((await reajuste("ct1", { acao: "DESFAZER", ano: ANO })).status).toBe(409);
    expect(await valorDe("ct1")).toBe(1500);
  });
});
