/**
 * Relatórios, item 1 (21/12) — DRE por centro de custo e resultado por obra, Prisma real, PostgreSQL real. Os números
 * conferidos contra os registros gravados:
 *  - cada conta no centro dela; a conta com rateio dividida pelas categorias e pelos centros do rateio (receber e
 *    pagar), fechando no centavo; as retenções da fatura com rateio seguem os centros da conta;
 *  - centro inativo com valor aparece; sem centro vai para "Sem centro de custo"; cancelada, outro mês e outra
 *    empresa ficam de fora;
 *  - o total de cada linha fecha com a DRE de competência do mesmo mês;
 *  - cada valor abre os lançamentos dele, com a soma igual no centavo; sem a permissão Folha, o salário entra somado;
 *  - o Exportar (PDF, planilha e CSV) sai pela rota com a permissão do Fluxo de caixa; sem ela, 403.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/dre-centros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dre_centros_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
const AGORA = new Date("2026-12-21T15:00:00.000Z");
const MARCO = { mes: "2026-03" };

describe.skipIf(!URL_PG)("DRE por centro de custo (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);

  async function receber(p: { valor: number; categoriaId?: string; centroCustoId?: string | null; dia?: string; empresaId?: string; extra?: Record<string, unknown> }) {
    n += 1;
    return prisma.contaReceber.create({ data: {
      empresaId: p.empresaId ?? "e1", clienteId: p.empresaId === "e2" ? "c9" : "c1", numero: `CR-${n}`, descricao: `Receita ${n}`, valor: p.valor,
      status: "A_RECEBER", categoriaId: p.categoriaId ?? "catServ", centroCustoId: p.centroCustoId ?? null,
      dataCompetencia: dia(p.dia ?? "2026-03-10"), dataVencimento: dia(p.dia ?? "2026-03-10"), ...p.extra,
    } });
  }
  async function pagar(p: { valor: number; categoriaId: string; centroCustoId?: string | null; dia?: string; empresaId?: string; status?: string }) {
    n += 1;
    return prisma.contaPagar.create({ data: {
      empresaId: p.empresaId ?? "e1", numero: `CP-${n}`, fornecedor: "Distribuidora Fictícia", descricao: `Despesa ${n}`,
      valorTotal: p.valor, saldoRestante: p.valor, status: p.status ?? "PENDENTE", categoriaId: p.categoriaId, centroCustoId: p.centroCustoId ?? null,
      dataCompetencia: dia(p.dia ?? "2026-03-12"), dataVencimento: dia(p.dia ?? "2026-03-12"),
    } });
  }
  /** O rateio gravado como a tela grava (os % pelos valores) */
  async function rateio(lista: "receber" | "pagar", contaId: string, total: number, linhas: { categoriaId: string; valor: number; centros: { centroCustoId: string; valor: number }[] }[]) {
    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    const { gravarRateioPagar } = await import("@/lib/financeiro/rateio-pagar-server");
    const norm = normalizarRateio(linhas.map((l) => ({ ...l, percentual: 0, centros: l.centros.map((c) => ({ ...c, percentual: 0 })) })), total);
    if (lista === "receber") await gravarRateio(prisma, { empresaId: "e1", contaId, linhas: norm });
    else await gravarRateioPagar(prisma, { empresaId: "e1", contaId, linhas: norm });
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g402", empresaId: "e1", nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
      { id: "g404", empresaId: "e1", nome: "Despesas administrativas", tipo: "DESPESA", grupo: true, codigo: "4.04" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catServ", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" },
      { id: "catInst", empresaId: "e1", nome: "Instalação", tipo: "RECEITA", grupoId: "g301" },
      { id: "catMat", empresaId: "e1", nome: "Materiais aplicados", tipo: "DESPESA", grupoId: "g402" },
      { id: "catMO", empresaId: "e1", nome: "Mão de obra terceirizada", tipo: "DESPESA", grupoId: "g402" },
      { id: "catAdm", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA", grupoId: "g404" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "ccA", empresaId: "e1", nome: "Obra Alfa" },
      { id: "ccB", empresaId: "e1", nome: "Obra Beta" },
      { id: "ccC", empresaId: "e1", nome: "Obra Gama", ativo: false },
      { id: "ccVazio", empresaId: "e1", nome: "Obra sem movimento" },
      { id: "ccOutra", empresaId: "e2", nome: "Da outra" },
    ] });

    // Receitas de março
    await receber({ valor: 10000, centroCustoId: "ccA" });
    await receber({ valor: 6000, centroCustoId: "ccB" });
    await receber({ valor: 1000 }); // sem centro
    const cr = await receber({ valor: 3000, centroCustoId: "ccA" }); // com rateio: Manutenção 1.800 (Alfa 1.200, Beta 600), Instalação 1.200 (Beta)
    await rateio("receber", cr.id, 3000, [
      { categoriaId: "catServ", valor: 1800, centros: [{ centroCustoId: "ccA", valor: 1200 }, { centroCustoId: "ccB", valor: 600 }] },
      { categoriaId: "catInst", valor: 1200, centros: [{ centroCustoId: "ccB", valor: 1200 }] },
    ]);
    // Fatura com ISS 5% de 2.000 (100,00): a conta é de 1.900, com rateio meio a meio entre Alfa e Beta
    const { calcularRetencoes, camposDaMedicao } = await import("@/lib/financeiro/retencoes");
    const ret = { iss: 5 };
    const d = calcularRetencoes(2000, ret);
    const m = await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "MED-1", tipo: "ADICIONAL", status: "APROVADA", valorTotal: 2000, valorLiquido: 2000, tokenPublico: "t-1",
      ...camposDaMedicao(ret), valorRetencoes: d.total,
      itens: { create: [{ tipo: "SERVICO", descricao: "Serviço", quantidade: 1, valorUnitario: 2000, valorTotal: 2000 }] },
    } });
    const fat = await receber({ valor: 1900, centroCustoId: "ccA", extra: { medicaoId: m.id } });
    await rateio("receber", fat.id, 1900, [
      { categoriaId: "catServ", valor: 950, centros: [{ centroCustoId: "ccA", valor: 950 }] },
      { categoriaId: "catInst", valor: 950, centros: [{ centroCustoId: "ccB", valor: 950 }] },
    ]);

    // Despesas de março
    await pagar({ valor: 4000, categoriaId: "catMat", centroCustoId: "ccA" });
    await pagar({ valor: 1000, categoriaId: "catMO", centroCustoId: "ccB" });
    const cp = await pagar({ valor: 3333.34, categoriaId: "catMat", centroCustoId: "ccA" }); // Materiais 2.000 (Alfa e Beta), Mão de obra 1.333,34 (Alfa)
    await rateio("pagar", cp.id, 3333.34, [
      { categoriaId: "catMat", valor: 2000, centros: [{ centroCustoId: "ccA", valor: 1000 }, { centroCustoId: "ccB", valor: 1000 }] },
      { categoriaId: "catMO", valor: 1333.34, centros: [{ centroCustoId: "ccA", valor: 1333.34 }] },
    ]);
    await pagar({ valor: 500, categoriaId: "catAdm" }); // sem centro
    await pagar({ valor: 700, categoriaId: "catMat", centroCustoId: "ccC" }); // centro inativo

    // Fora: cancelada, outro mês, outra empresa
    await pagar({ valor: 9999, categoriaId: "catMat", centroCustoId: "ccA", status: "CANCELADO" });
    await pagar({ valor: 8888, categoriaId: "catMat", centroCustoId: "ccA", dia: "2026-04-02" });
    await receber({ valor: 7777, centroCustoId: "ccA", dia: "2026-02-27" });
    await receber({ valor: 5555, empresaId: "e2", categoriaId: undefined as any, extra: { categoriaId: null } });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const linha = (d: any, chave: string) => {
    const l = d.linhas.find((x: any) => (x.tipo === "resultado" ? x.resultado : x.secao.secao) === chave);
    return l.tipo === "resultado" ? l.valores : l.secao.valores;
  };

  it("colunas: os centros com valor (o inativo também), Sem centro de custo e o total", async () => {
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const d = await dreCentrosDaEmpresa("e1", MARCO, AGORA);
    expect(d.colunas.map((c: any) => [c.nome, c.ativo])).toEqual([["Obra Alfa", true], ["Obra Beta", true], ["Obra Gama", false], ["Sem centro de custo", true]]);
    expect(d.comRateio).toBe(3);
    expect(d.periodo.rotulo).toMatch(/março de 2026/i);
  });

  it("os valores de cada centro, com o rateio e as retenções, conferidos com os lançamentos", async () => {
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const d = await dreCentrosDaEmpresa("e1", MARCO, AGORA);
    //                                            Alfa      Beta     Gama   Sem     Total
    expect(linha(d, "RECEITA_BRUTA")).toEqual([12200, 8800, 0, 1000, 22000]);
    expect(linha(d, "DEDUCOES")).toEqual([-50, -50, 0, 0, -100]);
    expect(linha(d, "RECEITA_LIQUIDA")).toEqual([12150, 8750, 0, 1000, 21900]);
    expect(linha(d, "CUSTOS")).toEqual([-6333.34, -2000, -700, 0, -9033.34]);
    expect(linha(d, "LUCRO_BRUTO")).toEqual([5816.66, 6750, -700, 1000, 12866.66]);
    expect(linha(d, "DESPESAS_OPERACIONAIS")).toEqual([0, 0, 0, -500, -500]);
    expect(linha(d, "RESULTADO_LIQUIDO")).toEqual([5816.66, 6750, -700, 500, 12366.66]);
    // As categorias de dentro: a Instalação só existe pelo rateio
    const receita = d.linhas.find((x: any) => x.tipo === "secao" && x.secao.secao === "RECEITA_BRUTA") as any;
    const cats = Object.fromEntries(receita.secao.grupos[0].categorias.map((c: any) => [c.rotulo, c.valores]));
    expect(cats["Instalação"]).toEqual([0, 2150, 0, 0, 2150]);
    expect(cats["Manutenção"]).toEqual([12200, 6650, 0, 1000, 19850]);
    const custos = d.linhas.find((x: any) => x.tipo === "secao" && x.secao.secao === "CUSTOS") as any;
    const cc = Object.fromEntries(custos.secao.grupos[0].categorias.map((c: any) => [c.rotulo, c.valores]));
    expect(cc["Materiais aplicados"]).toEqual([-5000, -1000, -700, 0, -6700]);
    expect(cc["Mão de obra terceirizada"]).toEqual([-1333.34, -1000, 0, 0, -2333.34]);
    // O resumo (resultado por obra) e as margens sobre a receita líquida
    expect(d.resumo.map((r: any) => [r.lucroBruto, r.resultadoLiquido, r.margemBruta, r.margemLiquida])).toEqual([
      [5816.66, 5816.66, 47.9, 47.9], [6750, 6750, 77.1, 77.1], [-700, -700, null, null], [1000, 500, 100, 50], [12866.66, 12366.66, 58.8, 56.5],
    ]);
  });

  it("o total fecha com a DRE de competência do mesmo mês, linha a linha", async () => {
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreCentrosDaEmpresa("e1", MARCO, AGORA);
    const dre = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    const total = d.colunas.length;
    // Seções, grupos e resultados iguais aos da DRE de março (as categorias do rateio são do mesmo grupo)
    const plano = (linhas: any[], i: number) => linhas.flatMap((l: any) => l.tipo === "resultado"
      ? [[l.rotulo, l.valores[i]]]
      : [[l.secao.rotulo, l.secao.valores[i]], ...l.secao.grupos.map((g: any) => [g.rotulo, g.valores[i]])]);
    expect(plano(d.linhas, total)).toEqual(plano(dre.linhas, 2));
    // Dentro do grupo também: as duas dividem a conta com rateio pelas categorias dele (a mesma fonte)
    const cat = (linhas: any[], secao: string, rotulo: string, i: number) =>
      linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === secao).secao.grupos[0].categorias.find((c: any) => c.rotulo === rotulo)?.valores[i];
    expect([cat(dre.linhas, "RECEITA_BRUTA", "Instalação", 2), cat(d.linhas, "RECEITA_BRUTA", "Instalação", total)]).toEqual([2150, 2150]);
    const categorias = (linhas: any[], i: number) => linhas.filter((l: any) => l.tipo === "secao")
      .flatMap((l: any) => l.secao.grupos.flatMap((g: any) => g.categorias.map((c: any) => [g.rotulo, c.rotulo, c.valores[i]])));
    expect(categorias(d.linhas, total)).toEqual(categorias(dre.linhas, 2));
    // Abril só tem a despesa de abril, e é só da empresa
    const abril = await dreCentrosDaEmpresa("e1", { mes: "2026-04" }, AGORA);
    expect(abril.colunas.map((c: any) => c.nome)).toEqual(["Obra Alfa"]);
    expect(linha(abril, "RESULTADO_LIQUIDO")).toEqual([-8888, -8888]);
    const outra = await dreCentrosDaEmpresa("e2", MARCO, AGORA);
    expect(outra.colunas.map((c: any) => c.nome)).toEqual(["Sem centro de custo"]);
    expect(linha(outra, "RESULTADO_LIQUIDO")).toEqual([5555, 5555]);
  });

  it("aviso do caçador: rateio em seções diferentes e o filtro de centro seguem o rateio, nas duas telas", async () => {
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    // Maio: despesa de 1.000 com rateio de 700 em Materiais (Custos) e 300 em Aluguel (Despesas administrativas), principal
    // Materiais; e uma de 1.000 com rateio de 600 na Obra Alfa (Mão de obra) e 400 na Obra Beta (Materiais), principal Alfa
    const a = await pagar({ valor: 1000, categoriaId: "catMat", dia: "2026-05-12" });
    await rateio("pagar", a.id, 1000, [
      { categoriaId: "catMat", valor: 700, centros: [] }, { categoriaId: "catAdm", valor: 300, centros: [] },
    ]);
    const b = await pagar({ valor: 1000, categoriaId: "catMO", centroCustoId: "ccA", dia: "2026-05-13" });
    await rateio("pagar", b.id, 1000, [
      { categoriaId: "catMO", valor: 600, centros: [{ centroCustoId: "ccA", valor: 600 }] },
      { categoriaId: "catMat", valor: 400, centros: [{ centroCustoId: "ccB", valor: 400 }] },
    ]);
    const maio = await dreCentrosDaEmpresa("e1", { mes: "2026-05" }, AGORA);
    const dre = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    const sec = (x: any, chave: string, i: number) => x.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === chave)?.secao.valores[i];
    const res = (x: any, chave: string, i: number) => x.linhas.find((l: any) => l.tipo === "resultado" && l.resultado === chave)?.valores[i];
    const t = maio.colunas.length;
    // Custos: 700 + 1.000 (antes a DRE punha 1.700 + 300 = 2.000 em Custos e errava o lucro bruto em 300)
    expect([sec(dre, "CUSTOS", 4), sec(maio, "CUSTOS", t)]).toEqual([-1700, -1700]);
    expect([res(dre, "LUCRO_BRUTO", 4), res(maio, "LUCRO_BRUTO", t)]).toEqual([-1700, -1700]);
    expect([res(dre, "RESULTADO_LIQUIDO", 4), res(maio, "RESULTADO_LIQUIDO", t)]).toEqual([-2000, -2000]);
    // O filtro de centro da DRE pega a parte do rateio, como a coluna do centro
    const col = (id: string) => maio.colunas.findIndex((c: any) => c.id === id);
    const filtrada = async (centro: string) => res(await dreDaEmpresa("e1", "competencia", { ano: "2026", centro }, AGORA), "RESULTADO_LIQUIDO", 4);
    expect([await filtrada("ccA"), res(maio, "RESULTADO_LIQUIDO", col("ccA"))]).toEqual([-600, -600]);
    expect([await filtrada("ccB"), res(maio, "RESULTADO_LIQUIDO", col("ccB"))]).toEqual([-400, -400]);
    await prisma.contaPagar.deleteMany({ where: { id: { in: [a.id, b.id] } } });
  });

  it("a Visão de caixa por centro fecha com a Visão de caixa do mês; as pílulas valem nas duas", async () => {
    const cr = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", valor: 6000 } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: cr.id, origem: "MANUAL", valor: 2500, data: new Date("2026-05-05T00:00:00Z") } });
    const cp = await prisma.contaPagar.findFirst({ where: { empresaId: "e1", categoriaId: "catMO", valorTotal: 1000 } });
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: cp.id, valor: 400, dataPagamento: new Date("2026-05-06T00:00:00Z") } });
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const c = await dreCentrosDaEmpresa("e1", { mes: "2026-05", regime: "caixa" } as any, AGORA);
    const v = await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA);
    expect(c.colunas.map((x: any) => x.nome)).toEqual(["Obra Beta"]);
    const ultimo = (l: any, i: number) => (l.tipo === "resultado" ? l.valores[i] : l.secao.valores[i]);
    expect(ultimo(c.linhas.at(-1), 1)).toBe(2100);
    expect(ultimo(v.linhas.at(-1), 4)).toBe(2100);
    // A competência de março não muda com a baixa
    expect(linha(await dreCentrosDaEmpresa("e1", MARCO, AGORA), "RESULTADO_LIQUIDO").at(-1)).toBe(12366.66);
  });

  it("cada valor da tela abre os lançamentos que o formam, e a soma é o valor, nos dois regimes e com pílula", async () => {
    const { dreCentrosDaEmpresa, lancamentosDoValorCentros } = await import("@/lib/financeiro/dre-centros-server");
    let conferidos = 0;
    for (const sp of [MARCO, { mes: "2026-05", regime: "caixa" }, { ...MARCO, centros: "ccB" }, { de: "2026-02-01", ate: "2026-04-30" }] as any[]) {
      const d: any = await dreCentrosDaEmpresa("e1", sp, AGORA);
      const ids = [...d.colunas.map((c: any) => c.id), "total"];
      const linhas = d.linhas.flatMap((l: any) => (l.tipo === "resultado" ? [l] : [l.secao, ...l.secao.grupos.flatMap((g: any) => [g, ...g.categorias])]));
      for (const l of linhas) for (const [i, centro] of ids.entries()) {
        const v = await lancamentosDoValorCentros("e1", sp, { linha: l.id, centro }, AGORA);
        expect(v!.total, `${JSON.stringify(sp)} ${l.rotulo} ${centro}`).toBe(l.valores[i]);
        expect(Math.round(v!.linhas.reduce((t, x) => t + x.valor * 100, 0)) / 100).toBe(l.valores[i]);
        conferidos++;
      }
    }
    expect(conferidos).toBeGreaterThan(100);
    // A conta com rateio entra com a parte, e o valor inteiro ao lado
    const m = await lancamentosDoValorCentros("e1", MARCO, { linha: "CUSTOS", centro: "ccB" }, AGORA);
    expect(m!.linhas.map((x) => [x.valor, x.valorConta]).sort()).toEqual([[-1000, null], [-1000, -3333.34]]);
    expect(m).toMatchObject({ total: -2000, links: [{ rotulo: "Visão de competência do período", href: "/financeiro/competencia?de=2026-03-01&ate=2026-03-31" }] });
    expect(m!.periodo).toMatch(/^Obra Beta · março de 2026$/i);
    // O valor que não existe mais, e o centro e a conta de outra empresa
    expect(await lancamentosDoValorCentros("e1", MARCO, { linha: "nada", centro: "ccA" }, AGORA)).toBeNull();
    expect(await lancamentosDoValorCentros("e1", MARCO, { linha: "CUSTOS", centro: "ccOutra" }, AGORA)).toBeNull();
    expect(JSON.stringify(await lancamentosDoValorCentros("e2", MARCO, { linha: "RECEITA_BRUTA", centro: "total" }, AGORA))).not.toContain("Indústria Exemplo");
  });

  it("a rota dos lançamentos: lista e planilha com o mesmo total; 404 no valor que saiu; 403 sem o Fluxo de caixa", async () => {
    const { GET } = await import("@/app/api/financeiro/relatorios/dre-centro-custo/lancamentos/route");
    const { hrefValorDreCentros } = await import("@/lib/financeiro/dre-centros");
    const url = hrefValorDreCentros({ mes: "2026-03" }, "RESULTADO_LIQUIDO", "sem-centro");
    expect(url).toBe("/api/financeiro/relatorios/dre-centro-custo/lancamentos?mes=2026-03&linha=RESULTADO_LIQUIDO&centro=sem-centro");
    const pedir = (u: string) => GET(new NextRequest(`http://localhost${u}`));
    const r = await pedir(url);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ total: 500 });
    const csv = await (await pedir(`${url}&formato=csv`)).text();
    expect(csv).toMatch(/Total;.*500,00/);
    expect((await pedir(url.replace("sem-centro", "ccVazio"))).status).toBe(404);
    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await pedir(url)).status).toBe(403);
    logar();
  });

  it("sem a permissão Folha, o salário entra somado: nem a lista nem a pílula de nomes mostram o colaborador", async () => {
    await prisma.categoriaFinanceira.create({ data: { id: "catSal", empresaId: "e1", nome: "Salários", tipo: "DESPESA", grupoId: "g404" } });
    for (const [fornecedor, valor] of [["Bia Técnica", 2100.1], ["Caio Técnico", 1900.2]] as const) {
      n += 1;
      await prisma.contaPagar.create({ data: { empresaId: "e1", numero: `CP-${n}`, fornecedor, descricao: `Salário ${fornecedor}`, valorTotal: valor, saldoRestante: valor, status: "PENDENTE", categoriaId: "catSal", centroCustoId: "ccA", dataCompetencia: dia("2026-07-05"), dataVencimento: dia("2026-07-05") } });
    }
    const { dreCentrosDaEmpresa, lancamentosDoValorCentros } = await import("@/lib/financeiro/dre-centros-server");
    const JULHO = { mes: "2026-07" }, alvo = { linha: "RESULTADO_LIQUIDO", centro: "ccA" };
    const com = await lancamentosDoValorCentros("e1", JULHO, alvo, AGORA), sem = await lancamentosDoValorCentros("e1", JULHO, alvo, AGORA, undefined, { semFolha: true });
    expect(com!.linhas).toHaveLength(2);
    expect(JSON.stringify(com)).toContain("Bia Técnica");
    expect(sem).toMatchObject({ total: -4000.3, linhas: [{ valor: -4000.3, href: null, nome: "" }] });
    const tela = await dreCentrosDaEmpresa("e1", JULHO, AGORA, undefined, { semFolha: true });
    expect(JSON.stringify([sem, tela])).not.toMatch(/Bia|Caio/);
    expect(linha(tela, "RESULTADO_LIQUIDO")).toEqual(linha(await dreCentrosDaEmpresa("e1", JULHO, AGORA), "RESULTADO_LIQUIDO"));
    await prisma.contaPagar.deleteMany({ where: { categoriaId: "catSal" } });
  });

  it("período personalizado soma os meses", async () => {
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const d = await dreCentrosDaEmpresa("e1", { de: "2026-02-01", ate: "2026-04-30" }, AGORA);
    expect(linha(d, "RESULTADO_LIQUIDO")).toEqual([5816.66 + 7777 - 8888, 6750, -700, 500, 12366.66 + 7777 - 8888].map((v) => Math.round(v * 100) / 100));
  });

  it("Exportar pela rota: PDF, planilha e CSV; sem a permissão do Fluxo de caixa, 403", async () => {
    const { GET } = await import("@/app/api/financeiro/relatorios/dre-centro-custo/route");
    const url = (f: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/dre-centro-custo?formato=${f}&mes=2026-03`);
    const pdf = await GET(url("pdf"));
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toContain("inline");
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

    const xlsx = await GET(url("xlsx"));
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("content-disposition")).toContain("dre-centro-de-custo-2026-03.xlsx");
    const { lerPlanilha } = await import("@/lib/folha/planilha");
    const tabela = lerPlanilha(Buffer.from(await xlsx.arrayBuffer()), "x.xlsx") as any;
    const texto = JSON.stringify(tabela);
    expect(texto).toContain("Obra Alfa");
    expect(texto).toContain("5816.66");

    const csv = await GET(url("csv"));
    const corpo = await csv.text();
    expect(corpo).toContain("Obra Alfa;12150,00;-6333,34;5816,66;47,9;0,00;5816,66;47,9");
    expect(corpo).toContain("Total;21900,00;-9033,34;12866,66;58,8;-500,00;12366,66;56,5");

    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await GET(url("pdf"))).status).toBe(403);
    logar();
  });
});
