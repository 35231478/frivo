/**
 * Cinco anos de dados: as contas que passaram a ser somadas no banco dão o mesmo valor da leitura linha a linha.
 *  - Posição de contas: cada parcela igual à da Relação de contas (baixas em parte, estornadas, com juros, sem baixa gravada);
 *  - custo médio, razão e giro do estoque: iguais à conta feita com todas as movimentações lidas pelo Prisma;
 *  - uso dos centros de custo: cada conta uma vez, com o centro na conta e no rateio;
 *  - vendas: as colunas da leitura direta iguais às relações do Prisma, com o vendedor na ordem fatura, orçamento, contrato.
 * Os registros são sorteados com semente fixa. Os números feitos à mão estão em posicao-situacao-pg e vendas-relatorios-pg.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/consultas-5-anos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_consultas_5_anos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");
vi.setConfig({ testTimeout: 60_000 });

let semente = 20261224;
const sorte = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
const entre = (a: number, b: number) => a + Math.floor(sorte() * (b - a + 1));
const um = <T,>(xs: readonly T[]) => xs[entre(0, xs.length - 1)];
const dia = (n: number) => new Date(Date.UTC(2022, 0, 1 + n));
const cent = (v: number) => Math.round(v * 100) / 100;

describe.skipIf(!URL_PG)("Cinco anos de dados: a soma no banco é a mesma (PostgreSQL real)", () => {
  let prisma: any;
  const CENTROS = ["ccA", "ccB", "ccC"], PRODUTOS = Array.from({ length: 12 }, (_, i) => `p${i}`);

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
    await prisma.usuario.createMany({ data: ["Ana", "Bia", "Caio", "Davi"].map((nome, i) => ({ id: `u${i}`, empresaId: "e1", nome, email: `u${i}@x.com`, senha: "x", role: "OPERADOR" })) });
    await prisma.cliente.createMany({ data: [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, empresaId: "e1", nome: `Cliente ${i}`, nomeFantasia: i % 2 ? `Fantasia ${i}` : null, cpfCnpj: `11.111.111/0001-1${i}` })),
      { id: "x1", empresaId: "e2", nome: "Da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.fornecedor.createMany({ data: ["Gases", "Dutos"].map((nome, i) => ({ id: `f${i}`, empresaId: "e1", nome })) });
    await prisma.centroCusto.createMany({ data: CENTROS.map((id) => ({ id, empresaId: "e1", nome: id })) });
    await prisma.categoriaFinanceira.createMany({ data: ["catR1", "catR2"].map((id) => ({ id, empresaId: "e1", nome: id, tipo: "RECEITA" })) });
    await prisma.categoriaFinanceira.createMany({ data: ["catD1", "catD2"].map((id) => ({ id, empresaId: "e1", nome: id, tipo: "DESPESA" })) });
    await prisma.contrato.createMany({ data: [
      { id: "k0", empresaId: "e1", clienteId: "c0", numero: "101", tipo: "INSTALACAO", status: "ATIVO", dataInicio: dia(0), vendedorId: "u2", centroCustoId: "ccA" },
      { id: "k1", empresaId: "e1", clienteId: "c1", numero: "102", tipo: "INSTALACAO", status: "ATIVO", dataInicio: dia(0) },
    ] });
    await prisma.medicao.createMany({ data: [
      { id: "m0", empresaId: "e1", clienteId: "c0", numero: "FAT-0", tokenPublico: "t0", vendedorId: "u0" },
      { id: "m1", empresaId: "e1", clienteId: "c0", contratoId: "k0", numero: "FAT-1", tokenPublico: "t1" },
    ] });

    for (let i = 0; i < 240; i++) {
      const valor = cent(entre(1, 900_000) / 100), status = um(["A_RECEBER", "A_RECEBER", "RECEBIDO", "CANCELADO", "PERDA", "PREVISTO", "RENEGOCIADO"]);
      const recebido = status === "RECEBIDO" ? valor : status === "A_RECEBER" && sorte() < 0.4 ? cent(valor / 3) : 0;
      const conta = await prisma.contaReceber.create({ data: {
        empresaId: "e1", clienteId: sorte() < 0.95 ? um(["c0", "c1", "c2", "c3", "c4", "c5"]) : null, numero: `CR-${i}`, descricao: `Venda ${i}`, valor, status, valorRecebido: recebido,
        valorPerda: status === "PERDA" ? cent(valor / 2) : null, dataVencimento: sorte() < 0.95 ? dia(entre(0, 1800)) : null, dataCompetencia: dia(entre(0, 1800)),
        excluidaEm: sorte() < 0.05 ? AGORA : null, contratoId: um([null, "k0", "k1"]), medicaoId: um([null, null, "m0", "m1"]), centroCustoId: um([null, ...CENTROS]),
      } });
      // Metade das recebidas é antiga: sem baixa gravada. As outras em até três partes, com juros, desconto, tarifa e estorno
      if (recebido && sorte() < 0.5) for (let k = entre(1, 3); k > 0; k--) await prisma.contaReceberRecebimento.create({ data: {
        empresaId: "e1", contaReceberId: conta.id, origem: "MANUAL", valor: cent(recebido / k), jurosMulta: cent(sorte() * 9), desconto: cent(sorte() * 5), tarifa: cent(sorte() * 3),
        data: dia(entre(0, 1800)), formaPagamento: "PIX", estornadoEm: sorte() < 0.3 ? AGORA : null,
      } });
      if (sorte() < 0.4) for (const [categoriaId, parte] of [["catR1", 0.5], ["catR2", 0.5]] as const) await prisma.contaReceberRateio.create({ data: {
        empresaId: "e1", contaReceberId: conta.id, categoriaId, valor: cent(valor * parte), percentual: 50,
        centros: { create: [um(CENTROS)].map((centroCustoId) => ({ empresaId: "e1", centroCustoId, valor: cent(valor * parte), percentual: 100 })) },
      } });
    }
    for (let i = 0; i < 160; i++) {
      const valor = cent(entre(1, 500_000) / 100), pago = sorte() < 0.5 ? cent(valor / 2) : 0;
      const conta = await prisma.contaPagar.create({ data: {
        empresaId: "e1", numero: `CP-${i}`, descricao: `Despesa ${i}`, valorTotal: valor, valorPago: pago, saldoRestante: cent(valor - pago), status: sorte() < 0.1 ? "CANCELADO" : "PENDENTE",
        ...um([{ fornecedorId: "f0", fornecedor: "Gases" }, { fornecedorId: "f1", fornecedor: "Dutos" }, { fornecedor: "Escrito à mão" }, { fornecedor: "" }]),
        dataVencimento: sorte() < 0.95 ? dia(entre(0, 1800)) : null, dataCompetencia: dia(entre(0, 1800)), centroCustoId: um([null, ...CENTROS]),
      } });
      if (pago && sorte() < 0.7) for (let k = entre(1, 2); k > 0; k--) await prisma.pagamentoContaPagar.create({ data: { contaPagarId: conta.id, valor: cent(pago / k), dataPagamento: dia(entre(0, 1800)), formaPagamento: "PIX", estornadoEm: sorte() < 0.3 ? AGORA : null } });
      if (sorte() < 0.4) await prisma.contaPagarRateio.create({ data: {
        empresaId: "e1", contaPagarId: conta.id, categoriaId: "catD1", valor, percentual: 100, centros: { create: CENTROS.slice(0, 2).map((centroCustoId) => ({ empresaId: "e1", centroCustoId, valor: cent(valor / 2), percentual: 50 })) },
      } });
    }
    await prisma.contaReceber.create({ data: { empresaId: "e2", clienteId: "x1", numero: "CR-1", descricao: "De outra", valor: 5555, status: "A_RECEBER", dataVencimento: dia(10), dataCompetencia: dia(10) } });

    await prisma.produto.createMany({ data: PRODUTOS.map((id, i) => ({ id, empresaId: "e1", nome: `Produto ${i}`, unidade: "UN", controlaEstoque: true })) });
    const saldo = new Map<string, number>();
    const movs = Array.from({ length: 700 }, (_, i) => {
      const produtoId = um(PRODUTOS), antes = saldo.get(produtoId) ?? 0;
      const [tipo, origem, quantidade, custoUnitario] = um([
        ["ENTRADA", "COMPRA", entre(1, 40), cent(entre(100, 9000) / 100)], ["ENTRADA", "ENTRADA_MANUAL", entre(1, 9), null], ["SAIDA", "OS", -entre(1, 9), null],
        ["SAIDA", "COMPRA", -entre(1, 3), cent(entre(100, 9000) / 100)], ["AJUSTE", "AJUSTE", 0, cent(entre(100, 9000) / 100)], ["AJUSTE", "AJUSTE", entre(-3, 3), null],
        ["RESERVA", "OS", -entre(1, 3), null], ["DEVOLUCAO", "OS", entre(1, 3), null],
      ] as [string, string, number, number | null][]);
      saldo.set(produtoId, antes + quantidade);
      return { empresaId: "e1", produtoId, tipo, origem, quantidade, custoUnitario, saldoApos: antes + quantidade, data: dia(Math.floor(i * 2.5)), refId: um([null, "n1", "n2"]), criadoEm: new Date(Date.UTC(2026, 0, 1, 0, 0, i)) };
    });
    await prisma.movimentacaoEstoque.createMany({ data: movs });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("Posição de contas: cada parcela igual à da Relação de contas, em todo período", async () => {
    const { parcelasDaPosicao, parcelasPorData } = await import("@/lib/financeiro/relacao-contas-server");
    const so = (ps: any[]) => ps.map((x) => [x.id, x.lado, x.nome, x.pessoa, x.vencimento, x.aberto, x.baixado, x.perda, x.tarifa ?? 0, !!x.previsto].join("|")).sort();
    for (const lado of ["receber", "pagar"] as const) for (const dias of [null, { de: "2024-01-01", ate: "2024-12-31" }, { de: "2025-06-10", ate: null }]) {
      const completas = await parcelasPorData("e1", { dias, filtro: "vencimento", lados: [lado] });
      expect(completas.length).toBeGreaterThan(15);
      expect(so(await parcelasDaPosicao("e1", dias, lado))).toEqual(so(completas));
    }
  });

  it("Custo médio: a leitura direta traz os mesmos lançamentos, na mesma ordem, com a nota de fora e até uma data", async () => {
    const { custosMedios, lancamentosDiretos, lancamentosDoCusto } = await import("@/lib/estoque/custo");
    const ver = (ms: any[]) => ms.map((m) => [m.produtoId, m.tipo, Number(m.quantidade), m.custoUnitario === null ? null : Number(m.custoUnitario), Number(m.saldoApos)]);
    for (const o of [{}, { excetoNotaId: "n1" }, { antesDe: dia(900) }]) {
      const esperado = ver(await lancamentosDoCusto("e1", PRODUTOS, prisma, o));
      expect(esperado.length).toBeGreaterThan(150);
      expect(ver(await lancamentosDiretos("e1", PRODUTOS, prisma, o))).toEqual(esperado);
      // Com a lista grande, a conta passa pela leitura direta e dá o mesmo custo
      const muitos = [...PRODUTOS, ...Array.from({ length: 300 }, (_, i) => `nao-existe-${i}`)];
      expect([...await custosMedios("e1", muitos, prisma, o)].sort()).toEqual([...await custosMedios("e1", PRODUTOS, prisma, o)].sort());
    }
    expect((await lancamentosDiretos("e2", PRODUTOS, prisma, {})).length).toBe(0);
  });

  it("Razão do estoque: a leitura direta traz os mesmos lançamentos, na mesma ordem; o Giro sai igual à conta feita com eles", async () => {
    const { lerRazao } = await import("@/lib/estoque/custo-na-data-server");
    const { custearRazao } = await import("@/lib/estoque/custo-na-data");
    const { giroDaEmpresa } = await import("@/lib/estoque/relatorios-estoque-server");
    const { giroEAbc } = await import("@/lib/estoque/relatorios-estoque");
    const { custosMedios } = await import("@/lib/estoque/custo");
    const { chaveDiaBR } = await import("@/lib/fuso");
    const peloPrisma = async (where: object = {}) => (await prisma.movimentacaoEstoque.findMany({
      where: { empresaId: "e1", ...where }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
      select: { id: true, produtoId: true, tipo: true, origem: true, data: true, criadoEm: true, quantidade: true, saldoApos: true, custoUnitario: true, refId: true },
    })).map((m: any) => ({ ...m, quantidade: Number(m.quantidade), saldoApos: Number(m.saldoApos), custoUnitario: m.custoUnitario === null ? null : Number(m.custoUnitario) }));
    const alguns = PRODUTOS.slice(0, 5);
    expect(await lerRazao("e1")).toEqual(await peloPrisma());
    expect(await lerRazao("e1", { produtoIds: alguns, antesDe: dia(900) })).toEqual(await peloPrisma({ produtoId: { in: alguns }, data: { lt: dia(900) } }));
    expect(await lerRazao("e1", { soDoCusto: true })).toEqual(await peloPrisma({ OR: [{ custoUnitario: { not: null } }, { tipo: { in: ["RESERVA", "DEVOLUCAO"] } }] }));
    expect(await lerRazao("e2")).toEqual([]);

    const custos = await custosMedios("e1", PRODUTOS);
    const cadastro = PRODUTOS.map((id, i) => ({ id, nome: `Produto ${i}`, codigo: null, unidade: "UN", categoria: null, custoMedio: custos.get(id) ?? null, reservado: 0 }));
    for (const [de, ate] of [["2025-01-01", "2025-12-31"], ["2026-03-10", "2026-03-20"]]) {
      const razao = await peloPrisma({ data: { lt: new Date(Date.parse(`${ate}T03:00:00Z`) + 86_400_000) } }), valores = custearRazao(razao);
      const esperado = giroEAbc(cadastro, razao.map((m: any) => ({ ...m, dia: chaveDiaBR(m.data), valor: valores.get(m.id)?.valor ?? null })), { de, ate }, "2026-12-21");
      const r = await giroDaEmpresa("e1", { de, ate }, AGORA);
      expect(esperado.linhas.length).toBeGreaterThan(8);
      expect(r.linhas).toEqual(esperado.linhas);
      expect(r.total).toEqual(esperado.total);
    }
  });

  it("Centros de custo: cada receita, despesa e contrato conta uma vez, na conta ou no rateio", async () => {
    const { REGRAS } = await import("@/lib/cadastros/especificos") as any;
    const itens = await REGRAS["centros-custo"].enriquecer(CENTROS.map((id) => ({ id, nome: id })), "e1");
    const receber = await prisma.contaReceber.findMany({ where: { empresaId: "e1", excluidaEm: null }, include: { rateios: { include: { centros: true } } } });
    const pagar = await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, include: { rateios: { include: { centros: true } } } });
    const usa = (c: any, id: string) => c.centroCustoId === id || c.rateios.some((r: any) => r.centros.some((x: any) => x.centroCustoId === id));
    for (const i of itens) expect(i.uso).toEqual({
      receitas: receber.filter((c: any) => usa(c, i.id)).length, despesas: pagar.filter((c: any) => usa(c, i.id)).length, contratos: i.id === "ccA" ? 1 : 0,
    });
    expect(itens[0].uso.receitas).toBeGreaterThan(40);
  });

  it("Vendas: as colunas diretas iguais às relações do Prisma, na ordem pedida", async () => {
    const { lerVendas } = await import("@/lib/financeiro/vendas-leitura");
    const PESSOA = { select: { id: true, nome: true } };
    const contas = await prisma.contaReceber.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" }, include: {
      recebimentos: { where: { estornadoEm: null } }, cliente: true, orcamento: { include: { vendedor: PESSOA } },
      contrato: { include: { vendedor: PESSOA } }, medicao: { include: { vendedor: PESSOA, contrato: { include: { vendedor: PESSOA } } } },
    } });
    const lidas = await lerVendas("e1", contas.map((c: any) => c.id), prisma);
    const soma = (c: any, k: string) => Math.round(c.recebimentos.reduce((s: number, r: any) => s + Number(r[k]), 0) * 100);
    const ver = (c: any, vendedor: any) => [c.id, Number(c.valor), Number(c.valorRecebido), c.status, c.dataCompetencia?.getTime(), c.cliente?.nome, c.cliente?.nomeFantasia, c.medicao?.numero, c.contrato?.numero,
      vendedor?.nome, c.recebimentos.length > 0, soma(c, "valor"), soma(c, "jurosMulta"), soma(c, "desconto"), soma(c, "tarifa")].join("|");
    expect(lidas.map((c) => ver(c, c.vendedor))).toEqual(contas.map((c: any) => ver(c, c.medicao?.vendedor ?? c.orcamento?.vendedor ?? c.contrato?.vendedor ?? c.medicao?.contrato?.vendedor)));
    expect(new Set(lidas.map((c) => c.vendedor?.nome))).toEqual(new Set(["Ana", "Caio", undefined]));
    expect(await lerVendas("e2", contas.map((c: any) => c.id), prisma)).toEqual([]);
  });
});
