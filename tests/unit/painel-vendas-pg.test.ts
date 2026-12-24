/**
 * Painel financeiro, "Gráfico de vendas" (a Visão geral do Conta Azul; o "vendas por mês" do Edione), em PostgreSQL
 * real: as contas a receber pela data da venda (a competência, a mesma data da DRE), não pelo vencimento; sem
 * competência, vale o vencimento; só cobranças (o lançamento parcelado fica de fora), sem as canceladas, só da empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/painel-vendas-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_painel_vendas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-16T15:00:00.000Z");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("Gráfico de vendas do Painel financeiro (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const receber = (o: { valor: number; venc: string; comp?: string | null; status?: string; empresaId?: string }) => {
    n += 1;
    return prisma.contaReceber.create({ data: {
      empresaId: o.empresaId ?? "e1", clienteId: o.empresaId === "e2" ? "c2" : "c1", numero: `CR-${n}`, descricao: `Venda ${n}`,
      valor: o.valor, status: o.status ?? "A_RECEBER", dataVencimento: dia(o.venc), dataCompetencia: o.comp === null ? null : dia(o.comp ?? o.venc),
    } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Mercado Norte", cpfCnpj: "11222333000262" },
    ] });
    await receber({ valor: 1000, comp: "2026-03-20", venc: "2026-04-20" }); // vendida em março, vence em abril
    await receber({ valor: 300, comp: "2026-03-05", venc: "2026-03-05", status: "RECEBIDO" }); // recebida também é venda
    await receber({ valor: 250, comp: null, venc: "2026-05-10" }); // sem competência: pelo vencimento
    await receber({ valor: 9999, comp: "2026-03-10", venc: "2026-03-10", status: "CANCELADO" }); // cancelada: fora
    await receber({ valor: 4000, comp: "2026-06-01", venc: "2026-06-01", status: "PARCELADO" }); // o total dividido: fora
    await receber({ valor: 2000, comp: "2026-06-01", venc: "2026-07-01" }); // a parcela: em junho (a venda)
    await receber({ valor: 2000, comp: "2026-06-01", venc: "2026-08-01" });
    await receber({ valor: 777, comp: "2025-12-30", venc: "2026-01-10" }); // venda do ano passado: fora do gráfico
    await receber({ valor: 500, comp: "2026-11-01", venc: "2026-11-30" });
    await receber({ valor: 900, comp: "2026-11-28", venc: "2026-12-28" });
    await receber({ valor: 600, comp: "2026-12-10", venc: "2027-01-10" });
    // Setembro: a cobrança vem sem o imposto retido na nota; o juros recebido no mês não é venda
    const comNota = await receber({ valor: 950, comp: "2026-09-10", venc: "2026-09-10", status: "RECEBIDO" });
    await prisma.contaReceber.update({ where: { id: comNota.id }, data: { valorBruto: 1000, valorRetencoes: 50, retIssAliquota: 5 } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: comNota.id, valor: 950, jurosMulta: 30, data: dia("2026-09-15") } });
    await receber({ valor: 5555, comp: "2026-03-10", venc: "2026-03-10", empresaId: "e2" }); // outra empresa
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("cada mês soma as vendas pela competência (antes: pelo vencimento)", async () => {
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const d = await dadosFaturamento("e1", AGORA);
    expect(d.ano).toBe(2026);
    const v = Object.fromEntries(d.meses.map((m) => [m.mes.slice(5), m.valor]));
    expect(v).toMatchObject({ "01": 0, "03": 1300, "04": 0, "05": 250, "06": 4000, "07": 0, "08": 0 });
    expect(d.meses.reduce((s, m) => s + m.valor, 0)).toBe(8550);
  });

  it("a barra do mês abre a Relação de vendas, que soma o mesmo, com o imposto retido e o juros recebido no mês", async () => {
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const { relacaoVendasDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const { hrefFaturamentoMes } = await import("@/lib/dashboard/visao-geral");
    const d = await dadosFaturamento("e1", AGORA);
    for (const m of d.meses) {
      const href = hrefFaturamentoMes(m.mes);
      expect(href).toBe(`/financeiro/relatorios/vendas-relacao?mes=${m.mes}`);
      const lista = await relacaoVendasDaEmpresa("e1", Object.fromEntries(new URL(href, "http://x").searchParams), { exportar: true }, AGORA);
      expect(lista.total.valor, m.mes).toBe(m.valor);
    }
    // O imposto retido na fonte é parte da venda: 950,00 de cobrança e 50,00 retidos na nota
    expect(d.meses.find((m) => m.mes === "2026-09")!.valor).toBe(1000);
  });

  it("o mês até hoje contra o anterior até o mesmo dia: cada número igual à lista que abre", async () => {
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const { relacaoVendasDaEmpresa } = await import("@/lib/financeiro/vendas-relatorios-server");
    const { hrefVendasDoPeriodo } = await import("@/lib/dashboard/visao-geral");
    const conferir = async (agora: Date) => {
      const d = await dadosFaturamento("e1", agora);
      for (const p of [d.atual, d.anterior]) {
        const lista = await relacaoVendasDaEmpresa("e1", Object.fromEntries(new URL(hrefVendasDoPeriodo(p), "http://x").searchParams), { exportar: true }, agora);
        expect(lista.total.valor, `${p.de} a ${p.ate}`).toBe(p.valor);
      }
      return [d.atual, d.anterior];
    };
    // 16/12: a venda de 28/11 ainda não conta no anterior
    expect(await conferir(AGORA)).toEqual([{ de: "2026-12-01", ate: "2026-12-16", valor: 600 }, { de: "2026-11-01", ate: "2026-11-16", valor: 500 }]);
    // Dia 1º do mês: um dia contra um dia
    expect(await conferir(new Date("2026-12-01T12:00:00.000Z"))).toEqual([{ de: "2026-12-01", ate: "2026-12-01", valor: 0 }, { de: "2026-11-01", ate: "2026-11-01", valor: 500 }]);
    // Dia 1º do ano: compara com dezembro do ano anterior, que o gráfico do ano não mostra
    const janeiro = await conferir(new Date("2026-01-31T12:00:00.000Z"));
    expect(janeiro[1]).toEqual({ de: "2025-12-01", ate: "2025-12-31", valor: 777 });
  });

  it("só da empresa", async () => {
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const d = await dadosFaturamento("e2", AGORA);
    expect(d.meses.find((m) => m.mes === "2026-03")!.valor).toBe(5555);
  });
});
