/**
 * Clicar no valor do relatório (DRE, Visão de caixa e Fluxo de caixa mensal), Prisma real, PostgreSQL real:
 *  - cada valor da tabela é a soma dos lançamentos que ele abre: em toda linha (seção, grupo, categoria, resultado), em
 *    toda coluna, nas três datas da DRE, com rateio, filtro de centro e periodicidade;
 *  - a conta com rateio entra só com a parte, com o valor inteiro ao lado;
 *  - sem a permissão Folha, o salário aparece somado, sem o nome, e o total não muda;
 *  - as rotas: a permissão do Fluxo de caixa, só a empresa de quem chama, e o Exportar nos três formatos.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/lancamentos-valor-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lancamentos_valor_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const entrar = (permissoes: any = permissoesTotais(), empresaId = "e1", role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "a@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
const AGORA = new Date("2026-06-15T15:00:00.000Z");
const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);
const cent = (n: number) => Math.round(n * 100);

describe.skipIf(!URL_PG)("O valor abre os lançamentos que o formam (PostgreSQL real)", () => {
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
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" }, { id: "c2", empresaId: "e1", nome: "Hotel, Praia", cpfCnpj: "22.222.222/0001-22" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g402", empresaId: "e1", nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
      { id: "g403", empresaId: "e1", nome: "Salários e encargos", tipo: "DESPESA", grupo: true, codigo: "4.03" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "srv", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" }, { id: "inst", empresaId: "e1", nome: "Instalação", tipo: "RECEITA", grupoId: "g301" },
      { id: "mat", empresaId: "e1", nome: "Materiais", tipo: "DESPESA", grupoId: "g402" }, { id: "sal", empresaId: "e1", nome: "Salários", tipo: "DESPESA", grupoId: "g403" },
      { id: "solta", empresaId: "e1", nome: "Diversos", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [{ id: "ccA", empresaId: "e1", nome: "Obra Alfa" }, { id: "ccB", empresaId: "e1", nome: "Obra Beta" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2025-12-31") }, { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 0, saldoInicialEm: dia("2025-12-31") },
    ] });

    type Receber = { id: string; cliente?: string; valor: number; categoria: string; centro?: string; competencia: string; vence: string; recebidos?: [string, number][] };
    const receber = async (p: Receber) => {
      const recebido = (p.recebidos ?? []).reduce((s, [, v]) => s + v, 0);
      await prisma.contaReceber.create({ data: {
        id: p.id, empresaId: "e1", clienteId: p.cliente ?? "c1", numero: `CR-${p.id}`, descricao: `Receita ${p.id}`, valor: p.valor, valorRecebido: recebido, status: recebido === p.valor ? "RECEBIDO" : "A_RECEBER",
        categoriaId: p.categoria, centroCustoId: p.centro ?? null, contaBancariaId: "inter", dataCompetencia: dia(p.competencia), dataVencimento: dia(p.vence),
      } });
      for (const [quando, valor] of p.recebidos ?? []) await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: p.id, valor, data: dia(quando), contaBancariaId: "inter" } });
    };
    type Pagar = { id: string; quem: string; valor: number; categoria: string | null; centro?: string; competencia: string; vence: string; pagos?: [string, number][] };
    const pagar = async (p: Pagar) => {
      const pago = (p.pagos ?? []).reduce((s, [, v]) => s + v, 0);
      await prisma.contaPagar.create({ data: {
        id: p.id, empresaId: "e1", numero: `CP-${p.id}`, fornecedor: p.quem, descricao: `Despesa ${p.id}`, valorTotal: p.valor, valorPago: pago, saldoRestante: p.valor - pago,
        status: pago === p.valor ? "PAGO_TOTAL" : pago ? "PAGO_PARCIAL" : "PENDENTE", categoriaId: p.categoria, centroCustoId: p.centro ?? null, contaBancariaId: "itau",
        dataCompetencia: dia(p.competencia), dataVencimento: dia(p.vence),
      } });
      for (const [quando, valor] of p.pagos ?? []) await prisma.pagamentoContaPagar.create({ data: { contaPagarId: p.id, valor, dataPagamento: dia(quando), contaBancariaId: "itau" } });
    };
    await receber({ id: "r1", valor: 3000, categoria: "srv", centro: "ccA", competencia: "2026-01-10", vence: "2026-02-10", recebidos: [["2026-02-12", 3000]] });
    await receber({ id: "r2", cliente: "c2", valor: 1500, categoria: "inst", competencia: "2026-03-05", vence: "2026-04-05", recebidos: [["2026-04-04", 500], ["2026-05-04", 400]] });
    await receber({ id: "r3", valor: 800, categoria: "srv", centro: "ccB", competencia: "2026-06-01", vence: "2026-07-01" });
    await pagar({ id: "p1", quem: "Frio Peças", valor: 1000, categoria: "mat", centro: "ccA", competencia: "2026-01-20", vence: "2026-02-20", pagos: [["2026-02-20", 1000]] });
    await pagar({ id: "p2", quem: "Loja Azul", valor: 90.5, categoria: "solta", competencia: "2026-05-02", vence: "2026-05-30", pagos: [["2026-06-01", 40.5]] });
    await pagar({ id: "s1", quem: "João Teste", valor: 2200, categoria: "sal", centro: "ccA", competencia: "2026-03-31", vence: "2026-04-05", pagos: [["2026-04-05", 2200]] });
    await pagar({ id: "s2", quem: "Maria Teste", valor: 1800, categoria: "sal", centro: "ccA", competencia: "2026-03-31", vence: "2026-04-05", pagos: [["2026-04-05", 1800]] });
    // Com rateio: Manutenção 600 (Alfa 200, Beta 400) e Instalação 600 (Beta)
    await receber({ id: "r4", valor: 1200, categoria: "srv", centro: "ccA", competencia: "2026-01-15", vence: "2026-01-30", recebidos: [["2026-01-30", 1200]] });
    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    const linhas = [
      { categoriaId: "srv", valor: 600, centros: [{ centroCustoId: "ccA", valor: 200 }, { centroCustoId: "ccB", valor: 400 }] }, { categoriaId: "inst", valor: 600, centros: [{ centroCustoId: "ccB", valor: 600 }] },
    ];
    await gravarRateio(prisma, { empresaId: "e1", contaId: "r4", linhas: normalizarRateio(linhas.map((l) => ({ ...l, percentual: 0, centros: l.centros.map((c) => ({ ...c, percentual: 0 })) })), 1200) });
    await prisma.transferenciaConta.create({ data: { empresaId: "e1", contaOrigemId: "inter", contaDestinoId: "itau", data: dia("2026-04-09"), valor: 200, descricao: "Reforço" } });
    await prisma.contaReceber.create({ data: { id: "x1", empresaId: "e2", clienteId: "c9", numero: "CR-X", descricao: "Da outra", valor: 7777, status: "A_RECEBER", dataCompetencia: dia("2026-01-10"), dataVencimento: dia("2026-01-10") } });
    entrar();
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("o ano contra o ano anterior: o encerrado contra o ano inteiro; o que corre, contra os mesmos meses, com os filtros", async () => {
    const { relatorioDreDaEmpresa } = await import("@/lib/financeiro/dre-relatorio-server");
    const em = async (agora: string, sp: Record<string, string>) => (await relatorioDreDaEmpresa("e1", "competencia", sp, {}, new Date(agora))).anoAnterior ?? {};
    const inteiro = (await relatorioDreDaEmpresa("e1", "competencia", { ano: "2026" }, {}, AGORA)).linhas;
    // 2027 encerrado: todas as linhas de 2026, com o total de cada uma
    const la = await em("2028-01-03T15:00:00.000Z", { ano: "2027" });
    for (const l of inteiro) {
      const x = l.tipo === "resultado" ? l : l.secao;
      expect(cent(la[x.id] ?? 0), x.id).toBe(cent(x.valores.at(-1)!));
    }
    expect(la.RECEITA_BRUTA).toBe(6500);
    // 2027 ainda correndo, com lançamento só em janeiro: contra janeiro de 2026
    await prisma.contaPagar.create({ data: {
      empresaId: "e1", numero: "CP-2027", fornecedor: "Frio Peças", descricao: "Material", valorTotal: 100, valorPago: 0, saldoRestante: 100, status: "PENDENTE", categoriaId: "mat",
      dataCompetencia: dia("2027-01-10"), dataVencimento: dia("2027-01-20"),
    } });
    try {
      // Em toda periodicidade: a Anual comparava janeiro com os doze meses, e a Trimestral, com três
      for (const periodicidade of ["mensal", "bimestral", "trimestral", "semestral", "anual"]) expect((await em("2027-01-15T15:00:00.000Z", { ano: "2027", periodicidade })).RECEITA_BRUTA, periodicidade).toBe(4200);
      const beta = (await relatorioDreDaEmpresa("e1", "competencia", { ano: "2026", centro: "ccB" }, {}, AGORA)).receitaBruta.at(-1)!;
      expect([beta > 0, (await em("2028-01-03T15:00:00.000Z", { ano: "2027", centro: "ccB" })).RECEITA_BRUTA]).toEqual([true, beta]);
    } finally { await prisma.contaPagar.deleteMany({ where: { numero: "CP-2027" } }); }
  });

  /** Confere toda célula da DRE contra os lançamentos dela; devolve quantas têm valor */
  async function conferirDre(base: "competencia" | "caixa", sp: Record<string, string | string[]>, o = {}) {
    const { relatorioDreDaEmpresa, lancamentosDaCelulaDre } = await import("@/lib/financeiro/dre-relatorio-server");
    const r = await relatorioDreDaEmpresa("e1", base, sp, o, AGORA);
    const linhas = r.linhas.flatMap((l) => (l.tipo === "resultado" ? [{ id: l.id, valores: l.valores }] : [l.secao, ...l.secao.grupos.flatMap((g) => [g, ...g.categorias])]));
    let comValor = 0;
    for (const l of linhas) {
      for (const [i, v] of l.valores.entries()) {
        const periodo = r.colunas[i]?.de ?? "total";
        const c = await lancamentosDaCelulaDre("e1", base, sp, { linha: l.id, periodo }, o, AGORA);
        expect(c, `${l.id} ${periodo}`).not.toBeNull();
        expect([cent(c!.total), c!.linhas.reduce((s, x) => s + cent(x.valor), 0)], `${l.id} ${periodo}`).toEqual([cent(v), cent(v)]);
        if (v) comValor++;
      }
    }
    return { r, comValor };
  }

  it("DRE por competência, com o rateio e com os meses que têm movimento", async () => {
    const { r, comValor } = await conferirDre("competencia", { ano: "2026" });
    expect(r.colunas.map((c) => c.rotulo)).toEqual(["jan/2026", "mar/2026", "mai/2026", "jun/2026"]);
    expect(comValor).toBeGreaterThan(30);
    const { lancamentosDaCelulaDre } = await import("@/lib/financeiro/dre-relatorio-server");
    const c = await lancamentosDaCelulaDre("e1", "competencia", { ano: "2026" }, { linha: "RECEITA_BRUTA", periodo: "2026-01-01" }, {}, AGORA);
    // As partes do rateio, com o valor inteiro da conta ao lado
    expect(c!.linhas.filter((l) => l.descricao === "Receita r4").map((l) => [l.valor, l.valorConta, l.categoria, l.centro]).sort()).toEqual([
      [200, 1200, "Manutenção", "Obra Alfa"], [400, 1200, "Manutenção", "Obra Beta"], [600, 1200, "Instalação", "Obra Beta"],
    ]);
    expect(c!.linhas.find((l) => l.descricao === "Receita r1")).toMatchObject({ valor: 3000, valorConta: null, nome: "Indústria Exemplo", href: expect.stringContaining("r1") });
  });

  it("DRE de um mês: só ele, o mês anterior ao lado, e o mesmo valor da coluna do ano", async () => {
    const ano = (await conferirDre("competencia", { ano: "2026" })).r;
    const { r } = await conferirDre("competencia", { mes: "2026-03" });
    expect(r.colunas.map((c) => c.rotulo)).toEqual(["mar/2026"]);
    // Cada linha da coluna do ano é a linha do mês
    const linhas = (x: typeof r, i: number) => x.linhas.map((l) => (l.tipo === "resultado" ? [l.id, l.valores[i]] : [l.secao.id, l.secao.valores[i]]));
    expect(linhas(r, 0)).toEqual(linhas(ano, 1));
    // Fevereiro sem lançamento; janeiro é o anterior de fevereiro, que abre mesmo zerado
    expect(Object.values(r.anterior!).every((v) => !v)).toBe(true);
    const fev = (await conferirDre("competencia", { mes: "2026-02" })).r;
    expect([fev.colunas.length, fev.anterior!.RECEITA_BRUTA]).toEqual([1, ano.receitaBruta[0]]);
    const grupos = fev.linhas.flatMap((l) => (l.tipo === "secao" ? l.secao.grupos : []));
    expect(grupos.map((g) => g.rotulo).length).toBeGreaterThan(2);
    expect(grupos.every((g) => g.categorias.length === 1 && g.categorias[0].rotulo === "Sem lançamentos")).toBe(true);
    // Só o grupo escolhido; a Visão de caixa segue do ano
    const g = (await conferirDre("competencia", { mes: "2026-02", grupo: "g402" })).r;
    expect(g.linhas.flatMap((l) => (l.tipo === "secao" ? l.secao.grupos : [])).length).toBe(1);
    expect((await conferirDre("caixa", { ano: "2026", mes: "2026-02" })).r.colunas.length).toBe(5);
  });

  it("DRE por vencimento e por baixa, e a Visão de caixa", async () => {
    const v = await conferirDre("competencia", { ano: "2026", filtro: "vencimento" });
    expect(v.r.colunas.map((c) => c.rotulo)).toEqual(["jan/2026", "fev/2026", "abr/2026", "mai/2026", "jul/2026"]);
    const b = await conferirDre("competencia", { ano: "2026", filtro: "baixa" });
    const c = await conferirDre("caixa", { ano: "2026" });
    // A mesma conta: a DRE por baixa é a Visão de caixa. A transferência entre contas não entra
    // A DRE mostra a mais o grupo sem valor
    const comValorNaLinha = (ls: typeof b.r.linhas) => ls.map((l) => (l.tipo === "secao" ? { ...l, secao: { ...l.secao, grupos: l.secao.grupos.filter((g) => !g.categorias[0]?.vazia) } } : l));
    expect(comValorNaLinha(b.r.linhas)).toEqual(comValorNaLinha(c.r.linhas));
    expect(c.r.colunas.map((x) => x.rotulo)).toEqual(["jan/2026", "fev/2026", "abr/2026", "mai/2026", "jun/2026"]);
  });

  it("com centro, cliente (nome com vírgula), grupo e periodicidade", async () => {
    const centro = await conferirDre("competencia", { ano: "2026", centro: "ccB" });
    expect(centro.r.receitaBruta.at(-1)).toBe(1800);
    const pessoa = await conferirDre("competencia", { ano: "2026", pessoa: "Hotel, Praia", periodicidade: "trimestral" });
    expect([pessoa.r.colunas.map((c) => c.rotulo), pessoa.r.receitaBruta]).toEqual([["jan a mar/2026"], [1500, 1500]]);
    const grupo = await conferirDre("caixa", { ano: "2026", grupo: "g402", periodicidade: "anual" });
    expect(grupo.r.linhas.find((l) => l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO")).toMatchObject({ valores: [-1000, -1000] });
  });

  it("sem a permissão Folha: os salários somados, sem nome, e o mesmo total", async () => {
    const { r } = await conferirDre("competencia", { ano: "2026" }, { semFolha: true });
    expect(JSON.stringify(r.opcoes)).not.toMatch(/João|Maria/);
    const { lancamentosDaCelulaDre } = await import("@/lib/financeiro/dre-relatorio-server");
    const celula = (o: object) => lancamentosDaCelulaDre("e1", "competencia", { ano: "2026" }, { linha: "DESPESAS_OPERACIONAIS", periodo: "2026-03-01" }, o, AGORA);
    const [com, sem] = [await celula({}), await celula({ semFolha: true })];
    expect([com!.linhas.length, com!.total, sem!.total]).toEqual([2, -4000, -4000]);
    expect(JSON.stringify(sem)).not.toMatch(/João|Maria|2200|1800/);
  });

  it("Fluxo de caixa mensal: previsto e realizado de cada linha, com e sem centro", async () => {
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { lancamentosDaCelulaMensal } = await import("@/lib/financeiro/lancamentos-fluxo-server");
    const { parDoGrupo } = await import("@/lib/financeiro/fluxo-mensal");
    let comValor = 0;
    for (const centro of ["", "ccA"]) {
      const sp = { visao: "mensal", ano: "2026", centro };
      const m = await fluxoMensalDaEmpresa("e1", sp, AGORA);
      for (const col of [...m.meses.map((x) => ({ mes: x.mes, d: x })), { mes: "total", d: m.total }]) {
        for (const tipo of ["recebimentos", "pagamentos"] as const) {
          const porCat = tipo === "recebimentos" ? col.d.recebimentosPorCategoria : col.d.pagamentosPorCategoria;
          const grupos = tipo === "recebimentos" ? m.gruposRecebimento : m.gruposPagamento;
          const linhas = [
            { q: {}, par: col.d[tipo] },
            ...grupos.flatMap((g) => [...(g.rotulo ? [{ q: { grupo: g.rotulo }, par: parDoGrupo(porCat, g) }] : []), ...g.categorias.map((categoria) => ({ q: { categoria }, par: porCat[categoria] ?? { previsto: 0, realizado: 0 } }))]),
          ];
          for (const l of linhas) for (const lado of ["previsto", "realizado"] as const) {
            const c = await lancamentosDaCelulaMensal("e1", { ano: "2026", centro, mes: col.mes, tipo, lado, ...l.q }, {}, AGORA);
            expect(cent(Math.abs(c!.total)), `${centro} ${col.mes} ${tipo} ${lado} ${JSON.stringify(l.q)}`).toBe(cent(l.par[lado]));
            if (l.par[lado]) comValor++;
          }
        }
      }
      if (centro) expect(m.total.recebimentos.realizado).toBe(3200); // r1 inteira e 200 do rateio de r4
    }
    expect(comValor).toBeGreaterThan(40);
    // O realizado leva ao Extrato; o previsto, às contas
    const abre = async (lado: string, tipo: string) => (await lancamentosDaCelulaMensal("e1", { ano: "2026", mes: "2026-04", tipo, lado }, {}, AGORA))!.links[0].href;
    expect(await abre("realizado", "recebimentos")).toMatch(/^\/financeiro\/extrato\?de=2026-04-01&ate=2026-04-30/);
    expect([await abre("previsto", "recebimentos"), await abre("previsto", "pagamentos")].map((h) => h.split("?")[0])).toEqual(["/financeiro/contas-receber", "/financeiro/contas-pagar"]);
  });

  it("as rotas: permissão, só a própria empresa e o Exportar em PDF, Excel e CSV", async () => {
    const dre = await import("@/app/api/financeiro/relatorios/dre/route");
    const celula = await import("@/app/api/financeiro/relatorios/dre/lancamentos/route");
    const mensal = await import("@/app/api/financeiro/fluxo-caixa/lancamentos/route");
    const fluxo = await import("@/app/api/financeiro/fluxo-caixa/exportar/route");
    const inad = await import("@/app/api/financeiro/relatorios/inadimplentes/route");
    const pedir = (rota: { GET: (r: NextRequest) => Promise<Response> }, q: string) => rota.GET(new NextRequest(`http://localhost/api/x?${q}`));
    const CELULA = "ano=2026&base=competencia&linha=RECEITA_BRUTA&periodo=2026-01-01";
    expect(await (await pedir(celula, CELULA)).json()).toMatchObject({ total: 4200, periodo: "jan/2026" });
    expect((await pedir(celula, "ano=2026&base=competencia&linha=NADA&periodo=total")).status).toBe(404);
    expect(await (await pedir(mensal, "ano=2026&mes=2026-02&tipo=recebimentos&lado=realizado")).json()).toMatchObject({ total: 3000 });
    const exportacoes: [{ GET: (r: NextRequest) => Promise<Response> }, string, string][] = [
      [dre, "ano=2026&base=competencia", "Filtrar período por: Competência"], [dre, "ano=2026&base=caixa&centro=ccA", "Obra Alfa"], [celula, CELULA, "Receita r1"], [mensal, "ano=2026&mes=2026-02&tipo=recebimentos&lado=realizado", "Receita r1"],
      [fluxo, "visao=mensal&ano=2026&ver=diferenca", "Diferença"], [fluxo, "mes=2026-04", "Saldo do mês anterior"], [fluxo, "visao=categorias&mes=2026-04", "Receitas por categoria"], [inad, "aba=atrasadas", "Posição em"],
    ];
    for (const [rota, q, texto] of exportacoes) {
      const pdf = await pedir(rota, `${q}&formato=pdf`);
      expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), q).toBe("%PDF-");
      const xlsx = await pedir(rota, `${q}&formato=xlsx`);
      expect([xlsx.status, xlsx.headers.get("content-disposition")], q).toEqual([200, expect.stringContaining(".xlsx")]);
      const csv = await (await pedir(rota, `${q}&formato=csv`)).text();
      expect(csv, q).toContain(texto);
      expect(csv, q).not.toContain("7777");
    }
    entrar(permissoesTotais(), "e2");
    expect(await (await pedir(celula, CELULA)).text()).not.toContain("Receita r1");
    entrar(montarPermissoes({ financeiro: ["visualizar"] }), "e1", "OPERADOR");
    for (const rota of [dre, celula, mensal, fluxo, inad]) expect((await pedir(rota, CELULA)).status).toBe(403);
    entrar();
  });
});
