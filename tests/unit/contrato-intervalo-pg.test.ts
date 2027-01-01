/**
 * "Repetir a cada 4 meses" do começo ao fim, pelas rotas de verdade, num PostgreSQL real, com o relógio simulado. Dados
 * fictícios: previsões, Faturar o mês, reajuste, renovação, troca do intervalo (Histórico) e lista. Ao lado, um contrato
 * trimestral gravado sem o intervalo (como os de hoje) cobra os mesmos meses de sempre.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-intervalo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 120_000 });

const relogio = (d: string) => vi.setSystemTime(new Date(`${d}T15:00:00.000Z`));

describe.skipIf(!URL_PG)("Contrato a cada 4 meses (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_ctinterv");
  let prisma: any;
  let livre = "", trimestral = "";
  const corpo: Record<string, unknown> = {
    clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, dataInicio: "2027-01-01", dataFim: "2027-12-31",
    reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 10,
  };
  const LIVRE = { ...corpo, numero: "CT-0001", periodicidade: "TRIMESTRAL", intervaloMeses: 4 };

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Fictício", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    vi.useFakeTimers({ toFake: ["Date"] });
    logarComo(sessao);
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  const meses = async (contratoId: string) => (await prisma.contaReceber.findMany({ where: { contratoId, status: { not: "CANCELADO" }, excluidaEm: null }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] }))
    .map((c: any) => `${c.refAno}-${String(c.refMes).padStart(2, "0")}:${Number(c.valor)}`);
  const noFaturarOMes = async (contratoId: string, comp: string) => {
    const g = await chamarRota("faturar-mes", "GET", undefined, {}, `?competencia=${comp}`);
    expect(g.status).toBe(200);
    return (g.json.clientes as any[]).flatMap((c) => c.linhas).some((l) => l.chave === `contrato:${contratoId}`);
  };

  it("cria: as previsões saem de 4 em 4 meses; o trimestral sem intervalo, de 3 em 3, como sempre", async () => {
    relogio("2027-01-05");
    const a = await chamarRota("contratos", "POST", LIVRE);
    const b = await chamarRota("contratos", "POST", { ...corpo, numero: "CT-0002", periodicidade: "TRIMESTRAL" });
    expect([a.status, b.status], JSON.stringify([a.json, b.json])).toEqual([201, 201]);
    [livre, trimestral] = [a.json.id, b.json.id];
    expect(await prisma.contrato.findUnique({ where: { id: livre }, select: { periodicidade: true, intervaloMeses: true, valorTotal: true } }).then((c: any) => ({ ...c, valorTotal: Number(c.valorTotal) })))
      .toEqual({ periodicidade: "TRIMESTRAL", intervaloMeses: 4, valorTotal: 3000 });
    expect(await meses(livre)).toEqual(["2027-01:1000", "2027-05:1000", "2027-09:1000"]);
    expect(await prisma.contrato.findUnique({ where: { id: trimestral }, select: { intervaloMeses: true } })).toEqual({ intervaloMeses: null });
    expect(await meses(trimestral)).toEqual(["2027-01:1000", "2027-04:1000", "2027-07:1000", "2027-10:1000"]);
  });

  it("o intervalo com nome próprio não ocupa a coluna nova: 12 meses vira anual", async () => {
    const r = await chamarRota("contratos", "POST", { ...corpo, numero: "CT-0003", periodicidade: "MENSAL", intervaloMeses: 12 });
    expect(await prisma.contrato.findUnique({ where: { id: r.json.id }, select: { periodicidade: true, intervaloMeses: true } })).toEqual({ periodicidade: "ANUAL", intervaloMeses: null });
    await prisma.contaReceber.deleteMany({ where: { contratoId: r.json.id } });
    await prisma.contrato.delete({ where: { id: r.json.id } });
  });

  it("Faturar o mês: só nos meses do intervalo, uma vez", async () => {
    relogio("2027-05-20");
    expect([await noFaturarOMes(livre, "2027-04"), await noFaturarOMes(trimestral, "2027-04")]).toEqual([false, true]);
    expect([await noFaturarOMes(livre, "2027-05"), await noFaturarOMes(trimestral, "2027-05")]).toEqual([true, false]);
    for (const comp of ["2027-01", "2027-05"]) {
      const p = await chamarRota("faturar-mes", "POST", { competencia: comp, clientes: [{ clienteId: "c1", chaves: [`contrato:${livre}`] }] });
      expect(p.status, JSON.stringify(p.json)).toBe(200);
      expect(await noFaturarOMes(livre, comp)).toBe(false);
    }
  });

  it("salvar sem mandar o intervalo (tela aberta antes) não o desfaz", async () => {
    const { intervaloMeses: _i, ...semIntervalo } = LIVRE;
    const r = await chamarRota("contratos/[id]", "PUT", { ...semIntervalo, observacoes: "ok" }, { id: livre });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await prisma.contrato.findUnique({ where: { id: livre } })).intervaloMeses).toBe(4);
    expect((await meses(livre)).map((m: string) => m.slice(0, 7))).toEqual(["2027-01", "2027-05", "2027-09"]);
  });

  it("renova até 2028 e reajusta: as cobranças novas seguem o passo, com o valor novo", async () => {
    relogio("2027-12-15");
    const rn = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: "2028-12-31", fimEsperado: "2027-12-31", reajuste: null }, { id: livre });
    expect(rn.status, JSON.stringify(rn.json)).toBe(200);
    expect(rn.json.previsoesCriadas).toBe(3);
    relogio("2028-01-02");
    const rj = await chamarRota("contratos/[id]/reajuste", "POST", { acao: "APLICAR", ano: 2028, valorEsperado: 1000 }, { id: livre });
    expect(rj.status, JSON.stringify(rj.json)).toBe(200);
    expect((await meses(livre)).slice(-3)).toEqual(["2028-01:1100", "2028-05:1100", "2028-09:1100"]);
    // o valor total da vigência acompanha o valor novo, pelo mesmo passo: 6 cobranças em 24 meses
    const total = async () => Number((await prisma.contrato.findUnique({ where: { id: livre } })).valorTotal);
    expect(await total()).toBe(6600);
    // e volta com o Desfazer; reaplicado, sobe de novo
    expect((await chamarRota("contratos/[id]/reajuste", "POST", { acao: "DESFAZER", ano: 2028 }, { id: livre })).status).toBe(200);
    expect(await total()).toBe(6000);
    expect((await chamarRota("contratos/[id]/reajuste", "POST", { acao: "APLICAR", ano: 2028, valorEsperado: 1000 }, { id: livre })).status).toBe(200);
    expect(await total()).toBe(6600);
  });

  it("troca para a cada 2 anos: as previsões em aberto se refazem e o Histórico diz o antes e o depois", async () => {
    const r = await chamarRota("contratos/[id]", "PUT", { ...LIVRE, dataFim: "2030-12-31", valorMensal: 1100, periodicidade: "ANUAL", intervaloMeses: 24 }, { id: livre });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const abertas = await prisma.contaReceber.findMany({ where: { contratoId: livre, status: "PREVISTO", excluidaEm: null, OR: [{ refAno: { gt: 2028 } }, { refAno: 2028, refMes: { gte: 2 } }] }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
    // maio e setembro de 2028 vêm antes da primeira cobrança do ritmo novo: seguem como estavam, senão o período ficava sem cobrança
    expect(abertas.map((c: any) => `${c.refAno}-${c.refMes}:${Number(c.valor)}`)).toEqual(["2028-5:1100", "2028-9:1100", "2029-1:1100"]);
    const h = await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: livre } });
    expect(JSON.stringify(h)).toMatch(/A cada 4 meses.*A cada 2 anos/);
  });

  it("visitas separadas: gravam sem mexer na cobrança, a tela de antes não desfaz, e o Histórico diz o antes e o depois", async () => {
    const corpoSalvo = { ...LIVRE, dataFim: "2030-12-31", valorMensal: 1100, periodicidade: "ANUAL", intervaloMeses: 24 };
    const antes = await meses(livre);
    const visitas = () => prisma.contrato.findUnique({ where: { id: livre }, select: { intervaloVisitas: true } }).then((c: any) => c.intervaloVisitas);
    expect((await chamarRota("contratos/[id]", "PUT", { ...corpoSalvo, intervaloVisitas: 3 }, { id: livre })).status).toBe(200);
    expect([await visitas(), await meses(livre)]).toEqual([3, antes]);
    expect((await chamarRota("contratos/[id]", "PUT", corpoSalvo, { id: livre })).status).toBe(200);
    expect(await visitas()).toBe(3);
    expect(JSON.stringify(await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: livre } }))).toMatch(/Visitas: Igual à cobrança.*Trimestral/);
    expect((await chamarRota("contratos/[id]", "PUT", { ...corpoSalvo, intervaloVisitas: 99 }, { id: livre })).status).toBe(400);
    expect((await chamarRota("contratos/[id]", "PUT", { ...corpoSalvo, intervaloVisitas: null }, { id: livre })).status).toBe(200);
    expect(await visitas()).toBeNull();
  });

  it("a lista acha pelo filtro Outro intervalo e soma o equivalente por mês", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/contratos/page");
    const { ContratosListaClient } = await import("@/components/contratos/contratos-lista-client");
    const abrir = async (sp: Record<string, string>) => {
      const el: any = await Pagina({ searchParams: Promise.resolve(sp) });
      return [el.props.children].flat(3).find((f: any) => f?.type === ContratosListaClient).props;
    };
    const outra = await abrir({ frequencia: "OUTRA", status: "TODOS" });
    expect(outra.contratos.map((c: any) => [c.numero, c.intervaloMeses])).toEqual([["CT-0001", 24]]);
    expect((await abrir({ frequencia: "ANUAL", status: "TODOS" })).contratos).toEqual([]);
    expect(outra.resumo.cartoes.todos).toEqual({ q: 2, v: Math.round((1100 / 24 + 1000 / 3) * 100) / 100 });
  });
});
