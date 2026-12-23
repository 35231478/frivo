/**
 * Caçada, 14ª volta: os relatórios do montador (lib/relatorios), com o PostgreSQL real.
 *  - "Lançamentos" conta os lançamentos em Contas a pagar e a receber e no caixa (mostrava sempre 0 no primeiro);
 *  - o caixa por categoria reparte a conta com rateio, como a DRE; a lista continua com uma linha por lançamento;
 *  - o número da nota "2026-12" não vira dezembro; o "Sem…" fica no fim nas duas ordens;
 *  - "periodo=mes" abre o mês de hoje também na tela cujo padrão é outro.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cacada-montados-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { lerPeriodo } from "@/lib/periodo";
import { permissoesTotais } from "@/lib/permissoes";
import { montarQuadro, tabelaDoQuadro, type Campo } from "@/lib/relatorios/montador";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada_montados_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-23T15:00:00.000Z");
vi.setConfig({ testTimeout: 60_000 });

describe("o quadro", () => {
  const campos: Campo[] = [
    { id: "nota", titulo: "Nota", papel: "grupo", tipo: "texto" }, { id: "dia", titulo: "Data", papel: "grupo", tipo: "data" }, { id: "mes", titulo: "Mês", papel: "grupo", tipo: "mes", de: "dia" },
    { id: "vendedor", titulo: "Vendedor", papel: "grupo", tipo: "texto", vazio: "Sem vendedor" }, { id: "valor", titulo: "Valor", papel: "medida", tipo: "valor", conta: { soma: "valor" } },
  ];
  const receita = { linhas: [], colunas: ["nota", "mes", "vendedor", "valor"], colunaPor: null, detalhe: false, totais: true, grafico: null, ordem: null };
  const registros = [
    { chave: "a", v: { nota: "2026-12", dia: "2026-03-10", vendedor: null, valor: 10 } }, { chave: "b", v: { nota: "77", dia: "2026-04-10", vendedor: "Ana", valor: 20 } },
    { chave: "c", v: { nota: "78", dia: "2026-05-10", vendedor: "Bia", valor: 30 } },
  ];
  it("a nota 2026-12 sai como está; o mês sai por extenso", () => {
    const q = montarQuadro(campos, registros, receita);
    expect(q.colunas.map((c) => c.tipo)).toEqual(["texto", "mes", "texto", "valor"]);
    expect(tabelaDoQuadro(q, { titulo: "T", filtros: [], arquivo: "t" }).secoes[0].linhas[0].celulas).toEqual(["2026-12", "mar/2026", "Sem vendedor", 10]);
  });
  it("o vazio fica no fim, de A a Z e de Z a A", () => {
    const nomes = (dir: "asc" | "desc") => montarQuadro(campos, registros, { ...receita, linhas: ["vendedor"], colunas: ["valor"], ordem: { campo: "vendedor", dir } }).linhas.map((l) => l.rotulo);
    expect(nomes("asc")).toEqual(["Ana", "Bia", "Sem vendedor"]);
    expect(nomes("desc")).toEqual(["Bia", "Ana", "Sem vendedor"]);
  });
  it("periodo=mes é o mês de hoje na tela que abre em todo o período", () => {
    expect(lerPeriodo({ periodo: "mes" }, AGORA, { permitirTodos: true, padrao: "todos" })).toMatchObject({ tipo: "mes", mes: "2026-12" });
    expect(lerPeriodo({}, AGORA, { permitirTodos: true, padrao: "todos" }).tipo).toBe("todos");
  });
});

describe.skipIf(!URL_PG)("Relatórios do montador (PostgreSQL real)", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  const quem = { id: "u1", permissoes: permissoesTotais(), role: "ADMIN" };
  const montar = async (modelo: string, sp: Record<string, string>) => {
    const [{ relatorioMontado }, { modeloPorId }] = await Promise.all([import("@/lib/relatorios/montado-server"), import("@/lib/relatorios/modelos")]);
    return relatorioMontado("e1", modeloPorId(modelo)!, { mes: "2026-12", ...sp }, quem, AGORA);
  };
  const linhas = (r: Awaited<ReturnType<typeof montar>>) => Object.fromEntries(r.quadro.linhas.map((l) => [l.rotulo, l.celulas]));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x", role: "ADMIN" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "k1", empresaId: "e1", nome: "Material", tipo: "DESPESA" }, { id: "k2", empresaId: "e1", nome: "Escritório", tipo: "DESPESA" }] });
    await prisma.centroCusto.createMany({ data: [{ id: "o1", empresaId: "e1", nome: "Obra Norte" }, { id: "o2", empresaId: "e1", nome: "Obra Sul" }] });
    const dia = new Date("2026-12-10T15:00:00Z");
    const conta = (id: string, valor: number, extra: object) => prisma.contaPagar.create({ data: {
      id, empresaId: "e1", numero: id, fornecedor: "Loja", descricao: `Conta ${id}`, valorTotal: valor, valorPago: valor, saldoRestante: 0, status: "PAGO_TOTAL", dataVencimento: dia, dataCompetencia: dia,
      pagamentos: { create: { valor, dataPagamento: dia } }, ...extra,
    } });
    await conta("p1", 100, { categoriaId: "k1", rateios: { create: [
      { empresaId: "e1", categoriaId: "k1", valor: 70, percentual: 70, ordem: 0, centros: { create: [{ empresaId: "e1", centroCustoId: "o1", valor: 50, percentual: 71.4286 }, { empresaId: "e1", centroCustoId: "o2", valor: 20, percentual: 28.5714 }] } },
      { empresaId: "e1", categoriaId: "k2", valor: 30, percentual: 30, ordem: 1 },
    ] } });
    await conta("p2", 40, { categoriaId: "k1" });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("contas a pagar e a receber: a coluna Lançamentos conta cada conta uma vez, com rateio ou não", async () => {
    const r = await montar("livre-lancamentos", { linhas: "categoria", colunas: "lancamentos,total" });
    expect(linhas(r)).toEqual({ "Escritório": [1, -30], Material: [2, -110] });
    expect(r.quadro.total).toEqual([2, -140]);
  });

  it("caixa por categoria e por centro: cada um com a sua parte, e o total é o do Extrato", async () => {
    const cat = await montar("livre-caixa", { linhas: "categoria", colunas: "lancamentos,saidas" });
    expect(linhas(cat)).toEqual({ "Escritório": [1, 30], Material: [2, 110] });
    expect(cat.quadro.total).toEqual([2, 140]);
    expect(linhas(await montar("livre-caixa", { linhas: "centro", colunas: "saidas" }))).toEqual({ "Obra Norte": [50], "Obra Sul": [20], "Sem centro de custo": [70] });
  });

  it("caixa em lista: uma linha por lançamento; com a categoria marcada, a parte dela", async () => {
    const lista = async (sp: Record<string, string>) => (await montar("livre-caixa", { colunas: "descricao,categoria,centro,saidas", ordem: "saidas:desc", ...sp })).quadro.linhas.map((l) => l.celulas);
    const tudo = await lista({});
    expect(tudo.map((c) => [c[1], c[2], c[3]])).toEqual([["Material, Escritório", "Obra Norte, Obra Sul", 100], ["Material", "Sem centro de custo", 40]]);
    expect((await lista({ f_categoria: "Material" })).map((c) => [c[1], c[3]])).toEqual([["Material", 70], ["Material", 40]]);
    const { filtros } = await montar("livre-caixa", {});
    expect(filtros.find((f) => f.id === "categoria")?.opcoes.map((o) => o.rotulo)).toEqual(["Escritório", "Material"]);
  });
});
