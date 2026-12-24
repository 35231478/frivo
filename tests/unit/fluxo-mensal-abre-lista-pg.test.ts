/**
 * Linha 144 do Conta Azul (o valor do Fluxo de caixa mensal é link), Prisma real, PostgreSQL real: em toda linha (total,
 * grupo do plano, categoria, sem categoria), em todo mês e no ano, dos dois lados, com conta e com centro de custo, o total
 * da lista que o valor abre (Extrato, Contas a receber ou Contas a pagar) é o valor clicado, no centavo.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fluxo-mensal-abre-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mensal_abre_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 110_000 });

const AGORA = new Date("2026-06-15T15:00:00.000Z");
const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);
const cent = (n: number) => Math.round(n * 100);

describe.skipIf(!URL_PG)("O valor do Fluxo mensal abre a lista com o mesmo total (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    const empresaId = "e1";
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId, nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId, nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" }, { id: "c9", empresaId: "e2", nome: "Da outra", cpfCnpj: "33.333.333/0001-33" }] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId, nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g402", empresaId, nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
      { id: "g403", empresaId, nome: "Salários e encargos", tipo: "DESPESA", grupo: true, codigo: "4.03" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "srv", empresaId, nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" }, { id: "inst", empresaId, nome: "Instalação", tipo: "RECEITA", grupoId: "g301" },
      { id: "mat", empresaId, nome: "Materiais", tipo: "DESPESA", grupoId: "g402" }, { id: "sal", empresaId, nome: "Salários", tipo: "DESPESA", grupoId: "g403" },
      { id: "solta", empresaId, nome: "Diversos", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [{ id: "ccA", empresaId, nome: "Obra Alfa" }, { id: "ccB", empresaId, nome: "Obra Beta" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId, nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2025-12-31") },
      // O saldo inicial entra em março: os movimentos de antes dele continuam nos dois lugares
      { id: "itau", empresaId, nome: "Itaú", saldoInicial: 500, saldoInicialEm: dia("2026-03-10") },
      { id: "velha", empresaId, nome: "Conta encerrada", saldoInicial: 0, saldoInicialEm: dia("2025-12-31"), ativo: false },
    ] });

    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    const { gravarRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
    type Linha = { categoriaId: string; valor: number; centros: [string, number][] };
    const rateio = (linhas: Linha[], total: number) => normalizarRateio(linhas.map((l) => ({ categoriaId: l.categoriaId, valor: l.valor, percentual: 0, centros: l.centros.map(([centroCustoId, valor]) => ({ centroCustoId, valor, percentual: 0 })) })), total);
    const receber = async (id: string, valor: number, x: Record<string, unknown>, baixas: [string, number, Record<string, unknown>?][] = [], linhas?: Linha[]) => {
      const recebido = baixas.reduce((s, [, v]) => s + v, 0);
      await prisma.contaReceber.create({ data: {
        id, empresaId, clienteId: "c1", numero: `CR-${id}`, descricao: `Receita ${id}`, valor, valorRecebido: recebido, status: recebido >= valor ? "RECEBIDO" : "A_RECEBER", contaBancariaId: "inter", ...x,
      } });
      for (const [quando, v, y] of baixas) await prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId: id, valor: v, data: dia(quando), contaBancariaId: "inter", ...y } });
      if (linhas) await gravarRateio(prisma, { empresaId, contaId: id, linhas: rateio(linhas, valor) });
    };
    const pagar = async (id: string, valor: number, x: Record<string, unknown>, baixas: [string, number, Record<string, unknown>?][] = [], linhas?: Linha[]) => {
      const pago = baixas.reduce((s, [, v]) => s + v, 0);
      await prisma.contaPagar.create({ data: {
        id, empresaId, numero: `CP-${id}`, fornecedor: `Fornecedor ${id}`, descricao: `Despesa ${id}`, valorTotal: valor, valorPago: pago, saldoRestante: valor - pago,
        status: pago >= valor ? "PAGO_TOTAL" : pago ? "PAGO_PARCIAL" : "PENDENTE", contaBancariaId: "itau", ...x,
      } });
      for (const [quando, v, y] of baixas) await prisma.pagamentoContaPagar.create({ data: { contaPagarId: id, valor: v, dataPagamento: dia(quando), contaBancariaId: "itau", ...y } });
      if (linhas) await gravarRateioPagar(prisma, { empresaId, contaId: id, linhas: rateio(linhas, valor) });
    };
    const vence = (d: string) => ({ dataVencimento: dia(d), dataCompetencia: dia(d) });
    await receber("r1", 3000.33, { categoriaId: "srv", centroCustoId: "ccA", ...vence("2026-02-10") }, [["2026-02-12", 3000.33, { jurosMulta: 12.34, tarifa: 3.5 }]]);
    await receber("r2", 1500, { categoriaId: "inst", ...vence("2026-04-05") }, [["2026-04-04", 500], ["2026-05-04", 400.01, { contaBancariaId: "itau" }]]);
    // A previsão noutro mês que o vencimento; sem conta; a categoria só no texto (com e sem cadastro); sem categoria
    await receber("r3", 800.1, { categoriaId: "srv", centroCustoId: "ccB", previsaoRecebimento: dia("2026-08-20"), ...vence("2026-07-01") });
    await receber("r4", 210.07, { categoria: "Manutenção", contaBancariaId: null, ...vence("2026-07-10") }, [["2026-06-01", 100.03, { contaBancariaId: null }]]);
    await receber("r5", 99.99, { categoria: "Serviço, avulso", ...vence("2026-07-11") }, [["2026-06-02", 9.99]]);
    await receber("r6", 55.55, { ...vence("2026-07-12") }, [["2026-06-03", 5.55]]);
    // Rateio que não divide exato, com uma linha sem centro
    const dividido: Linha[] = [{ categoriaId: "srv", valor: 600.01, centros: [["ccA", 200.01], ["ccB", 400]] }, { categoriaId: "inst", valor: 399.99, centros: [] }];
    await receber("r7", 1000, { ...vence("2026-05-20") }, [["2026-05-21", 333.33, { jurosMulta: 7.77, desconto: 1.11 }]], dividido);
    // Fora do previsto: cancelada, perda, renegociada e excluída
    await receber("x1", 700, { categoriaId: "srv", status: "CANCELADO", ...vence("2026-07-03") });
    await receber("x2", 701, { categoriaId: "srv", status: "PERDA", ...vence("2026-07-03") });
    await receber("x3", 702, { categoriaId: "srv", status: "RENEGOCIADO", ...vence("2026-07-03") });
    await receber("x4", 703, { categoriaId: "srv", excluidaEm: AGORA, ...vence("2026-07-03") });

    await pagar("p1", 1000, { categoriaId: "mat", centroCustoId: "ccA", ...vence("2026-02-20") }, [["2026-02-20", 1000, { jurosMulta: 4.44 }]]);
    await pagar("p2", 90.5, { categoriaId: "solta", ...vence("2026-05-30") }, [["2026-06-01", 40.5, { contaBancariaId: "inter" }]]);
    await pagar("p3", 45.45, { contaBancariaId: null, previsaoPagamento: dia("2026-09-01"), ...vence("2026-08-30") });
    await pagar("p4", 77.77, { categoriaId: "mat", contaBancariaId: "velha", ...vence("2026-01-15") }, [["2026-01-15", 77.77, { contaBancariaId: "velha" }]]);
    await pagar("p5", 100.01, {}, [["2026-05-05", 33.34]], [{ categoriaId: "mat", valor: 50, centros: [["ccA", 16.67], ["ccB", 33.33]] }, { categoriaId: "solta", valor: 50.01, centros: [] }]);
    await prisma.contaPagar.update({ where: { id: "p5" }, data: vence("2026-05-05") });
    await pagar("x5", 900, { categoriaId: "mat", status: "CANCELADO", ...vence("2026-07-03") });
    // Folha, uma delas dividida entre as obras
    await pagar("s1", 2200, { categoriaId: "sal", centroCustoId: "ccA", ...vence("2026-04-05") }, [["2026-04-05", 2200]]);
    await pagar("s2", 1800.55, { categoriaId: "sal", ...vence("2026-07-05") }, [["2026-06-05", 100.01]], [{ categoriaId: "sal", valor: 1700.55, centros: [["ccA", 566.85], ["ccB", 1133.7]] }, { categoriaId: "solta", valor: 100, centros: [["ccB", 100]] }]);
    await prisma.transferenciaConta.create({ data: { empresaId, contaOrigemId: "inter", contaDestinoId: "itau", data: dia("2026-04-09"), valor: 200, descricao: "Reforço" } });
    // Pedidos de compra em aberto: previsão que ainda não é conta a pagar
    const pedido = (id: string, valor: number, x: Record<string, unknown>) => prisma.pedidoCompraInterno.create({ data: {
      id, empresaId, numero: `PC-${id}`, solicitanteId: "u1", status: "SOLICITADO", movimento: "PEDIDO", itens: { create: [{ descricao: "Filtro", quantidade: 3, unidade: "un", valorEstimado: valor }] }, ...x,
    } });
    await pedido("k1", 33.37, { categoriaId: "mat", centroCustoId: "ccB", contaBancariaId: "itau", prazoNecessario: dia("2026-07-20") });
    await pedido("k2", 10.01, { prazoNecessario: dia("2026-08-02") });
    await prisma.contaReceber.create({ data: { id: "o1", empresaId: "e2", clienteId: "c9", numero: "CR-X", descricao: "Da outra", valor: 7777, status: "A_RECEBER", ...vence("2026-07-10") } });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /** O total que a tela aberta mostra; `semFolha`: quem abre não vê a folha */
  async function totalDaLista(href: string, semFolha: boolean): Promise<number> {
    const u = new URL(href, "http://x"), sp = Object.fromEntries(u.searchParams);
    if (u.pathname === "/financeiro/extrato") {
      const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
      const e = await extratoDaEmpresa("e1", sp, AGORA, prisma, { semFolha });
      const daLista = e.visiveis.reduce((s, l) => s + cent(l.parte ?? l.valor), 0) / 100;
      const card = sp.card === "RECEITAS_REALIZADAS" ? e.totais.receitasRealizadas.v : e.totais.despesasRealizadas.v;
      expect(cent(daLista), `card e linhas: ${href}`).toBe(cent(Math.abs(card)));
      return daLista;
    }
    if (u.pathname === "/financeiro/contas-receber") {
      const m = await import("@/lib/financeiro/lista-receber-server");
      return (await m.somaDoFiltroReceber(await m.filtroListaReceber("e1", sp, AGORA))).total;
    }
    const m = await import("@/lib/financeiro/lista-pagar-server");
    const f = await m.filtroListaPagar("e1", sp, AGORA, semFolha);
    const [soma, folha, compras] = [await m.somaDoFiltroPagar(f), await m.resumoDaFolha(f), await m.comprasDoPrevisto("e1", sp)];
    return (cent(soma.total) + cent(folha?.total ?? 0) + cent(compras?.total ?? 0)) / 100;
  }

  async function conferir(q: Record<string, string>, semFolha = false) {
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { hrefDoValorMensal, parDoGrupo } = await import("@/lib/financeiro/fluxo-mensal");
    const m = await fluxoMensalDaEmpresa("e1", { visao: "mensal", ano: "2026", ...q }, AGORA);
    const erros: string[] = []; let comValor = 0;
    for (const col of [...m.meses.map((x) => ({ mes: x.mes, d: x })), { mes: "total", d: m.total }]) for (const tipo of ["recebimentos", "pagamentos"] as const) {
      const porCat = tipo === "recebimentos" ? col.d.recebimentosPorCategoria : col.d.pagamentosPorCategoria;
      const grupos = tipo === "recebimentos" ? m.gruposRecebimento : m.gruposPagamento;
      const linhas: { nome: string; cats: string[] | null; par: { previsto: number; realizado: number } }[] = [
        { nome: "total", cats: null, par: col.d[tipo] },
        ...grupos.flatMap((g) => [...(g.rotulo ? [{ nome: g.rotulo, cats: g.categorias, par: parDoGrupo(porCat, g) }] : []), ...g.categorias.map((c) => ({ nome: c, cats: [c], par: porCat[c] ?? { previsto: 0, realizado: 0 } }))]),
      ];
      for (const l of linhas) for (const lado of ["previsto", "realizado"] as const) {
        if (!l.par[lado]) continue;
        comValor++;
        const href = hrefDoValorMensal({ ano: 2026, contas: m.contasParam ? [...m.escolhidas].join(",") : null, centros: m.centros }, { lado, tipo, mes: col.mes }, l.cats, m.filtroDaCategoria);
        const t = await totalDaLista(href, semFolha);
        if (cent(t) !== cent(l.par[lado])) erros.push(`${col.mes} ${tipo} ${lado} ${l.nome}: clicado ${l.par[lado]}, lista ${t} (${href})`);
      }
    }
    expect(erros).toEqual([]);
    return { m, comValor };
  }

  it("todas as contas: total, grupo, categoria e sem categoria, em cada mês e no ano", async () => {
    const { m, comValor } = await conferir({});
    expect(comValor).toBeGreaterThan(60);
    // A conta à mão do previsto do ano: 3000,33 + 1500 + 800,10 + 210,07 + 99,99 + 55,55 + 1000
    expect(m.total.recebimentos.previsto).toBe(6666.04);
    // 1000 + 90,50 + 45,45 + 77,77 + 100,01 + 2200 + 1800,55 e os pedidos (3 x 33,37 + 3 x 10,01)
    expect(m.total.pagamentos.previsto).toBe(5444.42);
    expect(Object.keys(m.filtroDaCategoria)).toEqual(expect.arrayContaining(["Serviço, avulso", "Sem categoria"]));
  });

  it("com conta: uma, a encerrada, a em branco e duas", async () => {
    for (const contas of ["inter", "itau", "velha", "branco", "inter,branco"]) expect((await conferir({ contas })).comValor, contas).toBeGreaterThan(3);
  });

  it("com centro de custo: um, os dois, sem centro, e junto com a conta", async () => {
    for (const q of [{ centro: "ccA" }, { centro: "ccA,ccB" }, { centro: "sem" }, { centro: "ccB,sem" }, { centro: "ccA", contas: "inter" }] as Record<string, string>[]) expect((await conferir(q)).comValor, JSON.stringify(q)).toBeGreaterThan(8);
  });

  it("sem a permissão Folha, o total aberto é o mesmo", async () => {
    await conferir({}, true);
    await conferir({ centro: "ccA,ccB" }, true);
    await conferir({ centro: "ccA" }, true);
  });
});
