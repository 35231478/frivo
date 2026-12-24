/**
 * Contrato que troca de repetição no meio da vigência, pelas rotas de verdade, num PostgreSQL real, com o relógio simulado
 * (dados fictícios): mensal → trimestral não pula mês, trimestral → mensal não cobra duas vezes, a suspensão e a retomada
 * guardam o valor da avulsa e a fatura diz o mês certo.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-troca-repeticao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 120_000 });

const relogio = (d: string) => vi.setSystemTime(new Date(`${d}T15:00:00.000Z`));

describe.skipIf(!URL_PG)("Troca de repetição no meio da vigência (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_cttroca");
  let prisma: any;
  let mensal = "", trimestral = "";
  const base = { clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataFim: "2027-12-31" };
  const MENSAL = { ...base, numero: "CT-0001", periodicidade: "MENSAL", valorMensal: 1200, dataInicio: "2027-01-01" };
  const TRIMESTRAL = { ...base, numero: "CT-0002", periodicidade: "TRIMESTRAL", valorMensal: 3000, dataInicio: "2027-01-01" };

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Fictício", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    vi.useFakeTimers({ toFake: ["Date"] });
    logarComo(sessao);
    relogio("2027-01-05");
    const [a, b] = [await chamarRota("contratos", "POST", MENSAL), await chamarRota("contratos", "POST", TRIMESTRAL)];
    expect([a.status, b.status], JSON.stringify([a.json, b.json])).toEqual([201, 201]);
    [mensal, trimestral] = [a.json.id, b.json.id];
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  const meses = async (contratoId: string) => (await prisma.contaReceber.findMany({ where: { contratoId, status: { not: "CANCELADO" }, excluidaEm: null }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] }))
    .map((c: any) => `${String(c.refMes).padStart(2, "0")}:${Number(c.valor)}`);
  const linha = async (contratoId: string, comp: string) => {
    const g = await chamarRota("faturar-mes", "GET", undefined, {}, `?competencia=${comp}`);
    expect(g.status).toBe(200);
    return (g.json.clientes as any[]).flatMap((c) => c.linhas).find((l) => l.chave === `contrato:${contratoId}`) ?? null;
  };
  const faturar = async (contratoId: string, comp: string) => {
    const p = await chamarRota("faturar-mes", "POST", { competencia: comp, clientes: [{ clienteId: "c1", chaves: [`contrato:${contratoId}`] }] });
    expect(p.status, JSON.stringify(p.json)).toBe(200);
  };
  const historico = async (contratoId: string) => (await prisma.contratoHistoricoStatus.findMany({ where: { contratoId } })).map((h: any) => h.motivo).filter((m: string | null) => m?.startsWith("Cobranças: "));

  it("mensal → trimestral com janeiro cobrado: fevereiro e março seguem por mês e a trimestral começa em abril", async () => {
    await faturar(mensal, "2027-01");
    relogio("2027-02-01");
    const r = await chamarRota("contratos/[id]", "PUT", { ...MENSAL, periodicidade: "TRIMESTRAL", valorMensal: 3600, aplicarValor: "TODAS" }, { id: mensal });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    // 1.200 × 3 + 3.600 × 3 = o ano inteiro, sem mês pulado
    expect(await meses(mensal)).toEqual(["01:1200", "02:1200", "03:1200", "04:3600", "07:3600", "10:3600"]);
    expect(await historico(mensal)).toEqual(["Cobranças: 02/2027, 03/2027 seguem com a cobrança de antes"]);
  });

  it("outra edição não apaga as avulsas; suspender e retomar as devolve pelo valor delas", async () => {
    const r = await chamarRota("contratos/[id]", "PUT", { ...MENSAL, periodicidade: "TRIMESTRAL", valorMensal: 3600, observacoes: "ok" }, { id: mensal });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await meses(mensal)).toEqual(["01:1200", "02:1200", "03:1200", "04:3600", "07:3600", "10:3600"]);
    for (const status of ["SUSPENSO", "ATIVO"]) {
      const s = await chamarRota("contratos/[id]/status", "PATCH", { status, motivo: "teste" }, { id: mensal });
      expect(s.status, JSON.stringify(s.json)).toBe(200);
    }
    expect(await meses(mensal)).toEqual(["01:1200", "02:1200", "03:1200", "04:3600", "07:3600", "10:3600"]);
  });

  it("Faturar o mês: a avulsa sai uma vez, pelo valor dela e com o mês certo; abril sai trimestral", async () => {
    expect(await linha(mensal, "2027-02")).toMatchObject({ valor: 1200, detalhe: "Mensalidade 02/2027" });
    for (const comp of ["2027-02", "2027-03"]) { await faturar(mensal, comp); expect(await linha(mensal, comp)).toBeNull(); }
    relogio("2027-04-01");
    expect(await linha(mensal, "2027-04")).toMatchObject({ valor: 3600, detalhe: "Mensalidade abr–jun/2027" });
    expect(await linha(mensal, "2027-05")).toBeNull();
  });

  it("trimestral → mensal com o trimestre cobrado: fevereiro e março não saem de novo", async () => {
    relogio("2027-01-05");
    await faturar(trimestral, "2027-01");
    relogio("2027-02-01");
    const r = await chamarRota("contratos/[id]", "PUT", { ...TRIMESTRAL, periodicidade: "MENSAL", valorMensal: 1000, aplicarValor: "TODAS" }, { id: trimestral });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await meses(trimestral)).toEqual(["01:3000", "04:1000", "05:1000", "06:1000", "07:1000", "08:1000", "09:1000", "10:1000", "11:1000", "12:1000"]);
    expect([await linha(trimestral, "2027-02"), await linha(trimestral, "2027-03")]).toEqual([null, null]);
    expect(await linha(trimestral, "2027-04")).toMatchObject({ valor: 1000 });
    expect(await historico(trimestral)).toEqual(["Cobranças: 02/2027, 03/2027 já estão numa cobrança feita e não saem de novo"]);
  });
});
