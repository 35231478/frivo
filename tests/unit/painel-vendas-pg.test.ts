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
    expect(d.meses.reduce((s, m) => s + m.valor, 0)).toBe(5550);
  });

  it("a barra do mês abre a Visão de competência nas receitas, que soma o mesmo (prova de 22/12)", async () => {
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { hrefFaturamentoMes } = await import("@/lib/dashboard/visao-geral");
    const d = await dadosFaturamento("e1", AGORA);
    for (const m of d.meses.filter((x) => ["2026-03", "2026-05", "2026-06", "2026-07"].includes(x.mes))) {
      const href = hrefFaturamentoMes(m.mes, true);
      expect(href).toBe(`/financeiro/competencia?mes=${m.mes}&card=RECEITAS`);
      const sp = Object.fromEntries(new URL(href, "http://x").searchParams);
      const c = await competenciaDaEmpresa("e1", sp, AGORA);
      expect(c.totais.receitas.v, m.mes).toBe(m.valor);
    }
    // Sem a competência (sem Fluxo de caixa), a lista de contas a receber do mês, como antes
    expect(hrefFaturamentoMes("2026-03")).toContain("/financeiro/contas-receber?");
  });

  it("só da empresa", async () => {
    const { dadosFaturamento } = await import("@/lib/dashboard/visao-geral-server");
    const d = await dadosFaturamento("e2", AGORA);
    expect(d.meses.find((m) => m.mes === "2026-03")!.valor).toBe(5555);
  });
});
