/**
 * Desconto por N meses: entra nas cobranças previstas desses meses e sai sozinho depois, sem mudar cobrança já feita nem o
 * valor do contrato. PostgreSQL real, rotas de verdade, dados fictícios. Hoje = 10/01/2027.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-desconto-meses-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { montarPermissoes } from "@/lib/permissoes";
import { motivoDoDesconto, planoDoDesconto, textoDaVolta, type PrevistaDoContrato } from "@/lib/contratos/desconto-meses";
import { tituloDoHistoricoSemTroca } from "@/lib/contratos/valor-contrato";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 120_000 });
const semNbsp = (t: string) => t.replace(/\u00a0/g, " ");

describe("as contas do desconto por meses", () => {
  const p = (ano: number, mes: number, valor = 1000, cheio = 1000): PrevistaDoContrato => ({ id: `${ano}-${mes}`, ano, mes, vencimento: null, valor, cheio });
  const meses = [p(2026, 12), p(2027, 1), p(2027, 2), p(2027, 3)];
  it("vira o ano, pega só os N meses e parte sempre do valor cheio", () => {
    const e = { acao: "APLICAR", ano: 2026, mes: 12, meses: 2, tipo: "PERCENTUAL", valor: 10 } as const;
    expect(planoDoDesconto(meses, e).linhas.map((l) => [l.id, l.novo])).toEqual([["2026-12", 900], ["2027-1", 900]]);
    // com um desconto já dado, o novo não soma em cima
    expect(planoDoDesconto([p(2026, 12, 900)], { ...e, valor: 20 }).linhas[0].novo).toBe(800);
    expect(semNbsp(motivoDoDesconto(e, planoDoDesconto(meses, e).linhas, meses))).toBe("Desconto por meses: 10% de 12/2026 a 01/2027, 2 cobranças (R$ 1.000,00 → R$ 900,00). Em 02/2027, volta sozinho ao valor cheio.");
    expect(textoDaVolta(meses, { ano: 2027, mes: 3, meses: 6 })).toBe("Depois desses meses, volta sozinho ao valor cheio.");
  });
  it("trimestral: os meses contam no calendário; entra a cobrança que cai neles", () => {
    const tri = [p(2027, 1, 3000, 3000), p(2027, 4, 3000, 3000), p(2027, 7, 3000, 3000)];
    expect(planoDoDesconto(tri, { acao: "APLICAR", ano: 2027, mes: 1, meses: 6, tipo: "VALOR", valor: 250.5 }).linhas.map((l) => l.novo)).toEqual([2749.5, 2749.5]);
  });
  it("não aceita zerar nem passar do valor; sem prevista ou sem desconto para tirar, diz por quê", () => {
    const e = { acao: "APLICAR", ano: 2027, mes: 1, meses: 1 } as const;
    expect(planoDoDesconto(meses, { ...e, tipo: "PERCENTUAL", valor: 100 }).erro).toBe("O desconto precisa ser menor que 100%.");
    expect(planoDoDesconto(meses, { ...e, tipo: "VALOR", valor: 1000 }).erro).toBe("O desconto precisa ser menor que o valor da cobrança.");
    expect(planoDoDesconto(meses, { ...e, ano: 2030, tipo: "VALOR", valor: 1 }).erro).toBe("Nenhuma cobrança prevista nesses meses.");
    expect(planoDoDesconto(meses, { acao: "TIRAR", ano: 2027, mes: 1, meses: 1 }).erro).toBe("Essas cobranças já estão no valor cheio.");
  });
});

describe.skipIf(!URL_PG)("Desconto por N meses (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_desconto_meses");
  let prisma: any, n = 0;
  const novo = async (extra: Record<string, unknown> = {}) => {
    const r = await chamarRota("contratos", "POST", { numero: `CT-${++n}`, clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, dataInicio: "2027-01-01", dataFim: "2027-12-31", ...extra });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const desconto = (id: string, corpo: Record<string, unknown> = {}) => chamarRota("contratos/[id]/desconto-meses", "POST", { acao: "APLICAR", ano: 2027, mes: 2, meses: 3, tipo: "PERCENTUAL", valor: 10, ...corpo }, { id });
  /** O valor da cobrança de cada mês, jan a jun/2027 */
  const valores = async (id: string) => (await prisma.contaReceber.findMany({ where: { contratoId: id, refAno: 2027, refMes: { lte: 6 } }, orderBy: { refMes: "asc" } })).map((c: any) => Number(c.valor));
  const faturar = async (id: string, mes: number) => {
    const { gerarMedicaoDeContratos } = await import("@/lib/faturamento/medicao-contrato-server");
    const c = await prisma.contrato.findUniqueOrThrow({ where: { id }, include: { cliente: true } });
    const r = await gerarMedicaoDeContratos({ empresaId: "e1", cliente: c.cliente, contratos: [c], ano: 2027, mes, porContrato: true } as any);
    if (r.status !== "criada") throw new Error(r.status);
    const m = await prisma.medicao.findUnique({ where: { id: r.medicao.id } });
    return { id: m.id as string, numero: m.numero as string, valor: Number(m.valorTotal) };
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test" }, { id: "e2", nome: "Vizinha", cnpj: "22222222000122", email: "e2@ficticio.test" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uVe", empresaId: "e1", nome: "Só vê", email: "v1@ficticio.test", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Fictício", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-10T15:00:00.000Z"));
    logarComo(sessao);
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it("liga em fevereiro e desliga em maio, sem ninguém voltar; o contrato segue com o valor cheio e o Histórico conta", async () => {
    const id = await novo();
    const lidas = (await chamarRota("contratos/[id]/desconto-meses", "GET", undefined, { id })).json;
    expect([lidas.previstas.length, lidas.previstas[0]]).toEqual([12, expect.objectContaining({ ano: 2027, mes: 1, valor: 1000, cheio: 1000 })]);
    const r = await desconto(id);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await valores(id)).toEqual([1000, 900, 900, 900, 1000, 1000]);
    expect(Number((await prisma.contrato.findUnique({ where: { id } })).valorMensal)).toBe(1000);
    const h = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: id } });
    expect(h).toHaveLength(1);
    expect(semNbsp(h[0].motivo)).toBe("Desconto por meses: 10% de 02/2027 a 04/2027, 3 cobranças (R$ 1.000,00 → R$ 900,00). Em 05/2027, volta sozinho ao valor cheio.");
    expect(tituloDoHistoricoSemTroca(h[0].motivo)).toBe("Desconto por meses");
    // o segundo clique não repete nem soma
    expect((await desconto(id)).status).toBe(400);
    expect(await valores(id)).toEqual([1000, 900, 900, 900, 1000, 1000]);
    expect(await prisma.contratoHistoricoStatus.count({ where: { contratoId: id } })).toBe(1);
    // a fatura de fevereiro sai com o desconto, a de maio cheia
    expect([(await faturar(id, 2)).valor, (await faturar(id, 5)).valor]).toEqual([900, 1000]);
  });

  it("a cobrança já faturada fica como está; tirar o desconto só mexe nas previstas", async () => {
    const id = await novo();
    expect((await faturar(id, 2)).valor).toBe(1000);
    expect((await desconto(id, { tipo: "VALOR", valor: 150 })).json).toMatchObject({ cobrancas: 2 });
    expect(await valores(id)).toEqual([1000, 1000, 850, 850, 1000, 1000]);
    await faturar(id, 3);
    expect((await desconto(id, { acao: "TIRAR", tipo: undefined, valor: undefined })).json).toMatchObject({ cobrancas: 1 });
    expect(await valores(id)).toEqual([1000, 1000, 850, 1000, 1000, 1000]);
  });

  it("fatura cancelada no mês do desconto: a previsão volta com o desconto", async () => {
    const id = await novo();
    await desconto(id);
    const f = await faturar(id, 2);
    const { desfazerContasDaMedicao } = await import("@/lib/financeiro-server");
    await prisma.$transaction((tx: any) => desfazerContasDaMedicao({ id: f.id, numero: f.numero, empresaId: "e1" }, "uAdmin", tx));
    await prisma.medicao.delete({ where: { id: f.id } });
    expect(await valores(id)).toEqual([1000, 900, 900, 900, 1000, 1000]);
  });

  it("sem data de término: o desconto vai até onde há cobrança prevista; suspenso, de outra empresa e sem permissão: recusa", async () => {
    const id = await novo({ dataFim: undefined });
    const r = await desconto(id, { meses: 24 });
    expect([r.status, r.json.erro]).toEqual([400, expect.stringMatching(/^As cobranças previstas vão até \d\d\/2028: o desconto vai no máximo até lá\.$/)]);
    expect(await valores(id)).toEqual([1000, 1000, 1000, 1000, 1000, 1000]);
    await prisma.contrato.update({ where: { id }, data: { status: "SUSPENSO" } });
    expect((await desconto(id)).status).toBe(409);
    await prisma.contrato.update({ where: { id }, data: { status: "ATIVO" } });
    logarComo(sessao, { id: "uB", empresaId: "e2" });
    expect((await desconto(id)).status).toBe(404);
    logarComo(sessao, { id: "uVe", role: "OPERADOR", permissoes: montarPermissoes({ contratos: ["visualizar"] }) });
    expect((await desconto(id)).status).toBe(403);
    logarComo(sessao);
    expect((await desconto(id, { valor: 0 })).status).toBe(400);
    expect(await prisma.contratoHistoricoStatus.count({ where: { contratoId: id } })).toBe(0);
  });
});
