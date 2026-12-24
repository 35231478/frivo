/**
 * Configurar DRE e Configurar Visão de caixa (linhas 137 a 140), Prisma real, PostgreSQL real:
 *  - sem configuração, vale o que a empresa já tinha (a linha gravada na categoria e os grupos de dre_grupos), nas duas bases;
 *  - gravar uma base não muda a outra; o resultado líquido não muda; a DRE por centro de custo segue a da DRE;
 *  - o valor da tela abre os lançamentos que o formam, também no total criado pela empresa;
 *  - a rota grava só na empresa de quem chama, com registro na trilha; corpo inválido 400; sem a permissão do plano, 403;
 *  - as páginas: o botão e a tela Configurar só para quem edita o plano; o SQL é aditivo e roda duas vezes.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/dre-config-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { configPadrao, criarGrupo, criarItem, excluirItem, moverCategorias, renomearItem, type ConfigDre } from "@/lib/financeiro/dre-config";
import type { BaseDre } from "@/lib/financeiro/dre";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dre_configurar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios/dre", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const SEM_PLANO = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });

describe.skipIf(!URL_PG)("Configurar DRE (PostgreSQL real)", () => {
  let prisma: any;
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);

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
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.dreGrupo.create({ data: { id: "p1", empresaId: "e1", secao: "CUSTOS", nome: "Financeiro da obra", ordem: 0 } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g402", empresaId: "e1", nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
      { id: "g404", empresaId: "e1", nome: "Despesas administrativas", tipo: "DESPESA", grupo: true, codigo: "4.04", linhaDre: "CUSTOS" },
      { id: "gOutra", empresaId: "e2", nome: "Da outra", tipo: "DESPESA", grupo: true, codigo: "4.02" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "serv", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" },
      { id: "mat", empresaId: "e1", nome: "Materiais aplicados", tipo: "DESPESA", grupoId: "g402" },
      { id: "aluguel", empresaId: "e1", nome: "Aluguel do galpão", tipo: "DESPESA", grupoId: "g404" },
      { id: "juros", empresaId: "e1", nome: "Juros do cartão", tipo: "DESPESA", dreGrupoId: "p1" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Exemplo", tipo: "CONTA_CORRENTE", saldoInicial: 0 } }).catch(() => null);
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Receita", valor: 10000, status: "A_RECEBER", categoriaId: "serv",
      dataCompetencia: dia("2026-03-10"), dataVencimento: dia("2026-03-10"),
    } });
    let n = 0;
    for (const [valor, categoriaId] of [[3000, "mat"], [1000, "aluguel"], [200, "juros"]] as const) {
      n += 1;
      await prisma.contaPagar.create({ data: {
        empresaId: "e1", numero: `CP-${n}`, fornecedor: "Fornecedor Fictício", descricao: `Despesa ${n}`, valorTotal: valor, saldoRestante: valor,
        status: "PENDENTE", categoriaId, dataCompetencia: dia("2026-03-12"), dataVencimento: dia("2026-03-12"),
      } });
    }
    entrar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const linhas = async (base: BaseDre = "competencia") => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", base, { ano: "2026" }, AGORA);
    return Object.fromEntries(d.linhas.map((l) => (l.tipo === "resultado" ? [l.rotulo, l.valores[12]] : [l.secao.rotulo, l.secao.valores[12]])));
  };
  const gravada = async (base: BaseDre): Promise<ConfigDre> => {
    const { configDreDaEmpresa } = await import("@/lib/financeiro/dre-config-server");
    const { categoriasDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    return configDreDaEmpresa("e1", base, await categoriasDaEmpresa("e1"));
  };
  const put = async (corpo: unknown) => {
    const { PUT } = await import("@/app/api/financeiro/relatorios/dre/configuracao/route");
    const r = (await PUT(new NextRequest("http://localhost/api/financeiro/relatorios/dre/configuracao", { method: "PUT", body: JSON.stringify(corpo) })))!;
    return { status: r.status, json: await r.json() };
  };
  const NOVA = () => {
    let c = criarItem(criarItem(configPadrao(), "linha", "Despesas da sede", "sede", "CUSTOS"), "total", "Margem de contribuição", "margem", "sede");
    c = renomearItem(criarGrupo(c, "sede", "Imóvel", "imovel"), "RESULTADO_LIQUIDO", "Lucro do período");
    return moverCategorias(moverCategorias(c, ["aluguel"], { grupo: "imovel" }), ["juros"], { linha: "DESPESAS_FINANCEIRAS" });
  };

  it("sem configuração, o que a empresa já tinha vale nas duas bases", async () => {
    expect(await linhas()).toMatchObject({ "03 Custos dos serviços e das vendas": -4200, "04 Despesas operacionais": 0, "08T Resultado líquido": 5800 });
    for (const base of ["competencia", "caixa"] as const) {
      const c = await gravada(base);
      expect(c.linhaDe).toEqual({ g404: "CUSTOS" });
      expect(c.grupoDe).toEqual({ juros: "p1" });
    }
  });

  it("gravar a DRE: linha, total e grupo próprios; a Visão de caixa, o plano e o resultado não mudam", async () => {
    expect(await put({ base: "competencia", config: NOVA() })).toEqual({ status: 200, json: { ok: true } });
    expect(await linhas()).toMatchObject({
      "03 Custos dos serviços e das vendas": -3000, "04 Despesas da sede": -1000, "04T Margem de contribuição": 6000, "04T Lucro bruto": 6000,
      "07 Despesas financeiras": -200, "09T Lucro do período": 5800,
    });
    expect((await gravada("caixa")).grupoDe).toEqual({ juros: "p1" });
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: "g404" }, select: { linhaDre: true } })).toEqual({ linhaDre: "CUSTOS" });
    // Gravar de novo atualiza o mesmo registro, e a mudança fica na trilha
    expect((await put({ base: "competencia", config: NOVA() })).status).toBe(200);
    expect(await prisma.dreConfiguracao.findMany({ select: { empresaId: true, base: true, atualizadoPorId: true } })).toEqual([{ empresaId: "e1", base: "competencia", atualizadoPorId: "uA" }]);
  });

  it("a DRE por centro de custo usa a mesma estrutura; o resumo fecha mesmo sem os totais do sistema", async () => {
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const c = await dreCentrosDaEmpresa("e1", { mes: "2026-03" }, AGORA);
    expect(c.linhas.some((l) => l.tipo === "secao" && l.secao.rotulo === "04 Despesas da sede")).toBe(true);
    expect(c.resumo.at(-1)).toMatchObject({ receitaLiquida: 10000, custos: -3000, resultadoLiquido: 5800 });
    await put({ base: "competencia", config: ["RECEITA_LIQUIDA", "LUCRO_BRUTO", "RESULTADO_LIQUIDO"].reduce(excluirItem, NOVA()) });
    expect((await dreCentrosDaEmpresa("e1", { mes: "2026-03" }, AGORA)).resumo.at(-1)).toMatchObject({ receitaLiquida: 10000, lucroBruto: 7000, resultadoLiquido: 5800, margemLiquida: 58 });
    await put({ base: "competencia", config: NOVA() });
  });

  it("o valor do total próprio e o da linha própria abrem os lançamentos que os formam; as engrenagens filtram", async () => {
    const { lancamentosDaCelulaDre, relatorioDreDaEmpresa } = await import("@/lib/financeiro/dre-relatorio-server");
    const abre = async (linha: string, sp = {}) => { const r = await lancamentosDaCelulaDre("e1", "competencia", { ano: "2026", ...sp }, { linha, periodo: "total" }, {}, AGORA); return [r?.titulo, r?.total, r?.linhas.length]; };
    expect(await abre("margem")).toEqual(["04T Margem de contribuição", 6000, 3]);
    expect(await abre("sede")).toEqual(["04 Despesas da sede", -1000, 1]);
    const r = await relatorioDreDaEmpresa("e1", "competencia", { ano: "2026", linhas: "sede,CUSTOS", ordemCategoria: "valor" }, {}, AGORA);
    expect(r.linhas.flatMap((l) => (l.tipo === "secao" ? [l.secao.rotulo] : []))).toEqual(["03 Custos dos serviços e das vendas", "04 Despesas da sede"]);
    // A análise vertical continua sobre a receita bruta, que ficou fora da tabela
    expect(r.receitaBruta).toEqual([10000, 10000]);
    // Da última à primeira linha: a mesma tabela, com os mesmos valores, de baixo para cima
    const ids = async (sp = {}) => (await relatorioDreDaEmpresa("e1", "competencia", { ano: "2026", ...sp }, {}, AGORA)).linhas.map((l) => (l.tipo === "secao" ? [l.secao.rotulo, l.secao.valores] : [l.rotulo, l.valores]));
    expect(await ids({ ordemLinha: "za" })).toEqual((await ids()).reverse());
    expect(await abre("margem", { linhas: "sede,CUSTOS" })).toEqual(["04T Margem de contribuição", -4000, 2]);
  });

  it("corpo inválido 400; outra empresa grava só a dela; sem a permissão do plano, 403", async () => {
    expect((await put({ base: "lucro", config: NOVA() })).status).toBe(400);
    expect((await put({ base: "caixa", config: { ...NOVA(), linhaDe: { mat: "sumiu" } } })).status).toBe(400);
    entrar(permissoesTotais(), "e2");
    expect((await put({ base: "competencia", config: configPadrao() })).status).toBe(200);
    entrar(SEM_PLANO);
    expect((await put({ base: "competencia", config: configPadrao() })).status).toBe(403);
    entrar();
    expect((await linhas())["04 Despesas da sede"]).toBe(-1000);
  });

  it("as páginas: Configurar só para quem edita o plano", async () => {
    const { default: Dre } = await import("@/app/(dashboard)/financeiro/relatorios/dre/page");
    const { default: Configurar } = await import("@/app/(dashboard)/financeiro/relatorios/visao-de-caixa/configurar/page");
    const pagina = async () => renderToStaticMarkup(await Dre({ searchParams: Promise.resolve({ ano: "2026" }) }));
    const h = await pagina();
    expect(h).toContain('href="/financeiro/relatorios/dre/configurar"');
    expect(h).toContain("04 Despesas da sede");
    expect(renderToStaticMarkup(await Configurar())).toContain('data-configurar-dre="caixa"');
    entrar(SEM_PLANO);
    const sem = await pagina();
    expect(sem).toContain('data-relatorio-dre="competencia"');
    expect(sem).not.toContain("data-configurar-relatorio");
    await expect(Configurar()).rejects.toThrow("redirect /sem-permissao");
    entrar();
  });

  it("o SQL cria a tabela igual à do Prisma e roda duas vezes sem mudar nada", async () => {
    const sql = readFileSync(path.join(RAIZ, "prisma/sql/2027-07-06_dre_configuracoes.sql"), "utf8");
    expect(sql).not.toMatch(/\b(DROP|DELETE FROM|UPDATE "|TRUNCATE|RENAME)\b/);
    const colunas = () => prisma.$queryRawUnsafe(`SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'dre_configuracoes' ORDER BY column_name`);
    const antes = await colunas();
    for (let i = 0; i < 2; i++) execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", URL_PG!, "-c", `SET search_path TO "${SCHEMA}"`, "-f", path.join(RAIZ, "prisma/sql/2027-07-06_dre_configuracoes.sql")], { stdio: "pipe" });
    expect(await colunas()).toEqual(antes);
    expect(await prisma.dreConfiguracao.count()).toBe(2);
  });
});
