/**
 * A conta rateada e paga em parte em todos os relatórios (PostgreSQL real): 80 contas sorteadas, com 2 a 5 categorias, centros
 * de custo e até 5 baixas. O rateio gravado é a conta feita por fora; cada tela tem de chegar nele, no centavo.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/rateio-centavo-unico-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 120_000 });
const banco = bancoDeTeste("teste_rateio_centavo");
const E = "emp", CATS = ["a", "b", "c", "d", "e"], CENTROS = ["x", "y", "z"];
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const cent = (v: unknown) => Math.round(Number(v) * 100);

describe.skipIf(!URL_PG)("rateio pago em parte: o mesmo centavo em todo relatório (PostgreSQL real)", () => {
  let prisma: any;
  const agora = new Date("2026-12-22T15:00:00Z"), ano = { de: "2026-01-01", ate: "2026-12-31" };
  const MESES = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
  /** O rateio gravado, por lado e categoria (e por lado e centro), em centavos */
  const esperado = new Map<string, number>(), pago = { receber: 0, pagar: 0 }, total = { receber: 0, pagar: 0 };
  const somar = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: E, nome: "Empresa Fictícia", cnpj: "00.000.000/0001-00", email: "e@ficticio.test" } });
    await prisma.cliente.create({ data: { id: "cli", empresaId: E, nome: "Cliente Fictício" } });
    await prisma.contaBancaria.create({ data: { id: "bco", empresaId: E, nome: "Banco", tipo: "CONTA_CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-01-01") } });
    for (const [lado, tipo] of [["r", "RECEITA"], ["p", "DESPESA"]]) for (const c of CATS) await prisma.categoriaFinanceira.create({ data: { id: `${lado}${c}`, empresaId: E, nome: `Categoria ${lado}${c}`, tipo } });
    for (const c of CENTROS) await prisma.centroCusto.create({ data: { id: c, empresaId: E, nome: `Obra ${c}` } });
    let s = 424242;
    const sorte = (a: number, b: number) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return a + (Math.floor(s / 65536) % (b - a + 1)); };
    const pedacos = (t: number, n: number) => { const c = new Set<number>(); while (c.size < n - 1) c.add(1 + ((sorte(0, 32000) * 32001 + sorte(0, 32000)) % (t - 1))); const o = [0, ...[...c].sort((x, y) => x - y), t]; return o.slice(1).map((v, i) => v - o[i]); };
    for (let k = 0; k < 80; k++) {
      const lado = k % 2 ? "pagar" as const : "receber" as const, p = lado === "receber" ? "r" : "p";
      const valor = sorte(500, 30000) + sorte(0, 30) * 10000, mes = sorte(1, 12), id = `${p}${k}`;
      const linhas = pedacos(valor, sorte(2, 5)).map((v, i) => ({ categoriaId: `${p}${CATS[i]}`, v, centros: sorte(0, 2) && v > 5 ? pedacos(v, sorte(1, 3)).map((x, j) => ({ centroCustoId: CENTROS[j], v: x })) : [] }));
      const seq = pedacos(valor, sorte(1, 6)), quitada = sorte(0, 2) === 0, baixas = quitada ? seq : seq.slice(0, -1), abatido = baixas.reduce((t, v) => t + v, 0);
      for (const l of linhas) {
        somar(esperado, `${lado}|${l.categoriaId}`, l.v);
        for (const c of l.centros) somar(esperado, `${lado}|${c.centroCustoId}`, c.v);
        if (!l.centros.length) somar(esperado, `${lado}|sem`, l.v);
      }
      pago[lado] += abatido; total[lado] += valor;
      const quando = dia(`2026-${String(mes).padStart(2, "0")}-15`);
      const rateios = { create: linhas.map((l, ordem) => ({ empresaId: E, categoriaId: l.categoriaId, valor: l.v / 100, percentual: 0, ordem, centros: { create: l.centros.map((c) => ({ empresaId: E, centroCustoId: c.centroCustoId, valor: c.v / 100, percentual: 0 })) } })) };
      const comum = { id, empresaId: E, numero: id, descricao: `Conta ${id}`, dataVencimento: quando, dataCompetencia: quando, categoriaId: linhas[0].categoriaId, contaBancariaId: "bco", rateios };
      // As baixas no mês da conta e nos seguintes, às vezes duas no mesmo dia
      const datas = baixas.map((_, i) => dia(`2026-${String(Math.min(12, mes + (i >> 1))).padStart(2, "0")}-20`));
      if (lado === "receber") await prisma.contaReceber.create({ data: { ...comum, clienteId: "cli", valor: valor / 100, valorRecebido: abatido / 100, status: quitada ? "RECEBIDO" : "A_RECEBER",
        recebimentos: { create: baixas.map((v, i) => ({ empresaId: E, valor: v / 100, data: datas[i], contaBancariaId: "bco", criadoEm: new Date(Date.UTC(2026, 11, 1, 0, 0, i)) })) } } });
      else await prisma.contaPagar.create({ data: { ...comum, fornecedor: "Fornecedor", valorTotal: valor / 100, valorPago: abatido / 100, saldoRestante: (valor - abatido) / 100, status: quitada ? "PAGO_TOTAL" : abatido ? "PAGO_PARCIAL" : "PENDENTE",
        pagamentos: { create: baixas.map((v, i) => ({ valor: v / 100, dataPagamento: datas[i], contaBancariaId: "bco", criadoEm: new Date(Date.UTC(2026, 11, 1, 0, 0, i)) })) } } });
    }
  }, 300_000);
  afterAll(() => banco.descer());

  const porChave = (ms: readonly { tipo: string; valor: unknown; categoriaId?: string | null; centroCustoId?: string | null }[]) => {
    const m = new Map<string, number>();
    for (const x of ms) for (const k of [x.categoriaId, x.centroCustoId ?? "sem"]) somar(m, `${x.tipo === "ENTRADA" ? "receber" : "pagar"}|${k}`, cent(x.valor));
    return m;
  };
  const ordenado = (m: Map<string, number>) => [...m].filter(([, v]) => v).sort();

  it("competência (DRE) e vencimento: cada categoria e cada centro com o rateio gravado", async () => {
    const { movimentosCompetencia } = await import("@/lib/financeiro/dre-centros-server");
    const { analiseDaBase } = await import("@/lib/financeiro/analise-base-server");
    expect(ordenado(porChave((await movimentosCompetencia(E, ano, agora)).movimentos as any))).toEqual(ordenado(esperado));
    const v = await analiseDaBase(E, { base: "vencimento", dias: ano, marcados: {}, comSituacao: true }, agora);
    expect(ordenado(porChave(v.registros.map((r) => r.m) as any))).toEqual(ordenado(esperado));
  });

  it("o que foi pago em cada mês mais o que falta é o rateio; o Extrato, a Relação e as baixas filtradas mostram o mesmo de cada mês", async () => {
    const { movimentosDoCaixa } = await import("@/lib/financeiro/dre-centros-server");
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { parcelasDaRelacao, parcelasPorData } = await import("@/lib/financeiro/relacao-contas-server");
    const { filtrarParcelas } = await import("@/lib/financeiro/relacao-contas");
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    const { movimentosDoMensal } = await import("@/lib/financeiro/fluxo-caixa-server");
    const doAno = porChave((await movimentosDoCaixa(E, ano, agora)).movimentos as any), somaDosMeses = new Map<string, number>();
    expect(ordenado(porChave((await movimentosDoMensal(E, 2026, "", agora, prisma)).realizados as any))).toEqual(ordenado(doAno));
    for (const mes of MESES) {
      const faixa = { de: `${mes}-01`, ate: new Date(Date.UTC(2026, Number(mes.slice(5)), 0)).toISOString().slice(0, 10) };
      const caixa = porChave((await movimentosDoCaixa(E, faixa, agora)).movimentos as any);
      for (const [k, v] of caixa) somar(somaDosMeses, k, v);
      for (const lado of ["receber", "pagar"] as const) {
        const parcelas = await parcelasDaRelacao(E, { mes, filtro: "baixa", lados: [lado] } as any, agora);
        for (const chave of [...CATS.map((c) => `${lado[0]}${c}`), ...CENTROS]) {
          const deCentro = CENTROS.includes(chave), certo = caixa.get(`${lado}|${chave}`) ?? 0, onde = `${mes} ${lado} ${chave}`;
          const e = await extratoDaEmpresa(E, { ...faixa, [deCentro ? "centro" : "categoria"]: chave }, agora);
          expect(cent(lado === "receber" ? e.totais.receitasRealizadas.v : e.totais.despesasRealizadas.v), `extrato ${onde}`).toBe(certo);
          expect(filtrarParcelas(parcelas, { [deCentro ? "centros" : "categorias"]: [chave] } as any).reduce((t, p) => t + p.baixado, 0), `relação ${onde}`).toBe(certo);
          const b: any = await baixasDaEmpresa(E, { ...faixa, lado, [deCentro ? "f_centro" : "f_categoria"]: chave }, ["receber", "pagar"], agora);
          expect(cent(b.total.liquido), `baixas ${onde}`).toBe(certo);
          expect(cent(b.total.principal), `baixas ${onde}`).toBe(certo);
        }
      }
    }
    expect(ordenado(somaDosMeses)).toEqual(ordenado(doAno));
    for (const lado of ["receber", "pagar"] as const) {
      const parcelas = await parcelasPorData(E, { dias: ano, filtro: "vencimento", lados: [lado] });
      expect(parcelas.reduce((t, p) => t + p.baixado, 0)).toBe(pago[lado]);
      expect(parcelas.reduce((t, p) => t + p.aberto, 0)).toBe(total[lado] - pago[lado]);
      for (const c of CATS.map((x) => `${lado[0]}${x}`)) {
        const ps = filtrarParcelas(parcelas, { categorias: [c] } as any), t = (k: "aberto" | "baixado") => ps.reduce((s, p) => s + p[k], 0);
        expect(t("baixado"), `${lado} ${c}`).toBe(doAno.get(`${lado}|${c}`) ?? 0);
        expect(t("aberto") + t("baixado"), `${lado} ${c}`).toBe(esperado.get(`${lado}|${c}`) ?? 0);
      }
    }
  });
});
